import { z } from "zod";
import { revalidatePath } from "next/cache";
import { staff, service, origin, json, rate, rpc, ok, failure, Fault } from "@/lib/server";
import { uuid } from "@/lib/schemas";
import { parseColours } from "@/lib/core";
import { invalidateStoreCache } from "@/lib/store-cache";

/**
 * Online Store Setup: every saree with its POS / website readiness.
 * A saree is always ready for POS (one barcode, one price, pieces in stock). It reaches the
 * website only when at least one colour is defined with its own photo AND "show on website" is on.
 */
type SetupStatus = "needs" | "partial" | "live" | "hidden" | "sold_out";

function statusOf(p: { published: boolean; stock: number; free_online: number; ready: boolean; undefined_qty: number; missing_photos: number }): SetupStatus {
  if (p.stock <= 0) return "sold_out";
  if (!p.ready) return "needs";
  if (!p.published) return "hidden";
  if (p.undefined_qty > 0 || p.missing_photos > 0) return "partial";
  return "live";
}

export async function GET(req: Request) {
  try {
    await staff("catalogue");
    const db = service();
    const one = new URL(req.url).searchParams.get("id");
    if (one) {
      // Full saree record for the Edit Saree form.
      const { data, error } = await db.from("products").select("*").eq("id", uuid.parse(one)).maybeSingle();
      if (error || !data) throw new Fault(404, "PRODUCT_NOT_FOUND");
      return ok({ product: data });
    }
    const rows: Record<string, any>[] = [];
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await db
        .from("store_catalogue")
        .select("id,name,sku,barcode,description,image_path,price_paise,effective_price_paise,stock_on_hand,reserved,published,category_name,subcategory_name,category_visible,colours,undefined_quantity,online_available,online_ready,created_at")
        .eq("archived", false)
        .order("created_at", { ascending: true })
        .order("id")
        .range(from, from + 999);
      if (error) throw new Fault(503, "LOAD_FAILED", "Apply the colour stock migration (202611270023) in Supabase first.");
      rows.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const sarees = rows.map((r) => {
      const colours = parseColours(r.colours);
      const stock = Number(r.stock_on_hand || 0);
      const base = {
        id: String(r.id),
        name: String(r.name),
        sku: String(r.sku),
        barcode: String(r.barcode || r.sku),
        description: String(r.description || ""),
        image_path: String(r.image_path || "") || colours.find((c) => c.image_path)?.image_path || "",
        price_paise: Number(r.effective_price_paise ?? r.price_paise ?? 0),
        stock,
        reserved: Number(r.reserved || 0),
        published: r.published !== false,
        category: String(r.category_name || ""),
        subcategory: String(r.subcategory_name || ""),
        category_visible: r.category_visible !== false,
        colours,
        undefined_qty: Number(r.undefined_quantity ?? stock),
        free_online: Number(r.online_available || 0),
        ready: Boolean(r.online_ready),
        missing_photos: colours.filter((c) => !c.image_path).length,
      };
      return {
        ...base,
        status: statusOf(base),
        pos_ready: stock > 0 && base.price_paise > 0 && base.category_visible,
        needs_description: base.description.trim().length < 15,
      };
    });
    return ok({ sarees });
  } catch (e) {
    return failure(e);
  }
}

/** Quick edits from the setup screen: only the fields sent are changed. */
export async function POST(req: Request) {
  try {
    origin(req);
    const s = await staff("catalogue");
    await rate(req, "admin-write", s.user.id, 200);
    const p = z
      .object({
        product_id: uuid,
        published: z.boolean().optional(),
        description: z.string().trim().min(15, "Write at least a short sentence (15+ letters).").max(2000).optional(),
      })
      .strict()
      .refine((v) => v.published !== undefined || v.description !== undefined, "Nothing to change")
      .parse(await json(req));
    const data: Record<string, unknown> = {};
    if (p.published !== undefined) data.published = p.published;
    if (p.description !== undefined) data.description = p.description;
    await rpc("admin_save", { p_actor: s.user.id, p_entity: "products", p_id: p.product_id, p_data: data });
    invalidateStoreCache();
    try {
      revalidatePath("/", "layout");
      revalidatePath("/shop");
      revalidatePath("/products/[slug]", "page");
    } catch {}
    return ok({ message: p.published === undefined ? "Description saved." : p.published ? "Saree will show on the website (once a colour has a photo)." : "Saree hidden from the website. POS billing is not affected." });
  } catch (e) {
    return failure(e);
  }
}
