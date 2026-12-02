import { z } from "zod";
import { staff, service, origin, json, rate, ok, failure, Fault } from "@/lib/server";
import { uuid } from "@/lib/schemas";
import { waEnv } from "@/lib/whatsapp-cloud";

/** WhatsApp automation settings, offers and activity log. Read: any staff. Change: superadmin only. */
const HINT = "Run migration 202612020030_whatsapp_automation.sql in Supabase to use WhatsApp automation.";
const hhmm = z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/);

const settingsBody = z.object({
  provider: z.enum(["manual", "meta_cloud"]),
  phone_number_id: z.string().trim().max(40),
  business_account_id: z.string().trim().max(40),
  display_phone: z.string().trim().max(20),
  auto_reply: z.boolean(),
  greeting: z.string().trim().max(1000),
  away_enabled: z.boolean(),
  away_message: z.string().trim().max(1000),
  hours_from: hhmm,
  hours_to: hhmm,
  rules: z.array(z.object({ keyword: z.string().trim().max(120), reply: z.string().trim().max(1000), enabled: z.boolean() }).strict()).max(50),
  triggers: z.record(z.string().max(40), z.boolean()),
}).strict();

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("settings"), settings: settingsBody }).strict(),
  z.object({
    action: z.literal("offer_save"),
    id: uuid.optional(),
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(2000),
    audience: z.enum(["all", "pos_customers", "online_customers", "bulk_leads"]),
    scheduled_for: z.string().datetime({ offset: true }).nullable().optional(),
  }).strict(),
  z.object({ action: z.literal("offer_delete"), id: uuid }).strict(),
  z.object({ action: z.literal("offer_sent"), id: uuid, count: z.number().int().min(0).max(100000) }).strict(),
  z.object({ action: z.literal("audience"), audience: z.enum(["all", "pos_customers", "online_customers", "bulk_leads"]) }).strict(),
]);

export async function GET() {
  try {
    await staff();
    const db = service();
    const [s, o, l] = await Promise.all([
      db.from("whatsapp_settings").select("*").eq("id", true).maybeSingle(),
      db.from("whatsapp_offers").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("whatsapp_log").select("*").order("created_at", { ascending: false }).limit(40),
    ]);
    if (s.error) throw new Fault(503, "LOAD_FAILED", HINT);
    return ok({ settings: s.data, offers: o.data || [], log: l.data || [], env: waEnv(), updated_at: s.data?.updated_at });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    origin(req);
    const s = await staff("superadmin");
    await rate(req, "admin-write", s.user.id, 120);
    const p = body.parse(await json(req));
    const db = service();
    const now = new Date().toISOString();

    if (p.action === "settings") {
      const { error } = await db.from("whatsapp_settings").upsert({ id: true, ...p.settings, updated_by: s.user.id, updated_at: now });
      if (error) throw new Fault(409, "SAVE_FAILED", HINT);
      await db.from("audit_log").insert({ actor_id: s.user.id, action: "whatsapp.settings", entity: "whatsapp_settings", entity_id: null, details: { provider: p.settings.provider, auto_reply: p.settings.auto_reply } });
      return ok({ message: "WhatsApp settings saved.", updated_at: now });
    }
    if (p.action === "offer_save") {
      const row = { title: p.title, message: p.message, audience: p.audience, scheduled_for: p.scheduled_for ?? null, status: p.scheduled_for ? "scheduled" : "draft", updated_at: now };
      const r = p.id ? await db.from("whatsapp_offers").update(row).eq("id", p.id) : await db.from("whatsapp_offers").insert({ ...row, created_by: s.user.id });
      if (r.error) throw new Fault(409, "SAVE_FAILED", HINT);
      return ok({ message: "Offer saved." });
    }
    if (p.action === "offer_delete") {
      await db.from("whatsapp_offers").delete().eq("id", p.id);
      return ok({ message: "Offer deleted." });
    }
    if (p.action === "offer_sent") {
      await db.from("whatsapp_offers").update({ status: "sent", sent_count: p.count, sent_at: now, updated_at: now }).eq("id", p.id);
      return ok({ message: "Marked as sent." });
    }
    // audience: who the offer goes to (name + phone), de-duplicated
    const people = new Map<string, string>();
    const take = (phone: unknown, name: unknown) => {
      const d = String(phone || "").replace(/\D/g, "").replace(/^0+/, "");
      const n = d.length === 10 ? `91${d}` : d;
      if (n.length >= 11 && n.length <= 15 && !people.has(n)) people.set(n, String(name || "").trim());
    };
    if (p.audience === "all" || p.audience === "pos_customers") {
      const { data } = await db.from("pos_sales").select("customer_name,customer_phone").neq("customer_phone", "").order("created_at", { ascending: false }).limit(5000);
      for (const r of data || []) take(r.customer_phone, r.customer_name);
    }
    if (p.audience === "all" || p.audience === "online_customers") {
      const { data } = await db.from("orders").select("address").order("created_at", { ascending: false }).limit(5000);
      for (const r of data || []) take((r.address as Record<string, unknown>)?.phone, (r.address as Record<string, unknown>)?.name);
    }
    if (p.audience === "all" || p.audience === "bulk_leads") {
      const { data } = await db.from("bulk_inquiries").select("name,phone").order("created_at", { ascending: false }).limit(2000);
      for (const r of data || []) take(r.phone, r.name);
    }
    return ok({ people: [...people.entries()].slice(0, 3000).map(([phone, name]) => ({ phone, name })) });
  } catch (e) {
    return failure(e);
  }
}
