import "server-only";

type GlobalCacheState = {
  version: number;
  storeCache: { data: unknown; expiresAt: number; version: number } | null;
  inflightStore: { promise: Promise<unknown>; version: number } | null;
  targetsCache: { data: Record<string, any>; expiresAt: number } | null;
  inflightTargets: Promise<Record<string, any>> | null;
  targetsStorageMissingUntil: number;
  targetsDbDeniedUntil: number;
  categoryMetaCache: { data: Record<string, any>; expiresAt: number } | null;
  inflightCategoryMeta: Promise<Record<string, any>> | null;
  categoryMetaMissingUntil: number;
  categoryLegacyMissingUntil: number;
};

const g = globalThis as unknown as { __magaranthamCache?: GlobalCacheState };

export function getGlobalCacheState(): GlobalCacheState {
  if (!g.__magaranthamCache) {
    g.__magaranthamCache = {
      version: 0,
      storeCache: null,
      inflightStore: null,
      targetsCache: null,
      inflightTargets: null,
      targetsStorageMissingUntil: 0,
      targetsDbDeniedUntil: 0,
      categoryMetaCache: null,
      inflightCategoryMeta: null,
      categoryMetaMissingUntil: 0,
      categoryLegacyMissingUntil: 0,
    };
  }
  return g.__magaranthamCache;
}

export function getStoreCacheVersion(): number {
  return getGlobalCacheState().version;
}

export function invalidateStoreCache(): void {
  const s = getGlobalCacheState();
  s.version += 1;
  s.storeCache = null;
  s.inflightStore = null;
}
