import { staff, service, ok, failure } from "@/lib/server";
import { can } from "@/lib/erp-server";

/** Dashboard "What needs doing" counts, limited to what this staff member may act on. */
export async function GET() {
  try {
    const s = await staff();
    const p = s.profile;
    const db = service();
    const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count || 0;
    const tasks: { key: string; label: string; hint: string; href: string; count: number }[] = [];
    const add = (key: string, label: string, hint: string, href: string, n: number) => tasks.push({ key, label, hint, href, count: n });

    if (can(p, "catalogue")) {
      const { data } = await db.from("store_catalogue").select("online_ready,stock_on_hand,description").eq("archived", false).gt("stock_on_hand", 0).limit(5000);
      const rows = data || [];
      add("setup", "Sarees to set up for the website", "Add colours and photos so they show online", "/admin/online-store", rows.filter((r) => !r.online_ready).length);
      add("describe", "Sarees missing a description", "Customers read this on the saree page", "/admin/online-store?tab=describe", rows.filter((r) => String(r.description || "").trim().length < 15).length);
    }
    if (can(p, "payments")) {
      add("proofs", "Payments to check", "Customers sent a UPI reference; confirm it in your bank", "/admin/orders?payment_status=submitted",
        await count(db.from("orders").select("id", { count: "exact", head: true }).eq("payment_status", "submitted")));
    }
    if (can(p, "orders")) {
      add("pack", "Paid orders to pack", "Mark them Packed", "/admin/orders?status=confirmed",
        await count(db.from("orders").select("id", { count: "exact", head: true }).eq("status", "confirmed")));
      add("dispatch", "Packed orders to dispatch", "Add courier + tracking ID, then Dispatched", "/admin/orders?status=packing",
        await count(db.from("orders").select("id", { count: "exact", head: true }).eq("status", "packing")));
      add("returns", "Return requests", "Check the saree when it arrives", "/admin/orders?status=return_requested",
        await count(db.from("orders").select("id", { count: "exact", head: true }).eq("status", "return_requested")));
    }
    if (can(p, "bulk")) {
      add("bulk", "Bulk inquiries to answer", "Customers asking for large orders", "/admin/bulk",
        await count(db.from("bulk_inquiries").select("id", { count: "exact", head: true }).eq("status", "new")));
    }
    if (can(p, "purchases")) {
      add("receive", "Purchases to receive", "Record what arrived from suppliers", "/admin/purchases",
        await count(db.from("purchases").select("id", { count: "exact", head: true }).in("status", ["ordered", "partial"])));
    }
    if (p.role === "superadmin") {
      add("expenses", "Expenses to approve", "Staff entries wait for your approval", "/admin/expenses",
        await count(db.from("expenses").select("id", { count: "exact", head: true }).eq("status", "pending")));
    }
    if (can(p, "inventory")) {
      const { data } = await db.from("products").select("stock_on_hand,min_stock_level").eq("archived", false).gt("min_stock_level", 0).limit(5000);
      add("low", "Sarees running low", "At or below their low-stock level", "/admin/inventory?tab=low",
        (data || []).filter((r) => Number(r.stock_on_hand) <= Number(r.min_stock_level)).length);
    }
    return ok({ tasks });
  } catch (e) {
    return failure(e);
  }
}
