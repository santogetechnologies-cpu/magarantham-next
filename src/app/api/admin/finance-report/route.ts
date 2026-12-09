import { allRows } from "@/lib/all-rows";
import { z } from "zod";
import { staff, service, ok, failure, Fault } from "@/lib/server";
import { can } from "@/lib/erp-server";

/** Detailed finance report for a date range (India time). Needs the "reports" permission. */
type Row = Record<string, any>;
const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
const hour = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(new Date(iso))) % 24;
const shift = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const span = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) || 0) + v);
const top = (m: Map<string, number>, n = 12) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

export async function GET(req: Request) {
  try {
    const s = await staff("reports");
    const p = s.profile;
    const q = new URL(req.url).searchParams;
    const from = z.iso.date().parse(q.get("from"));
    const to = z.iso.date().parse(q.get("to"));
    if (to < from || span(from, to) > 366) throw new Fault(400, "REPORT_DATE_RANGE", "Pick up to 366 days.");
    const db = service();
    const n = span(from, to);
    const pFrom = shift(from, -n);
    const pTo = shift(from, -1);
    const lo = `${shift(pFrom, -1)}T00:00:00Z`;
    const hi = `${shift(to, 1)}T23:59:59Z`;

    const [salesQ, ordersQ, productsQ, profilesQ, refundsQ] = await Promise.all([
      allRows(() => db.from("pos_sales").select("id,invoice_no,cashier_id,status,items,tenders,subtotal_paise,discount_paise,tax_paise,total_paise,created_at,returned_at,customer_name,customer_phone").gte("created_at", lo).lte("created_at", hi).order("id")),
      allRows(() => db.from("orders").select("id,number,channel,status,payment_status,subtotal_paise,discount_paise,shipping_paise,tax_paise,total_paise,created_at,customer_id").gte("created_at", lo).lte("created_at", hi).order("id")),
      allRows(() => db.from("products").select("id,name,sku,category,stock_on_hand,reserved,price_paise,purchase_price_paise,archived").order("id")),
      db.from("profiles").select("id,display_name,email"),
      allRows(() => db.from("pos_refunds").select("id,refund_no,invoice_no,customer_name,customer_phone,refund_type,refund_reason,refund_method,status,total_refund_paise,created_at").gte("created_at", lo).lte("created_at", hi).order("created_at", { ascending: false })).catch(() => ({ data: [] as Row[] })),
    ]);
    const products = new Map<string, Row>((productsQ.data || []).map((r: Row) => [r.id, r]));
    const people = new Map<string, string>((profilesQ.data || []).map((r: Row) => [r.id, r.display_name || String(r.email || "").split("@")[0] || "Staff"]));
    const inRange = (iso: string) => { const d = day(iso); return d >= from && d <= to; };

    // ---- POS (exclude cancelled bills)
    const pos = (salesQ.data || []).filter((r: Row) => r.status !== "cancelled" && inRange(r.created_at));
    const posReturned = (salesQ.data || []).filter((r: Row) => r.status === "returned" && r.returned_at && inRange(r.returned_at));
    const daily = new Map<string, { pos: number; online: number; bills: number; orders: number }>();
    for (let d = from; d <= to; d = shift(d, 1)) daily.set(d, { pos: 0, online: 0, bills: 0, orders: 0 });
    const byProduct = new Map<string, { name: string; qty: number; revenue: number; cost: number }>();
    const byCategory = new Map<string, number>();
    const tenders = new Map<string, number>();
    const cashiers = new Map<string, { bills: number; total: number; discount: number }>();
    const hours: number[] = new Array(24).fill(0);
    const weekdays: number[] = new Array(7).fill(0);
    let posTotal = 0, posDiscount = 0, posTax = 0, cogs = 0, units = 0;
    const customers = new Map<string, number>();
    const customerDetailsMap = new Map<string, { name: string; phone: string; bills: number; total: number }>();
    for (const r of pos) {
      const kept = r.status !== "returned";
      const d = daily.get(day(r.created_at));
      if (d) { d.pos += Number(r.total_paise); d.bills += 1; }
      posTotal += Number(r.total_paise); posDiscount += Number(r.discount_paise); posTax += Number(r.tax_paise);
      hours[hour(r.created_at)] += Number(r.total_paise);
      weekdays[new Date(`${day(r.created_at)}T00:00:00Z`).getUTCDay()] += Number(r.total_paise);
      const c = cashiers.get(r.cashier_id) || { bills: 0, total: 0, discount: 0 };
      c.bills++; c.total += Number(r.total_paise); c.discount += Number(r.discount_paise); cashiers.set(r.cashier_id, c);
      for (const t of (r.tenders || []) as Row[]) add(tenders, String(t.method), Number(t.amount_paise));
      if (r.customer_phone) {
        add(customers, r.customer_phone, Number(r.total_paise));
        const key = String(r.customer_phone).trim();
        const prevC = customerDetailsMap.get(key) || {
          name: String(r.customer_name || "").trim() || "Walk-in Customer",
          phone: key,
          bills: 0,
          total: 0,
        };
        if (!prevC.name || prevC.name === "Walk-in Customer") {
          const nm = String(r.customer_name || "").trim();
          if (nm) prevC.name = nm;
        }
        prevC.bills += 1;
        prevC.total += Number(r.total_paise);
        customerDetailsMap.set(key, prevC);
      }
      if (!kept) continue;
      for (const it of (r.items || []) as Row[]) {
        const pr = products.get(it.product_id);
        const cost = Number(pr?.purchase_price_paise || 0) * Number(it.quantity);
        const e = byProduct.get(it.product_id) || { name: it.name, qty: 0, revenue: 0, cost: 0 };
        e.qty += Number(it.quantity); e.revenue += Number(it.line_paise); e.cost += cost; byProduct.set(it.product_id, e);
        add(byCategory, pr?.category || "Other", Number(it.line_paise));
        cogs += cost; units += Number(it.quantity);
      }
    }
    const returnsTotal = posReturned.reduce((a: number, r: Row) => a + Number(r.total_paise), 0);

    // ---- Online
    const orders = (ordersQ.data || []).filter((r: Row) => inRange(r.created_at));
    const isPaid = (r: Row) => ["paid", "late_paid"].includes(r.payment_status);
    const paid = orders.filter(isPaid);
    const onlineChannel = new Map<string, number>();
    const orderStatus = new Map<string, number>();
    let onlineTotal = 0, onlineShipping = 0, onlineTax = 0, onlineDiscount = 0;
    for (const r of orders) add(orderStatus, r.status, 1);
    for (const r of paid) {
      onlineTotal += Number(r.total_paise); onlineShipping += Number(r.shipping_paise); onlineTax += Number(r.tax_paise); onlineDiscount += Number(r.discount_paise);
      add(onlineChannel, r.channel, Number(r.total_paise));
      const d = daily.get(day(r.created_at));
      if (d) { d.online += Number(r.total_paise); d.orders += 1; }
    }
    const paidIds = paid.map((r: Row) => r.id);
    for (let i = 0; i < paidIds.length; i += 400) {
      const { data } = await db.from("order_items").select("product_id,name,quantity,line_total_paise").in("order_id", paidIds.slice(i, i + 400));
      for (const it of (data || []) as Row[]) {
        const pr = products.get(it.product_id);
        const cost = Number(pr?.purchase_price_paise || 0) * Number(it.quantity);
        const e = byProduct.get(it.product_id) || { name: it.name, qty: 0, revenue: 0, cost: 0 };
        e.qty += Number(it.quantity); e.revenue += Number(it.line_total_paise); e.cost += cost; byProduct.set(it.product_id, e);
        add(byCategory, pr?.category || "Other", Number(it.line_total_paise));
        cogs += cost; units += Number(it.quantity);
      }
    }

    // ---- Expenses
    let expenses: Row | null = null;
    if (can(p, "expenses")) {
      const [{ data: ex }, { data: cats }] = await Promise.all([
        allRows(() => db.from("expenses").select("category_id,expense_on,amount_paise,method,source,status").eq("status", "posted").gte("expense_on", from).lte("expense_on", to).order("id")),
        db.from("expense_categories").select("id,name"),
      ]);
      const names = new Map<string, string>((cats || []).map((c: Row) => [c.id, c.name]));
      const byCat = new Map<string, number>(), byMethod = new Map<string, number>(), byDay = new Map<string, number>();
      let total = 0, payroll = 0;
      for (const e of (ex || []) as Row[]) {
        if (e.source === "payroll" && p.role !== "superadmin") continue;
        const a = Number(e.amount_paise);
        total += a;
        if (e.source === "payroll") payroll += a;
        add(byCat, names.get(e.category_id) || "Other", a); add(byMethod, e.method, a); add(byDay, e.expense_on, a);
      }
      expenses = { total, payroll, byCategory: top(byCat, 20), byMethod: top(byMethod), byDay: [...byDay.entries()].sort() };
    }

    // ---- Purchases & supplier balances
    let purchasing: Row | null = null;
    if (can(p, "purchases")) {
      const [{ data: pu }, { data: items }, { data: pay }, { data: sup }] = await Promise.all([
        allRows(() => db.from("purchases").select("id,supplier_id,status,created_at").neq("status", "cancelled").order("id")),
        allRows(() => db.from("purchase_items").select("purchase_id,received,returned,unit_cost_paise,tax_bps").order("id")),
        allRows(() => db.from("purchase_payments").select("purchase_id,direction,amount_paise,created_at").order("id")),
        db.from("suppliers").select("id,name"),
      ]);
      const sname = new Map<string, string>((sup || []).map((x: Row) => [x.id, x.name]));
      const owner = new Map<string, string>((pu || []).map((x: Row) => [x.id, x.supplier_id]));
      const billed = new Map<string, number>(), paidBy = new Map<string, number>();
      for (const i of (items || []) as Row[]) {
        const net = Number(i.received) - Number(i.returned);
        const v = net * Number(i.unit_cost_paise) + Math.round((net * Number(i.unit_cost_paise) * Number(i.tax_bps)) / 10000);
        const sid = owner.get(i.purchase_id);
        if (sid) add(billed, sid, v);
      }
      let paidInRange = 0;
      for (const x of (pay || []) as Row[]) {
        const sid = owner.get(x.purchase_id);
        if (!sid) continue;
        const a = Number(x.amount_paise) * (x.direction === "refund" ? -1 : 1);
        add(paidBy, sid, a);
        if (inRange(x.created_at)) paidInRange += a;
      }
      const rows = [...billed.keys()]
        .map((sid) => ({ supplier: sname.get(sid) || "Supplier", billed: billed.get(sid) || 0, paid: paidBy.get(sid) || 0, due: (billed.get(sid) || 0) - (paidBy.get(sid) || 0) }))
        .sort((a, b) => b.due - a.due);
      purchasing = { paidInRange, suppliers: rows, outstanding: rows.reduce((a, r) => a + Math.max(0, r.due), 0) };
    }

    // ---- Stock value
    let stock: Row | null = null;
    if (can(p, "inventory")) {
      let atCost = 0, atRetail = 0, pieces = 0, availablePieces = 0, noCost = 0;
      const cat = new Map<string, number>();
      const stockItems: { name: string; sku: string; category: string; qty: number; available: number; cost: number; price: number; value: number }[] = [];
      for (const r of products.values()) {
        if (r.archived) continue;
        const c = Number(r.stock_on_hand);
        const avail = Math.max(0, c - Number(r.reserved || 0));
        pieces += c; availablePieces += avail; atCost += c * Number(r.purchase_price_paise || 0); atRetail += c * Number(r.price_paise || 0);
        if (c > 0 && !Number(r.purchase_price_paise)) noCost++;
        add(cat, r.category || "Other", c * Number(r.price_paise || 0));
        if (c > 0) {
          stockItems.push({
            name: String(r.name || ""),
            sku: String(r.sku || ""),
            category: String(r.category || "Other"),
            qty: c,
            available: avail,
            cost: Number(r.purchase_price_paise || 0),
            price: Number(r.price_paise || 0),
            value: c * Number(r.price_paise || 0),
          });
        }
      }
      stockItems.sort((a, b) => b.value - a.value);
      const sold = new Set(byProduct.keys());
      const slow = [...products.values()]
        .filter((r) => !r.archived && Number(r.stock_on_hand) > 0 && !sold.has(r.id))
        .sort((a, b) => Number(b.stock_on_hand) * Number(b.price_paise) - Number(a.stock_on_hand) * Number(a.price_paise))
        .slice(0, 15)
        .map((r) => ({ name: r.name, sku: r.sku, qty: Number(r.stock_on_hand), value: Number(r.stock_on_hand) * Number(r.price_paise) }));
      stock = { pieces, availablePieces, atCost, atRetail, noCost, byCategory: top(cat, 12), slowMovers: slow, items: stockItems };
    }

    // ---- Previous period of the same length, for comparison
    const prevPos = (salesQ.data || []).filter((r: Row) => { const d = day(r.created_at); return d >= pFrom && d <= pTo; }).reduce((a: number, r: Row) => a + Number(r.total_paise), 0);
    const prevOnline = (ordersQ.data || []).filter((r: Row) => { const d = day(r.created_at); return d >= pFrom && d <= pTo && isPaid(r); }).reduce((a: number, r: Row) => a + Number(r.total_paise), 0);

    const gross = posTotal + onlineTotal;
    const net = gross - returnsTotal;
    const expTotal = Number(expenses?.total || 0);
    const productRows = [...byProduct.values()].map((v) => ({ ...v, profit: v.revenue - v.cost }));
    return ok({
      from, to, days: n,
      summary: {
        gross, returns: returnsTotal, net, cogs, grossProfit: net - cogs, expenses: expTotal, estProfit: net - cogs - expTotal,
        posTotal, onlineTotal, posBills: pos.length, onlineOrders: paid.length, units,
        avgBill: pos.length ? Math.round(posTotal / pos.length) : 0, avgOrder: paid.length ? Math.round(onlineTotal / paid.length) : 0,
        discounts: posDiscount + onlineDiscount, taxCollected: posTax + onlineTax, shippingCollected: onlineShipping,
        prevPeriod: { from: pFrom, to: pTo, total: prevPos + prevOnline },
      },
      daily: [...daily.entries()].map(([date, v]) => ({ date, ...v })),
      tenders: top(tenders), channels: top(onlineChannel), orderStatus: top(orderStatus),
      cashiers: [...cashiers.entries()].map(([id, v]) => ({ name: people.get(id) || "Staff", ...v })).sort((a, b) => b.total - a.total),
      hours, weekdays,
      topProducts: [...productRows].sort((a, b) => b.revenue - a.revenue).slice(0, 20),
      topProfit: [...productRows].sort((a, b) => b.profit - a.profit).slice(0, 10),
      categories: top(byCategory, 15),
      topCustomers: top(customers, 10),
      customerDetails: [...customerDetailsMap.values()].sort((a, b) => b.total - a.total),
      refundsList: (refundsQ.data || []).filter((r: Row) => inRange(r.created_at)),
      expenses, purchasing, stock,
    });
  } catch (e) {
    return failure(e);
  }
}
