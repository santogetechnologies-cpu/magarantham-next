import "server-only";
import { emailFromAddress, resendApiKey, siteBaseUrl } from "./env";
import {
  buildCustomerWelcomeEmail,
  buildPasswordChangedEmail,
  buildPasswordResetEmail,
  type EmailSendResult,
  type StoreEmailSupport,
} from "./email-templates";
import { service } from "./server";

export type { EmailSendResult, StoreEmailSupport };

export async function getStoreEmailSupport(fallbackOrigin?: string): Promise<StoreEmailSupport> {
  const baseUrl = siteBaseUrl(fallbackOrigin);
  try {
    const { data } = await service()
      .from("store_settings")
      .select("brand_name,support_email,support_phone,whatsapp_phone")
      .eq("id", true)
      .maybeSingle();

    const phone = String(data?.support_phone || data?.whatsapp_phone || "").trim();
    const supportEmail = String(data?.support_email || "").trim() || "support@magarantham.com";
    return {
      brandName: "Magarantham Silks",
      supportEmail,
      supportPhone: phone,
      siteUrl: baseUrl,
    };
  } catch {
    return {
      brandName: "Magarantham Silks",
      supportEmail: "support@magarantham.com",
      supportPhone: "",
      siteUrl: baseUrl,
    };
  }
}

export async function sendTransactionalEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}): Promise<EmailSendResult> {
  const apiKey = resendApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: "Email service is not configured (RESEND_API_KEY is missing).",
    };
  }

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
    if (opts.idempotencyKey) {
      headers["Idempotency-Key"] = opts.idempotencyKey;
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: emailFromAddress(),
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      }),
      signal: AbortSignal.timeout(12000),
    });

    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    if (!res.ok) {
      const msg =
        typeof data?.message === "string"
          ? data.message
          : `Email provider returned HTTP ${res.status}`;
      return { ok: false, error: msg };
    }

    return {
      ok: true,
      providerId: typeof data?.id === "string" ? data.id : "",
    };
  } catch (err) {
    return {
      ok: false,
      error: (err as Error)?.message || "Could not reach email service.",
    };
  }
}

export async function sendCustomerWelcomeEmail(opts: {
  to: string;
  customerName: string;
  customerId: string;
  passwordSetupUrl?: string;
  fallbackOrigin?: string;
  idempotencyKey?: string;
}): Promise<EmailSendResult> {
  const support = await getStoreEmailSupport(opts.fallbackOrigin);
  const msg = buildCustomerWelcomeEmail({
    to: opts.to,
    customerName: opts.customerName,
    customerId: opts.customerId,
    passwordSetupUrl: opts.passwordSetupUrl,
    support,
  });

  return sendTransactionalEmail({
    to: opts.to,
    ...msg,
    idempotencyKey: opts.idempotencyKey,
  });
}

export async function sendPasswordResetEmail(opts: {
  to: string;
  customerName?: string;
  resetUrl: string;
  fallbackOrigin?: string;
  idempotencyKey?: string;
}): Promise<EmailSendResult> {
  const support = await getStoreEmailSupport(opts.fallbackOrigin);
  const msg = buildPasswordResetEmail({
    to: opts.to,
    customerName: opts.customerName,
    resetUrl: opts.resetUrl,
    support,
  });

  return sendTransactionalEmail({
    to: opts.to,
    ...msg,
    idempotencyKey: opts.idempotencyKey,
  });
}

export async function sendPasswordChangedEmail(opts: {
  to: string;
  customerName?: string;
  fallbackOrigin?: string;
  idempotencyKey?: string;
}): Promise<EmailSendResult> {
  const support = await getStoreEmailSupport(opts.fallbackOrigin);
  const msg = buildPasswordChangedEmail({
    to: opts.to,
    customerName: opts.customerName,
    support,
  });

  return sendTransactionalEmail({
    to: opts.to,
    ...msg,
    idempotencyKey: opts.idempotencyKey,
  });
}
