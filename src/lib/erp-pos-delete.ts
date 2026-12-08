import "server-only";
import { Fault, service } from "./server";

/**
 * Cancels/voids a completed POS bill as superadmin via `public.pos_delete(p_actor, p_sale, p_reason)`.
 * Never permanently deletes the invoice record or reuses its invoice number.
 */
export async function deletePosBillSafe(
  actorId: string,
  saleId: string,
  reason?: string,
): Promise<void> {
  const db = service();
  const cleanReason = (reason || "").trim() || "Cancelled by admin";
  const { error: delError } = await db.rpc("pos_delete", {
    p_actor: actorId,
    p_sale: saleId,
    p_reason: cleanReason,
  });
  if (!delError) return;

  console.error("[pos_delete]", delError.code, delError.message);

  const isMissingFn =
    delError.code === "PGRST202" ||
    /could not find the function|pos_delete.*does not exist/i.test(delError.message);

  if (isMissingFn) {
    throw new Fault(
      503,
      "SETUP_REQUIRED",
      "POS bill cancellation needs one database update. Run 202612080060_pos_cancel_and_sequence.sql in the Supabase SQL Editor, then try again.",
    );
  }

  throw new Fault(409, "DELETE_FAILED", `The bill could not be cancelled: ${delError.message}`);
}
