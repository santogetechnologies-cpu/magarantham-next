// src/lib/offers-server.ts
// Magarantham Silks: Server-side offers & target persistence layer

import "server-only";
import fs from "fs";
import path from "path";
import { service } from "./server";
import { getGlobalCacheState, invalidateStoreCache } from "./store-cache";
import {
  EnhancedOffer,
  OfferTargetRecord,
  OfferTargetType,
} from "./offers";

const TARGETS_STORAGE_KEY = "offer-targets.json";
const LOCAL_CACHE_DIR = path.join(process.cwd(), ".cache");
const LOCAL_CACHE_PATH = path.join(LOCAL_CACHE_DIR, "offer-targets.json");

type TargetsMap = Record<string, { target_type: OfferTargetType; priority: number; targets: OfferTargetRecord[] }>;

const CACHE_TTL_MS = 60_000;
const NEGATIVE_COOLDOWN_MS = 5 * 60_000;

function isPermissionError(err: { code?: string; message?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const status = Number(err.status || 0);
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42501" ||
    code === "PGRST301" ||
    status === 401 ||
    status === 403 ||
    msg.includes("permission denied")
  );
}

function isStorageMissingError(err: { status?: number; statusCode?: string | number; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const status = Number(err.status || 0);
  const statusCode = String(err.statusCode || "");
  const msg = String(err.message || "").toLowerCase();
  return status === 400 || status === 404 || statusCode === "404" || msg.includes("not found") || msg.includes("nosuchkey");
}

function readLocalTargetsCache(): Record<string, { target_type: OfferTargetType; priority: number; targets: OfferTargetRecord[] }> {
  try {
    if (fs.existsSync(LOCAL_CACHE_PATH)) {
      const raw = fs.readFileSync(LOCAL_CACHE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {}
  return {};
}

function writeLocalTargetsCache(map: Record<string, { target_type: OfferTargetType; priority: number; targets: OfferTargetRecord[] }>) {
  try {
    if (!fs.existsSync(LOCAL_CACHE_DIR)) {
      fs.mkdirSync(LOCAL_CACHE_DIR, { recursive: true });
    }
    fs.writeFileSync(LOCAL_CACHE_PATH, JSON.stringify(map, null, 2), "utf8");
  } catch {}
}

export function invalidateTargetsCache(): void {
  const cacheState = getGlobalCacheState();
  cacheState.targetsCache = null;
}

export async function getTargetsMap(): Promise<TargetsMap> {
  const cacheState = getGlobalCacheState();
  const now = Date.now();
  if (cacheState.targetsCache && now < cacheState.targetsCache.expiresAt) {
    return cacheState.targetsCache.data as TargetsMap;
  }
  if (cacheState.inflightTargets) {
    return cacheState.inflightTargets as Promise<TargetsMap>;
  }

  const promise = (async (): Promise<TargetsMap> => {
    const db = service();
    const ts = Date.now();

    // 1. Try fetching from Supabase Storage unless recently missing
    if (ts >= cacheState.targetsStorageMissingUntil) {
      try {
        const { data, error } = await db.storage
          .from("store-media")
          .download(TARGETS_STORAGE_KEY);
        if (error) {
          if (isStorageMissingError(error as { status?: number; statusCode?: string | number; message?: string })) {
            cacheState.targetsStorageMissingUntil = ts + NEGATIVE_COOLDOWN_MS;
          }
        } else if (data) {
          const text = await data.text();
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === "object") {
            cacheState.targetsCache = { data: parsed, expiresAt: ts + CACHE_TTL_MS };
            writeLocalTargetsCache(parsed);
            return parsed;
          }
        }
      } catch {}
    }

    // 2. Try fetching from public.offer_targets table unless recently permission-denied
    if (ts >= cacheState.targetsDbDeniedUntil) {
      try {
        const { data: dbTargets, error } = await db
          .from("offer_targets")
          .select("offer_id, target_type, category_id, subcategory_id, product_id");
        if (error) {
          if (isPermissionError(error as { code?: string; message?: string; status?: number })) {
            cacheState.targetsDbDeniedUntil = ts + NEGATIVE_COOLDOWN_MS;
          }
        } else if (dbTargets && Array.isArray(dbTargets)) {
          const builtMap: TargetsMap = {};
          for (const t of dbTargets) {
            const oid = String(t.offer_id);
            if (!builtMap[oid]) {
              builtMap[oid] = { target_type: t.target_type as OfferTargetType, priority: 0, targets: [] };
            }
            builtMap[oid].targets.push(t as OfferTargetRecord);
          }
          cacheState.targetsCache = { data: builtMap, expiresAt: ts + CACHE_TTL_MS };
          writeLocalTargetsCache(builtMap);
          return builtMap;
        }
      } catch {}
    }

    // 3. Fallback to local disk cache
    const local = readLocalTargetsCache();
    cacheState.targetsCache = { data: local, expiresAt: ts + CACHE_TTL_MS };
    return local;
  })().finally(() => {
    if (cacheState.inflightTargets === promise) {
      cacheState.inflightTargets = null;
    }
  });

  cacheState.inflightTargets = promise;
  return promise;
}

export async function saveTargetsMap(map: TargetsMap): Promise<void> {
  const cacheState = getGlobalCacheState();
  cacheState.targetsCache = { data: map, expiresAt: Date.now() + CACHE_TTL_MS };
  cacheState.targetsStorageMissingUntil = 0;
  writeLocalTargetsCache(map);
  invalidateStoreCache();

  const db = service();
  try {
    // store-media bucket allows image/* MIME types, matching category-metadata.json upload format
    await db.storage
      .from("store-media")
      .upload(
        TARGETS_STORAGE_KEY,
        Buffer.from(JSON.stringify(map)),
        { upsert: true, contentType: "image/webp", cacheControl: "300" },
      );
  } catch (err) {
    console.warn("Storage upload for offer-targets:", err);
  }
}

/**
 * Fetch all offers with their targets and metadata merged.
 */
export async function getOffersWithTargets(): Promise<EnhancedOffer[]> {
  const db = service();
  const firstRes = await db
    .from("offers")
    .select("*")
    .order("created_at", { ascending: false });
  // Databases without offers.created_at (before migration 013) must still list offers.
  const offersRes = firstRes.error
    ? await db.from("offers").select("*").order("id")
    : firstRes;

  const rawOffers = (offersRes.data || []) as Record<string, any>[];
  if (rawOffers.length === 0) {
    return [];
  }

  const targetsMap = await getTargetsMap();

  return rawOffers.map((o) => {
    const oid = String(o.id);
    const meta = targetsMap[oid] || {
      target_type: (o.target_type as OfferTargetType) || "all",
      priority: Number(o.priority || 0),
      targets: [],
    };

    return {
      id: oid,
      apply_in_pos: o.apply_in_pos === true,
      title: o.title || "Special Offer",
      code: o.code || null,
      kind: (o.kind as "percent" | "fixed") || "percent",
      value: Number(o.value || 0),
      min_subtotal_paise: Number(o.min_subtotal_paise || 0),
      max_discount_paise: o.max_discount_paise !== null && o.max_discount_paise !== undefined
        ? Number(o.max_discount_paise)
        : null,
      max_uses: o.max_uses !== null && o.max_uses !== undefined ? Number(o.max_uses) : null,
      used_count: Number(o.used_count || 0),
      per_customer_limit: Number(o.per_customer_limit || 1),
      active: Boolean(o.active ?? true),
      starts_at: o.starts_at || null,
      ends_at: o.ends_at || null,
      target_type: meta.target_type || "all",
      priority: meta.priority ?? 0,
      description: o.description || null,
      targets: meta.targets || [],
    };
  });
}

/**
 * Save an offer and its targets.
 */
export async function saveOfferWithTargets(
  input: {
    id?: string | null;
    title: string;
    code?: string | null;
    kind: "percent" | "fixed";
    value: number;
    min_subtotal_paise?: number;
    max_discount_paise?: number | null;
    max_uses?: number | null;
    per_customer_limit?: number;
    active?: boolean;
    starts_at?: string | null;
    ends_at?: string | null;
    target_type?: OfferTargetType;
    priority?: number;
    description?: string | null;
    apply_in_pos?: boolean;
  },
  targets: OfferTargetRecord[] = [],
): Promise<string> {
  const db = service();
  const targetType = input.target_type || "all";
  const priority = input.priority !== undefined ? Number(input.priority) : 0;

  // Clean code: uppercase or null
  const code = input.code && input.code.trim() ? input.code.trim().toUpperCase() : null;

  // Value: percent (1-90) or fixed amount in paise
  let value = Number(input.value) || 0;
  if (input.kind === "percent") {
    value = Math.max(1, Math.min(90, value));
  } else {
    // Fixed offers are always sent in paise (the form converts rupees; the
    // on/off toggle resends the stored value). Never rescale here.
    value = Math.max(1, Math.round(value));
  }

  const baseRecord: Record<string, any> = {
    title: input.title.trim().slice(0, 100),
    code,
    kind: input.kind,
    value,
    min_subtotal_paise: Math.max(0, Number(input.min_subtotal_paise || 0)),
    max_discount_paise:
      input.max_discount_paise !== null && input.max_discount_paise !== undefined
        ? Math.max(0, Number(input.max_discount_paise))
        : null,
    max_uses:
      input.max_uses !== null && input.max_uses !== undefined && Number(input.max_uses) > 0
        ? Number(input.max_uses)
        : null,
    per_customer_limit: Math.max(1, Number(input.per_customer_limit || 1)),
    active: input.active !== undefined ? Boolean(input.active) : true,
    starts_at: input.starts_at || null,
    ends_at: input.ends_at || null,
  };

  let offerId = input.id;

  if (offerId) {
    // Update existing offer
    const { error } = await db.from("offers").update(baseRecord).eq("id", offerId);
    if (error) {
      throw new Error(`Failed to update offer: ${error.message}`);
    }
  } else {
    // Insert new offer
    const { data, error } = await db.from("offers").insert(baseRecord).select("id").single();
    if (error || !data?.id) {
      throw new Error(`Failed to create offer: ${error?.message || "No ID returned"}`);
    }
    offerId = data.id;
  }

  // Checkout (SQL) reads target_type/priority from the offer row and its
  // offer_targets rows, so keep them in the database as well as the JSON map.
  await db
    .from("offers")
    .update({ target_type: targetType, priority, apply_in_pos: Boolean(input.apply_in_pos) })
    .eq("id", offerId);

  // 2. Persist extended targets in metadata map
  const targetsMap = await getTargetsMap();
  const cleanedTargets = targets.map((t) => ({
    offer_id: offerId!,
    target_type: t.target_type,
    category_id: t.category_id || null,
    subcategory_id: t.subcategory_id || null,
    product_id: t.product_id || null,
  }));

  targetsMap[offerId!] = {
    target_type: targetType,
    priority,
    targets: cleanedTargets,
  };

  await saveTargetsMap(targetsMap);

  // 3. Optional: Try saving to offer_targets DB table if present & permitted
  const cacheState = getGlobalCacheState();
  if (Date.now() >= cacheState.targetsDbDeniedUntil) {
    try {
      const delRes = await db.from("offer_targets").delete().eq("offer_id", offerId);
      if (delRes.error && isPermissionError(delRes.error)) {
        cacheState.targetsDbDeniedUntil = Date.now() + NEGATIVE_COOLDOWN_MS;
      } else if (cleanedTargets.length > 0) {
        const insRes = await db.from("offer_targets").insert(cleanedTargets);
        if (insRes.error && isPermissionError(insRes.error)) {
          cacheState.targetsDbDeniedUntil = Date.now() + NEGATIVE_COOLDOWN_MS;
        }
      }
    } catch {}
  }

  invalidateStoreCache();
  return offerId!;
}

/**
 * Delete an offer and its associated targets.
 */
export async function deleteOfferWithTargets(id: string): Promise<void> {
  const db = service();
  const { error } = await db.from("offers").delete().eq("id", id);
  if (error) {
    throw new Error(`Failed to delete offer: ${error.message}`);
  }

  const targetsMap = { ...(await getTargetsMap()) };
  if (targetsMap[id]) {
    delete targetsMap[id];
    await saveTargetsMap(targetsMap);
  }

  const cacheState = getGlobalCacheState();
  if (Date.now() >= cacheState.targetsDbDeniedUntil) {
    try {
      const delRes = await db.from("offer_targets").delete().eq("offer_id", id);
      if (delRes.error && isPermissionError(delRes.error)) {
        cacheState.targetsDbDeniedUntil = Date.now() + NEGATIVE_COOLDOWN_MS;
      }
    } catch {}
  }
  invalidateStoreCache();
}
