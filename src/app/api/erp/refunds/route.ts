import { z } from "zod";
import { Fault, failure, json, ok, origin, rate, staff } from "@/lib/server";
import { uuid } from "@/lib/schemas";
import { service } from "@/lib/server";
import { fallbackCustomerCode } from "@/lib/customer-code-utils";
import { invalidateStoreCache } from "@/lib/store-cache";

const createRefundSchema = z
  .object({
    action: z.literal("create").optional().default("create"),
    request_key: uuid,
    sale_id: uuid,
    refund_type: z.enum(["full", "partial", "product", "quantity"]),
    refund_reason: z.enum([
      "Product Damaged",
      "Wrong Product",
      "Customer Changed Mind",
      "Other",
    ]),
    remarks: z.string().trim().max(500).optional().default(""),
    refund_method: z.enum(["cash", "upi", "original", "store_credit"]),
    transaction_ref: z.string().trim().max(100).optional().default(""),
    provider_verified: z.boolean().optional().default(false),
    stock_condition: z.enum(["good", "damaged", "not_returned"]),
    items: z
      .array(
        z
          .object({
            product_id: uuid,
            refund_qty: z.number().int().min(1).max(1000),
          })
          .strict(),
      )
      .min(1, "Select at least one saree to refund")
      .max(100),
  })
  .strict();

const completePendingSchema = z
  .object({
    action: z.literal("complete_pending"),
    refund_id: uuid,
    transaction_ref: z.string().trim().min(4, "Enter provider transaction reference (min 4 chars)").max(100),
    provider_verified: z.literal(true),
  })
  .strict();

function istDateBounds(range: string, fromParam: string, toParam: string) {
  const nowIst = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (range === "today") {
    return {
      from: `${nowIst}T00:00:00+05:30`,
      to: `${nowIst}T23:59:59.999+05:30`,
    };
  }
  if (range === "week") {
    const d = new Date(`${nowIst}T00:00:00+05:30`);
    const day = d.getDay();
    const diffToMon = day === 0 ? 6 : day - 1;
    d.setDate(d.getDate() - diffToMon);
    const startIst = d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return {
      from: `${startIst}T00:00:00+05:30`,
      to: `${nowIst}T23:59:59.999+05:30`,
    };
  }
  if (range === "month") {
    return {
      from: `${nowIst.slice(0, 7)}-01T00:00:00+05:30`,
      to: `${nowIst}T23:59:59.999+05:30`,
    };
  }
  if (range === "custom" && fromParam && toParam) {
    return {
      from: `${fromParam}T00:00:00+05:30`,
      to: `${toParam}T23:59:59.999+05:30`,
    };
  }
  return null;
}

export async function GET(req: Request) {
  try {
    const session = await staff("pos");
    const db = service();
    const url = new URL(req.url);
    const saleIdParam = url.searchParams.get("sale_id");

    // 1. Single-invoice refund lookup (when opening Refund modal from Bill History)
    if (saleIdParam) {
      const saleId = uuid.parse(saleIdParam);
      let saleQuery = db.from("pos_sales").select("*").eq("id", saleId);
      if (session.profile.role === "billing") {
        saleQuery = saleQuery.eq("cashier_id", session.user.id);
      }
      const { data: sale, error: sErr } = await saleQuery.maybeSingle();
      if (sErr || !sale) {
        throw new Fault(404, "BILL_NOT_FOUND", "Original invoice not found.");
      }
      if (sale.status === "cancelled") {
        throw new Fault(409, "BILL_CANCELLED", "Cancelled invoices cannot be refunded.");
      }

      let customerCode = "";
      let customerId: string | null = null;
      const cleanPhone = String(sale.customer_phone || "").trim();
      if (cleanPhone.length >= 6) {
        const { data: cust } = await db
          .from("profiles")
          .select("id,customer_code")
          .eq("role", "customer")
          .eq("phone", cleanPhone)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (cust?.id) {
          customerId = String(cust.id);
          customerCode = String(cust.customer_code || "") || fallbackCustomerCode(customerId);
        }
      }

      const { data: prevRefunds, error: refErr } = await db
        .from("pos_refunds")
        .select("*, pos_refund_items(*)")
        .eq("sale_id", saleId)
        .order("created_at", { ascending: false });

      if (refErr?.code === "PGRST205") {
        return ok({
          migration_required: true,
          sale,
          customer: {
            id: customerId,
            customer_code: customerCode,
            name: String(sale.customer_name || "Walk-in Customer"),
            phone: cleanPhone,
          },
          previously_refunded_paise: 0,
          remaining_refundable_paise: sale.status === "returned" ? 0 : Number(sale.total_paise || 0),
          refunded_qty_by_product: {},
          prior_refunds: [],
        });
      }

      const priorList = prevRefunds || [];
      const previouslyRefundedPaise = priorList.reduce(
        (sum, r) => sum + Number(r.total_refund_paise || 0),
        0,
      );
      const qtyByProduct: Record<string, number> = {};
      for (const r of priorList) {
        const lines = Array.isArray(r.pos_refund_items) ? r.pos_refund_items : [];
        for (const li of lines) {
          const pid = String(li.product_id || "");
          if (pid) qtyByProduct[pid] = (qtyByProduct[pid] || 0) + Number(li.refund_qty || 0);
        }
      }

      return ok({
        migration_required: false,
        sale,
        customer: {
          id: customerId,
          customer_code: customerCode,
          name: String(sale.customer_name || "Walk-in Customer"),
          phone: cleanPhone,
        },
        previously_refunded_paise: previouslyRefundedPaise,
        remaining_refundable_paise:
          sale.status === "returned"
            ? 0
            : Math.max(0, Number(sale.total_paise || 0) - previouslyRefundedPaise),
        refunded_qty_by_product: qtyByProduct,
        prior_refunds: priorList,
      });
    }

    // 2. Refund Management dashboard & list
    const range = url.searchParams.get("range") || "all";
    const fromParam = url.searchParams.get("from") || "";
    const toParam = url.searchParams.get("to") || "";
    const statusFilter = url.searchParams.get("status") || "all";
    const searchQ = (url.searchParams.get("q") || "").trim().toLowerCase();

    let allRefundsQuery = db
      .from("pos_refunds")
      .select("*, pos_refund_items(*)")
      .order("created_at", { ascending: false })
      .limit(500);
    if (session.profile.role === "billing") {
      allRefundsQuery = allRefundsQuery.eq("created_by", session.user.id);
    }

    let salesQuery = db
      .from("pos_sales")
      .select("id,number,invoice_no,customer_name,customer_phone,status,total_paise,created_at,tenders")
      .eq("status", "completed")
      .order("number", { ascending: false })
      .limit(100);
    if (session.profile.role === "billing") {
      salesQuery = salesQuery.eq("cashier_id", session.user.id);
    }

    const [{ data: allRefunds, error: listErr }, { data: recentSales }] = await Promise.all([
      allRefundsQuery,
      salesQuery,
    ]);

    if (listErr?.code === "PGRST205") {
      return ok({
        migration_required: true,
        summary: {
          total_refunds: 0,
          total_refund_amount_paise: 0,
          pending_refunds: 0,
          completed_refunds: 0,
        },
        rows: [],
        eligible_bills: [],
      });
    }
    if (listErr) {
      throw new Fault(503, "LOAD_FAILED", "Could not load refunds.");
    }

    const refundsAll = allRefunds || [];
    const refundedBySale = new Map<string, number>();
    for (const r of refundsAll) {
      const sid = String(r.sale_id || "");
      refundedBySale.set(sid, (refundedBySale.get(sid) || 0) + Number(r.total_refund_paise || 0));
    }

    const bounds = istDateBounds(range, fromParam, toParam);
    const filtered = refundsAll.filter((r) => {
      if (bounds) {
        const t = new Date(String(r.created_at || "")).getTime();
        const lo = new Date(bounds.from).getTime();
        const hi = new Date(bounds.to).getTime();
        if (Number.isFinite(lo) && t < lo) return false;
        if (Number.isFinite(hi) && t > hi) return false;
      }
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (searchQ) {
        const hay = `${r.refund_no || ""} ${r.invoice_no || ""} ${r.customer_name || ""} ${r.customer_code || ""} ${r.customer_phone || ""} ${r.refund_reason || ""}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    const summary = {
      total_refunds: filtered.length,
      total_refund_amount_paise: filtered.reduce((s, r) => s + Number(r.total_refund_paise || 0), 0),
      pending_refunds: filtered.filter((r) => r.status === "pending").length,
      completed_refunds: filtered.filter((r) => r.status === "completed").length,
    };

    const eligibleBills = (recentSales || [])
      .map((s) => {
        const prev = refundedBySale.get(String(s.id)) || 0;
        const remaining = Math.max(0, Number(s.total_paise || 0) - prev);
        return {
          ...s,
          previously_refunded_paise: prev,
          remaining_refundable_paise: remaining,
        };
      })
      .filter((s) => s.remaining_refundable_paise > 0);

    return ok({
      migration_required: false,
      summary,
      rows: filtered,
      eligible_bills: eligibleBills,
    });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    origin(req);
    const session = await staff("pos");
    await rate(req, "erp-refund", session.user.id, 60);
    const body = await json(req, 20000);
    const db = service();

    if (
      body &&
      typeof body === "object" &&
      (body as Record<string, unknown>).action === "complete_pending"
    ) {
      const p = completePendingSchema.parse(body);
      const { data: existing, error: fErr } = await db
        .from("pos_refunds")
        .select("*")
        .eq("id", p.refund_id)
        .maybeSingle();

      if (fErr || !existing) {
        throw new Fault(404, "REFUND_NOT_FOUND", "Refund record not found.");
      }
      if (existing.status === "completed") {
        return ok({ refund: existing, message: `Refund ${existing.refund_no} is already completed.` });
      }

      const { data: updated, error: uErr } = await db
        .from("pos_refunds")
        .update({
          status: "completed",
          transaction_ref: p.transaction_ref,
          completed_at: new Date().toISOString(),
        })
        .eq("id", p.refund_id)
        .eq("status", "pending")
        .select("*, pos_refund_items(*)")
        .single();

      if (uErr || !updated) {
        throw new Fault(409, "UPDATE_FAILED", "Could not mark pending refund as completed.");
      }

      try {
        await db.from("audit_log").insert({
          actor_id: session.user.id,
          action: "pos.refund_completed",
          entity: "pos_refunds",
          entity_id: p.refund_id,
          details: {
            refund_no: existing.refund_no,
            transaction_ref: p.transaction_ref,
          },
        });
      } catch {}

      return ok({
        refund: updated,
        message: `Refund ${existing.refund_no} verified and marked Completed.`,
      });
    }

    const p = createRefundSchema.parse(body);
    if (session.profile.role === "billing") {
      const { data: ownSale } = await db
        .from("pos_sales")
        .select("id")
        .eq("id", p.sale_id)
        .eq("cashier_id", session.user.id)
        .maybeSingle();
      if (!ownSale) {
        throw new Fault(403, "FORBIDDEN", "You can only process refunds for bills you created.");
      }
    }

    const { data: refundId, error: rpcErr } = await db.rpc("process_pos_refund", {
      p_actor: session.user.id,
      p_request_key: p.request_key,
      p_sale_id: p.sale_id,
      p_refund_type: p.refund_type,
      p_refund_reason: p.refund_reason,
      p_remarks: p.remarks,
      p_refund_method: p.refund_method,
      p_transaction_ref: p.transaction_ref,
      p_provider_verified: p.provider_verified,
      p_stock_condition: p.stock_condition,
      p_items: p.items,
    });

    if (rpcErr) {
      const msg = rpcErr.message || "";
      if (rpcErr.code === "PGRST202" || /process_pos_refund.*does not exist/i.test(msg)) {
        throw new Fault(
          503,
          "SETUP_REQUIRED",
          "Refund tables need one database update. Run 202612070050_pos_refund_management.sql in the Supabase SQL Editor, then try again.",
        );
      }
      if (msg.includes("REFUND_QTY_EXCEEDS_PURCHASED")) {
        throw new Fault(409, "REFUND_QTY_EXCEEDS_PURCHASED", "Refund quantity exceeds purchased quantity.");
      }
      if (msg.includes("REFUND_EXCEEDS_ELIGIBLE_AMOUNT")) {
        throw new Fault(409, "REFUND_EXCEEDS_ELIGIBLE_AMOUNT", "Refund amount exceeds remaining eligible bill amount.");
      }
      if (msg.includes("ALREADY_FULLY_RETURNED")) {
        throw new Fault(409, "ALREADY_FULLY_RETURNED", "This invoice was already returned.");
      }
      throw new Fault(409, "REFUND_FAILED", msg || "Could not process refund.");
    }

    if (p.stock_condition === "good") {
      invalidateStoreCache();
    }

    const { data: refundRow } = await db
      .from("pos_refunds")
      .select("*, pos_refund_items(*)")
      .eq("id", String(refundId))
      .single();

    return ok({
      refund: refundRow,
      message:
        refundRow?.status === "pending"
          ? `Refund ${refundRow.refund_no} recorded as Pending until external payout is verified.`
          : `Refund ${refundRow?.refund_no || ""} completed.`,
    });
  } catch (e) {
    return failure(e);
  }
}

export async function DELETE(req: Request) {
  try {
    origin(req);
    const session = await staff("pos");
    if (session.profile.role !== "superadmin") {
      throw new Fault(403, "FORBIDDEN", "Only superadmin can delete refunds.");
    }
    await rate(req, "erp-refund-delete", session.user.id, 30);

    const url = new URL(req.url);
    const refundId = uuid.parse(url.searchParams.get("id"));
    const db = service();

    const { data: refund, error: fetchErr } = await db
      .from("pos_refunds")
      .select("*, pos_refund_items(*)")
      .eq("id", refundId)
      .maybeSingle();

    if (fetchErr || !refund) {
      throw new Fault(404, "REFUND_NOT_FOUND", "Refund record not found.");
    }

    const refundItems = Array.isArray(refund.pos_refund_items)
      ? (refund.pos_refund_items as Array<{ product_id?: string; refund_qty?: number }>)
      : [];

    let stockReversed = false;
    if (refund.stock_condition === "good" || refund.stock_condition === "damaged") {
      for (const item of refundItems) {
        const pid = typeof item.product_id === "string" ? item.product_id : "";
        const qty = Number(item.refund_qty || 0);
        if (!pid || qty <= 0) continue;

        const { data: prod } = await db
          .from("products")
          .select("id, stock_on_hand, reserved, damaged_stock_on_hand")
          .eq("id", pid)
          .maybeSingle();

        if (!prod) continue;

        if (refund.stock_condition === "good") {
          const available = Math.max(0, Number(prod.stock_on_hand || 0) - Number(prod.reserved || 0));
          const deduct = Math.min(qty, available);
          if (deduct > 0) {
            await db
              .from("products")
              .update({
                stock_on_hand: Number(prod.stock_on_hand || 0) - deduct,
                updated_at: new Date().toISOString(),
              })
              .eq("id", pid);
            await db.from("inventory_movements").insert({
              product_id: pid,
              actor_id: session.user.id,
              delta: -deduct,
              reason: `Deleted POS refund ${refund.refund_no} / ${refund.invoice_no}`,
            });
            stockReversed = true;
          }
        } else if (refund.stock_condition === "damaged") {
          const damaged = Math.max(0, Number(prod.damaged_stock_on_hand || 0));
          const deduct = Math.min(qty, damaged);
          if (deduct > 0) {
            await db
              .from("products")
              .update({
                damaged_stock_on_hand: damaged - deduct,
                updated_at: new Date().toISOString(),
              })
              .eq("id", pid);
            await db.from("inventory_movements").insert({
              product_id: pid,
              actor_id: session.user.id,
              delta: 0,
              reason: `Deleted POS refund (damaged -${deduct}) ${refund.refund_no} / ${refund.invoice_no}`,
            });
          }
        }
      }
    }

    if (stockReversed) {
      invalidateStoreCache();
    }

    await db.from("store_credits").delete().eq("refund_id", refundId);
    await db.from("pos_refund_items").delete().eq("refund_id", refundId);

    const { error: delErr } = await db.from("pos_refunds").delete().eq("id", refundId);
    if (delErr) {
      throw new Fault(409, "DELETE_FAILED", `Could not delete refund: ${delErr.message}`);
    }

    try {
      await db.from("audit_log").insert({
        actor_id: session.user.id,
        action: "pos.refund_deleted",
        entity: "pos_refunds",
        entity_id: refundId,
        details: {
          refund_no: refund.refund_no,
          invoice_no: refund.invoice_no,
          total_refund_paise: refund.total_refund_paise,
          refund,
        },
      });
    } catch {}

    return ok({
      deleted: true,
      refund_no: refund.refund_no,
      message: `Refund ${refund.refund_no} deleted.`,
    });
  } catch (e) {
    return failure(e);
  }
}
