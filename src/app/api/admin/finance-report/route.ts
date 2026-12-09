import { allRows } from "@/lib/all-rows";
import { z } from "zod";
import { staff, service, ok, failure, Fault } from "@/lib/server";
import { can } from "@/lib/erp-server";

/** Complete business report for a date range (India time). Needs the "reports" permission. */
type Row = Record<string, any>;
const day = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
const monthKey = (iso: string) => day(iso).slice(0, 7);
const hour = (iso: string) =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }).format(new Date(iso)),
  ) % 24;
const shift = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const span = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
const add = (m: Map<string, number>, k: string, v: number) =>
  m.set(k, (m.get(k) || 0) + v);
const top = (m: Map<string, number>, n = 12) =>
  [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

function classifyMovement(reasonRaw: string, delta: number, orderId: unknown) {
  const r = String(reasonRaw || "").toLowerCase();
  if (r.includes("damaged") || r.includes("write-off")) return "damaged" as const;
  if (
    r.includes("return") ||
    r.includes("refund") ||
    r.includes("pos cancel") ||
    r.includes("cancelled before shipping") ||
    r.includes("expired hold")
  ) {
    return "returned" as const;
  }
  if (r.startsWith("pos sale") || r.startsWith("online order") || (orderId && delta < 0)) {
    return "sold" as const;
  }
  if (
    r.startsWith("purchase receive") ||
    r.startsWith("stock_in") ||
    r === "opening" ||
    r.includes("opening")
  ) {
    return "received" as const;
  }
  return "adjusted" as const;
}

export async function GET(req: Request) {
  try {
    const s = await staff("reports");
    const p = s.profile;
    const q = new URL(req.url).searchParams;
    const from = z.iso.date().parse(q.get("from"));
    const to = z.iso.date().parse(q.get("to"));
    if (to < from || span(from, to) > 366) {
      throw new Fault(400, "REPORT_DATE_RANGE", "Pick up to 366 days.");
    }
    const db = service();
    const n = span(from, to);
    const pFrom = shift(from, -n);
    const pTo = shift(from, -1);
    const lo = `${shift(pFrom, -1)}T00:00:00Z`;
    const hi = `${shift(to, 1)}T23:59:59Z`;
    const rangeLo = `${shift(from, -1)}T00:00:00Z`;

    const [
      salesQ,
      ordersQ,
      productsQ,
      categoriesQ,
      coloursQ,
      profilesQ,
      refundsQ,
      movementsQ,
      priorPhonesQ,
    ] = await Promise.all([
      allRows(() =>
        db
          .from("pos_sales")
          .select(
            "id,invoice_no,cashier_id,status,items,tenders,subtotal_paise,discount_paise,tax_paise,total_paise,cash_received_paise,change_paise,created_at,returned_at,customer_name,customer_phone",
          )
          .gte("created_at", lo)
          .lte("created_at", hi)
          .order("created_at", { ascending: false }),
      ),
      allRows(() =>
        db
          .from("orders")
          .select(
            "id,number,channel,status,payment_status,subtotal_paise,discount_paise,shipping_paise,tax_paise,total_paise,created_at,customer_id",
          )
          .gte("created_at", lo)
          .lte("created_at", hi)
          .order("id"),
      ),
      allRows(() =>
        db
          .from("products")
          .select(
            "id,name,sku,barcode,category,subcategory_id,stock_on_hand,reserved,min_stock_level,price_paise,purchase_price_paise,gst_enabled,gst_bps,archived",
          )
          .order("id"),
      ),
      db.from("product_categories").select("id,parent_id,name"),
      allRows(() =>
        db.from("product_colours").select("product_id,colour,quantity,reserved").order("id"),
      ).catch(() => ({ data: [] as Row[] })),
      db.from("profiles").select("id,display_name,email"),
      allRows(() =>
        db
          .from("pos_refunds")
          .select(
            "id,refund_no,sale_id,invoice_no,customer_name,customer_phone,refund_type,refund_reason,refund_method,stock_condition,status,subtotal_refund_paise,discount_adjustment_paise,tax_adjustment_paise,total_refund_paise,created_at,completed_at",
          )
          .gte("created_at", lo)
          .lte("created_at", hi)
          .order("created_at", { ascending: false }),
      ).catch(() => ({ data: [] as Row[] })),
      allRows(() =>
        db
          .from("inventory_movements")
          .select("id,product_id,order_id,delta,reason,created_at")
          .gte("created_at", rangeLo)
          .order("id"),
      ).catch(() => ({ data: [] as Row[] })),
      allRows(() =>
        db
          .from("pos_sales")
          .select("customer_phone,created_at")
          .neq("status", "cancelled")
          .neq("customer_phone", "")
          .lt("created_at", rangeLo)
          .order("id"),
      ).catch(() => ({ data: [] as Row[] })),
    ]);

    const catMap = new Map<string, Row>(
      (categoriesQ.data || []).map((c: Row) => [c.id, c]),
    );
    const resolveCats = (pr: Row | undefined) => {
      if (!pr) return { main: "Other", sub: "General" };
      const subRow = pr.subcategory_id ? catMap.get(pr.subcategory_id) : undefined;
      if (subRow && subRow.parent_id) {
        const parentRow = catMap.get(subRow.parent_id);
        return { main: parentRow?.name || pr.category || "Other", sub: subRow.name };
      }
      return { main: pr.category || "Other", sub: subRow?.name || "General" };
    };

    const products = new Map<string, Row>((productsQ.data || []).map((r: Row) => [r.id, r]));
    const people = new Map<string, string>(
      (profilesQ.data || []).map((r: Row) => [
        r.id,
        r.display_name || String(r.email || "").split("@")[0] || "Staff",
      ]),
    );
    const inRange = (iso: string) => {
      const d = day(iso);
      return d >= from && d <= to;
    };

    const coloursByProduct = new Map<string, Row[]>();
    for (const c of (coloursQ.data || []) as Row[]) {
      const arr = coloursByProduct.get(c.product_id) || [];
      arr.push(c);
      coloursByProduct.set(c.product_id, arr);
    }

    const priorPhones = new Set<string>(
      (priorPhonesQ.data || [])
        .filter((r: Row) => day(r.created_at) < from && String(r.customer_phone || "").trim() !== "")
        .map((r: Row) => String(r.customer_phone).trim()),
    );

    // ---- POS (exclude cancelled bills)
    const pos = (salesQ.data || []).filter((r: Row) => r.status !== "cancelled" && inRange(r.created_at));
    const posReturned = (salesQ.data || []).filter(
      (r: Row) => r.status === "returned" && r.returned_at && inRange(r.returned_at),
    );
    const daily = new Map<string, { pos: number; online: number; bills: number; orders: number; pieces: number }>();
    for (let d = from; d <= to; d = shift(d, 1)) {
      daily.set(d, { pos: 0, online: 0, bills: 0, orders: 0, pieces: 0 });
    }
    const monthlyMap = new Map<string, { month: string; pos: number; online: number; bills: number; orders: number; pieces: number }>();

    const byProduct = new Map<string, { name: string; qty: number; revenue: number; cost: number }>();
    const byCategory = new Map<string, number>();
    const categorySalesMap = new Map<string, { category: string; piecesSold: number; salesAmount: number; discountAmount: number; gstAmount: number }>();
    const subcategorySalesMap = new Map<string, { category: string; subcategory: string; piecesSold: number; salesAmount: number }>();
    const colourSalesMap = new Map<string, { colour: string; piecesSold: number; salesAmount: number }>();
    const productSalesMap = new Map<
      string,
      {
        productId: string;
        name: string;
        mainCategory: string;
        subcategory: string;
        colour: string;
        sku: string;
        barcode: string;
        piecesSold: number;
        sellingPrice: number;
        discount: number;
        gst: number;
        totalSales: number;
      }
    >();

    const tenders = new Map<string, number>();
    const cashiers = new Map<string, { bills: number; total: number; discount: number }>();
    const hours: number[] = new Array(24).fill(0);
    const weekdays: number[] = new Array(7).fill(0);
    let posTotal = 0,
      posDiscount = 0,
      posTax = 0,
      cogs = 0,
      units = 0,
      missingCostUnits = 0,
      cashCollected = 0;

    const customers = new Map<string, number>();
    const customerDetailsMap = new Map<
      string,
      {
        name: string;
        phone: string;
        bills: number;
        pieces: number;
        total: number;
        lastPurchaseDate: string;
        isRepeat: boolean;
        history: { invoiceNo: string; date: string; pieces: number; total: number; paymentMethods: string }[];
      }
    >();

    const billsList: Row[] = [];
    const billLineItems: Row[] = [];
    const lastSaleByProduct = new Map<string, string>();

    // GST maps
    let gstTaxableTotal = 0;
    const gstByRateMap = new Map<number, { ratePct: number; taxableSales: number; gstAmount: number; count: number }>();
    const gstByProductMap = new Map<string, { name: string; sku: string; ratePct: number; taxableSales: number; gstAmount: number }>();
    const gstByDateMap = new Map<string, { date: string; taxableSales: number; gstAmount: number }>();

    for (const r of pos) {
      const kept = r.status !== "returned";
      const dStr = day(r.created_at);
      const mStr = monthKey(r.created_at);
      const d = daily.get(dStr);
      const billPieces = ((r.items || []) as Row[]).reduce((s, it) => s + Number(it.quantity || 0), 0);

      if (d) {
        d.pos += Number(r.total_paise);
        d.bills += 1;
        d.pieces += billPieces;
      }
      const mEntry = monthlyMap.get(mStr) || { month: mStr, pos: 0, online: 0, bills: 0, orders: 0, pieces: 0 };
      mEntry.pos += Number(r.total_paise);
      mEntry.bills += 1;
      mEntry.pieces += billPieces;
      monthlyMap.set(mStr, mEntry);

      posTotal += Number(r.total_paise);
      posDiscount += Number(r.discount_paise);
      posTax += Number(r.tax_paise);
      hours[hour(r.created_at)] += Number(r.total_paise);
      weekdays[new Date(`${dStr}T00:00:00Z`).getUTCDay()] += Number(r.total_paise);
      const c = cashiers.get(r.cashier_id) || { bills: 0, total: 0, discount: 0 };
      c.bills++;
      c.total += Number(r.total_paise);
      c.discount += Number(r.discount_paise);
      cashiers.set(r.cashier_id, c);

      const methodLabels: string[] = [];
      for (const t of (r.tenders || []) as Row[]) {
        const meth = String(t.method || "");
        const amt = Number(t.amount_paise || 0);
        add(tenders, meth, amt);
        methodLabels.push(meth.toUpperCase());
        cashCollected += amt;
      }

      billsList.push({
        id: r.id,
        invoiceNo: String(r.invoice_no || r.id),
        createdAt: r.created_at,
        date: dStr,
        month: mStr,
        customerName: String(r.customer_name || "").trim() || "Walk-in Customer",
        customerPhone: String(r.customer_phone || "").trim(),
        status: r.status,
        subtotalPaise: Number(r.subtotal_paise || 0),
        discountPaise: Number(r.discount_paise || 0),
        taxPaise: Number(r.tax_paise || 0),
        totalPaise: Number(r.total_paise || 0),
        paymentMethods: methodLabels.join(" + ") || "CASH",
        itemsCount: billPieces,
      });

      if (r.customer_phone) {
        add(customers, r.customer_phone, Number(r.total_paise));
        const key = String(r.customer_phone).trim();
        const prevC = customerDetailsMap.get(key) || {
          name: String(r.customer_name || "").trim() || "Walk-in Customer",
          phone: key,
          bills: 0,
          pieces: 0,
          total: 0,
          lastPurchaseDate: dStr,
          isRepeat: priorPhones.has(key),
          history: [],
        };
        if (!prevC.name || prevC.name === "Walk-in Customer") {
          const nm = String(r.customer_name || "").trim();
          if (nm) prevC.name = nm;
        }
        prevC.bills += 1;
        prevC.pieces += billPieces;
        prevC.total += Number(r.total_paise);
        if (dStr > prevC.lastPurchaseDate) prevC.lastPurchaseDate = dStr;
        if (prevC.bills > 1) prevC.isRepeat = true;
        prevC.history.push({
          invoiceNo: String(r.invoice_no || r.id),
          date: dStr,
          pieces: billPieces,
          total: Number(r.total_paise),
          paymentMethods: methodLabels.join(" + ") || "CASH",
        });
        customerDetailsMap.set(key, prevC);
      }

      // Bill-level GST fallback if item-level snapshot wasn't stored (older bills)
      const billItems = (r.items || []) as Row[];
      const itemsHaveGstSnapshot = billItems.some(
        (it) => it.gst_paise !== undefined || it.gst_bps !== undefined,
      );
      const billTaxable = Math.max(0, Number(r.subtotal_paise || 0) - Number(r.discount_paise || 0));
      if (!itemsHaveGstSnapshot && Number(r.tax_paise || 0) > 0) {
        const billTax = Number(r.tax_paise || 0);
        gstTaxableTotal += billTaxable;
        const approxPct = billTaxable > 0 ? Number(((billTax / billTaxable) * 100).toFixed(2)) : 0;
        const rateEntry = gstByRateMap.get(approxPct) || { ratePct: approxPct, taxableSales: 0, gstAmount: 0, count: 0 };
        rateEntry.taxableSales += billTaxable;
        rateEntry.gstAmount += billTax;
        rateEntry.count += 1;
        gstByRateMap.set(approxPct, rateEntry);
        const dateEntry = gstByDateMap.get(dStr) || { date: dStr, taxableSales: 0, gstAmount: 0 };
        dateEntry.taxableSales += billTaxable;
        dateEntry.gstAmount += billTax;
        gstByDateMap.set(dStr, dateEntry);
      }

      const billSubTotal = Math.max(1, Number(r.subtotal_paise || 0));
      let remBillDisc = Number(r.discount_paise || 0);

      for (let idx = 0; idx < billItems.length; idx++) {
        const it = billItems[idx];
        const qty = Number(it.quantity || 0);
        const linePaise = Number(it.line_paise ?? Number(it.unit_paise || 0) * qty);
        const pr = products.get(it.product_id);
        const { main: mainCat, sub: subCat } = resolveCats(pr);

        const prevLast = lastSaleByProduct.get(it.product_id);
        if (!prevLast || dStr > prevLast) lastSaleByProduct.set(it.product_id, dStr);

        let itemDisc = 0;
        if (Number(r.discount_paise || 0) > 0) {
          if (idx < billItems.length - 1) {
            itemDisc = Math.floor((Number(r.discount_paise || 0) * linePaise) / billSubTotal);
            remBillDisc -= itemDisc;
          } else {
            itemDisc = remBillDisc;
          }
        }
        const itemTaxable =
          it.taxable_paise !== undefined ? Number(it.taxable_paise) : Math.max(0, linePaise - itemDisc);
        const itemGst =
          it.gst_paise !== undefined
            ? Number(it.gst_paise)
            : Number(r.tax_paise || 0) > 0
              ? Math.round((Number(r.tax_paise || 0) * linePaise) / billSubTotal)
              : 0;
        const itemGstBps =
          it.gst_bps !== undefined
            ? Number(it.gst_bps)
            : itemTaxable > 0 && itemGst > 0
              ? Math.round((itemGst / itemTaxable) * 10000)
              : 0;
        const itemGstPct = Number((itemGstBps / 100).toFixed(2));
        const itemTotalWithGst = itemTaxable + itemGst;

        if (itemsHaveGstSnapshot && itemGst > 0) {
          gstTaxableTotal += itemTaxable;
          const rateEntry = gstByRateMap.get(itemGstPct) || { ratePct: itemGstPct, taxableSales: 0, gstAmount: 0, count: 0 };
          rateEntry.taxableSales += itemTaxable;
          rateEntry.gstAmount += itemGst;
          rateEntry.count += 1;
          gstByRateMap.set(itemGstPct, rateEntry);

          const pGstKey = `${it.product_id}::${itemGstPct}`;
          const pGstEntry = gstByProductMap.get(pGstKey) || {
            name: String(it.name || pr?.name || "Saree"),
            sku: String(it.sku || pr?.sku || ""),
            ratePct: itemGstPct,
            taxableSales: 0,
            gstAmount: 0,
          };
          pGstEntry.taxableSales += itemTaxable;
          pGstEntry.gstAmount += itemGst;
          gstByProductMap.set(pGstKey, pGstEntry);

          const dateEntry = gstByDateMap.get(dStr) || { date: dStr, taxableSales: 0, gstAmount: 0 };
          dateEntry.taxableSales += itemTaxable;
          dateEntry.gstAmount += itemGst;
          gstByDateMap.set(dStr, dateEntry);
        }

        const itemColours = Array.isArray(it.colours) ? (it.colours as Row[]) : [];
        const colourLabel =
          itemColours.length > 0
            ? itemColours
                .map((c) => `${c.colour || "Undefined"}${Number(c.quantity || 0) > 1 ? ` ×${c.quantity}` : ""}`)
                .join(", ")
            : "Undefined";

        billLineItems.push({
          billId: r.id,
          invoiceNo: String(r.invoice_no || r.id),
          billDate: dStr,
          productId: String(it.product_id || ""),
          name: String(it.name || pr?.name || "Saree"),
          mainCategory: mainCat,
          subcategory: subCat,
          sku: String(it.sku || pr?.sku || ""),
          barcode: String(it.barcode || pr?.barcode || it.sku || ""),
          colour: colourLabel,
          quantity: qty,
          sellingPrice: Number(it.unit_paise ?? pr?.price_paise ?? 0),
          discount: itemDisc,
          gst: itemGst,
          gstBps: itemGstBps,
          totalSales: itemTotalWithGst,
          paymentMethods: methodLabels.join(" + ") || "CASH",
        });

        if (!kept) continue;

        const costUnit = Number(pr?.purchase_price_paise || 0);
        const cost = costUnit * qty;
        if (costUnit <= 0) missingCostUnits += qty;
        cogs += cost;
        units += qty;

        const e = byProduct.get(it.product_id) || { name: it.name, qty: 0, revenue: 0, cost: 0 };
        e.qty += qty;
        e.revenue += linePaise;
        e.cost += cost;
        byProduct.set(it.product_id, e);
        add(byCategory, mainCat, linePaise);

        const cSale = categorySalesMap.get(mainCat) || {
          category: mainCat,
          piecesSold: 0,
          salesAmount: 0,
          discountAmount: 0,
          gstAmount: 0,
        };
        cSale.piecesSold += qty;
        cSale.salesAmount += linePaise;
        cSale.discountAmount += itemDisc;
        cSale.gstAmount += itemGst;
        categorySalesMap.set(mainCat, cSale);

        const subKey = `${mainCat}::${subCat}`;
        const scSale = subcategorySalesMap.get(subKey) || {
          category: mainCat,
          subcategory: subCat,
          piecesSold: 0,
          salesAmount: 0,
        };
        scSale.piecesSold += qty;
        scSale.salesAmount += linePaise;
        subcategorySalesMap.set(subKey, scSale);

        if (itemColours.length > 0) {
          for (const col of itemColours) {
            const cName = String(col.colour || "").trim() || "Undefined";
            const cQty = Number(col.quantity || 0);
            const cAmt = qty > 0 ? Math.round((linePaise * cQty) / qty) : 0;
            const ce = colourSalesMap.get(cName) || { colour: cName, piecesSold: 0, salesAmount: 0 };
            ce.piecesSold += cQty;
            ce.salesAmount += cAmt;
            colourSalesMap.set(cName, ce);
          }
        } else {
          const ce = colourSalesMap.get("Undefined") || { colour: "Undefined", piecesSold: 0, salesAmount: 0 };
          ce.piecesSold += qty;
          ce.salesAmount += linePaise;
          colourSalesMap.set("Undefined", ce);
        }

        const pKey = `${it.product_id}::${colourLabel}`;
        const ps = productSalesMap.get(pKey) || {
          productId: String(it.product_id || ""),
          name: String(it.name || pr?.name || "Saree"),
          mainCategory: mainCat,
          subcategory: subCat,
          colour: colourLabel,
          sku: String(it.sku || pr?.sku || ""),
          barcode: String(it.barcode || pr?.barcode || it.sku || ""),
          piecesSold: 0,
          sellingPrice: Number(it.unit_paise ?? pr?.price_paise ?? 0),
          discount: 0,
          gst: 0,
          totalSales: 0,
        };
        ps.piecesSold += qty;
        ps.discount += itemDisc;
        ps.gst += itemGst;
        ps.totalSales += itemTotalWithGst;
        productSalesMap.set(pKey, ps);
      }
    }

    // Refunds & Returns (deduplicated: count completed pos_refunds + any legacy returned pos_sales without a pos_refunds row)
    const allRefunds = (refundsQ.data || []).filter((r: Row) => inRange(r.created_at));
    const completedRefundSaleIds = new Set(
      allRefunds.filter((r: Row) => r.status === "completed").map((r: Row) => r.sale_id),
    );
    const legacyReturnedOnly = posReturned.filter((r: Row) => !completedRefundSaleIds.has(r.id));
    const returnsTotal =
      posReturned.reduce((a: number, r: Row) => a + Number(r.total_paise), 0) +
      allRefunds
        .filter((r: Row) => r.status === "completed" && r.refund_type !== "full")
        .reduce((a: number, r: Row) => a + Number(r.total_refund_paise || 0), 0);

    let refundItemsList: Row[] = [];
    if (allRefunds.length > 0) {
      const refIds = allRefunds.map((r: Row) => r.id);
      try {
        const { data: rItems } = await db
          .from("pos_refund_items")
          .select("*")
          .in("refund_id", refIds.slice(0, 400));
        refundItemsList = (rItems || []) as Row[];
      } catch {}
    }
    const itemsByRefund = new Map<string, Row[]>();
    for (const ri of refundItemsList) {
      const arr = itemsByRefund.get(ri.refund_id) || [];
      arr.push(ri);
      itemsByRefund.set(ri.refund_id, arr);
    }

    // ---- Online
    const orders = (ordersQ.data || []).filter((r: Row) => inRange(r.created_at));
    const isPaid = (r: Row) => ["paid", "late_paid"].includes(r.payment_status);
    const paid = orders.filter(isPaid);
    const pendingOnlineAmount = orders
      .filter((r: Row) => r.status === "awaiting_payment" && !isPaid(r))
      .reduce((sum: number, r: Row) => sum + Number(r.total_paise || 0), 0);

    const onlineChannel = new Map<string, number>();
    const orderStatus = new Map<string, number>();
    let onlineTotal = 0,
      onlineShipping = 0,
      onlineTax = 0,
      onlineDiscount = 0;
    for (const r of orders) add(orderStatus, r.status, 1);
    for (const r of paid) {
      onlineTotal += Number(r.total_paise);
      onlineShipping += Number(r.shipping_paise);
      onlineTax += Number(r.tax_paise);
      onlineDiscount += Number(r.discount_paise);
      add(onlineChannel, r.channel, Number(r.total_paise));
      const dStr = day(r.created_at);
      const mStr = monthKey(r.created_at);
      const d = daily.get(dStr);
      if (d) {
        d.online += Number(r.total_paise);
        d.orders += 1;
      }
      const mEntry = monthlyMap.get(mStr) || { month: mStr, pos: 0, online: 0, bills: 0, orders: 0, pieces: 0 };
      mEntry.online += Number(r.total_paise);
      mEntry.orders += 1;
      monthlyMap.set(mStr, mEntry);
    }
    const paidIds = paid.map((r: Row) => r.id);
    for (let i = 0; i < paidIds.length; i += 400) {
      const { data } = await db
        .from("order_items")
        .select("product_id,name,quantity,line_total_paise")
        .in("order_id", paidIds.slice(i, i + 400));
      for (const it of (data || []) as Row[]) {
        const qty = Number(it.quantity);
        const linePaise = Number(it.line_total_paise);
        const pr = products.get(it.product_id);
        const { main: mainCat, sub: subCat } = resolveCats(pr);
        const costUnit = Number(pr?.purchase_price_paise || 0);
        const cost = costUnit * qty;
        if (costUnit <= 0) missingCostUnits += qty;
        const e = byProduct.get(it.product_id) || { name: it.name, qty: 0, revenue: 0, cost: 0 };
        e.qty += qty;
        e.revenue += linePaise;
        e.cost += cost;
        byProduct.set(it.product_id, e);
        add(byCategory, mainCat, linePaise);

        const cSale = categorySalesMap.get(mainCat) || {
          category: mainCat,
          piecesSold: 0,
          salesAmount: 0,
          discountAmount: 0,
          gstAmount: 0,
        };
        cSale.piecesSold += qty;
        cSale.salesAmount += linePaise;
        categorySalesMap.set(mainCat, cSale);

        const subKey = `${mainCat}::${subCat}`;
        const scSale = subcategorySalesMap.get(subKey) || {
          category: mainCat,
          subcategory: subCat,
          piecesSold: 0,
          salesAmount: 0,
        };
        scSale.piecesSold += qty;
        scSale.salesAmount += linePaise;
        subcategorySalesMap.set(subKey, scSale);

        cogs += cost;
        units += qty;
      }
    }

    // ---- Expenses
    let expenses: Row | null = null;
    if (can(p, "expenses")) {
      const [{ data: ex }, { data: cats }] = await Promise.all([
        allRows(() =>
          db
            .from("expenses")
            .select("id,category_id,expense_on,description,amount_paise,method,reference,payee,source,status")
            .eq("status", "posted")
            .gte("expense_on", from)
            .lte("expense_on", to)
            .order("expense_on", { ascending: false }),
        ),
        db.from("expense_categories").select("id,name"),
      ]);
      const names = new Map<string, string>((cats || []).map((c: Row) => [c.id, c.name]));
      const byCat = new Map<string, number>(),
        byMethod = new Map<string, number>(),
        byDay = new Map<string, number>(),
        byMonth = new Map<string, number>();
      const items: Row[] = [];
      let total = 0,
        payroll = 0;
      for (const e of (ex || []) as Row[]) {
        if (e.source === "payroll" && p.role !== "superadmin") continue;
        const a = Number(e.amount_paise);
        const catName = names.get(e.category_id) || "Other";
        total += a;
        if (e.source === "payroll") payroll += a;
        add(byCat, catName, a);
        add(byMethod, e.method, a);
        add(byDay, e.expense_on, a);
        add(byMonth, String(e.expense_on).slice(0, 7), a);
        items.push({
          id: e.id,
          date: e.expense_on,
          category: catName,
          description: e.description || "",
          payee: e.payee || "",
          method: e.method,
          reference: e.reference || "",
          amount: a,
          source: e.source,
        });
      }
      expenses = {
        total,
        payroll,
        byCategory: top(byCat, 20),
        byMethod: top(byMethod),
        byDay: [...byDay.entries()].sort(),
        byMonth: [...byMonth.entries()].sort(),
        items,
      };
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
      const billed = new Map<string, number>(),
        paidBy = new Map<string, number>();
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
        .map((sid) => ({
          supplier: sname.get(sid) || "Supplier",
          billed: billed.get(sid) || 0,
          paid: paidBy.get(sid) || 0,
          due: (billed.get(sid) || 0) - (paidBy.get(sid) || 0),
        }))
        .sort((a, b) => b.due - a.due);
      purchasing = {
        paidInRange,
        suppliers: rows,
        outstanding: rows.reduce((a, r) => a + Math.max(0, r.due), 0),
      };
    }

    // ---- Stock Ledger & Stock Valuation (using inventory_movements)
    let stock: Row | null = null;
    if (can(p, "inventory")) {
      const movAfterByProd = new Map<string, number>();
      const movInByProd = new Map<
        string,
        { net: number; received: number; sold: number; returned: number; damaged: number; adjusted: number }
      >();

      for (const mv of (movementsQ.data || []) as Row[]) {
        const dStr = day(mv.created_at);
        const delta = Number(mv.delta || 0);
        if (dStr > to) {
          add(movAfterByProd, mv.product_id, delta);
        } else if (dStr >= from && dStr <= to) {
          const acc = movInByProd.get(mv.product_id) || {
            net: 0,
            received: 0,
            sold: 0,
            returned: 0,
            damaged: 0,
            adjusted: 0,
          };
          acc.net += delta;
          const kind = classifyMovement(mv.reason, delta, mv.order_id);
          if (kind === "received") acc.received += Math.max(0, delta);
          else if (kind === "sold") acc.sold += Math.abs(Math.min(0, delta));
          else if (kind === "returned") acc.returned += Math.max(0, delta);
          else if (kind === "damaged") acc.damaged += Math.abs(Math.min(0, delta));
          else acc.adjusted += delta;
          movInByProd.set(mv.product_id, acc);
        }
      }

      let atCost = 0,
        atRetail = 0,
        pieces = 0,
        availablePieces = 0,
        reservedTotal = 0,
        noCost = 0,
        lowStockCount = 0,
        outOfStockCount = 0;

      let totalOpening = 0,
        totalReceived = 0,
        totalSoldMov = 0,
        totalReturnedMov = 0,
        totalDamagedMov = 0,
        totalAdjustedMov = 0;

      const cat = new Map<string, number>();
      const catDetailed = new Map<string, { category: string; availablePieces: number; soldPieces: number; reservedPieces: number }>();
      const stockItems: Row[] = [];

      for (const r of products.values()) {
        if (r.archived) continue;
        const c = Number(r.stock_on_hand);
        const res = Number(r.reserved || 0);
        const avail = Math.max(0, c - res);
        const minLvl = Number(r.min_stock_level || 0);
        const { main: mainCat, sub: subCat } = resolveCats(r);

        pieces += c;
        availablePieces += avail;
        reservedTotal += res;
        atCost += c * Number(r.purchase_price_paise || 0);
        atRetail += c * Number(r.price_paise || 0);
        if (c > 0 && !Number(r.purchase_price_paise)) noCost++;
        if (avail === 0) outOfStockCount++;
        else if (minLvl > 0 && avail <= minLvl) lowStockCount++;

        add(cat, mainCat, c * Number(r.price_paise || 0));

        const afterNet = movAfterByProd.get(r.id) || 0;
        const inMov = movInByProd.get(r.id) || {
          net: 0,
          received: 0,
          sold: 0,
          returned: 0,
          damaged: 0,
          adjusted: 0,
        };
        const closingAtTo = Math.max(0, c - afterNet);
        const openingAtFrom = Math.max(0, closingAtTo - inMov.net);

        totalOpening += openingAtFrom;
        totalReceived += inMov.received;
        totalSoldMov += inMov.sold;
        totalReturnedMov += inMov.returned;
        totalDamagedMov += inMov.damaged;
        totalAdjustedMov += inMov.adjusted;

        const cDet = catDetailed.get(mainCat) || {
          category: mainCat,
          availablePieces: 0,
          soldPieces: 0,
          reservedPieces: 0,
        };
        cDet.availablePieces += avail;
        cDet.reservedPieces += res;
        cDet.soldPieces += categorySalesMap.get(mainCat)?.piecesSold ? 0 : 0;
        catDetailed.set(mainCat, cDet);

        const pCols = (coloursByProduct.get(r.id) || [])
          .map((x) => `${x.colour} (${x.quantity})`)
          .join(", ");

        stockItems.push({
          productId: r.id,
          name: String(r.name || ""),
          sku: String(r.sku || ""),
          category: mainCat,
          subcategory: subCat,
          colour: pCols || "Undefined",
          openingStock: openingAtFrom,
          received: inMov.received,
          sold: inMov.sold,
          returned: inMov.returned,
          damaged: inMov.damaged,
          adjusted: inMov.adjusted,
          qty: c,
          available: avail,
          reserved: res,
          minStockLevel: minLvl,
          cost: Number(r.purchase_price_paise || 0),
          price: Number(r.price_paise || 0),
          value: c * Number(r.price_paise || 0),
          lastSaleDate: lastSaleByProduct.get(r.id) || null,
        });
      }

      for (const [catName, cDet] of catDetailed.entries()) {
        cDet.soldPieces = categorySalesMap.get(catName)?.piecesSold || 0;
      }

      stockItems.sort((a, b) => b.value - a.value);
      const sold = new Set(byProduct.keys());
      const slow = [...products.values()]
        .filter((r) => !r.archived && Number(r.stock_on_hand) > 0 && !sold.has(r.id))
        .sort((a, b) => Number(b.stock_on_hand) * Number(b.price_paise) - Number(a.stock_on_hand) * Number(a.price_paise))
        .slice(0, 20)
        .map((r) => ({
          productId: r.id,
          name: r.name,
          sku: r.sku,
          category: resolveCats(r).main,
          qty: Number(r.stock_on_hand),
          available: Math.max(0, Number(r.stock_on_hand) - Number(r.reserved || 0)),
          value: Number(r.stock_on_hand) * Number(r.price_paise),
          lastSaleDate: lastSaleByProduct.get(r.id) || null,
        }));

      stock = {
        pieces,
        availablePieces,
        reservedTotal,
        lowStockCount,
        outOfStockCount,
        atCost,
        atRetail,
        noCost,
        openingStock: totalOpening,
        received: totalReceived,
        sold: totalSoldMov,
        returned: totalReturnedMov,
        damaged: totalDamagedMov,
        adjusted: totalAdjustedMov,
        byCategory: top(cat, 12),
        byCategoryDetailed: [...catDetailed.values()].sort((a, b) => b.availablePieces - a.availablePieces),
        slowMovers: slow,
        items: stockItems,
      };
    }

    // ---- Previous period of the same length, for comparison
    const prevPos = (salesQ.data || [])
      .filter((r: Row) => r.status !== "cancelled" && day(r.created_at) >= pFrom && day(r.created_at) <= pTo)
      .reduce((a: number, r: Row) => a + Number(r.total_paise), 0);
    const prevOnline = (ordersQ.data || [])
      .filter((r: Row) => day(r.created_at) >= pFrom && day(r.created_at) <= pTo && isPaid(r))
      .reduce((a: number, r: Row) => a + Number(r.total_paise), 0);

    const gross = posTotal + onlineTotal;
    const net = gross - returnsTotal;
    const expTotal = Number(expenses?.total || 0);
    const totalTaxCollected = posTax + onlineTax;
    const netSalesExclGst = Math.max(0, net - totalTaxCollected);
    const productRows = [...byProduct.values()].map((v) => ({ ...v, profit: v.revenue - v.cost }));

    const customerList = [...customerDetailsMap.values()].sort((a, b) => b.total - a.total);
    const newCustomersCount = customerList.filter((c) => !c.isRepeat).length;
    const repeatCustomersCount = customerList.filter((c) => c.isRepeat).length;

    const totalCgst = Math.floor(totalTaxCollected / 2);
    const totalSgst = totalTaxCollected - totalCgst;

    const refundsWithItems: Row[] = allRefunds.map((r: Row) => ({
      ...r,
      items: itemsByRefund.get(r.id) || [],
    }));
    const fullRefunds = refundsWithItems.filter((r: Row) => r.refund_type === "full");
    const partialRefunds = refundsWithItems.filter((r: Row) => r.refund_type !== "full");
    const refundByMethodMap = new Map<string, number>();
    let totalReturnedPieces = 0;
    let damagedReturnsCount = 0;
    for (const r of refundsWithItems) {
      if (r.status === "completed") {
        add(refundByMethodMap, String(r.refund_method || "cash"), Number(r.total_refund_paise || 0));
      }
      if (r.stock_condition === "damaged") damagedReturnsCount += 1;
      for (const it of (r.items || []) as Row[]) {
        totalReturnedPieces += Number(it.refund_qty || 0);
      }
    }
    for (const r of legacyReturnedOnly) {
      add(refundByMethodMap, "original", Number(r.total_paise || 0));
      for (const it of (r.items || []) as Row[]) {
        totalReturnedPieces += Number(it.quantity || 0);
      }
    }

    return ok({
      from,
      to,
      days: n,
      summary: {
        gross,
        returns: returnsTotal,
        net,
        netSalesExclGst,
        cogs,
        missingCostUnits,
        grossProfit: net - cogs,
        expenses: expTotal,
        estProfit: net - cogs - expTotal,
        posTotal,
        onlineTotal,
        posBills: pos.length,
        onlineOrders: paid.length,
        pendingOnlineAmount,
        units,
        avgBill: pos.length ? Math.round(posTotal / pos.length) : 0,
        avgOrder: paid.length ? Math.round(onlineTotal / paid.length) : 0,
        discounts: posDiscount + onlineDiscount,
        taxCollected: totalTaxCollected,
        shippingCollected: onlineShipping,
        cashCollected,
        totalCustomers: customerList.length,
        newCustomers: newCustomersCount,
        repeatCustomers: repeatCustomersCount,
        prevPeriod: { from: pFrom, to: pTo, total: prevPos + prevOnline },
      },
      daily: [...daily.entries()].map(([date, v]) => ({ date, ...v })),
      monthly: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
      tenders: top(tenders),
      channels: top(onlineChannel),
      orderStatus: top(orderStatus),
      cashiers: [...cashiers.entries()]
        .map(([id, v]) => ({ name: people.get(id) || "Staff", ...v }))
        .sort((a, b) => b.total - a.total),
      hours,
      weekdays,
      topProducts: [...productRows].sort((a, b) => b.revenue - a.revenue).slice(0, 20),
      topProfit: [...productRows].sort((a, b) => b.profit - a.profit).slice(0, 10),
      categories: top(byCategory, 15),
      categorySales: [...categorySalesMap.values()].sort((a, b) => b.salesAmount - a.salesAmount),
      subcategorySales: [...subcategorySalesMap.values()].sort((a, b) => b.salesAmount - a.salesAmount),
      colourSales: [...colourSalesMap.values()].sort((a, b) => b.piecesSold - a.piecesSold),
      productSales: [...productSalesMap.values()].sort((a, b) => b.piecesSold - a.piecesSold),
      billsList,
      billLineItems,
      topCustomers: top(customers, 10),
      customerDetails: customerList,
      gst: {
        taxableSales: gstTaxableTotal,
        cgst: totalCgst,
        sgst: totalSgst,
        igst: 0,
        totalGst: totalTaxCollected,
        byRate: [...gstByRateMap.values()]
          .map((x) => ({
            ...x,
            cgst: Math.floor(x.gstAmount / 2),
            sgst: x.gstAmount - Math.floor(x.gstAmount / 2),
            igst: 0,
          }))
          .sort((a, b) => b.ratePct - a.ratePct),
        byProduct: [...gstByProductMap.values()].sort((a, b) => b.gstAmount - a.gstAmount),
        byDate: [...gstByDateMap.values()]
          .map((x) => ({
            ...x,
            cgst: Math.floor(x.gstAmount / 2),
            sgst: x.gstAmount - Math.floor(x.gstAmount / 2),
          }))
          .sort((a, b) => a.date.localeCompare(b.date)),
      },
      refundSummary: {
        totalReturnedPieces,
        totalRefundedAmount: returnsTotal,
        fullRefundsCount: fullRefunds.length + legacyReturnedOnly.length,
        fullRefundsAmount:
          fullRefunds.reduce((s, r) => s + Number(r.total_refund_paise || 0), 0) +
          legacyReturnedOnly.reduce((s, r) => s + Number(r.total_paise || 0), 0),
        partialRefundsCount: partialRefunds.length,
        partialRefundsAmount: partialRefunds.reduce((s, r) => s + Number(r.total_refund_paise || 0), 0),
        damagedReturnsCount,
        byMethod: [...refundByMethodMap.entries()].sort((a, b) => b[1] - a[1]),
      },
      refundsList: refundsWithItems,
      expenses,
      purchasing,
      stock,
    });
  } catch (e) {
    return failure(e);
  }
}
