import "server-only";
import { Fault, service } from "./server";

/**
 * Renumbers all POS bills sequentially (1, 2, 3...) without gaps.
 * Uses `public.pos_renumber_invoices` RPC first, with a service-role fallback
 * so live environments work immediately even before manual SQL migration.
 */
export async function renumberPosInvoicesSafe(actorId: string): Promise<number> {
  const db = service();
  const { data, error } = await db.rpc("pos_renumber_invoices", { p_actor: actorId });
  if (!error) {
    return Number(data || 0);
  }

  const isMissingFn =
    error.code === "PGRST202" ||
    /could not find the function|pos_renumber_invoices.*does not exist/i.test(error.message);

  if (!isMissingFn) {
    throw new Fault(409, "RENUMBER_FAILED", `Could not renumber invoices: ${error.message}`);
  }

  // Fallback: remove unrefunded cancelled bills, then renumber 1..N in two passes
  const [{ data: allRefunds }, { data: settings }] = await Promise.all([
    db.from("pos_refunds").select("id, sale_id, invoice_no"),
    db.from("pos_settings").select("invoice_prefix").eq("id", true).maybeSingle(),
  ]);

  const refundedSaleIds = new Set(
    (allRefunds || []).map((r: { sale_id?: string }) => String(r.sale_id || "")).filter(Boolean),
  );

  const { data: sales, error: listErr } = await db
    .from("pos_sales")
    .select("id, number, invoice_no, status, created_at")
    .order("created_at", { ascending: true })
    .order("number", { ascending: true })
    .order("id", { ascending: true });

  if (listErr) {
    throw new Fault(503, "RENUMBER_FAILED", `Could not load POS bills: ${listErr.message}`);
  }

  const rows = sales || [];
  const activeRows: typeof rows = [];
  for (const row of rows) {
    if (row.status === "cancelled" && !refundedSaleIds.has(String(row.id))) {
      await db.from("product_units").update({ sale_id: null }).eq("sale_id", row.id);
      await db.from("pos_sales").delete().eq("id", row.id);
    } else {
      activeRows.push(row);
    }
  }

  const prefix = String(settings?.invoice_prefix || "MS-POS").trim() || "MS-POS";

  // Pass 1: move to temporary negative numbers & temp invoice_no to avoid unique collisions
  for (let i = 0; i < activeRows.length; i++) {
    const row = activeRows[i];
    const targetNum = i + 1;
    if (Number(row.number) === targetNum && row.invoice_no === `${prefix}-${String(targetNum).padStart(6, "0")}`) {
      continue;
    }
    await db
      .from("pos_sales")
      .update({ number: -(i + 1), invoice_no: `__TMP__${row.id}` })
      .eq("id", row.id);
  }

  // Pass 2: set sequential 1, 2, 3...
  for (let i = 0; i < activeRows.length; i++) {
    const row = activeRows[i];
    const targetNum = i + 1;
    const targetInv = `${prefix}-${String(targetNum).padStart(6, "0")}`;
    if (Number(row.number) === targetNum && row.invoice_no === targetInv) {
      continue;
    }
    const { error: updErr } = await db
      .from("pos_sales")
      .update({ number: targetNum, invoice_no: targetInv })
      .eq("id", row.id);
    if (updErr) {
      throw new Fault(409, "RENUMBER_FAILED", `Could not renumber ${row.invoice_no}: ${updErr.message}`);
    }
    if (refundedSaleIds.has(String(row.id))) {
      await db.from("pos_refunds").update({ invoice_no: targetInv }).eq("sale_id", row.id);
    }
  }

  try {
    await db.from("audit_log").insert({
      actor_id: actorId,
      action: "pos.renumbered",
      entity: "pos_sales",
      entity_id: null,
      details: { count: activeRows.length, max_number: activeRows.length },
    });
  } catch {}

  return activeRows.length;
}

/**
 * Deletes a POS bill as superadmin, returns its sarees to stock,
 * and renumbers remaining bills (1, 2, 3...) so #4 automatically becomes #3.
 */
export async function deletePosBillSafe(
  actorId: string,
  saleId: string,
  reason?: string,
): Promise<void> {
  const db = service();

  const { data: linkedRefunds } = await db
    .from("pos_refunds")
    .select("refund_no")
    .eq("sale_id", saleId);
  if (linkedRefunds && linkedRefunds.length > 0) {
    const refundLabels = linkedRefunds
      .map((r: { refund_no?: string }) => r.refund_no)
      .filter(Boolean)
      .join(", ");
    throw new Fault(
      409,
      "DELETE_FAILED",
      refundLabels
        ? `This bill cannot be deleted because it has a linked refund (${refundLabels}).`
        : "This bill cannot be deleted because it has a linked refund.",
    );
  }

  const cleanReason = (reason || "").trim() || "Deleted by admin";
  const { error: delError } = await db.rpc("pos_delete", {
    p_actor: actorId,
    p_sale: saleId,
    p_reason: cleanReason,
  });
  if (!delError) return;

  console.error("[pos_delete]", delError.code, delError.message);

  if (/LINKED_REFUND_EXISTS/i.test(delError.message)) {
    throw new Fault(409, "DELETE_FAILED", "This bill cannot be deleted because it has a linked refund.");
  }

  const isMissingFn =
    delError.code === "PGRST202" ||
    /could not find the function|pos_delete.*does not exist/i.test(delError.message);

  if (isMissingFn) {
    // Fallback to legacy 2-arg pos_delete RPC if present, then renumber 1, 2, 3...
    const { error: legacyErr } = await db.rpc("pos_delete", {
      p_actor: actorId,
      p_sale: saleId,
    });
    if (!legacyErr) {
      await renumberPosInvoicesSafe(actorId);
      return;
    }

    const isLegacyDeletedProductFk =
      legacyErr.code === "23503" && /inventory_movements/i.test(legacyErr.message);

    if (isLegacyDeletedProductFk) {
      const { data: sale } = await db.from("pos_sales").select("*").eq("id", saleId).maybeSingle();
      if (!sale) throw new Fault(404, "NOT_FOUND", "POS bill not found.");
      await db.from("product_units").update({ sale_id: null }).eq("sale_id", saleId);
      try {
        await db.from("audit_log").insert({
          actor_id: actorId,
          action: "pos.deleted",
          entity: "pos_sales",
          entity_id: saleId,
          details: { invoice: sale.invoice_no, total_paise: sale.total_paise, bill: sale },
        });
      } catch {}
      const { error: rmErr } = await db.from("pos_sales").delete().eq("id", saleId);
      if (rmErr) throw new Fault(409, "DELETE_FAILED", `The bill could not be deleted: ${rmErr.message}`);
      await renumberPosInvoicesSafe(actorId);
      return;
    }

    throw new Fault(409, "DELETE_FAILED", `The bill could not be deleted: ${legacyErr.message}`);
  }

  throw new Fault(409, "DELETE_FAILED", `The bill could not be deleted: ${delError.message}`);
}
