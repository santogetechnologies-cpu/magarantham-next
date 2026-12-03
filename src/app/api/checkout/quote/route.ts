import { z } from "zod";
import { origin, json, identity, rate, rpc, ok, failure, Fault } from "@/lib/server";
import { uuid } from "@/lib/schemas";

/** Delivery charge and total for the bag, before the order is placed. Signed-in customers only (as checkout is). */
export async function POST(req: Request) {
  try {
    origin(req);
    const session = await identity();
    await rate(req, "quote", session.user.id, 120);
    const p = z
      .object({
        cart: z.array(z.object({ product_id: uuid, colour_id: uuid.optional(), quantity: z.number().int().min(1).max(20) }).strict()).min(1).max(20),
        state: z.string().trim().max(80),
        pin: z.string().trim().regex(/^[0-9]{0,6}$/),
        coupon: z.string().trim().max(40).default(""),
      })
      .strict()
      .parse(await json(req));
    try {
      return ok(await rpc("checkout_quote", { p_customer: session.user.id, p_cart: p.cart, p_state: p.state, p_pin: p.pin, p_coupon: p.coupon || null }));
    } catch (e) {
      if (e instanceof Fault && e.code === "CHANGE_FAILED") throw new Fault(409, "QUOTE_UNAVAILABLE", "The delivery charge will be shown on the next screen.");
      throw e;
    }
  } catch (e) {
    return failure(e);
  }
}
