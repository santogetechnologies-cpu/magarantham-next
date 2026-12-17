import { z } from "zod";
import { Fault, failure, json, ok, origin, rate, rpc, staff, service } from "@/lib/server";
import { uuid } from "@/lib/schemas";
import { posUnitPrice, roundRupeePaise } from "@/lib/core";
import { invalidateStoreCache } from "@/lib/store-cache";

const exchangeSchema = z
  .object({
    request_key: uuid,
    sale_id: uuid,
    returned_items: z
      .array(
        z
          .object({
            product_id: uuid,
            quantity: z.number().int().min(1).max(100),
            condition: z.enum(["saleable", "damaged"]).default("saleable"),
            colours: z.array(z.any()).optional(),
          })
          .strict(),
      )
      .min(1, "Select at least one saree to return")
      .max(50),
    replacement_items: z
      .array(
        z
          .object({
            product_id: uuid,
            quantity: z.number().int().min(1).max(100),
            colours: z.array(z.any()).optional(),
          })
          .strict(),
      )
      .min(1, "Select at least one replacement saree")
      .max(50),
    settlement_type: z.enum(["collect", "refund", "store_credit", "even"]),
    payment_method: z.enum(["none", "cash", "upi", "card", "store_credit"]).default("none"),
    transaction_ref: z.string().trim().max(100).optional().default(""),
    notes: z.string().trim().max(500).optional().default(""),
  })
  .strict();

function istBounds(range: string, fromParam: string, toParam: string) {
  const nowIst = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (range === "today") {
    return { from: `${nowIst}T00:00:00+05:30`, to: `${nowIst}T23:59:59.999+05:30` };
  }
  if (range === "week") {
    const d = new Date(`${nowIst}T00:00:00+05:30`);
    const day = d.getDay();
    const diff = day === 0 ? 6 : day - 1;
    d.setDate(d.getDate() - diff);
    return {
      from: `${d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}T00:00:00+05:30`,
      to: `${nowIst}T23:59:59.999+05:30`,
    };
  }
  if (range === "month") {
    return { from: `${nowIst.slice(0, 7)}-01T00:00:00+05:30`, to: `${nowIst}T23:59:59.999+05:30` };
  }
  if (range === "custom" && fromParam && toParam) {
    return { from: `${fromParam}T00:00:00+05:30`, to: `${toParam}T23:59:59.999+05:30` };
  }
  return null;
}

export async function GET(req: Request) {
  try {
    const session = await staff("pos");
    const db = service();
    const url = new URL(req.url);
    const saleIdParam = url.searchParams.get("sale_id");
    const invoiceSearch = (url.searchParams.get("q") || "").trim();
    const productsQ = (url.searchParams.get("products_q") || "").trim();
    const barcodeParam = (url.searchParams.get("barcode") || "").trim();

    // 1. Load single invoice with remaining eligible quantities
    if (saleIdParam) {
      const saleId = uuid.parse(saleIdParam);
      let sq = db.from("pos_sales").select("*").eq("id", saleId);
      if (session.profile.role === "billing") sq = sq.eq("cashier_id", session.user.id);
      const { data: sale, error: sErr } = await sq.maybeSingle();
      if (sErr || !sale) throw new Fault(404, "BILL_NOT_FOUND", "Original invoice not found.");
      if (sale.status === "cancelled") throw new Fault(409, "BILL_CANCELLED", "Cancelled bills cannot be exchanged.");
      if (sale.status === "returned") throw new Fault(409, "ALREADY_FULLY_RETURNED", "This bill has already been fully returned.");

      const rawItems = Array.isArray(sale.items) ? sale.items : [];
      const prodIds = rawItems.map((it: Record<string, unknown>) => String(it.product_id || "")).filter(Boolean);

      const [{ data: prodRows }, { data: prevRefunds }, { data: prevExchanges }] = await Promise.all([
        prodIds.length
          ? db.from("products").select("id,image_path,design,barcode,sku").in("id", prodIds)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        db
          .from("pos_refund_items")
          .select("product_id,refund_qty,pos_refunds!inner(sale_id)")
          .eq("pos_refunds.sale_id", saleId),
        db
          .from("pos_exchange_returned_items")
          .select("product_id,return_qty,pos_exchanges!inner(sale_id,status)")
          .eq("pos_exchanges.sale_id", saleId)
          .eq("pos_exchanges.status", "completed"),
      ]);

      const prodMap = new Map((prodRows || []).map((p) => [String(p.id), p]));
      const usedQtyMap = new Map<string, number>();
      for (const r of prevRefunds || []) {
        const pid = String(r.product_id);
        usedQtyMap.set(pid, (usedQtyMap.get(pid) || 0) + Number(r.refund_qty || 0));
      }
      for (const ex of prevExchanges || []) {
        const pid = String(ex.product_id);
        usedQtyMap.set(pid, (usedQtyMap.get(pid) || 0) + Number(ex.return_qty || 0));
      }

      const saleSub = Math.max(1, Number(sale.subtotal_paise || 0));
      const eligibleItems = rawItems.map((it: Record<string, unknown>) => {
        const pid = String(it.product_id || "");
        const qty = Number(it.quantity || 0);
        const usedQty = usedQtyMap.get(pid) || 0;
        const remainingQty = Math.max(0, qty - usedQty);
        const linePaise = Number(it.line_paise ?? Number(it.unit_paise || 0) * qty);
        const discPaise = Number(it.discount_paise || 0);
        const gstPaise = Number(it.gst_paise || 0);
        let unitValuePaise = Number(it.unit_paise || 0);
        if (gstPaise > 0 || discPaise > 0) {
          unitValuePaise = roundRupeePaise(Math.round(Math.max(0, linePaise - discPaise + gstPaise) / Math.max(1, qty)));
        } else {
          unitValuePaise = roundRupeePaise(
            Math.round((linePaise * (Number(sale.total_paise || 0) / saleSub)) / Math.max(1, qty)),
          );
        }
        const pr = prodMap.get(pid);
        return {
          product_id: pid,
          name: String(it.name || "Saree"),
          sku: String(it.sku || pr?.sku || ""),
          barcode: String(it.barcode || pr?.barcode || it.sku || ""),
          design: String(pr?.design || ""),
          image_path: String(pr?.image_path || ""),
          purchased_qty: qty,
          used_qty: usedQty,
          remaining_qty: remainingQty,
          orig_unit_paise: Number(it.unit_paise || 0),
          unit_value_paise: unitValuePaise > 0 ? unitValuePaise : Number(it.unit_paise || 0),
          colours: Array.isArray(it.colours) ? it.colours : [],
        };
      });

      return ok({ sale, items: eligibleItems });
    }

    // 2. Search replacement sarees (by barcode/MSU or name/design/SKU)
    if (barcodeParam || productsQ) {
      const clean = (barcodeParam || productsQ).replace(/[\x00-\x1f\x7f]/g, "").trim();
      let matchedId: string | null = null;

      if (barcodeParam && /^MSU\d+/i.test(clean)) {
        const { data: unitRow } = await db
          .from("product_units")
          .select("product_id,state")
          .eq("barcode", clean.toUpperCase())
          .maybeSingle();
        if (unitRow && unitRow.state === "in_stock") {
          matchedId = String(unitRow.product_id);
        }
      }

      let pq = db
        .from("store_catalogue")
        .select(
          "id,name,sku,barcode,design,image_path,price_paise,effective_price_paise,discount_percent,stock_on_hand,reserved,gst_enabled,gst_bps,colours,undefined_quantity,archived",
        )
        .eq("archived", false);

      if (matchedId) {
        pq = pq.eq("id", matchedId);
      } else {
        const safe = clean.replace(/[,%()]/g, " ").trim();
        if (safe) {
          pq = pq.or(`name.ilike.%${safe}%,sku.ilike.%${safe}%,barcode.ilike.%${safe}%,design.ilike.%${safe}%`);
        }
      }

      const { data: prods, error: pErr } = await pq.order("name").limit(30);
      if (pErr) throw new Fault(503, "ERP_LOAD_FAILED");

      const enriched = (prods || []).map((p: Record<string, unknown>) => {
        const stock = Number(p.stock_on_hand || 0);
        const res = Number(p.reserved || 0);
        const avail = Math.max(0, stock - res);
        const unitPaise = posUnitPrice({
          price_paise: Number(p.price_paise || 0),
          discount_percent: Number(p.discount_percent || 0),
          effective_price_paise: p.effective_price_paise == null ? undefined : Number(p.effective_price_paise),
        });
        const gstEnabled = p.gst_enabled !== undefined && p.gst_enabled !== null ? Boolean(p.gst_enabled) : true;
        const gstBps = gstEnabled ? Math.min(10000, Math.max(0, Number(p.gst_bps ?? 500))) : 0;
        const gstPaise = gstEnabled && gstBps > 0 ? roundRupeePaise(Math.round((unitPaise * gstBps) / 10000)) : 0;
        return {
          ...p,
          available: avail,
          unit_paise: unitPaise,
          gst_enabled: gstEnabled,
          gst_bps: gstBps,
          gst_paise: gstPaise,
          total_unit_paise: unitPaise + gstPaise,
        };
      });

      return ok({ products: enriched });
    }

    // 3. List or search invoices by invoice_no, customer_name, or customer_phone
    if (invoiceSearch || url.searchParams.get("invoices") === "1") {
      const safe = invoiceSearch.replace(/[,%()]/g, " ").trim();
      let sq = db
        .from("pos_sales")
        .select("id,invoice_no,customer_name,customer_phone,total_paise,status,created_at,items")
        .neq("status", "cancelled")
        .neq("status", "returned")
        .order("created_at", { ascending: false })
        .limit(safe ? 50 : 100);
      if (safe) {
        sq = sq.or(`invoice_no.ilike.%${safe}%,customer_name.ilike.%${safe}%,customer_phone.ilike.%${safe}%`);
      }
      if (session.profile.role === "billing") sq = sq.eq("cashier_id", session.user.id);
      const { data: invoices, error: iErr } = await sq;
      if (iErr) throw new Fault(503, "ERP_LOAD_FAILED");
      return ok({ invoices: invoices || [] });
    }

    // 4. Default: Exchange History list + stats
    const range = url.searchParams.get("range") || "all";
    const fromParam = url.searchParams.get("from") || "";
    const toParam = url.searchParams.get("to") || "";
    const search = (url.searchParams.get("search") || "").trim().toLowerCase();

    let hq = db
      .from("pos_exchanges")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(250);
    if (session.profile.role === "billing") hq = hq.eq("created_by", session.user.id);
    const bounds = istBounds(range, fromParam, toParam);
    if (bounds) {
      hq = hq.gte("created_at", bounds.from).lte("created_at", bounds.to);
    }

    const { data: rows, error: hErr } = await hq;
    if (hErr) throw new Fault(503, "ERP_LOAD_FAILED");

    const filtered = (rows || []).filter((r: Record<string, unknown>) => {
      if (!search) return true;
      const hay = [
        r.exchange_no,
        r.invoice_no,
        r.customer_name,
        r.customer_phone,
        JSON.stringify(r.returned_items || []),
        JSON.stringify(r.replacement_items || []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(search);
    });

    const summary = filtered.reduce(
      (acc: { totalCount: number; collectedPaise: number; refundedPaise: number; creditPaise: number }, r: Record<string, unknown>) => {
        acc.totalCount += 1;
        const diff = Number(r.difference_paise || 0);
        if (diff > 0) acc.collectedPaise += diff;
        else if (diff < 0 && r.settlement_type === "store_credit") acc.creditPaise += Math.abs(diff);
        else if (diff < 0) acc.refundedPaise += Math.abs(diff);
        return acc;
      },
      { totalCount: 0, collectedPaise: 0, refundedPaise: 0, creditPaise: 0 },
    );

    return ok({ exchanges: filtered, summary });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    origin(req);
    const session = await staff("pos");
    await rate(req, "erp-write", session.user.id, 60);
    const p = exchangeSchema.parse(await json(req));

    const exchangeId = await rpc("process_pos_exchange", {
      p_actor: session.user.id,
      p_request_key: p.request_key,
      p_sale_id: p.sale_id,
      p_returned_items: p.returned_items,
      p_replacement_items: p.replacement_items,
      p_settlement_type: p.settlement_type,
      p_payment_method: p.payment_method,
      p_transaction_ref: p.transaction_ref,
      p_notes: p.notes,
    });

    invalidateStoreCache();
    const db = service();
    const { data: exchange } = await db
      .from("pos_exchanges")
      .select("*")
      .eq("id", exchangeId)
      .maybeSingle();

    return ok({ id: exchangeId, exchange, message: "Exchange completed successfully." });
  } catch (e) {
    return failure(e);
  }
}
