export type RefundType = "full" | "partial" | "product" | "quantity";
export type RefundReason =
  | "Product Damaged"
  | "Wrong Product"
  | "Customer Changed Mind"
  | "Other";
export type RefundMethod = "cash" | "upi" | "original" | "store_credit";
export type StockCondition = "good" | "damaged" | "not_returned";

export type InvoiceLineInput = {
  product_id: string;
  sku?: string;
  barcode?: string;
  name: string;
  quantity: number;
  unit_paise: number;
  line_paise?: number;
  colours?: unknown[];
};

export type RefundLineRequest = {
  product_id: string;
  refund_qty: number;
};

export type CalculatedRefundLine = {
  product_id: string;
  sku: string;
  barcode: string;
  name: string;
  purchased_qty: number;
  previously_refunded_qty: number;
  remaining_qty: number;
  refund_qty: number;
  unit_paise: number;
  subtotal_paise: number;
  discount_share_paise: number;
  tax_share_paise: number;
  line_refund_paise: number;
};

export type CalculatedRefundSummary = {
  lines: CalculatedRefundLine[];
  subtotal_refund_paise: number;
  discount_adjustment_paise: number;
  tax_adjustment_paise: number;
  total_refund_paise: number;
  remaining_bill_paise: number;
  is_full_remainder: boolean;
};

export function calculatePosRefund(opts: {
  invoiceItems: InvoiceLineInput[];
  invoiceSubtotalPaise: number;
  invoiceDiscountPaise: number;
  invoiceTaxPaise: number;
  invoiceTotalPaise: number;
  previouslyRefundedQtyByProduct: Record<string, number>;
  previouslyRefundedTotalPaise: number;
  requestedLines: RefundLineRequest[];
}): CalculatedRefundSummary {
  const remainingBillPaise = Math.max(
    0,
    opts.invoiceTotalPaise - opts.previouslyRefundedTotalPaise,
  );
  const reqMap = new Map<string, number>();
  for (const r of opts.requestedLines) {
    if (r.refund_qty > 0) {
      reqMap.set(r.product_id, (reqMap.get(r.product_id) || 0) + r.refund_qty);
    }
  }

  let subtotalRefund = 0;
  let allRemainingCleared = opts.invoiceItems.length > 0;

  const baseLines = opts.invoiceItems.map((item) => {
    const pid = String(item.product_id);
    const purchased = Math.max(0, Number(item.quantity || 0));
    const prevQty = Math.max(0, Number(opts.previouslyRefundedQtyByProduct[pid] || 0));
    const remQty = Math.max(0, purchased - prevQty);
    const reqQty = Math.min(remQty, Math.max(0, Number(reqMap.get(pid) || 0)));
    if (prevQty + reqQty < purchased) {
      allRemainingCleared = false;
    }
    const unitPaise = Math.max(0, Number(item.unit_paise || 0));
    const lineSub = unitPaise * reqQty;
    subtotalRefund += lineSub;

    return {
      product_id: pid,
      sku: String(item.sku || ""),
      barcode: String(item.barcode || item.sku || ""),
      name: String(item.name || ""),
      purchased_qty: purchased,
      previously_refunded_qty: prevQty,
      remaining_qty: remQty,
      refund_qty: reqQty,
      unit_paise: unitPaise,
      subtotal_paise: lineSub,
    };
  });

  let discountAdj = 0;
  let taxAdj = 0;
  let totalRefund = 0;

  if (subtotalRefund > 0) {
    if (allRemainingCleared) {
      totalRefund = remainingBillPaise;
      discountAdj =
        opts.invoiceSubtotalPaise > 0
          ? Math.round((opts.invoiceDiscountPaise * subtotalRefund) / opts.invoiceSubtotalPaise)
          : 0;
      taxAdj = Math.max(0, totalRefund - Math.max(0, subtotalRefund - discountAdj));
    } else {
      if (opts.invoiceSubtotalPaise > 0 && opts.invoiceDiscountPaise > 0) {
        discountAdj = Math.round(
          (opts.invoiceDiscountPaise * subtotalRefund) / opts.invoiceSubtotalPaise,
        );
      }
      const netSaleSub = Math.max(1, opts.invoiceSubtotalPaise - opts.invoiceDiscountPaise);
      if (opts.invoiceTaxPaise > 0) {
        taxAdj = Math.round(
          (opts.invoiceTaxPaise * Math.max(0, subtotalRefund - discountAdj)) / netSaleSub,
        );
      }
      totalRefund = Math.min(
        remainingBillPaise,
        Math.max(1, subtotalRefund - discountAdj + taxAdj),
      );
    }
  }

  const lines: CalculatedRefundLine[] = baseLines.map((l) => {
    const shareDisc =
      subtotalRefund > 0 ? Math.round((discountAdj * l.subtotal_paise) / subtotalRefund) : 0;
    const shareTax =
      subtotalRefund > 0 ? Math.round((taxAdj * l.subtotal_paise) / subtotalRefund) : 0;
    return {
      ...l,
      discount_share_paise: shareDisc,
      tax_share_paise: shareTax,
      line_refund_paise:
        l.refund_qty > 0 ? Math.max(0, l.subtotal_paise - shareDisc + shareTax) : 0,
    };
  });

  return {
    lines,
    subtotal_refund_paise: subtotalRefund,
    discount_adjustment_paise: discountAdj,
    tax_adjustment_paise: taxAdj,
    total_refund_paise: totalRefund,
    remaining_bill_paise: remainingBillPaise,
    is_full_remainder: allRemainingCleared && subtotalRefund > 0,
  };
}
