import { z } from "zod";
import { staff, service, origin, json, rate, ok, failure, Fault } from "@/lib/server";
import { uuid } from "@/lib/schemas";

/** Super admin corrections to records that are otherwise locked. Every change is written to audit_log. */
const money = z.number().int().min(0).max(100000000);
const body = z.discriminatedUnion("action", [
  // Put an ordered / cancelled purchase back to draft so everything can be edited (only if nothing was received).
  z.object({ action: z.literal("purchase_reopen"), id: uuid }).strict(),
  // Correct a purchase after goods arrived: invoice details and prices. Quantities change through Receive / Return.
  z.object({
    action: z.literal("purchase_details"),
    id: uuid,
    supplier_id: uuid,
    supplier_invoice: z.string().trim().max(100),
    note: z.string().trim().max(1000),
    expected_on: z.iso.date().nullable(),
    lines: z.array(z.object({ item_id: uuid, unit_cost_paise: money, tax_bps: z.number().int().min(0).max(10000) }).strict()).max(100),
  }).strict(),
  z.object({
    action: z.literal("expense"),
    id: uuid,
    category_id: uuid,
    expense_on: z.iso.date(),
    description: z.string().trim().min(1).max(500),
    amount_paise: z.number().int().min(1).max(2000000000),
    method: z.enum(["cash", "upi", "card", "bank"]),
    reference: z.string().trim().max(100),
    payee: z.string().trim().max(120),
  }).strict(),
]);

export async function POST(req: Request) {
  try {
    origin(req);
    const s = await staff("superadmin");
    await rate(req, "admin-write", s.user.id, 120);
    const p = body.parse(await json(req, 60000));
    const db = service();
    const log = (entity: string, before: unknown) =>
      db.from("audit_log").insert({ actor_id: s.user.id, action: `${entity}.amended`, entity, entity_id: p.id, details: { before, after: p } });
    const must = (error: { message: string; code?: string } | null) => {
      if (!error) return;
      console.error("[amend]", error.code, error.message);
      throw new Fault(409, "CHANGE_FAILED", error.code === "23505" ? "That supplier invoice number is already used on another purchase." : "The change could not be saved.");
    };

    if (p.action === "expense") {
      const { data: old } = await db.from("expenses").select("*").eq("id", p.id).maybeSingle();
      if (!old) throw new Fault(404, "NOT_FOUND");
      if (old.source !== "manual" || old.status === "void") throw new Fault(409, "LOCKED", "Salary entries and voided expenses cannot be edited.");
      const { action: _a, id: _id, ...fields } = p;
      must((await db.from("expenses").update(fields).eq("id", p.id)).error);
      await log("expenses", old);
      return ok({ message: "Expense updated." });
    }

    const { data: purchase } = await db.from("purchases").select("*,purchase_items(*)").eq("id", p.id).maybeSingle();
    if (!purchase) throw new Fault(404, "NOT_FOUND");

    if (p.action === "purchase_reopen") {
      const received = (purchase.purchase_items || []).some((i: { received: number }) => i.received > 0);
      if (!["ordered", "cancelled"].includes(purchase.status) || received) throw new Fault(409, "LOCKED", "Only an order with nothing received can be reopened. Use “Edit details” instead.");
      must((await db.from("purchases").update({ status: "draft" }).eq("id", p.id)).error);
      await log("purchases", purchase);
      return ok({ message: "Reopened as a draft. Press Edit to change it." });
    }

    if (p.supplier_id !== purchase.supplier_id) {
      const { count } = await db.from("purchase_payments").select("id", { count: "exact", head: true }).eq("purchase_id", p.id);
      if (count) throw new Fault(409, "LOCKED", "Payments are recorded on this purchase, so the supplier cannot be changed.");
    }
    must((await db.from("purchases").update({ supplier_id: p.supplier_id, supplier_invoice: p.supplier_invoice, note: p.note, expected_on: p.expected_on }).eq("id", p.id)).error);
    for (const line of p.lines) {
      must((await db.from("purchase_items").update({ unit_cost_paise: line.unit_cost_paise, tax_bps: line.tax_bps }).eq("id", line.item_id).eq("purchase_id", p.id)).error);
    }
    await log("purchases", purchase);
    return ok({ message: "Purchase updated." });
  } catch (e) {
    return failure(e);
  }
}
