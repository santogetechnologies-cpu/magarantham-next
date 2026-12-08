import "server-only";
import { Fault, service } from "./server";

/**
 * Deletes a POS bill as superadmin. Calls `public.pos_delete` first, and if a
 * legacy bill references permanently deleted products (`23503` FK on
 * `inventory_movements`), safely archives and deletes the orphan bill.
 */
export async function deletePosBillSafe(actorId: string, saleId: string): Promise<void> {
  const db = service();
  const { error: delError } = await db.rpc("pos_delete", {
    p_actor: actorId,
    p_sale: saleId,
  });
  if (!delError) return;

  console.error("[pos_delete]", delError.code, delError.message);

  const isMissingFn =
    delError.code === "PGRST202" ||
    /could not find the function|pos_delete.*does not exist/i.test(delError.message);
  const isRefundFk =
    delError.code === "23503" && /pos_refunds/i.test(delError.message);

  if (isRefundFk) {
    const { data: linkedRefunds } = await db
      .from("pos_refunds")
      .select("refund_no")
      .eq("sale_id", saleId);
    const refundLabels = (linkedRefunds || [])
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

  const isDeletedProductFk =
    delError.code === "23503" && /inventory_movements/i.test(delError.message);

  if (isMissingFn || isDeletedProductFk) {
    const { data: sale } = await db
      .from("pos_sales")
      .select("*")
      .eq("id", saleId)
      .maybeSingle();

    if (!sale) {
      throw new Fault(404, "NOT_FOUND", "POS bill not found.");
    }

    const items = Array.isArray(sale.items) ? (sale.items as Array<{ product_id?: string }>) : [];
    const productIds = [
      ...new Set(
        items
          .map((item) => (typeof item?.product_id === "string" ? item.product_id : ""))
          .filter(Boolean),
      ),
    ];

    let existingCount = 0;
    if (productIds.length > 0) {
      const { count } = await db
        .from("products")
        .select("id", { count: "exact", head: true })
        .in("id", productIds);
      existingCount = count || 0;
    }

    if (sale.status === "returned" || existingCount === 0) {
      await db.from("product_units").update({ sale_id: null }).eq("sale_id", saleId);
      try {
        await db.from("audit_log").insert({
          actor_id: actorId,
          action: "pos.deleted",
          entity: "pos_sales",
          entity_id: saleId,
          details: {
            invoice: sale.invoice_no,
            total_paise: sale.total_paise,
            was: sale.status,
            deleted_products_skipped: true,
            bill: sale,
          },
        });
      } catch {}

      const { error: rmErr } = await db.from("pos_sales").delete().eq("id", saleId);
      if (rmErr) {
        throw new Fault(409, "DELETE_FAILED", `The bill could not be deleted: ${rmErr.message}`);
      }
      return;
    }
  }

  throw new Fault(
    409,
    "DELETE_FAILED",
    isMissingFn
      ? "Bill delete needs one database update. Run 202612070040_pos_delete_deleted_products.sql in the Supabase SQL Editor, then try again."
      : isDeletedProductFk
        ? "This bill includes a deleted saree and an active saree. Run 202612070040_pos_delete_deleted_products.sql in the Supabase SQL Editor, then try again."
        : `The bill could not be deleted: ${delError.message}`,
  );
}
