import { z } from "zod";
import { staff, service, origin, json, rate, ok, failure, Fault } from "@/lib/server";
import { uuid } from "@/lib/schemas";

/** Delivery charge rules. Needs the "shipping" permission. */
const HINT = "Run migration 202612040034_delivery_rates.sql in Supabase to use delivery charges.";
const paise = z.number().int().min(0).max(100000000);

const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: uuid.optional(),
    states: z.array(z.string().trim().max(80)).min(1).max(40),
    pin_prefix: z.string().trim().regex(/^[0-9]{0,6}$/),
    min_qty: z.number().int().min(1).max(100000),
    max_qty: z.number().int().min(1).max(100000).nullable(),
    base_paise: paise,
    per_saree_paise: paise,
    free_above_paise: z.number().int().min(0).max(2000000000),
    courier: z.string().trim().max(80),
    active: z.boolean(),
  }).strict(),
  z.object({ action: z.literal("delete"), id: uuid }).strict(),
]);

export async function GET() {
  try {
    await staff("shipping");
    const db = service();
    const [rates, settings] = await Promise.all([
      db.from("delivery_rates").select("*").order("state").order("pin_prefix").order("min_qty").limit(1000),
      db.from("store_settings").select("shipping_paise,free_shipping_above_paise").eq("id", true).single(),
    ]);
    if (rates.error) throw new Fault(503, "LOAD_FAILED", HINT);
    return ok({ rows: rates.data, fallback: settings.data });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    origin(req);
    const s = await staff("shipping");
    await rate(req, "admin-write", s.user.id, 120);
    const p = body.parse(await json(req));
    const db = service();
    const log = (details: unknown) => db.from("audit_log").insert({ actor_id: s.user.id, action: `delivery_rate.${p.action}`, entity: "delivery_rates", entity_id: "id" in p && p.id ? p.id : null, details });

    if (p.action === "delete") {
      const { error } = await db.from("delivery_rates").delete().eq("id", p.id);
      if (error) throw new Fault(409, "CHANGE_FAILED", HINT);
      await log({});
      return ok({ message: "Delivery rule deleted." });
    }
    if (p.max_qty !== null && p.max_qty < p.min_qty) throw new Fault(400, "INVALID_RANGE", "“Up to sarees” must not be smaller than “From sarees”.");
    const { action: _a, id, states, ...rule } = p;
    const stamp = { updated_by: s.user.id, updated_at: new Date().toISOString() };
    const { data: existing } = await db.from("delivery_rates").select("id,state,pin_prefix,min_qty").limit(1000);
    for (const state of [...new Set(states)]) {
      // Editing keeps its own row; otherwise a rule with the same state, PIN and "from" is replaced.
      const same = (existing || []).find((r) => r.state.toLowerCase() === state.toLowerCase() && r.pin_prefix === rule.pin_prefix && r.min_qty === rule.min_qty);
      const target = id && states.length === 1 ? id : same?.id;
      const row = { ...rule, state, ...stamp };
      const res = target ? await db.from("delivery_rates").update(row).eq("id", target) : await db.from("delivery_rates").insert(row);
      if (res.error) {
        throw new Fault(409, "CHANGE_FAILED", res.error.code === "23505" ? "A rule for this state, PIN and saree count already exists. Edit that one instead." : HINT);
      }
    }
    await log({ states, ...rule });
    return ok({ message: states.length > 1 ? `Saved for ${states.length} states.` : "Delivery rule saved." });
  } catch (e) {
    return failure(e);
  }
}
