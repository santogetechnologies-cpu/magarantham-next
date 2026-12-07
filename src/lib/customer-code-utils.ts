import { createHash, randomBytes } from "node:crypto";

export type WelcomeEmailStatus = "not_sent" | "pending" | "sent" | "failed";

export function fallbackCustomerCode(userId: string): string {
  const hex = createHash("sha256")
    .update(`magarantham-customer:${userId}`)
    .digest("hex")
    .slice(0, 6)
    .toUpperCase();
  return `CUS-${hex}`;
}

export function generateOpaqueInitialPassword(): string {
  // Never stored or emailed; user sets their own password via recovery link.
  return randomBytes(24).toString("base64url") + "A1!";
}

export function sanitizeEmailError(err: string | undefined): string {
  const msg = String(err || "").trim();
  if (!msg) return "";
  // Never leak Bearer keys, service role keys, or token hashes into DB logs or UI.
  return msg
    .replace(/re_[A-Za-z0-9_]+/g, "[redacted]")
    .replace(/sb_secret_[A-Za-z0-9_]+/g, "[redacted]")
    .replace(/token_hash=[^&\s]+/gi, "token_hash=[redacted]")
    .slice(0, 240);
}
