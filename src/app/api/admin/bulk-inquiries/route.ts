import { z } from "zod";
import { staff, service, origin, json, rate, ok, failure, Fault } from "@/lib/server";
import { uuid } from "@/lib/schemas";

/** Bulk inquiries: list with customer details, and update status / note / quote / dates. Needs the "bulk" permission. */
const BULK_STATUSES = ["new", "contacted", "quoted", "confirmed", "dispatched", "delivered", "closed", "cancelled"] as const;

const MIGRATION_HINT = "Run migration 202612020028_bulk_inquiry_tracking.sql in Supabase to enable delivery tracking.";

export async function GET() {
  try {
    await staff("bulk");
    const db = service();
    const { data, error } = await db
      .from("bulk_inquiries")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) throw new Fault(503, "LOAD_FAILED", error.message);
    const rows = data || [];
    const ids = [...new Set(rows.map((r) => r.customer_id).filter(Boolean))] as string[];
    const people = new Map<string, { email: string; display_name: string }>();
    if (ids.length) {
      const { data: profiles } = await db.from("profiles").select("id,email,display_name").in("id", ids);
      for (const p of profiles || []) people.set(p.id, { email: p.email, display_name: p.display_name });
    }
    return ok({
      tracking: rows.length === 0 || "note" in rows[0],
      rows: rows.map((r) => ({ ...r, email: people.get(r.customer_id)?.email || "", account_name: people.get(r.customer_id)?.display_name || "" })),
    });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    origin(req);
    const s = await staff("bulk");
    await rate(req, "admin-write", s.user.id, 120);
    const p = z
      .object({
        id: uuid,
        status: z.enum(BULK_STATUSES).optional(),
        note: z.string().trim().max(2000).optional(),
        quoted_rupees: z.number().min(0).max(20000000).nullable().optional(),
        expected_on: z.iso.date().nullable().optional(),
        delivered_on: z.iso.date().nullable().optional(),
      })
      .strict()
      .parse(await json(req));
    const db = service();
    const { data: current, error: loadErr } = await db.from("bulk_inquiries").select("*").eq("id", p.id).maybeSingle();
    if (loadErr || !current) throw new Fault(404, "NOT_FOUND");
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: s.user.id };
    if (p.note !== undefined) patch.note = p.note;
    if (p.quoted_rupees !== undefined) patch.quoted_paise = p.quoted_rupees === null ? null : Math.round(p.quoted_rupees * 100);
    if (p.expected_on !== undefined) patch.expected_on = p.expected_on;
    if (p.delivered_on !== undefined) patch.delivered_on = p.delivered_on;
    if (p.status !== undefined) {
      patch.status = p.status;
      if (p.status === "delivered" || p.status === "closed") {
        // Delivered / closed without a date: today (India).
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
        if (p.status === "delivered" && !(p.delivered_on ?? current.delivered_on)) patch.delivered_on = today;
        patch.closed_at = p.status === "closed" ? new Date().toISOString() : current.closed_at ?? null;
      } else {
        patch.closed_at = null;
      }
    }
    const { error } = await db.from("bulk_inquiries").update(patch).eq("id", p.id);
    if (error) {
      const text = String(error.message || "");
      throw new Fault(409, "CHANGE_FAILED", /column|constraint|check/i.test(text) ? MIGRATION_HINT : "The inquiry could not be saved.");
    }
    try {
      await db.from("audit_log").insert({ actor_id: s.user.id, action: "bulk_inquiry.updated", entity: "bulk_inquiries", entity_id: p.id, details: { ...p, id: undefined } });
    } catch {}
    return ok({ message: p.status ? `Inquiry marked ${p.status}.` : "Inquiry saved." });
  } catch (e) {
    return failure(e);
  }
}
