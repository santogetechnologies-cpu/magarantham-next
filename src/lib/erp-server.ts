import { allRows } from './all-rows';
import 'server-only';
import { Fault, service } from './server';
import { getGlobalCacheState, invalidateStoreCache } from './store-cache';
import { Profile, publicProduct } from './core';

export function can(profile: Profile, cap: string) {
  return (
    profile.role === 'superadmin' ||
    (profile.role === 'manager' && profile.permissions.includes(cap)) ||
    (profile.role === 'billing' && (cap === 'pos' || cap === 'expenses'))
  );
}

const CATEGORY_META_KEY = 'category-metadata.json';
const LEGACY_IMAGES_KEY = 'category-images.json';
const CATEGORY_META_TTL_MS = 60_000;
const CATEGORY_MISSING_COOLDOWN_MS = 5 * 60_000;

export type CategoryMeta = {
  image_path?: string;
  description?: string;
};

export function invalidateCategoryMetaCache(): void {
  const cacheState = getGlobalCacheState();
  cacheState.categoryMetaCache = null;
}

function isMissingStorageErr(err: { status?: number; statusCode?: string | number; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const status = Number(err.status || 0);
  const code = String(err.statusCode || '');
  const msg = String(err.message || '').toLowerCase();
  return status === 400 || status === 404 || code === '404' || msg.includes('not found') || msg.includes('nosuchkey');
}

export async function getCategoryMetaMap(): Promise<Record<string, CategoryMeta>> {
  const cacheState = getGlobalCacheState();
  const now = Date.now();
  if (cacheState.categoryMetaCache && now < cacheState.categoryMetaCache.expiresAt) {
    return cacheState.categoryMetaCache.data as Record<string, CategoryMeta>;
  }
  if (cacheState.inflightCategoryMeta) {
    return cacheState.inflightCategoryMeta as Promise<Record<string, CategoryMeta>>;
  }

  const promise = (async (): Promise<Record<string, CategoryMeta>> => {
    const db = service();
    const ts = Date.now();
    if (ts >= cacheState.categoryMetaMissingUntil) {
      try {
        const { data, error } = await db.storage
          .from('store-media')
          .download(CATEGORY_META_KEY);
        if (error) {
          if (isMissingStorageErr(error as { status?: number; statusCode?: string | number; message?: string })) {
            cacheState.categoryMetaMissingUntil = ts + CATEGORY_MISSING_COOLDOWN_MS;
          }
        } else if (data) {
          const parsed = JSON.parse(await data.text());
          if (parsed && typeof parsed === 'object') {
            cacheState.categoryMetaCache = { data: parsed, expiresAt: ts + CATEGORY_META_TTL_MS };
            return parsed;
          }
        }
      } catch {}
    }

    if (ts >= cacheState.categoryLegacyMissingUntil) {
      try {
        const { data, error } = await db.storage
          .from('store-media')
          .download(LEGACY_IMAGES_KEY);
        if (error) {
          if (isMissingStorageErr(error as { status?: number; statusCode?: string | number; message?: string })) {
            cacheState.categoryLegacyMissingUntil = ts + CATEGORY_MISSING_COOLDOWN_MS;
          }
        } else if (data) {
          const parsed = JSON.parse(await data.text());
          if (parsed && typeof parsed === 'object') {
            const converted: Record<string, CategoryMeta> = {};
            for (const [k, v] of Object.entries(parsed)) {
              if (typeof v === 'string') converted[k] = { image_path: v };
            }
            cacheState.categoryMetaCache = { data: converted, expiresAt: ts + CATEGORY_META_TTL_MS };
            return converted;
          }
        }
      } catch {}
    }

    const empty: Record<string, CategoryMeta> = {};
    cacheState.categoryMetaCache = { data: empty, expiresAt: ts + CATEGORY_META_TTL_MS };
    return empty;
  })().finally(() => {
    if (cacheState.inflightCategoryMeta === promise) {
      cacheState.inflightCategoryMeta = null;
    }
  });

  cacheState.inflightCategoryMeta = promise;
  return promise;
}

export async function getCategoryImageMap(): Promise<Record<string, string>> {
  const meta = await getCategoryMetaMap();
  const res: Record<string, string> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v.image_path) res[k] = v.image_path;
  }
  return res;
}

export async function saveCategoryMeta(
  categoryId: string,
  meta: { image_path?: string; description?: string },
): Promise<void> {
  const db = service();
  const cacheState = getGlobalCacheState();
  try {
    const map = { ...(await getCategoryMetaMap()) };
    map[categoryId] = {
      ...(map[categoryId] || {}),
      ...(meta.image_path !== undefined ? { image_path: meta.image_path.trim() } : {}),
      ...(meta.description !== undefined ? { description: meta.description.trim() } : {}),
    };
    cacheState.categoryMetaCache = { data: map, expiresAt: Date.now() + CATEGORY_META_TTL_MS };
    cacheState.categoryMetaMissingUntil = 0;
    invalidateStoreCache();
    await db.storage
      .from('store-media')
      .upload(
        CATEGORY_META_KEY,
        Buffer.from(JSON.stringify(map)),
        { upsert: true, contentType: 'image/webp', cacheControl: '300' },
      );
  } catch {}
}

export async function saveCategoryImage(
  categoryId: string,
  imagePath: string,
  description?: string,
): Promise<void> {
  const db = service();
  const clean = (imagePath || '').trim();

  // Try native PostgreSQL column first if available
  try {
    await db
      .from('product_categories')
      .update({ image_path: clean })
      .eq('id', categoryId);
  } catch {}

  await saveCategoryMeta(categoryId, { image_path: clean, description });
}

export async function removeCategoryImage(categoryId: string): Promise<void> {
  const db = service();
  const cacheState = getGlobalCacheState();
  try {
    const map = { ...(await getCategoryMetaMap()) };
    if (categoryId in map) {
      delete map[categoryId];
      cacheState.categoryMetaCache = { data: map, expiresAt: Date.now() + CATEGORY_META_TTL_MS };
      cacheState.categoryMetaMissingUntil = 0;
      invalidateStoreCache();
      await db.storage
        .from('store-media')
        .upload(
          CATEGORY_META_KEY,
          Buffer.from(JSON.stringify(map)),
          { upsert: true, contentType: 'image/webp', cacheControl: '300' },
        );
    }
  } catch {}
}

export async function enrichCategories<T extends Record<string, any>>(
  list: T[],
): Promise<T[]> {
  if (!list.length) return list;
  const metaMap = await getCategoryMetaMap();

  let productImagesByCat: Record<string, string> = {};
  const productCountByCat: Record<string, number> = {};
  const pieceCountByCat: Record<string, number> = {};

  try {
    const db = service();
    const { data: prods } = await db
      .from('products')
      .select('id, category, subcategory_id, image_path, stock_on_hand, archived')
      .eq('archived', false);

    if (prods?.length) {
      for (const p of prods) {
        const cKey = String(p.category || '').trim().toLowerCase();
        const subId = p.subcategory_id ? String(p.subcategory_id) : '';
        const stock = Number(p.stock_on_hand || 0);

        if (p.image_path) {
          if (cKey && !productImagesByCat[cKey]) productImagesByCat[cKey] = p.image_path;
          if (subId && !productImagesByCat[subId]) productImagesByCat[subId] = p.image_path;
        }

        if (cKey) {
          productCountByCat[cKey] = (productCountByCat[cKey] || 0) + 1;
          pieceCountByCat[cKey] = (pieceCountByCat[cKey] || 0) + stock;
        }
        if (subId) {
          productCountByCat[subId] = (productCountByCat[subId] || 0) + 1;
          pieceCountByCat[subId] = (pieceCountByCat[subId] || 0) + stock;
        }
      }
    }
  } catch {}

  return list.map((c) => {
    const cid = String(c.id);
    const cNameLower = String(c.name || '').trim().toLowerCase();
    const meta = metaMap[cid] || {};
    const img =
      (c.image_path && typeof c.image_path === 'string' && c.image_path.trim()) ||
      meta.image_path ||
      productImagesByCat[cid] ||
      productImagesByCat[cNameLower] ||
      '';
    const desc =
      (c.description && typeof c.description === 'string' && c.description.trim()) ||
      meta.description ||
      '';

    const subcategoryCount = list.filter((item) => String(item.parent_id) === cid).length;
    const prodCount = productCountByCat[cid] || productCountByCat[cNameLower] || 0;
    const pieceCount = pieceCountByCat[cid] || pieceCountByCat[cNameLower] || 0;

    return {
      ...c,
      image_path: img,
      description: desc,
      subcategory_count: subcategoryCount,
      product_count: prodCount,
      piece_count: pieceCount,
    };
  });
}

export async function rows(
  table: string,
  select = '*',
  filters: Record<string, unknown> = {},
) {
  const { data, error } = await allRows(() => {
    let q = service().from(table).select(select);
    for (const [key, value] of Object.entries(filters))
      q = value === null ? q.is(key, null) : q.eq(key, value);
    return q.order('id');
  });
  if (error)
    throw new Fault(
      503,
      'ERP_LOAD_FAILED',
      error.code === '42501' || !(process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SECRET_KEY)
        ? 'Missing SUPABASE_SERVICE_ROLE_KEY in .env.local. Add your Supabase Secret / service_role key and restart the server.'
        : undefined,
    );
  const result = data as unknown as Record<string, any>[];
  if (table === 'product_categories') {
    return enrichCategories(result);
  }
  return result;
}

export async function posProducts(includeCost = false) {
  const data = await rows('store_catalogue', '*', {
    archived: false,
  });
  return data.map((p) => ({
    // colours + undefined_quantity come from the store_catalogue view (one barcode, colour split).
    ...publicProduct(p),
    barcode: p.barcode,
    stock_on_hand: Number(p.stock_on_hand ?? 0),
    reserved: Number(p.reserved ?? 0),
    min_stock_level: Number(p.min_stock_level ?? 0),
    category_id: p.category_id ? String(p.category_id) : undefined,
    category_name: p.category_name ? String(p.category_name) : undefined,
    subcategory_id: p.subcategory_id ? String(p.subcategory_id) : undefined,
    subcategory_name: p.subcategory_name ? String(p.subcategory_name) : undefined,
    category_visible: p.category_visible !== false,
    published: p.published !== false,
    // Cost price only for people who manage purchases (never billing staff).
    ...(includeCost ? { purchase_price_paise: Number(p.purchase_price_paise || 0) } : {}),
  }));
}

export async function erpReferences(profile: Profile, module?: string) {
  const data: Record<string, unknown> = {};
  const isAll = !module || module === 'all';

  const needProducts = isAll || ['pos', 'purchases', 'labels', 'categories', 'discounts'].includes(module);
  const needCategories = isAll || ['categories', 'discounts', 'purchases'].includes(module);
  const needSuppliers = isAll || ['purchases', 'suppliers'].includes(module);
  const needEmployees = isAll || ['attendance', 'payroll', 'employees', 'expenses'].includes(module);
  const needSalaryPolicies = isAll || ['payroll', 'employees', 'salary-policies'].includes(module);
  const needProfiles = isAll || ['employees', 'staff-logins'].includes(module);
  const needExpenseCategories = isAll || ['expenses', 'expense-categories'].includes(module);

  const tasks: Promise<void>[] = [];

  if (needProducts && (['catalogue', 'inventory', 'pos', 'purchases'].some((c) => can(profile, c)) || profile.role === 'superadmin')) {
    tasks.push(posProducts(can(profile, 'purchases')).then((r) => { data.products = r; }));
  }
  if (needCategories && (['catalogue', 'inventory', 'pos', 'purchases'].some((c) => can(profile, c)) || profile.role === 'superadmin')) {
    tasks.push(rows('product_categories').then((r) => { data.categories = r; }));
  }
  if (needSuppliers && can(profile, 'purchases')) {
    tasks.push(rows('suppliers').then((r) => { data.suppliers = r; }));
  }
  if (needEmployees && (can(profile, 'attendance') || profile.role === 'superadmin')) {
    tasks.push(
      rows(
        'employees',
        profile.role === 'superadmin'
          ? '*'
          : 'id,code,name,employment,active,joined_on,ended_on,daily_minutes',
      ).then((r) => { data.employees = r; }),
    );
  }
  if (needSalaryPolicies && profile.role === 'superadmin') {
    tasks.push(rows('salary_policies').then((r) => { data.salary_policies = r; }));
  }
  if (needProfiles && profile.role === 'superadmin') {
    tasks.push(rows('profiles', 'id,email,role,display_name').then((r) => { data.profiles = r; }));
  }
  if (needExpenseCategories && can(profile, 'expenses')) {
    tasks.push(rows('expense_categories').then((r) => { data.expense_categories = r; }));
  }

  await Promise.all(tasks);
  return data;
}
