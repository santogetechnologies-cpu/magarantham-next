import "server-only";
import { Fault, service } from "./server";

export type CategorySaree = { id: string; name: string; sku: string; stock: number; hidden: boolean; has_history: boolean };

/** Every saree inside a category (or subcategory), including hidden ones that still block deleting it. */
export async function categorySarees(categoryId: string): Promise<{ subIds: string[]; sarees: CategorySaree[] }> {
  const db = service();
  const { data: cat } = await db.from("product_categories").select("id,parent_id").eq("id", categoryId).maybeSingle();
  if (!cat) throw new Fault(404, "NOT_FOUND");
  let subIds = [cat.id as string];
  if (!cat.parent_id) {
    const { data: kids } = await db.from("product_categories").select("id").eq("parent_id", cat.id);
    subIds = [cat.id as string, ...(kids || []).map((k) => k.id as string)];
  }
  const { data: rows, error } = await db.from("products").select("id,name,sku,stock_on_hand,archived").in("subcategory_id", subIds).order("name").limit(2000);
  if (error) throw new Fault(503, "LOAD_FAILED");
  const ids = (rows || []).map((r) => r.id as string);
  const used = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const [orders, purchases, sold] = await Promise.all([
      db.from("order_items").select("product_id").in("product_id", part),
      db.from("purchase_items").select("product_id").in("product_id", part),
      db.from("product_units").select("product_id").in("product_id", part).not("sale_id", "is", null),
    ]);
    for (const r of [...(orders.data || []), ...(purchases.data || []), ...(sold.data || [])]) used.add(r.product_id as string);
  }
  return {
    subIds,
    sarees: (rows || []).map((r) => ({ id: r.id, name: r.name, sku: r.sku, stock: Number(r.stock_on_hand || 0), hidden: Boolean(r.archived), has_history: used.has(r.id) })),
  };
}

/**
 * Delete the sarees of a category so the category itself can go.
 * Sarees with no history are removed completely. Sarees that appear on past orders, purchases or bills are
 * hidden everywhere instead (so old records stay correct) and parked in another subcategory.
 */
export async function deleteCategorySarees(categoryId: string): Promise<{ deleted: number; hidden: number }> {
  const db = service();
  const { subIds, sarees } = await categorySarees(categoryId);
  if (!sarees.length) return { deleted: 0, hidden: 0 };
  const { data: others } = await db.from("product_categories").select("id").not("parent_id", "is", null).order("created_at").limit(500);
  const park = (others || []).map((o) => o.id as string).find((id) => !subIds.includes(id));
  let deleted = 0;
  let hidden = 0;
  for (const s of sarees) {
    if (!s.has_history) {
      await Promise.allSettled([
        db.from("product_units").delete().eq("product_id", s.id),
        db.from("inventory_movements").delete().eq("product_id", s.id),
        db.from("product_price_history").delete().eq("product_id", s.id),
        db.from("catalog_discounts").delete().eq("target_id", s.id).eq("scope", "product"),
        db.from("wishlist").delete().eq("product_id", s.id),
      ]);
      const del = await db.from("products").delete().eq("id", s.id);
      if (!del.error) {
        deleted++;
        continue;
      }
    }
    if (!park) throw new Fault(409, "NO_OTHER_CATEGORY", "Some sarees are on past bills and need another subcategory to be kept in. Create one first.");
    const hide = await db.from("products").update({ archived: true, published: false, subcategory_id: park, updated_at: new Date().toISOString() }).eq("id", s.id);
    if (hide.error) throw new Fault(409, "DELETE_FAILED", `"${s.name}" could not be removed.`);
    await Promise.allSettled([db.from("wishlist").delete().eq("product_id", s.id), db.from("catalog_discounts").delete().eq("target_id", s.id).eq("scope", "product")]);
    hidden++;
  }
  return { deleted, hidden };
}
