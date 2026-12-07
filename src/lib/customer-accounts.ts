import "server-only";
import { siteBaseUrl } from "./env";
import { sendCustomerWelcomeEmail, type EmailSendResult } from "./email";
import {
  fallbackCustomerCode,
  generateOpaqueInitialPassword,
  sanitizeEmailError,
  type WelcomeEmailStatus,
} from "./customer-code-utils";
import { service } from "./server";

export {
  fallbackCustomerCode,
  generateOpaqueInitialPassword,
  sanitizeEmailError,
  type WelcomeEmailStatus,
};

/**
 * Ensures a customer profile has a unique persistent Customer ID (`CUS-...`).
 * Uses `public.next_customer_code()` when the migration is applied, or a
 * deterministic unique fallback persisted in auth user_metadata otherwise.
 */
export async function ensureCustomerCode(userId: string, existingCode?: string | null): Promise<string> {
  if (existingCode && existingCode.trim()) return existingCode.trim();
  const db = service();

  // 1. Check if already stored on profile
  try {
    const { data: prof } = await db
      .from("profiles")
      .select("customer_code")
      .eq("id", userId)
      .maybeSingle();
    if (prof?.customer_code) return String(prof.customer_code);
  } catch {}

  // 2. Check if already stored on auth user_metadata
  let metaCode = "";
  let existingUserMeta: Record<string, unknown> = {};
  try {
    const { data: uRes } = await db.auth.admin.getUserById(userId);
    existingUserMeta = (uRes?.user?.user_metadata || {}) as Record<string, unknown>;
    if (typeof existingUserMeta.customer_code === "string" && existingUserMeta.customer_code.trim()) {
      metaCode = existingUserMeta.customer_code.trim();
    }
  } catch {}

  let code = metaCode;
  if (!code) {
    try {
      const { data: rpcCode, error: rpcErr } = await db.rpc("next_customer_code");
      if (!rpcErr && typeof rpcCode === "string" && rpcCode.trim()) {
        code = rpcCode.trim();
      }
    } catch {}
  }
  if (!code) {
    code = fallbackCustomerCode(userId);
  }

  // Persist to profiles (if column exists) and user_metadata
  try {
    await db.from("profiles").update({ customer_code: code }).eq("id", userId);
  } catch {}
  if (metaCode !== code) {
    try {
      await db.auth.admin.updateUserById(userId, {
        user_metadata: { ...existingUserMeta, customer_code: code },
      });
    } catch {}
  }
  return code;
}

/**
 * Generates a single-use, time-limited Supabase Auth recovery URL routed through `/auth/callback`.
 * Never returns or logs raw secrets; only used server-side in outbound emails.
 */
export async function generateRecoveryCallbackUrl(
  email: string,
  fallbackOrigin?: string,
): Promise<string | null> {
  const baseUrl = siteBaseUrl(fallbackOrigin);
  const redirectTo = `${baseUrl}/auth/callback?next=/reset-password`;
  const { data, error } = await service().auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo },
  });
  if (error || !data) return null;
  const hashedToken = data.properties?.hashed_token;
  if (hashedToken) {
    return `${baseUrl}/auth/callback?token_hash=${encodeURIComponent(hashedToken)}&type=recovery&next=${encodeURIComponent("/reset-password")}`;
  }
  return data.properties?.action_link || null;
}

export async function recordWelcomeEmailAttempt(opts: {
  userId: string;
  email: string;
  customerCode: string;
  result: EmailSendResult;
  idempotencyKey?: string;
  actorId?: string;
}) {
  const db = service();
  const status: WelcomeEmailStatus = opts.result.ok ? "sent" : "failed";
  const sentAt = opts.result.ok ? new Date().toISOString() : null;
  const cleanErr = opts.result.ok ? "" : sanitizeEmailError(opts.result.error);

  try {
    await db
      .from("profiles")
      .update({
        welcome_email_status: status,
        ...(sentAt ? { welcome_email_sent_at: sentAt } : {}),
        welcome_email_error: cleanErr,
      })
      .eq("id", opts.userId);
  } catch {}

  try {
    await db.from("email_delivery_logs").insert({
      user_id: opts.userId,
      email: opts.email,
      email_type: "welcome",
      status,
      provider_id: opts.result.providerId || "",
      error_message: cleanErr,
      idempotency_key: opts.idempotencyKey || null,
    });
  } catch {}

  try {
    await db.from("audit_log").insert({
      actor_id: opts.actorId || opts.userId,
      action: opts.result.ok ? "customer.welcome_email_sent" : "customer.welcome_email_failed",
      entity: "profiles",
      entity_id: opts.userId,
      details: {
        email: opts.email,
        customer_code: opts.customerCode,
        status,
        sent_at: sentAt,
        error: cleanErr,
        idempotency_key: opts.idempotencyKey || null,
      },
    });
  } catch {}
}

export async function wasIdempotencyKeyProcessed(idempotencyKey: string): Promise<boolean> {
  if (!idempotencyKey) return false;
  const db = service();
  try {
    const { data: logRow } = await db
      .from("email_delivery_logs")
      .select("id")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (logRow?.id) return true;
  } catch {}

  try {
    const { data: auditRows } = await db
      .from("audit_log")
      .select("id")
      .in("action", ["customer.welcome_email_sent", "customer.created"])
      .contains("details", { idempotency_key: idempotencyKey })
      .limit(1);
    if (auditRows && auditRows.length > 0) return true;
  } catch {}

  return false;
}

export async function sendAndTrackCustomerWelcomeEmail(opts: {
  userId: string;
  email: string;
  customerName: string;
  customerCode: string;
  includePasswordSetup?: boolean;
  fallbackOrigin?: string;
  idempotencyKey?: string;
  actorId?: string;
}): Promise<EmailSendResult> {
  if (opts.idempotencyKey && (await wasIdempotencyKeyProcessed(opts.idempotencyKey))) {
    return { ok: true, providerId: "deduped" };
  }

  let setupUrl: string | undefined;
  if (opts.includePasswordSetup !== false) {
    try {
      const link = await generateRecoveryCallbackUrl(opts.email, opts.fallbackOrigin);
      if (link) setupUrl = link;
    } catch {}
  }

  const result = await sendCustomerWelcomeEmail({
    to: opts.email,
    customerName: opts.customerName,
    customerId: opts.customerCode,
    passwordSetupUrl: setupUrl,
    fallbackOrigin: opts.fallbackOrigin,
    idempotencyKey: opts.idempotencyKey,
  });

  await recordWelcomeEmailAttempt({
    userId: opts.userId,
    email: opts.email,
    customerCode: opts.customerCode,
    result,
    idempotencyKey: opts.idempotencyKey,
    actorId: opts.actorId,
  });

  return result;
}
