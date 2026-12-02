import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * WhatsApp Cloud API (Meta) helpers. Secrets come from hosting environment variables:
 *   WHATSAPP_ACCESS_TOKEN   permanent system-user token
 *   WHATSAPP_WEBHOOK_VERIFY_TOKEN   any secret string you also type into Meta's webhook setup
 *   WHATSAPP_APP_SECRET     Meta app secret, used to verify webhook signatures
 */
export type WaRule = { keyword: string; reply: string; enabled: boolean };
export type WaSettings = {
  provider: "manual" | "meta_cloud";
  phone_number_id: string;
  business_account_id: string;
  display_phone: string;
  auto_reply: boolean;
  greeting: string;
  away_enabled: boolean;
  away_message: string;
  hours_from: string;
  hours_to: string;
  rules: WaRule[];
  triggers: Record<string, boolean>;
};

export const waEnv = () => ({
  token: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
  verify: Boolean(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN),
  secret: Boolean(process.env.WHATSAPP_APP_SECRET),
});

export function verifySignature(raw: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const given = Buffer.from(header.slice(7), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Is the shop open right now (India time) per the saved hours? */
export function isOpenNow(s: Pick<WaSettings, "hours_from" | "hours_to">, now = new Date()): boolean {
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  return t >= s.hours_from && t <= s.hours_to;
}

/** Decide the reply to an incoming message. Returns null when no automatic reply should go out. */
export function pickReply(s: WaSettings, text: string, firstContact: boolean, now = new Date()): { body: string; kind: string } | null {
  if (!s.auto_reply) return null;
  const t = text.trim().toLowerCase();
  for (const r of s.rules) {
    if (!r.enabled || !r.keyword.trim()) continue;
    const words = r.keyword.toLowerCase().split(",").map((w) => w.trim()).filter(Boolean);
    if (words.some((w) => t === w || t.includes(w))) return { body: r.reply, kind: "keyword" };
  }
  if (s.away_enabled && !isOpenNow(s, now)) return { body: s.away_message, kind: "away" };
  if (firstContact && s.greeting.trim()) return { body: s.greeting, kind: "greeting" };
  return null;
}

/** Send a plain text message through the Cloud API. Only works inside the 24-hour customer-service window. */
export async function sendWhatsAppText(phoneNumberId: string, to: string, body: string): Promise<{ ok: boolean; error: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token || !phoneNumberId) return { ok: false, error: "WhatsApp API is not connected." };
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: body.slice(0, 4000), preview_url: false } }),
    });
    if (!res.ok) return { ok: false, error: `Meta replied ${res.status}` };
    return { ok: true, error: "" };
  } catch {
    return { ok: false, error: "Could not reach Meta." };
  }
}
