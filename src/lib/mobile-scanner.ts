import "server-only";
import { createHmac, randomInt } from "node:crypto";
import { publicProduct } from "./core";
import { supabasePublicKey, supabaseServiceKey, supabaseUrl } from "./env";
import { safeEqual } from "./security";
import { Fault, service } from "./server";

export type ScannerTokenPayload = {
  sid: string;
  uid: string;
  staffName: string;
  code: string;
  exp: number;
};

// In-memory cache for fast local checks + resilience if audit_log insert is slow
const memorySessions = new Map<
  string,
  {
    sid: string;
    uid: string;
    staffName: string;
    code: string;
    token: string;
    exp: number;
    revoked: boolean;
    connected: boolean;
    deviceLabel: string;
    events: Array<{
      eventId: string;
      barcode: string;
      product: Record<string, unknown>;
      unit: Record<string, unknown> | null;
      scannedAt: string;
      deviceLabel: string;
    }>;
  }
>();

function signingSecret(): string {
  return (
    process.env.SCANNER_SIGNING_SECRET ||
    process.env.CRON_SECRET ||
    supabaseServiceKey() ||
    "magarantham-mobile-scanner-secret"
  );
}

export function generateShortCode(): string {
  return String(randomInt(100000, 999999));
}

export function signScannerToken(payload: ScannerTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", signingSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyScannerToken(token: string): ScannerTokenPayload {
  const parts = String(token || "").split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Fault(401, "INVALID_PAIRING_TOKEN", "Invalid mobile scanner pairing token.");
  }
  const [encoded, sig] = parts;
  const expected = createHmac("sha256", signingSecret()).update(encoded).digest("base64url");
  if (!safeEqual(sig, expected)) {
    throw new Fault(401, "INVALID_PAIRING_TOKEN", "Pairing token signature is invalid.");
  }
  let payload: ScannerTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ScannerTokenPayload;
  } catch {
    throw new Fault(401, "INVALID_PAIRING_TOKEN", "Malformed pairing token.");
  }
  if (!payload?.sid || !payload?.uid || !payload?.exp || Date.now() > payload.exp) {
    throw new Fault(401, "PAIRING_EXPIRED", "This pairing session has expired. Generate a new QR code on the laptop POS.");
  }
  return payload;
}

export function getMemorySession(sid: string) {
  return memorySessions.get(sid);
}

export function setMemorySession(
  sid: string,
  entry: NonNullable<ReturnType<typeof getMemorySession>>,
) {
  // Prune expired sessions to keep memory bounded
  if (memorySessions.size > 200) {
    const now = Date.now();
    for (const [k, v] of memorySessions.entries()) {
      if (v.exp < now) memorySessions.delete(k);
    }
  }
  memorySessions.set(sid, entry);
}

export function findMemorySessionByCode(shortCode: string) {
  const now = Date.now();
  for (const s of memorySessions.values()) {
    if (s.code === shortCode && !s.revoked && s.exp > now) return s;
  }
  return undefined;
}

export async function isSessionRevoked(sid: string): Promise<boolean> {
  const mem = memorySessions.get(sid);
  if (mem?.revoked) return true;
  try {
    const db = service();
    const { data } = await db
      .from("audit_log")
      .select("id")
      .eq("entity", "mobile_scanner")
      .eq("entity_id", sid)
      .eq("action", "mobile_scanner.revoked")
      .limit(1)
      .maybeSingle();
    if (data) {
      if (mem) mem.revoked = true;
      return true;
    }
  } catch {}
  return false;
}

export async function lookupBarcodeForPos(rawCode: string): Promise<{
  product: Record<string, unknown>;
  unit: Record<string, unknown> | null;
}> {
  const code = rawCode.replace(/[\x00-\x1f\x7f]/g, "").trim();
  if (!code) {
    throw new Fault(400, "EMPTY_BARCODE", "Barcode cannot be empty.");
  }

  const db = service();
  const likeCode = code.replace(/[\\%_]/g, (m) => "\\" + m);
  let productId: string | undefined;
  let unit: Record<string, unknown> | null = null;

  // 1. Check ERP serialized units in product_units (MSU...)
  if (/^MSU[0-9]+$/i.test(code)) {
    const r = await db
      .from("product_units")
      .select("id,product_id,state,barcode")
      .eq("barcode", code)
      .maybeSingle();
    if (r.data) {
      if (r.data.state !== "in_stock") {
        throw new Fault(409, "UNIT_UNAVAILABLE", "This serialized unit is already sold or unavailable.");
      }
      productId = r.data.product_id;
      unit = { ...r.data, id: String(r.data.id) };
    }
  }

  // 2. Check Products table by barcode (case-insensitive)
  if (!productId) {
    const r = await db
      .from("products")
      .select("id")
      .ilike("barcode", likeCode)
      .limit(1)
      .maybeSingle();
    if (r.data?.id) productId = r.data.id;
  }

  // 3. Check Products table by SKU (case-insensitive)
  if (!productId) {
    const r = await db
      .from("products")
      .select("id")
      .ilike("sku", likeCode)
      .limit(1)
      .maybeSingle();
    if (r.data?.id) productId = r.data.id;
  }

  if (!productId) {
    throw new Fault(404, "BARCODE_NOT_FOUND", `Barcode or SKU "${code}" was not found in catalogue.`);
  }

  // 4. Load full product data
  let r = await db.from("store_catalogue").select("*").eq("id", productId).maybeSingle();
  if (!r.data) {
    r = await db.from("products").select("*").eq("id", productId).maybeSingle();
  }
  if (r.error || !r.data || r.data.archived) {
    throw new Fault(404, "PRODUCT_UNAVAILABLE", "This saree is archived or unavailable for sale.");
  }

  const prodData = publicProduct(r.data);
  return {
    product: {
      ...prodData,
      barcode: r.data.barcode || code,
      stock_on_hand: Number(r.data.stock_on_hand || 0),
      reserved: Number(r.data.reserved || 0),
      category_visible: r.data.category_visible !== false,
    },
    unit,
  };
}

export async function broadcastScannerEvent(
  sid: string,
  event: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const url = supabaseUrl();
  const key = supabaseServiceKey() || supabasePublicKey();
  if (!url || !key) return;
  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: `pos-scanner:${sid}`,
            event,
            payload,
          },
        ],
      }),
    });
  } catch {
    // Non-fatal: fallback polling on laptop POS still delivers the event
  }
}
