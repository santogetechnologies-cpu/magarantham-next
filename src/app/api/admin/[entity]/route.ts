import { allRows } from "@/lib/all-rows";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import {
  staff,
  service,
  origin,
  json,
  rate,
  rpc,
  ok,
  failure,
  Fault,
} from "@/lib/server";
import { schemaFor, uuid } from "@/lib/schemas";
import type { Capability } from "@/lib/core";
import { parseColours } from "@/lib/core";
import { enrichCategories } from "@/lib/erp-server";
import { invalidateStoreCache } from "@/lib/store-cache";
import {
  getOffersWithTargets,
  saveOfferWithTargets,
  deleteOfferWithTargets,
} from "@/lib/offers-server";
import type { OfferTargetRecord } from "@/lib/offers";

const access: Record<string, Capability | "superadmin" | undefined> = {
  products: "catalogue",
  inventory: "inventory",
  orders: "orders",
  banners: "content",
  offers: "offers",
  coupons: "offers",
  employee_leaves: "attendance",
  inventory_adjustments: "inventory",
  product_price_history: "catalogue",
  tracking_providers: "shipping",
  bulk_inquiries: "bulk",
  store_settings: "superadmin",
  profiles: "superadmin",
  audit_log: "superadmin",
  overview: undefined,
};

export async function GET(
  req: Request,
  {
    params,
  }: {
    params: Promise<{
      entity: string;
    }>;
  },
) {
  try {
    const { entity } = await params;
    if (!(entity in access)) throw new Fault(404, "NOT_FOUND");
    const s = await staff(access[entity]);
    const db = service();

    if (entity === "overview") {
      // Start every dashboard query at once instead of one after another (much faster to load).
      const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
      const preToday = dayKey(new Date());
      const preMonth = `${preToday.slice(0, 7)}-01`;
      const pre30 = dayKey(new Date(Date.now() - 29 * 86_400_000));
      const preTodayIso = new Date(`${preToday}T00:00:00+05:30`).toISOString();
      const preRangeIso = new Date(`${pre30 < preMonth ? pre30 : preMonth}T00:00:00+05:30`).toISOString();
      const preMonthIso = new Date(`${preMonth}T00:00:00+05:30`).toISOString();
      const paid = ["paid", "late_paid"];
      const pre = {
        ordersCount: db.from("orders").select("*", { count: "exact", head: true }),
        products: allRows(() =>
          db.from("products")
            .select("id,name,sku,category,stock_on_hand,reserved,price_paise,image_path,min_stock_level,published,created_at")
            .eq("archived", false).order("stock_on_hand", { ascending: true }).order("id"),
        ),
        employees: db.from("employees").select("id,code,name,department,designation,joined_on,active").eq("active", true).order("name"),
        attendance: db.from("attendance").select("employee_id,status,work_on").eq("work_on", preToday),
        monthMoves: allRows(() => db.from("inventory_movements").select("delta").gte("created_at", preMonthIso).order("id")),
        offers: db.from("offers").select("*", { count: "exact", head: true }).eq("active", true),
        todayOrders: allRows(() =>
          db.from("orders").select("id,customer_id,total_paise,created_at,status").gte("created_at", preTodayIso)
            .in("payment_status", paid).not("status", "in", '("cancelled","expired","returned")').order("id"),
        ),
        todayPos: allRows(() => db.from("pos_sales").select("id,customer_name,customer_phone,total_paise,created_at").gte("created_at", preTodayIso).eq("status", "completed").order("id")),
        rangeOrders: allRows(() =>
          db.from("orders").select("total_paise,created_at,status").gte("created_at", preRangeIso)
            .in("payment_status", paid).not("status", "in", '("cancelled","expired","returned")').order("id"),
        ),
        rangePos: allRows(() => db.from("pos_sales").select("total_paise,created_at").gte("created_at", preRangeIso).eq("status", "completed").order("id")),
        recentOrders: db.from("orders").select("id,number,total_paise,status,payment_status,channel,created_at").order("created_at", { ascending: false }).limit(6),
        recentMoves: db.from("inventory_movements").select("id,product_id,delta,reason,created_at,products(name,sku)").order("created_at", { ascending: false }).limit(6),
      };
      // A failed query must not leave an unhandled rejection while others are awaited.
      for (const v of Object.values(pre)) Promise.resolve(v).catch(() => {});
      const canOrders =
        s.profile.role === "superadmin" ||
        s.profile.permissions.includes("orders");
      const { count: orders } = canOrders ? await pre.ordersCount : { count: null };

      // Fetch all active (non-archived) products for inventory stats
      const { data: allProducts } = await pre.products;

      const productsList = allProducts || [];
      const totalProducts = productsList.length;
      const totalStockQuantity = productsList.reduce(
        (sum, p) => sum + (p.stock_on_hand || 0),
        0,
      );
      const available = productsList.reduce(
        (sum, p) => sum + Math.max(0, (p.stock_on_hand || 0) - (p.reserved || 0)),
        0,
      );
      const lowStockProducts = productsList.filter(
        (p) =>
          (p.min_stock_level ?? 0) > 0 &&
          (p.stock_on_hand || 0) <= (p.min_stock_level ?? 0),
      ).length;
      const outOfStockProducts = productsList.filter(
        (p) => (p.stock_on_hand || 0) === 0,
      ).length;

      // Low stock alerts list
      const lowStockAlerts = productsList
        .filter((p) => (p.min_stock_level ?? 0) > 0 && (p.stock_on_hand || 0) <= (p.min_stock_level ?? 0))
        .slice(0, 8);

      // Category Stock Distribution (all categories with stock > 0 so donut totals match stock)
      const categoryMap = new Map<
        string,
        { category: string; count: number; stock: number }
      >();
      for (const p of productsList) {
        const cat = p.category || "Silk";
        const entry = categoryMap.get(cat) || { category: cat, count: 0, stock: 0 };
        entry.count += 1;
        entry.stock += p.stock_on_hand || 0;
        categoryMap.set(cat, entry);
      }
      const stockDistribution = Array.from(categoryMap.values())
        .filter((entry) => entry.stock > 0)
        .sort((a, b) => b.stock - a.stock);

      // Employees and attendance (evaluated in Asia/Kolkata shop business day)
      const istFmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const toIstDateKey = (value: Date | string) => {
        const d = typeof value === "string" ? new Date(value) : value;
        return Number.isNaN(d.getTime()) ? "" : istFmt.format(d);
      };

      const { data: empData } = await pre.employees;
      const totalEmployees = empData?.length || 0;

      const nowDate = new Date();
      const todayStr = toIstDateKey(nowDate);
      const monthStartStr = `${todayStr.slice(0, 7)}-01`;
      const thirtyDaysAgo = new Date(nowDate.getTime() - 29 * 86_400_000);
      const since30Str = toIstDateKey(thirtyDaysAgo);
      const todayStartIso = new Date(`${todayStr}T00:00:00+05:30`).toISOString();
      const rangeStartStr = since30Str < monthStartStr ? since30Str : monthStartStr;
      const rangeStartIso = new Date(`${rangeStartStr}T00:00:00+05:30`).toISOString();
      const monthStartIso = new Date(`${monthStartStr}T00:00:00+05:30`).toISOString();

      const { data: todayAttendance } = await pre.attendance;

      const attStatusByEmp = new Map<string, string>(
        (todayAttendance || []).map((a) => [String(a.employee_id), String(a.status)]),
      );

      const presentList =
        todayAttendance?.filter((a) =>
          ["full_day", "half_day", "permission"].includes(a.status),
        ) || [];
      const presentToday = presentList.length;
      const onLeaveToday =
        todayAttendance?.filter((a) => a.status === "leave").length || 0;
      const absentToday = Math.max(
        0,
        totalEmployees - presentToday - onLeaveToday,
      );

      const staffAttendanceList = (empData || []).slice(0, 8).map((emp) => {
        const rawStatus = attStatusByEmp.get(String(emp.id)) || "";
        const status = ["full_day", "half_day", "permission"].includes(rawStatus)
          ? "Present"
          : rawStatus === "leave"
            ? "Leave"
            : "Absent";
        return {
          id: emp.id,
          name: emp.name,
          department: emp.department || "",
          status,
        };
      });

      // Growth comparisons vs start of month
      const productsBeforeMonth = productsList.filter(
        (p) => String(p.created_at || "") < `${monthStartStr}T00:00:00`,
      ).length;
      const sareesGrowthPct =
        productsBeforeMonth > 0
          ? Math.round(((totalProducts - productsBeforeMonth) / productsBeforeMonth) * 100)
          : totalProducts > 0
            ? 100
            : 0;

      const { data: monthMovements } = await pre.monthMoves;
      const netMonthDelta = (monthMovements || []).reduce(
        (sum, m) => sum + Number(m.delta || 0),
        0,
      );
      const stockAtMonthStart = totalStockQuantity - netMonthDelta;
      const stockGrowthPct =
        stockAtMonthStart > 0
          ? Math.round((netMonthDelta / stockAtMonthStart) * 100)
          : netMonthDelta > 0
            ? 100
            : 0;

      const staffBeforeMonth = (empData || []).filter(
        (e) => !e.joined_on || String(e.joined_on) < monthStartStr,
      ).length;
      const staffGrowthPct =
        staffBeforeMonth > 0
          ? Math.round(((totalEmployees - staffBeforeMonth) / staffBeforeMonth) * 100)
          : 0;

      // Active offers
      const { count: activeOffersCount } = await pre.offers;
      const activeOffers = activeOffersCount || 0;

      // Sales: today & 30-day window (covers current month & 7/14/30d trend)
      // Sales = money received: paid online orders and completed (not returned) bills.
      const { data: todayOrders } = await pre.todayOrders;

      const { data: todayPos } = await pre.todayPos;

      const todaySales =
        (todayOrders?.reduce((s, o) => s + (o.total_paise || 0), 0) || 0) +
        (todayPos?.reduce((s, p) => s + (p.total_paise || 0), 0) || 0);

      const todayInvoicesCount = (todayOrders?.length || 0) + (todayPos?.length || 0);
      const customerSet = new Set<string>();
      for (const o of todayOrders || []) {
        if (o.customer_id) customerSet.add(`c:${o.customer_id}`);
      }
      for (const p of todayPos || []) {
        const key = (p.customer_phone || "").trim() || (p.customer_name || "").trim() || p.id;
        if (key) customerSet.add(`p:${key}`);
      }
      const todayCustomersCount = customerSet.size;

      // Average bill interval today in MM:SS (00:00 if < 2 bills)
      let avgBillTime = "00:00";
      const allBillTimes = [
        ...(todayOrders || []).map((o) => new Date(o.created_at).getTime()),
        ...(todayPos || []).map((p) => new Date(p.created_at).getTime()),
      ]
        .filter((t) => Number.isFinite(t))
        .sort((a, b) => a - b);
      if (allBillTimes.length >= 2) {
        const spanSec = Math.round((allBillTimes[allBillTimes.length - 1] - allBillTimes[0]) / 1000);
        const avgSec = Math.max(0, Math.round(spanSec / (allBillTimes.length - 1)));
        const mins = Math.min(99, Math.floor(avgSec / 60));
        const secs = avgSec % 60;
        avgBillTime = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      }

      const { data: rangeOrders } = await pre.rangeOrders;

      const { data: rangePos } = await pre.rangePos;

      const monthlySales =
        (rangeOrders || [])
          .filter((o) => toIstDateKey(String(o.created_at || "")) >= monthStartStr)
          .reduce((s, o) => s + (o.total_paise || 0), 0) +
        (rangePos || [])
          .filter((p) => toIstDateKey(String(p.created_at || "")) >= monthStartStr)
          .reduce((s, p) => s + (p.total_paise || 0), 0);

      // Recent Orders
      const { data: recentOrders } = await pre.recentOrders;

      // Recent Stock Movements
      const { data: recentMovements } = await pre.recentMoves;

      // Daily Sales (last 30 days trend in IST; frontend slices 7 / 14 / 30 days)
      const dailySalesMap = new Map<
        string,
        { date: string; label: string; online: number; pos: number; total: number }
      >();
      for (let i = 29; i >= 0; i--) {
        const d = new Date(nowDate.getTime() - i * 86_400_000);
        const dateKey = toIstDateKey(d);
        const label = d.toLocaleDateString("en-IN", {
          timeZone: "Asia/Kolkata",
          weekday: "short",
          day: "numeric",
        });
        dailySalesMap.set(dateKey, {
          date: dateKey,
          label,
          online: 0,
          pos: 0,
          total: 0,
        });
      }

      for (const o of rangeOrders || []) {
        const d = o.created_at ? toIstDateKey(o.created_at) : "";
        if (d && dailySalesMap.has(d)) {
          const entry = dailySalesMap.get(d)!;
          entry.online += o.total_paise || 0;
          entry.total += o.total_paise || 0;
        }
      }
      for (const p of rangePos || []) {
        const d = p.created_at ? toIstDateKey(p.created_at) : "";
        if (d && dailySalesMap.has(d)) {
          const entry = dailySalesMap.get(d)!;
          entry.pos += p.total_paise || 0;
          entry.total += p.total_paise || 0;
        }
      }
      const dailySales30 = Array.from(dailySalesMap.values());
      const dailySales = dailySales30.slice(-7);

      let cashierSummary: Record<string, unknown> | null = null;
      if (s.profile.role === "billing") {
        const { data: emp } = await db
          .from("employees")
          .select("id,code,name,employment,joined_on,phone,daily_minutes")
          .eq("profile_id", s.profile.id)
          .maybeSingle();

        const { data: cashierSales } = await db
          .from("pos_sales")
          .select("id,number,invoice_no,customer_name,customer_phone,status,items,tenders,subtotal_paise,discount_paise,total_paise,cash_received_paise,change_paise,created_at,business")
          .eq("cashier_id", s.user.id)
          .gte("created_at", todayStartIso)
          .order("number", { ascending: false })
          .order("created_at", { ascending: false });

        // Returned bills were refunded, so they do not count towards the cashier's takings.
        const todayCashierSales = ((cashierSales || []) as Record<string, any>[]).filter((b) => b.status !== "returned");
        const todayBillsCount = todayCashierSales.length;
        const todayRevenuePaise = todayCashierSales.reduce(
          (sum, b) => sum + (Number(b.total_paise) || 0),
          0,
        );

        let cashTendersPaise = 0;
        let upiTendersPaise = 0;
        let cardTendersPaise = 0;
        let totalUnitsSold = 0;

        for (const bill of todayCashierSales) {
          const tenders = Array.isArray(bill.tenders) ? bill.tenders : [];
          for (const t of tenders) {
            const amt = Number(t.amount_paise || 0);
            const m = String(t.method || "").toLowerCase();
            if (m === "cash") cashTendersPaise += amt;
            else if (m === "upi") upiTendersPaise += amt;
            else if (m === "card") cardTendersPaise += amt;
          }
          const items = Array.isArray(bill.items) ? bill.items : [];
          for (const it of items) {
            totalUnitsSold += Number(it.quantity || 0);
          }
        }

        let todayAttendanceStatus = "Not marked";
        if (emp?.id) {
          const { data: att } = await db
            .from("attendance")
            .select("status,worked_minutes")
            .eq("employee_id", emp.id)
            .eq("work_on", todayStr)
            .maybeSingle();
          if (att?.status) {
            todayAttendanceStatus =
              att.status === "full_day"
                ? "Present (Full Day)"
                : att.status === "half_day"
                  ? "Present (Half Day)"
                  : att.status === "permission"
                    ? "Present (Permission)"
                    : att.status === "leave"
                      ? "On Leave"
                      : att.status;
          }
        }

        cashierSummary = {
          employee: emp || {
            name: s.profile.display_name || "Cashier",
            code: "BILL-POS",
            employment: "full_time",
          },
          todayBillsCount,
          todayRevenuePaise,
          cashTendersPaise,
          upiTendersPaise,
          cardTendersPaise,
          totalUnitsSold,
          todayBills: todayCashierSales,
          attendanceStatus: todayAttendanceStatus,
        };
      }

      return ok({
        profile: s.profile,
        cashier: cashierSummary,
        orders,
        available,
        stats: {
          totalProducts,
          totalStockQuantity,
          lowStockProducts,
          outOfStockProducts,
          totalEmployees,
          presentToday,
          absentToday,
          activeOffers,
          todaySales,
          monthlySales,
          todayInvoicesCount,
          todayCustomersCount,
          avgBillTime,
          sareesGrowthPct,
          stockGrowthPct,
          staffGrowthPct,
        },
        visualizations: {
          dailySales,
          dailySales30,
          stockDistribution,
          attendanceOverview: {
            total: totalEmployees,
            present: presentToday,
            absent: absentToday,
            onLeave: onLeaveToday,
          },
          staffAttendanceList,
          lowStockAlerts,
          recentOrders: recentOrders || [],
          recentMovements: recentMovements || [],
        },
        readiness:
          s.profile.role === "superadmin"
            ? {
              gateway: Boolean(
                process.env.RAZORPAY_KEY_ID &&
                process.env.RAZORPAY_KEY_SECRET,
              ),
              gateway_webhook: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
              email: Boolean(
                process.env.RESEND_API_KEY && process.env.ORDER_FROM_EMAIL,
              ),
              captcha: Boolean(process.env.TURNSTILE_SECRET_KEY),
              tracking_webhook: Boolean(process.env.TRACKING_WEBHOOK_SECRET),
              cron: Boolean(
                process.env.CRON_SECRET &&
                process.env.CRON_SECRET.length >= 32,
              ),
            }
            : null,
      });
    }

    if (entity === "offers") {
      const allOffers = await getOffersWithTargets();
      const page = z.coerce
        .number()
        .int()
        .min(0)
        .max(100000)
        .parse(new URL(req.url).searchParams.get("page") || 0);
      return ok({
        rows: allOffers.slice(page * 100, page * 100 + 100),
        nextPage: allOffers.length > (page + 1) * 100 ? page + 1 : null,
      });
    }

    const table = entity === "inventory" ? "products" : entity;
    let q = db.from(table).select("*");
    if (entity === "products" || entity === "inventory") {
      const includeArchived =
        new URL(req.url).searchParams.get("include_archived") === "true";
      if (!includeArchived) q = q.eq("archived", false);
    }
    if (entity === "orders") {
      const status = new URL(req.url).searchParams.get("status");
      if (status)
        q = q.eq(
          "status",
          z
            .enum([
              "awaiting_payment",
              "confirmed",
              "packing",
              "shipped",
              "delivered",
              "cancelled",
              "expired",
              "review_required",
              "return_requested",
              "returned",
            ])
            .parse(status),
        );
    }
    const page = z.coerce
      .number()
      .int()
      .min(0)
      .max(100000)
      .parse(new URL(req.url).searchParams.get("page") || 0);

    q = [
      "products",
      "inventory",
      "orders",
      "banners",
      "offers",
      "coupons",
      "employee_leaves",
      "inventory_adjustments",
      "product_price_history",
      "bulk_inquiries",
      "profiles",
      "audit_log",
    ].includes(entity)
      ? q.order("created_at", { ascending: false }).order("id")
      : q.order("id");

    const pageSize = entity === "inventory" ? 5000 : 100;
    const { data, error } = await q.range(page * pageSize, page * pageSize + pageSize);
    if (error) {
      const detail =
        error.code === "42501" || !(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)
          ? "Missing SUPABASE_SERVICE_ROLE_KEY in .env.local. Add your Supabase Secret / service_role key and restart the server."
          : undefined;
      throw new Fault(503, "LOAD_FAILED", detail);
    }
    let outRows = data.slice(0, pageSize) as unknown as Record<string, unknown>[];
    if ((entity === "products" || entity === "inventory") && outRows.length > 0) {
      // Colour split per saree (one barcode, colours + undefined pieces).
      const ids = outRows.map((p) => String(p.id || ""));
      const { data: colourRows } = await db
        .from("product_colours")
        .select("id,product_id,colour,colour_hex,quantity,reserved,image_path,sort_order")
        .in("product_id", ids);
      const byProduct = new Map<string, unknown[]>();
      for (const c of colourRows || []) {
        const list = byProduct.get(String(c.product_id)) || [];
        list.push(c);
        byProduct.set(String(c.product_id), list);
      }
      outRows = outRows.map((p) => {
        const colours = parseColours(byProduct.get(String(p.id)) || []).sort(
          (a, b) => a.sort_order - b.sort_order || a.colour.localeCompare(b.colour),
        );
        const coloured = colours.reduce((sum, c) => sum + c.quantity, 0);
        return {
          ...p,
          colours,
          undefined_quantity: Math.max(0, Number(p.stock_on_hand || 0) - coloured),
          online_ready: colours.some((c) => Boolean(c.image_path)),
        };
      });
    } else if (entity === "product_categories" && outRows.length > 0) {
      outRows = (await enrichCategories(outRows as any)) as unknown as Record<string, unknown>[];
    } else if (entity === "profiles" && outRows.length > 0) {
      const [authList, empList, salesList] = await Promise.all([
        db.auth.admin.listUsers({ perPage: 200 }).catch(() => ({ data: { users: [] } })),
        db.from("employees").select("id,code,name,phone,active,profile_id"),
        db.from("pos_sales").select("cashier_id"),
      ]);
      const authMap = new Map(
        (authList?.data?.users || []).map((u) => [u.id, u]),
      );
      const empMap = new Map(
        (empList.data || [])
          .filter((e) => e.profile_id)
          .map((e) => [e.profile_id, e]),
      );
      const billCountMap = new Map<string, number>();
      for (const sRow of salesList.data || []) {
        if (sRow.cashier_id) {
          billCountMap.set(
            sRow.cashier_id,
            (billCountMap.get(sRow.cashier_id) || 0) + 1,
          );
        }
      }
      outRows = outRows.map((p) => {
        const pid = String(p.id || "");
        const au = authMap.get(pid);
        const emp = empMap.get(pid);
        return {
          ...p,
          last_sign_in_at: au?.last_sign_in_at || null,
          email_confirmed: Boolean(au?.email_confirmed_at),
          employee_code: emp?.code || null,
          employee_phone: emp?.phone || null,
          pos_bills_count: billCountMap.get(pid) || 0,
        };
      });
    }
    return ok({
      rows: outRows,
      nextPage: data.length > pageSize ? page + 1 : null,
    });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(
  req: Request,
  {
    params,
  }: {
    params: Promise<{
      entity: string;
    }>;
  },
) {
  try {
    origin(req);
    const { entity } = await params;
    if (!(entity in access)) throw new Fault(404, "NOT_FOUND");
    const s = await staff(access[entity]);
    await rate(req, "admin-write", s.user.id, 100);
    const input = await json(req);

    if (entity === "inventory") {
      const p = z
        .object({
          product_id: uuid,
          delta: z
            .number()
            .int()
            .min(-100000)
            .max(100000)
            .refine((v) => v !== 0),
          reason: z.string().trim().min(3).max(300),
          notes: z.string().trim().max(500).default(""),
          adjustment_type: z
            .enum([
              "stock_in",
              "stock_out",
              "adjustment",
              "transfer",
              "damaged",
              "returned",
            ])
            .default("adjustment"),
        })
        .strict()
        .parse(input);

      const db = service();
      const current = await db
        .from("products")
        .select("stock_on_hand")
        .eq("id", p.product_id)
        .single();

      await rpc("adjust_stock", {
        p_actor: s.user.id,
        p_product: p.product_id,
        p_delta: p.delta,
        p_reason: p.reason,
      });

      // Also record in inventory_adjustments audit table
      const prevStock = current.data?.stock_on_hand || 0;
      try {
        await db.from("inventory_adjustments").insert({
          product_id: p.product_id,
          actor_id: s.user.id,
          adjustment_type: p.adjustment_type,
          delta: p.delta,
          previous_stock: prevStock,
          new_stock: prevStock + p.delta,
          reason: p.reason,
          notes: p.notes,
        });
      } catch { }

      invalidateStoreCache();
      try {
        revalidatePath("/", "layout");
        revalidatePath("/shop");
        revalidatePath("/category/[slug]", "page");
        revalidatePath("/products/[slug]", "page");
      } catch { }
    } else if (entity === "profiles") {
      const p = z
        .object({
          user_id: uuid,
          permissions: z
            .array(
              z.enum([
                "catalogue",
                "inventory",
                "orders",
                "payments",
                "content",
                "offers",
                "shipping",
                "bulk",
                "pos",
                "purchases",
                "expenses",
                "attendance",
                "reports",
              ]),
            )
            .max(8),
          suspended: z.boolean(),
        })
        .strict()
        .parse(input);
      await rpc("staff_update", {
        p_actor: s.user.id,
        p_user: p.user_id,
        p_permissions: p.permissions,
        p_suspended: p.suspended,
      });
    } else if (entity === "offers") {
      const p = z
        .object({
          id: uuid.nullable().default(null),
          data: z.record(z.string(), z.unknown()),
          targets: z.array(z.record(z.string(), z.unknown())).optional(),
        })
        .parse(input);

      const offerData = p.data as any;
      const targets = (p.targets || offerData.targets || []) as OfferTargetRecord[];
      const id = await saveOfferWithTargets(
        {
          id: p.id,
          title: String(offerData.title || "Festival Offer"),
          code: offerData.code ? String(offerData.code) : null,
          kind: offerData.kind === "fixed" ? "fixed" : "percent",
          value: Number(offerData.value || 0),
          min_subtotal_paise: Number(offerData.min_subtotal_paise || 0),
          max_discount_paise:
            offerData.max_discount_paise !== null && offerData.max_discount_paise !== undefined
              ? Number(offerData.max_discount_paise)
              : null,
          max_uses:
            offerData.max_uses !== null && offerData.max_uses !== undefined
              ? Number(offerData.max_uses)
              : null,
          per_customer_limit: Number(offerData.per_customer_limit || 1),
          active: offerData.active !== undefined ? Boolean(offerData.active) : true,
          starts_at: offerData.starts_at || null,
          ends_at: offerData.ends_at || null,
          target_type: offerData.target_type || "all",
          priority: Number(offerData.priority || 0),
          description: offerData.description || null,
          apply_in_pos: offerData.apply_in_pos === true,
        },
        targets,
      );

      try {
        revalidatePath("/", "layout");
        revalidatePath("/shop");
        revalidatePath("/category/[slug]", "page");
        revalidatePath("/products/[slug]", "page");
      } catch { }

      return ok({ id, message: "Festival offer saved successfully." });
    } else if (entity in schemaFor) {
      const p = z
        .object({
          id: uuid.nullable().default(null),
          data: z.record(z.string(), z.unknown()),
        })
        .strict()
        .parse(input);
      const schema = schemaFor[entity as keyof typeof schemaFor];
      const data = schema.parse(p.data);

      if (
        entity === "store_settings" &&
        "ordering_enabled" in data &&
        data.ordering_enabled &&
        "online_method" in data &&
        data.online_method === "razorpay_upi" &&
        "checkout_mode" in data &&
        data.checkout_mode !== "whatsapp_only" &&
        (!process.env.RAZORPAY_KEY_ID ||
          !process.env.RAZORPAY_KEY_SECRET ||
          !process.env.RAZORPAY_WEBHOOK_SECRET)
      )
        throw new Fault(409, "GATEWAY_NOT_CONFIGURED");

      // If updating a product price, audit the change in product_price_history
      if (entity === "products" && p.id && "price_paise" in data) {
        const db = service();
        const oldProd = await db
          .from("products")
          .select("price_paise,discount_percent")
          .eq("id", p.id)
          .single();

        if (
          oldProd.data &&
          (oldProd.data.price_paise !== data.price_paise ||
            oldProd.data.discount_percent !== data.discount_percent)
        ) {
          try {
            await db.from("product_price_history").insert({
              product_id: p.id,
              old_price_paise: oldProd.data.price_paise,
              new_price_paise: Number(data.price_paise),
              old_discount_percent: oldProd.data.discount_percent || 0,
              new_discount_percent: Number(data.discount_percent || 0),
              change_reason: "Admin dashboard update",
              changed_by: s.user.id,
            });
          } catch { }
        }
      }

      const id = await rpc("admin_save", {
        p_actor: s.user.id,
        p_entity: entity,
        p_id: p.id,
        p_data: data,
      });

      if (
        entity === "products" ||
        entity === "product_categories" ||
        entity === "store_settings" ||
        entity === "banners"
      ) {
        invalidateStoreCache();
        try {
          revalidatePath("/", "layout");
          revalidatePath("/shop");
          revalidatePath("/category/[slug]", "page");
          revalidatePath("/products/[slug]", "page");
        } catch { }
      }

      return ok({ id, message: "Saved." });
    } else throw new Fault(404, "NOT_FOUND");

    return ok({ message: "Saved." });
  } catch (e) {
    return failure(e);
  }
}

export async function DELETE(
  req: Request,
  {
    params,
  }: {
    params: Promise<{
      entity: string;
    }>;
  },
) {
  try {
    origin(req);
    const { entity } = await params;
    if (!(entity in access)) throw new Fault(404, "NOT_FOUND");
    const s = await staff(access[entity]);
    const idParam = new URL(req.url).searchParams.get("id");
    if (!idParam) throw new Fault(400, "ID_REQUIRED");
    const id = uuid.parse(idParam);
    const db = service();

    const deletable = [
      "products",
      "profiles",
      "banners",
      "offers",
      "coupons",
      "employee_leaves",
      "tracking_providers",
    ];
    if (!deletable.includes(entity)) throw new Fault(403, "CANNOT_DELETE");

    let message = "Deleted successfully.";
    let archivedInstead = false;

    if (entity === "profiles") {
      if (id === s.user.id) {
        throw new Fault(403, "CANNOT_DELETE_SELF", "You cannot delete your own account.");
      }
      const { data: target, error: targetErr } = await db
        .from("profiles")
        .select("id,email,role,display_name")
        .eq("id", id)
        .single();
      if (targetErr || !target) throw new Fault(404, "NOT_FOUND");
      if (target.role === "superadmin") {
        throw new Fault(403, "CANNOT_DELETE_SUPERADMIN", "Super Administrator accounts cannot be deleted.");
      }

      // Unlink any employee linked to this login
      await db.from("employees").update({ profile_id: null }).eq("profile_id", id);

      // Check if this user has recorded POS bills
      const { count: posCount } = await db
        .from("pos_sales")
        .select("id", { count: "exact", head: true })
        .eq("cashier_id", id);

      if ((posCount || 0) === 0) {
        const delAuth = await db.auth.admin.deleteUser(id);
        await db.from("profiles").delete().eq("id", id);
        if (!delAuth.error) {
          message = `Staff account "${target.display_name || target.email}" deleted.`;
        } else {
          // Fallback: suspend account if another table references this user
          await db
            .from("profiles")
            .update({ suspended: true, permissions: [] })
            .eq("id", id);
          archivedInstead = true;
          message = `Staff account "${target.display_name || target.email}" suspended (referenced in audit history).`;
        }
      } else {
        await db
          .from("profiles")
          .update({ suspended: true, permissions: [] })
          .eq("id", id);
        archivedInstead = true;
        message = `Staff account "${target.display_name || target.email}" suspended (kept for ${posCount} POS bill record${posCount === 1 ? "" : "s"}).`;
      }
    } else if (entity === "products") {
      // Check if product is linked to completed customer orders or purchases
      const [ordRef, purRef, soldRef] = await Promise.all([
        db.from("order_items").select("id", { count: "exact", head: true }).eq("product_id", id),
        db.from("purchase_items").select("id", { count: "exact", head: true }).eq("product_id", id),
        // Sold at the counter (POS bills keep their saree list inside the bill, so check the sold pieces).
        db.from("product_units").select("id", { count: "exact", head: true }).eq("product_id", id).not("sale_id", "is", null),
      ]);
      const hasOrderHistory =
        (ordRef.count || 0) > 0 ||
        (purRef.count || 0) > 0 ||
        (soldRef.count || 0) > 0;

      if (!hasOrderHistory) {
        // Safe to hard-delete. Clean up all child/dependent records first so no FK errors occur.
        await Promise.allSettled([
          db.from("product_units").delete().eq("product_id", id),
          db.from("inventory_movements").delete().eq("product_id", id),
          db.from("product_price_history").delete().eq("product_id", id),
          db.from("catalog_discounts").delete().eq("target_id", id).eq("scope", "product"),
          db.from("wishlist").delete().eq("product_id", id),
        ]);
        const del = await db.from("products").delete().eq("id", id);
        if (!del.error) {
          message = "Saree permanently deleted.";
        } else {
          // If hard delete still hits an unexpected constraint, soft delete reliably
          const arch = await db
            .from("products")
            .update({ archived: true, published: false })
            .eq("id", id);
          if (arch.error) throw new Fault(503, "DELETE_FAILED");
          archivedInstead = true;
          message = "Saree removed from catalogue (archived).";
        }
      } else {
        // Linked to historical orders: soft delete so receipts remain intact
        const arch = await db
          .from("products")
          .update({ archived: true, published: false })
          .eq("id", id);
        if (arch.error) throw new Fault(503, "DELETE_FAILED");
        archivedInstead = true;
        message = "Saree removed from catalogue (archived for order history).";
        // Also clean up wishlist and product-level discounts. Unsold barcode units are kept (labels hide
        // archived sarees) so the stock count and units still match if the saree is restored.
        await Promise.allSettled([
          db.from("wishlist").delete().eq("product_id", id),
          db.from("catalog_discounts").delete().eq("target_id", id).eq("scope", "product"),
        ]);
      }

      // Revalidate all catalogue routes immediately so changes reflect everywhere
      invalidateStoreCache();
      try {
        revalidatePath("/", "layout");
        revalidatePath("/shop");
        revalidatePath("/category/[slug]", "page");
        revalidatePath("/products/[slug]", "page");
      } catch { }
    } else if (entity === "offers") {
      await deleteOfferWithTargets(id);
      try {
        revalidatePath("/", "layout");
        revalidatePath("/shop");
        revalidatePath("/category/[slug]", "page");
        revalidatePath("/products/[slug]", "page");
      } catch { }
      message = "Festival offer deleted successfully.";
    } else {
      const del = await db.from(entity).delete().eq("id", id);
      if (del.error?.code === "23503" && entity === "product_categories")
        throw new Fault(409, "CATEGORY_IN_USE", "This category still has sarees or subcategories. Move them to another category first.");
      if (del.error) throw new Fault(503, "DELETE_FAILED");
      if (
        entity === "product_categories" ||
        entity === "banners"
      ) {
        invalidateStoreCache();
        try {
          revalidatePath("/", "layout");
          revalidatePath("/shop");
        } catch { }
      }
    }

    try {
      await db.from("audit_log").insert({
        actor_id: s.user.id,
        action: archivedInstead ? `${entity}.archived` : `${entity}.deleted`,
        entity,
        entity_id: id,
        details: {},
      });
    } catch { }

    return ok({ message, archived: archivedInstead });
  } catch (e) {
    return failure(e);
  }
}
