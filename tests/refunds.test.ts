import { test } from "node:test";
import assert from "node:assert/strict";
import { calculatePosRefund } from "../src/lib/pos-refund";

const multiItems = [
  { product_id: "p1", sku: "SKU-1", name: "Kanchipuram Silk", quantity: 2, unit_paise: 500000 },
  { product_id: "p2", sku: "SKU-2", name: "Cotton Saree", quantity: 1, unit_paise: 200000 },
];

test("full refund calculates exact original invoice total including discount and GST", () => {
  // Subtotal: 12,000 Rs (1,200,000), Discount: 1,000 Rs (100,000), Net: 11,000 Rs, 5% GST: 550 Rs (55,000), Total: 11,550 Rs (1,155,000)
  const res = calculatePosRefund({
    invoiceItems: multiItems,
    invoiceSubtotalPaise: 1200000,
    invoiceDiscountPaise: 100000,
    invoiceTaxPaise: 55000,
    invoiceTotalPaise: 1155000,
    previouslyRefundedQtyByProduct: {},
    previouslyRefundedTotalPaise: 0,
    requestedLines: [
      { product_id: "p1", refund_qty: 2 },
      { product_id: "p2", refund_qty: 1 },
    ],
  });

  assert.equal(res.is_full_remainder, true);
  assert.equal(res.subtotal_refund_paise, 1200000);
  assert.equal(res.discount_adjustment_paise, 100000);
  assert.equal(res.tax_adjustment_paise, 55000);
  assert.equal(res.total_refund_paise, 1155000);
});

test("partial and quantity-wise refunds allocate discount and GST proportionally and cap at remaining", () => {
  const firstPartial = calculatePosRefund({
    invoiceItems: multiItems,
    invoiceSubtotalPaise: 1200000,
    invoiceDiscountPaise: 100000,
    invoiceTaxPaise: 55000,
    invoiceTotalPaise: 1155000,
    previouslyRefundedQtyByProduct: {},
    previouslyRefundedTotalPaise: 0,
    requestedLines: [{ product_id: "p1", refund_qty: 1 }],
  });

  assert.equal(firstPartial.is_full_remainder, false);
  assert.equal(firstPartial.subtotal_refund_paise, 500000);
  assert.ok(firstPartial.discount_adjustment_paise > 0);
  assert.ok(firstPartial.tax_adjustment_paise > 0);
  assert.ok(firstPartial.total_refund_paise < 1155000);

  // Remaining refund for rest of bill clears exact remainder down to 1 paisa
  const remainder = calculatePosRefund({
    invoiceItems: multiItems,
    invoiceSubtotalPaise: 1200000,
    invoiceDiscountPaise: 100000,
    invoiceTaxPaise: 55000,
    invoiceTotalPaise: 1155000,
    previouslyRefundedQtyByProduct: { p1: 1 },
    previouslyRefundedTotalPaise: firstPartial.total_refund_paise,
    requestedLines: [
      { product_id: "p1", refund_qty: 1 },
      { product_id: "p2", refund_qty: 1 },
    ],
  });

  assert.equal(remainder.is_full_remainder, true);
  assert.equal(firstPartial.total_refund_paise + remainder.total_refund_paise, 1155000);
});

test("quantity exceeding purchased remaining is clamped safely to remaining quantity", () => {
  const res = calculatePosRefund({
    invoiceItems: multiItems,
    invoiceSubtotalPaise: 1200000,
    invoiceDiscountPaise: 0,
    invoiceTaxPaise: 0,
    invoiceTotalPaise: 1200000,
    previouslyRefundedQtyByProduct: { p1: 1 },
    previouslyRefundedTotalPaise: 500000,
    requestedLines: [{ product_id: "p1", refund_qty: 5 }],
  });

  const p1 = res.lines.find((l) => l.product_id === "p1")!;
  assert.equal(p1.remaining_qty, 1);
  assert.equal(p1.refund_qty, 1);
  assert.equal(res.total_refund_paise, 500000);
});
