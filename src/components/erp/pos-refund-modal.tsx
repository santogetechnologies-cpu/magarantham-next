'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { money } from '@/lib/core';
import { Icon } from '@/components/icon';
import {
  calculatePosRefund,
  type RefundMethod,
  type RefundReason,
  type RefundType,
  type StockCondition,
} from '@/lib/pos-refund';

type Row = Record<string, any>;

const REFUND_REASONS: RefundReason[] = [
  'Product Damaged',
  'Wrong Product',
  'Customer Changed Mind',
  'Other',
];

const STOCK_CONDITIONS: Array<{ value: StockCondition; label: string; desc: string }> = [
  {
    value: 'good',
    label: 'Good Condition – Return to Available Stock',
    desc: 'Restores sellable stock count and logs inventory return once.',
  },
  {
    value: 'damaged',
    label: 'Damaged Condition – Move to Damaged Stock',
    desc: 'Records returned item in damaged stock without adding to sellable stock.',
  },
  {
    value: 'not_returned',
    label: 'Not Returned – Do Not Increase Stock',
    desc: 'Customer kept the item or no physical return received; stock unchanged.',
  },
];

export function downloadRefundReceiptHtml(refund: Row) {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const items = Array.isArray(refund.pos_refund_items) ? refund.pos_refund_items : [];
  const rowsHtml = items
    .map(
      (i: Row, idx: number) => `<tr>
        <td style="text-align:center;padding:5px 4px;">${idx + 1}</td>
        <td style="padding:5px 4px;"><strong>${esc(i.product_name)}</strong>${i.sku ? `<br/><small style="color:#666;">SKU: ${esc(i.sku)}</small>` : ''}</td>
        <td style="text-align:center;padding:5px 4px;">${Number(i.refund_qty || 0)}</td>
        <td style="text-align:right;padding:5px 4px;">${esc(money(Number(i.unit_price_paise || 0)))}</td>
        <td style="text-align:right;font-weight:700;padding:5px 4px;">${esc(money(Number(i.line_refund_paise || 0)))}</td>
      </tr>`,
    )
    .join('');

  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(refund.refund_no || 'Refund-Receipt')}</title><style>
    @page { margin: 8mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111; max-width: 440px; margin: 0 auto; padding: 14px; font-size: 12.5px; line-height: 1.5; }
    h1 { color: #800020; font-size: 18px; margin: 0 0 2px; text-align: center; }
    .sub { text-align: center; font-size: 12px; color: #555; margin-bottom: 10px; }
    .badge { text-align: center; font-weight: 700; border-top: 1px dashed #666; border-bottom: 1px dashed #666; padding: 5px 0; margin: 8px 0; letter-spacing: 1px; }
    .meta { display: flex; justify-content: space-between; margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 12px; }
    th { border-top: 1px solid #222; border-bottom: 1px solid #222; background: #FAF5EE; padding: 5px 4px; text-align: left; font-size: 11px; }
    td { border-bottom: 1px dashed #eee; }
    .grand { display: flex; justify-content: space-between; background: #FAF5EE; border: 1px solid #800020; border-radius: 6px; padding: 8px 10px; color: #800020; font-size: 15px; font-weight: 800; margin-top: 8px; }
  </style></head><body>
    <h1>MAGARANTHAM SILKS</h1>
    <div class="sub">Customer Refund Voucher</div>
    <div class="badge">REFUND RECEIPT (${esc(String(refund.status || '').toUpperCase())})</div>
    <div class="meta"><span><strong>Refund ID:</strong> ${esc(refund.refund_no)}</span><span><strong>Date:</strong> ${esc(new Date(String(refund.created_at || Date.now())).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }))}</span></div>
    <div class="meta"><span><strong>Original Bill:</strong> ${esc(refund.invoice_no)}</span><span><strong>Method:</strong> ${esc(String(refund.refund_method || '').toUpperCase())}</span></div>
    <div class="meta"><span><strong>Customer:</strong> ${esc(refund.customer_name || 'Walk-in Customer')}</span><span><strong>ID:</strong> ${esc(refund.customer_code || 'Walk-in')}</span></div>
    ${refund.customer_phone ? `<div class="meta"><span><strong>Mobile:</strong> ${esc(refund.customer_phone)}</span></div>` : ''}
    <div class="meta"><span><strong>Reason:</strong> ${esc(refund.refund_reason)}</span></div>
    ${refund.transaction_ref ? `<div class="meta"><span><strong>Ref:</strong> ${esc(refund.transaction_ref)}</span></div>` : ''}
    <table>
      <thead><tr><th style="width:24px;text-align:center;">#</th><th>Saree</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Rate</th><th style="text-align:right;">Refund</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="meta"><span>Subtotal Refund</span><b>${esc(money(Number(refund.subtotal_refund_paise || 0)))}</b></div>
    ${Number(refund.discount_adjustment_paise || 0) > 0 ? `<div class="meta"><span>Discount Adjustment</span><b>−${esc(money(Number(refund.discount_adjustment_paise)))}</b></div>` : ''}
    ${Number(refund.tax_adjustment_paise || 0) > 0 ? `<div class="meta"><span>Tax / GST Adjustment</span><b>+${esc(money(Number(refund.tax_adjustment_paise)))}</b></div>` : ''}
    <div class="grand"><span>FINAL REFUND AMOUNT</span><span>${esc(money(Number(refund.total_refund_paise || 0)))}</span></div>
    ${refund.remarks ? `<p style="font-size:11.5px;color:#555;margin-top:10px;"><strong>Remarks:</strong> ${esc(refund.remarks)}</p>` : ''}
  </body></html>`;

  const w = window.open('', '_blank', 'width=560,height=760');
  if (!w) {
    window.print();
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 180);
}

export function PosRefundModal({
  saleId,
  onClose,
  onRefundCompleted,
}: {
  saleId: string;
  onClose: () => void;
  onRefundCompleted: (refund: Row) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [sale, setSale] = useState<Row | null>(null);
  const [customer, setCustomer] = useState<Row>({});
  const [prevRefundedPaise, setPrevRefundedPaise] = useState(0);
  const [remainingPaise, setRemainingPaise] = useState(0);
  const [refundedQtyMap, setRefundedQtyMap] = useState<Record<string, number>>({});

  const [step, setStep] = useState<'details' | 'preview' | 'receipt'>('details');
  const [refundType, setRefundType] = useState<RefundType>('full');
  const [qtyByProduct, setQtyByProduct] = useState<Record<string, number>>({});
  const [refundReason, setRefundReason] = useState<RefundReason>('Customer Changed Mind');
  const [remarks, setRemarks] = useState('');
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('cash');
  const [transactionRef, setTransactionRef] = useState('');
  const [providerVerified, setProviderVerified] = useState(false);
  const [stockCondition, setStockCondition] = useState<StockCondition>('good');

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [completedRefund, setCompletedRefund] = useState<Row | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api<Row>(`/api/erp/refunds?sale_id=${encodeURIComponent(saleId)}`)
      .then((res) => {
        if (!active) return;
        setMigrationRequired(Boolean(res.migration_required));
        setSale(res.sale || null);
        setCustomer(res.customer || {});
        setPrevRefundedPaise(Number(res.previously_refunded_paise || 0));
        setRemainingPaise(Number(res.remaining_refundable_paise || 0));
        const qMap = (res.refunded_qty_by_product || {}) as Record<string, number>;
        setRefundedQtyMap(qMap);

        const items = Array.isArray(res.sale?.items) ? res.sale.items : [];
        const initQty: Record<string, number> = {};
        for (const it of items) {
          const pid = String(it.product_id || '');
          const rem = Math.max(0, Number(it.quantity || 0) - Number(qMap[pid] || 0));
          initQty[pid] = rem;
        }
        setQtyByProduct(initQty);
        if (Number(res.previously_refunded_paise || 0) > 0) {
          setRefundType('partial');
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message || 'Could not load invoice for refund.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [saleId]);

  const invoiceItems = useMemo(
    () => (Array.isArray(sale?.items) ? sale.items : []),
    [sale],
  );

  function applyRefundTypePreset(nextType: RefundType) {
    setRefundType(nextType);
    const nextQty: Record<string, number> = {};
    for (const it of invoiceItems) {
      const pid = String(it.product_id || '');
      const rem = Math.max(0, Number(it.quantity || 0) - Number(refundedQtyMap[pid] || 0));
      nextQty[pid] = nextType === 'full' ? rem : 0;
    }
    setQtyByProduct(nextQty);
    setRequestKey(crypto.randomUUID());
  }

  const calc = useMemo(() => {
    if (!sale) return null;
    const requestedLines = Object.entries(qtyByProduct)
      .filter(([, q]) => q > 0)
      .map(([product_id, refund_qty]) => ({ product_id, refund_qty }));

    return calculatePosRefund({
      invoiceItems,
      invoiceSubtotalPaise: Number(sale.subtotal_paise || 0),
      invoiceDiscountPaise: Number(sale.discount_paise || 0),
      invoiceTaxPaise: Number(sale.tax_paise || 0),
      invoiceTotalPaise: Number(sale.total_paise || 0),
      previouslyRefundedQtyByProduct: refundedQtyMap,
      previouslyRefundedTotalPaise: prevRefundedPaise,
      requestedLines,
    });
  }, [sale, invoiceItems, qtyByProduct, refundedQtyMap, prevRefundedPaise]);

  const selectedCount = (calc?.lines || []).filter((l) => l.refund_qty > 0).length;

  async function handleConfirmRefund() {
    if (submittingRef.current || !calc || calc.total_refund_paise <= 0) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      const itemsPayload = calc.lines
        .filter((l) => l.refund_qty > 0)
        .map((l) => ({
          product_id: l.product_id,
          refund_qty: l.refund_qty,
        }));

      const res = await api<Row>('/api/erp/refunds', {
        action: 'create',
        request_key: requestKey,
        sale_id: saleId,
        refund_type: refundType,
        refund_reason: refundReason,
        remarks: remarks.trim(),
        refund_method: refundMethod,
        transaction_ref: transactionRef.trim(),
        provider_verified: refundMethod === 'upi' || refundMethod === 'original' ? providerVerified : true,
        stock_condition: stockCondition,
        items: itemsPayload,
      });

      setCompletedRefund(res.refund);
      setStep('receipt');
      onRefundCompleted(res.refund);
    } catch (e) {
      setError((e as Error).message || 'Could not process refund.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="cat-modal-backdrop luxury-admin-shell"
      role="dialog"
      aria-modal="true"
      aria-label="Process POS Refund"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="cat-modal-card"
        style={{ maxWidth: 880, width: '96%', maxHeight: '92vh', overflowY: 'auto', padding: 24 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            borderBottom: '1px solid #EAD5C0',
            paddingBottom: 14,
            marginBottom: 16,
          }}
        >
          <div>
            <span className="modal-eyebrow">
              {step === 'details'
                ? '✦ STEP 1: REFUND DETAILS'
                : step === 'preview'
                  ? '✦ STEP 2: REFUND PREVIEW & STOCK DISPOSITION'
                  : '✦ REFUND RECEIPT'}
            </span>
            <h3 style={{ margin: '4px 0 0', fontFamily: 'var(--serif)', color: '#800020', fontSize: 22 }}>
              {sale ? `Refund for ${sale.invoice_no}` : 'Process Customer Refund'}
            </h3>
          </div>
          <button
            type="button"
            className="cat-close-btn"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close refund modal"
          >
            ✕
          </button>
        </div>

        {loading ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#6B4F47' }}>
            Loading invoice and customer refund eligibility…
          </div>
        ) : migrationRequired ? (
          <div className="modal-error-banner" role="alert">
            Refund tables have not been created yet. Run{' '}
            <code>supabase/migrations/202612070050_pos_refund_management.sql</code> in your Supabase SQL Editor first.
          </div>
        ) : !sale ? (
          <div className="modal-error-banner" role="alert">
            {error || 'Invoice not found.'}
          </div>
        ) : (
          <>
            {error && (
              <div className="modal-error-banner" role="alert" style={{ marginBottom: 14 }}>
                {error}
              </div>
            )}

            {/* Invoice & Customer Summary Strip */}
            {step !== 'receipt' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: 10,
                  background: '#FAF5EE',
                  border: '1px solid #EAD5C0',
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 16,
                  fontSize: 13,
                }}
              >
                <div>
                  <span style={{ display: 'block', fontSize: 11, color: '#7A625E' }}>Original Invoice</span>
                  <strong style={{ color: '#800020' }}>{sale.invoice_no}</strong>
                </div>
                <div>
                  <span style={{ display: 'block', fontSize: 11, color: '#7A625E' }}>Customer</span>
                  <strong>{customer.name || sale.customer_name || 'Walk-in Customer'}</strong>
                  <div style={{ fontSize: 11.5, color: '#6B4F47' }}>
                    {customer.customer_code || 'Walk-in'}{customer.phone ? ` · ${customer.phone}` : ''}
                  </div>
                </div>
                <div>
                  <span style={{ display: 'block', fontSize: 11, color: '#7A625E' }}>Original Bill Amount</span>
                  <strong>{money(Number(sale.total_paise || 0))}</strong>
                </div>
                <div>
                  <span style={{ display: 'block', fontSize: 11, color: '#7A625E' }}>Previously Refunded</span>
                  <strong style={{ color: prevRefundedPaise > 0 ? '#B45309' : '#374151' }}>
                    {money(prevRefundedPaise)}
                  </strong>
                </div>
                <div>
                  <span style={{ display: 'block', fontSize: 11, color: '#7A625E' }}>Eligible Remaining</span>
                  <strong style={{ color: '#15803D' }}>{money(remainingPaise)}</strong>
                </div>
              </div>
            )}

            {remainingPaise <= 0 && step !== 'receipt' ? (
              <div className="modal-error-banner" role="alert">
                This bill has already been 100% refunded and has no remaining eligible refund balance.
              </div>
            ) : step === 'details' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Refund Type */}
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#6B4F47', marginBottom: 6 }}>
                    Refund Type
                  </label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(
                      [
                        ['full', 'Full Refund'],
                        ['partial', 'Partial Refund'],
                        ['product', 'Product-wise Refund'],
                        ['quantity', 'Quantity-wise Refund'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`button mini-btn ${refundType === val ? '' : 'outline-btn'}`}
                        onClick={() => applyRefundTypePreset(val)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Product & Quantity Selection */}
                <div style={{ overflowX: 'auto', border: '1px solid #EAD5C0', borderRadius: 10 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: '#FAF3EA', borderBottom: '1px solid #EAD5C0' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Saree</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Unit Price</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Purchased</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Prev. Refunded</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Refund Qty</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Est. Refund</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(calc?.lines || []).map((l) => (
                        <tr key={l.product_id} style={{ borderBottom: '1px solid #F3E8DC' }}>
                          <td style={{ padding: '8px 10px' }}>
                            <strong>{l.name}</strong>
                            {l.sku && (
                              <div style={{ fontSize: 11, color: '#7A625E' }}>SKU: {l.sku}</div>
                            )}
                          </td>
                          <td style={{ padding: '8px 10px', textAlign: 'right' }}>{money(l.unit_paise)}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>{l.purchased_qty}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', color: l.previously_refunded_qty > 0 ? '#B45309' : '#7A625E' }}>
                            {l.previously_refunded_qty}
                          </td>
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <input
                              type="number"
                              min={0}
                              max={l.remaining_qty}
                              disabled={l.remaining_qty <= 0 || refundType === 'full'}
                              value={l.refund_qty}
                              onChange={(e) => {
                                const next = Math.max(0, Math.min(l.remaining_qty, Math.trunc(Number(e.target.value) || 0)));
                                setQtyByProduct((old) => ({ ...old, [l.product_id]: next }));
                                setRequestKey(crypto.randomUUID());
                              }}
                              style={{ width: 66, textAlign: 'center', height: 34 }}
                              aria-label={`Refund quantity for ${l.name}`}
                            />
                          </td>
                          <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: '#800020' }}>
                            {money(l.line_refund_paise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Calculation Breakdown */}
                {calc && calc.subtotal_refund_paise > 0 && (
                  <div
                    style={{
                      background: '#FFFDF9',
                      border: '1px solid #EAD5C0',
                      borderRadius: 10,
                      padding: 12,
                      fontSize: 13,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: 10,
                    }}
                  >
                    <div>
                      <span style={{ color: '#7A625E', display: 'block', fontSize: 11 }}>Items Subtotal</span>
                      <strong>{money(calc.subtotal_refund_paise)}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#7A625E', display: 'block', fontSize: 11 }}>Discount Adjustment</span>
                      <strong style={{ color: '#15803D' }}>−{money(calc.discount_adjustment_paise)}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#7A625E', display: 'block', fontSize: 11 }}>Tax / GST Adjustment</span>
                      <strong>+{money(calc.tax_adjustment_paise)}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#7A625E', display: 'block', fontSize: 11 }}>Final Refund Amount</span>
                      <strong style={{ fontSize: 17, color: '#800020' }}>{money(calc.total_refund_paise)}</strong>
                    </div>
                  </div>
                )}

                {/* Reason, Payment Method, Stock Condition */}
                <div className="row-inputs-2">
                  <label className="input-group">
                    <span>Refund Reason *</span>
                    <select
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value as RefundReason)}
                    >
                      {REFUND_REASONS.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <label className="input-group">
                    <span>Refund Payment Method *</span>
                    <select
                      value={refundMethod}
                      onChange={(e) => {
                        setRefundMethod(e.target.value as RefundMethod);
                        setProviderVerified(false);
                      }}
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="original">Original Payment Method</option>
                      <option value="store_credit">Store Credit</option>
                    </select>
                  </label>
                </div>

                {(refundMethod === 'upi' || refundMethod === 'original') && (
                  <div
                    style={{
                      background: '#FFF7EB',
                      border: '1px solid #E5C896',
                      borderRadius: 10,
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <label className="input-group" style={{ margin: 0 }}>
                      <span>Provider Transaction / UTR Reference</span>
                      <input
                        value={transactionRef}
                        onChange={(e) => setTransactionRef(e.target.value)}
                        placeholder="Enter verified UPI / bank refund ref (leave blank to save as Pending)"
                      />
                    </label>
                    <label className="checkbox-item" style={{ fontSize: 12.5, margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={providerVerified}
                        onChange={(e) => setProviderVerified(e.target.checked)}
                      />
                      <span>
                        I have verified that the external UPI/Card provider refund succeeded (otherwise status remains <strong>Pending</strong>).
                      </span>
                    </label>
                  </div>
                )}

                <label className="input-group">
                  <span>Remarks (Optional)</span>
                  <input
                    value={remarks}
                    maxLength={500}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Additional notes about this refund or return..."
                  />
                </label>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                  <button type="button" className="button outline-btn" onClick={onClose}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="button"
                    disabled={!calc || selectedCount === 0 || calc.total_refund_paise <= 0}
                    onClick={() => setStep('preview')}
                  >
                    Review Refund Preview →
                  </button>
                </div>
              </div>
            ) : step === 'preview' && calc ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div
                  style={{
                    background: '#FFF7EB',
                    border: '1px solid #E5C896',
                    borderRadius: 10,
                    padding: 12,
                    fontSize: 13,
                    color: '#7A4B10',
                  }}
                >
                  <strong>Preview Only:</strong> No refund has been processed and stock has not been changed yet. Select the returned saree condition and confirm below.
                </div>

                {/* Selected Items Summary */}
                <div style={{ border: '1px solid #EAD5C0', borderRadius: 10, overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: '#FAF3EA', borderBottom: '1px solid #EAD5C0' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Selected Saree</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Qty</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Unit Price</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Line Refund</th>
                      </tr>
                    </thead>
                    <tbody>
                      {calc.lines
                        .filter((l) => l.refund_qty > 0)
                        .map((l) => (
                          <tr key={l.product_id} style={{ borderBottom: '1px solid #F3E8DC' }}>
                            <td style={{ padding: '8px 10px' }}>
                              <strong>{l.name}</strong>
                              {l.sku && <div style={{ fontSize: 11, color: '#7A625E' }}>SKU: {l.sku}</div>}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'center', fontWeight: 700 }}>{l.refund_qty}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right' }}>{money(l.unit_paise)}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>{money(l.line_refund_paise)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>

                {/* Financial + Method Preview */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: 10,
                    background: '#FAF5EE',
                    border: '1px solid #EAD5C0',
                    borderRadius: 10,
                    padding: 12,
                    fontSize: 13,
                  }}
                >
                  <div>
                    <span style={{ color: '#7A625E', fontSize: 11, display: 'block' }}>Reason</span>
                    <strong>{refundReason}</strong>
                    {remarks && <div style={{ fontSize: 11.5, color: '#6B4F47' }}>{remarks}</div>}
                  </div>
                  <div>
                    <span style={{ color: '#7A625E', fontSize: 11, display: 'block' }}>Refund Method</span>
                    <strong>{refundMethod.replace('_', ' ').toUpperCase()}</strong>
                    {(refundMethod === 'upi' || refundMethod === 'original') && (!providerVerified || transactionRef.trim().length < 4) && (
                      <div style={{ fontSize: 11, color: '#B45309' }}>Will save as Pending until provider ref verified</div>
                    )}
                  </div>
                  <div>
                    <span style={{ color: '#7A625E', fontSize: 11, display: 'block' }}>Discount / Tax Adj.</span>
                    <strong>−{money(calc.discount_adjustment_paise)} / +{money(calc.tax_adjustment_paise)}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#7A625E', fontSize: 11, display: 'block' }}>Final Refund Amount</span>
                    <strong style={{ fontSize: 20, color: '#800020' }}>{money(calc.total_refund_paise)}</strong>
                  </div>
                </div>

                {/* Stock Management Disposition */}
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#800020', marginBottom: 8 }}>
                    Returned Saree Stock Condition *
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {STOCK_CONDITIONS.map((opt) => (
                      <label
                        key={opt.value}
                        style={{
                          display: 'flex',
                          gap: 10,
                          alignItems: 'flex-start',
                          padding: 10,
                          borderRadius: 10,
                          border: stockCondition === opt.value ? '1.5px solid #800020' : '1px solid #EAD5C0',
                          background: stockCondition === opt.value ? '#FFF9F2' : '#FFFFFF',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="radio"
                          name="stock_condition"
                          value={opt.value}
                          checked={stockCondition === opt.value}
                          onChange={() => setStockCondition(opt.value)}
                          style={{ marginTop: 3 }}
                        />
                        <div>
                          <strong style={{ fontSize: 13, color: '#2E1818' }}>{opt.label}</strong>
                          <div style={{ fontSize: 12, color: '#6B4F47' }}>{opt.desc}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                  <button
                    type="button"
                    className="button outline-btn"
                    disabled={submitting}
                    onClick={() => setStep('details')}
                  >
                    ← Back / Edit Refund
                  </button>
                  <button
                    type="button"
                    className="button"
                    style={{ background: '#15803D', borderColor: '#15803D', color: '#FFFFFF', fontWeight: 700 }}
                    disabled={submitting}
                    onClick={() => void handleConfirmRefund()}
                  >
                    {submitting ? 'Processing Refund…' : `✓ Confirm Refund · ${money(calc.total_refund_paise)}`}
                  </button>
                </div>
              </div>
            ) : completedRefund ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  style={{
                    background: completedRefund.status === 'pending' ? '#FEF3C7' : '#DCFCE7',
                    border: `1px solid ${completedRefund.status === 'pending' ? '#F59E0B' : '#86EFAC'}`,
                    color: completedRefund.status === 'pending' ? '#92400E' : '#166534',
                    borderRadius: 10,
                    padding: 12,
                    fontSize: 13.5,
                    fontWeight: 600,
                  }}
                >
                  {completedRefund.status === 'pending'
                    ? `Refund ${completedRefund.refund_no} recorded as Pending until external payout reference is verified.`
                    : `Refund ${completedRefund.refund_no} completed successfully!`}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                    gap: 10,
                    background: '#FAF5EE',
                    border: '1px solid #EAD5C0',
                    borderRadius: 10,
                    padding: 12,
                    fontSize: 13,
                  }}
                >
                  <div><span style={{ fontSize: 11, color: '#7A625E', display: 'block' }}>Refund ID</span><strong>{completedRefund.refund_no}</strong></div>
                  <div><span style={{ fontSize: 11, color: '#7A625E', display: 'block' }}>Original Invoice</span><strong>{completedRefund.invoice_no}</strong></div>
                  <div><span style={{ fontSize: 11, color: '#7A625E', display: 'block' }}>Refund Amount</span><strong style={{ color: '#800020' }}>{money(Number(completedRefund.total_refund_paise || 0))}</strong></div>
                  <div><span style={{ fontSize: 11, color: '#7A625E', display: 'block' }}>Stock Disposition</span><strong>{String(completedRefund.stock_condition || '').toUpperCase()}</strong></div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="button outline-btn"
                    onClick={() => downloadRefundReceiptHtml(completedRefund)}
                  >
                    <Icon name="printer" /> Print / Download Refund Receipt
                  </button>
                  <button type="button" className="button" onClick={onClose}>
                    Done
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
