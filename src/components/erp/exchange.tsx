'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Icon } from '@/components/icon';
import { Profile, moneyWhole } from '@/lib/core';
import { api } from '../api';
import { Row, useERP } from './shared';
import { CameraScannerModal } from './camera-scanner';
import './exchange.css';

type EligibleItem = {
  product_id: string;
  name: string;
  sku: string;
  barcode: string;
  design: string;
  image_path: string;
  purchased_qty: number;
  used_qty: number;
  remaining_qty: number;
  orig_unit_paise: number;
  unit_value_paise: number;
  colours: Row[];
};

type SelectedReturnItem = EligibleItem & {
  return_qty: number;
  condition: 'saleable' | 'damaged';
};

type ReplacementProduct = {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  design: string;
  image_path: string;
  available: number;
  unit_paise: number;
  gst_enabled: boolean;
  gst_bps: number;
  gst_paise: number;
  total_unit_paise: number;
  colours?: Row[];
};

type SelectedReplacementItem = ReplacementProduct & {
  quantity: number;
};

const fmtDateTime = (iso: string) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
};

const pretty = (s: string) =>
  String(s || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export function ExchangeManager({ profile }: { profile: Profile }) {
  const { notice } = useERP();
  const [view, setView] = useState<'new' | 'history'>('new');

  // 1. Original Bill Search & Loaded Invoice
  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [searchingBills, setSearchingBills] = useState(false);
  const [allBills, setAllBills] = useState<Row[]>([]);
  const [matchedBills, setMatchedBills] = useState<Row[]>([]);
  const [loadedSale, setLoadedSale] = useState<Row | null>(null);
  const [eligibleItems, setEligibleItems] = useState<EligibleItem[]>([]);
  const [loadingInvoice, setLoadingInvoice] = useState(false);

  // 2. Returned Items
  const [returnedList, setReturnedList] = useState<SelectedReturnItem[]>([]);

  // 3. Replacement Saree Search & Selection
  const [prodQuery, setProdQuery] = useState('');
  const [searchingProds, setSearchingProds] = useState(false);
  const [prodResults, setProdResults] = useState<ReplacementProduct[]>([]);
  const [replacementList, setReplacementList] = useState<SelectedReplacementItem[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const prodInputRef = useRef<HTMLInputElement | null>(null);

  // 4. Settlement & Notes
  const [payMethod, setPayMethod] = useState<'cash' | 'upi' | 'card'>('cash');
  const [cardRef, setCardRef] = useState('');
  const [lowerChoice, setLowerChoice] = useState<'refund' | 'store_credit'>('store_credit');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'upi'>('cash');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());

  // 5. Receipt Preview & Completed Exchange
  const [previewOpen, setPreviewOpen] = useState(false);
  const [completedExchange, setCompletedExchange] = useState<Row | null>(null);

  // 6. Exchange History
  const [historyRows, setHistoryRows] = useState<Row[]>([]);
  const [historySummary, setHistorySummary] = useState<Row>({
    totalCount: 0,
    collectedPaise: 0,
    refundedPaise: 0,
    creditPaise: 0,
  });
  const [historyRange, setHistoryRange] = useState('all');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [detailExchange, setDetailExchange] = useState<Row | null>(null);

  async function loadHistory(
    r = historyRange,
    f = historyFrom,
    t = historyTo,
    s = historySearch,
  ) {
    setLoadingHistory(true);
    try {
      const qs = new URLSearchParams({ range: r });
      if (r === 'custom' && f && t) {
        qs.set('from', f);
        qs.set('to', t);
      }
      if (s.trim()) qs.set('search', s.trim());
      const res = await api<Row>(`/api/erp/exchange?${qs.toString()}`);
      setHistoryRows(Array.isArray(res.exchanges) ? res.exchanges : []);
      if (res.summary) setHistorySummary(res.summary);
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setLoadingHistory(false);
    }
  }

  async function loadAllInvoices() {
    setSearchingBills(true);
    try {
      const res = await api<Row>('/api/erp/exchange?invoices=1');
      const list = Array.isArray(res.invoices) ? res.invoices : [];
      setAllBills(list);
      setMatchedBills(list);
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setSearchingBills(false);
    }
  }

  useEffect(() => {
    void loadHistory();
    void loadAllInvoices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSearchInvoices(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const q = invoiceQuery.trim();
    if (!q) {
      setLoadedSale(null);
      setMatchedBills(allBills);
      return;
    }
    setSearchingBills(true);
    try {
      const res = await api<Row>(`/api/erp/exchange?q=${encodeURIComponent(q)}`);
      const list = Array.isArray(res.invoices) ? res.invoices : [];
      setMatchedBills(list);
      if (list.length === 1) {
        await handleLoadInvoice(String(list[0].id));
      } else {
        setLoadedSale(null);
        if (list.length === 0) {
          notice('No eligible active invoice found matching your search.');
        }
      }
    } catch (err) {
      notice((err as Error).message);
    } finally {
      setSearchingBills(false);
    }
  }

  async function handleLoadInvoice(saleId: string) {
    setLoadingInvoice(true);
    try {
      const res = await api<Row>(`/api/erp/exchange?sale_id=${encodeURIComponent(saleId)}`);
      setLoadedSale(res.sale);
      setEligibleItems(Array.isArray(res.items) ? res.items : []);
      setReturnedList([]);
      setReplacementList([]);
      setCompletedExchange(null);
      setRequestKey(crypto.randomUUID());
    } catch (err) {
      notice((err as Error).message);
    } finally {
      setLoadingInvoice(false);
    }
  }

  function toggleReturnItem(item: EligibleItem) {
    if (item.remaining_qty <= 0) {
      notice('All units of this saree have already been refunded or exchanged.');
      return;
    }
    setReturnedList((prev) => {
      const exists = prev.find((x) => x.product_id === item.product_id);
      if (exists) return prev.filter((x) => x.product_id !== item.product_id);
      return [...prev, { ...item, return_qty: 1, condition: 'saleable' }];
    });
  }

  async function searchReplacementProducts(qOverride?: string, isBarcode = false, silent = false) {
    const q = (qOverride ?? prodQuery).trim();
    if (!q) {
      setProdResults([]);
      return;
    }
    setSearchingProds(true);
    try {
      const param = isBarcode ? `barcode=${encodeURIComponent(q)}` : `products_q=${encodeURIComponent(q)}`;
      const res = await api<Row>(`/api/erp/exchange?${param}`);
      const list = (Array.isArray(res.products) ? res.products : []) as ReplacementProduct[];
      setProdResults(list);
      if (isBarcode && list.length === 1) {
        addReplacementProduct(list[0]);
        setProdQuery('');
        setProdResults([]);
      } else if (list.length === 0 && !silent) {
        notice('No matching saree found in catalogue.');
      }
    } catch (err) {
      if (!silent) notice((err as Error).message);
    } finally {
      setSearchingProds(false);
    }
  }

  useEffect(() => {
    const q = prodQuery.trim();
    if (!q) {
      setProdResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void searchReplacementProducts(q, false, true);
    }, 180);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prodQuery]);

  function addReplacementProduct(p: ReplacementProduct) {
    if (p.available <= 0) {
      notice(`${p.name} is out of stock.`);
      return;
    }
    setReplacementList((prev) => {
      const existing = prev.find((x) => x.id === p.id);
      if (existing) {
        if (existing.quantity >= p.available) {
          notice(`Only ${p.available} piece(s) available in stock for ${p.name}.`);
          return prev;
        }
        return prev.map((x) => (x.id === p.id ? { ...x, quantity: x.quantity + 1 } : x));
      }
      return [...prev, { ...p, quantity: 1 }];
    });
  }

  const returnedTotalPaise = useMemo(
    () => returnedList.reduce((sum, it) => sum + it.unit_value_paise * it.return_qty, 0),
    [returnedList],
  );

  const replacementTotalPaise = useMemo(
    () => replacementList.reduce((sum, it) => sum + it.total_unit_paise * it.quantity, 0),
    [replacementList],
  );

  const differencePaise = replacementTotalPaise - returnedTotalPaise;
  const canExchange =
    Boolean(loadedSale) &&
    returnedList.length > 0 &&
    replacementList.length > 0 &&
    !submitting &&
    !(differencePaise > 0 && payMethod === 'card' && cardRef.trim().length < 4);

  async function handleCompleteExchange() {
    if (!loadedSale || !canExchange) return;
    setSubmitting(true);
    try {
      const settlementType =
        differencePaise > 0
          ? 'collect'
          : differencePaise < 0
            ? lowerChoice
            : 'even';
      const paymentMethod =
        differencePaise > 0
          ? payMethod
          : differencePaise < 0
            ? lowerChoice === 'store_credit'
              ? 'store_credit'
              : refundMethod
            : 'none';

      const res = await api<Row>('/api/erp/exchange', {
        request_key: requestKey,
        sale_id: loadedSale.id,
        returned_items: returnedList.map((r) => ({
          product_id: r.product_id,
          quantity: r.return_qty,
          condition: r.condition,
          colours: r.colours,
        })),
        replacement_items: replacementList.map((r) => ({
          product_id: r.id,
          quantity: r.quantity,
        })),
        settlement_type: settlementType,
        payment_method: paymentMethod,
        transaction_ref: differencePaise > 0 && payMethod === 'card' ? cardRef.trim() : '',
        notes: notes.trim(),
      });

      setCompletedExchange(res.exchange);
      setPreviewOpen(true);
      notice('Exchange completed and stock updated.');
      await loadHistory();
      await handleLoadInvoice(String(loadedSale.id));
      setCompletedExchange(res.exchange);
    } catch (err) {
      notice((err as Error).message || 'Could not complete exchange.');
    } finally {
      setSubmitting(false);
    }
  }

  function openPrintPdf(exchangeId: string, format: '80mm' | '58mm' | 'a4') {
    window.open(
      `/api/pos/exchange-receipt?id=${encodeURIComponent(exchangeId)}&format=${format}`,
      '_blank',
      'noopener,noreferrer',
    );
  }

  const activeReceipt = completedExchange || detailExchange;

  return (
    <div className="ex-wrap">
      {/* Header & Mode Switch */}
      <section className="ex-card">
        <div className="ex-head">
          <div>
            <h2 className="ex-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="exchange" /> Exchange / Return Management
            </h2>
            <p className="ex-sub">
              Load an original POS bill, select returned &amp; replacement sarees, calculate price difference, and update stock atomically.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/admin/pos" className="ex-btn ex-btn-outline" style={{ textDecoration: 'none' }}>
              ← Back to Billing
            </Link>
            <div className="ex-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={view === 'new'}
                className={`ex-tab ${view === 'new' ? 'on' : ''}`}
                onClick={() => setView('new')}
              >
                New Exchange
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === 'history'}
                className={`ex-tab ${view === 'history' ? 'on' : ''}`}
                onClick={() => {
                  setView('history');
                  void loadHistory();
                }}
              >
                Exchange History ({historyRows.length})
              </button>
            </div>
          </div>
        </div>
      </section>

      {view === 'new' && (
        <>
          {/* 1. Original Bill Details */}
          <section className="ex-card">
            <div className="ex-head">
              <div>
                <h3 className="ex-title">1. Original Bill Details</h3>
                <p className="ex-sub">
                  Search by Invoice Number, Customer Name, or Mobile Number — or select any bill below.
                </p>
              </div>
              {loadedSale && (
                <button
                  type="button"
                  className="ex-btn ex-btn-outline"
                  onClick={() => {
                    setLoadedSale(null);
                    setEligibleItems([]);
                    setReturnedList([]);
                    setReplacementList([]);
                  }}
                >
                  ← All Bills
                </button>
              )}
            </div>
            <form className="ex-search-bar" onSubmit={handleSearchInvoices}>
              <input
                type="search"
                value={invoiceQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setInvoiceQuery(val);
                  if (loadedSale) setLoadedSale(null);
                  const q = val.trim().toLowerCase();
                  if (!q) {
                    setMatchedBills(allBills);
                  } else {
                    setMatchedBills(
                      allBills.filter(
                        (b) =>
                          String(b.invoice_no || '').toLowerCase().includes(q) ||
                          String(b.customer_name || '').toLowerCase().includes(q) ||
                          String(b.customer_phone || '').toLowerCase().includes(q),
                      ),
                    );
                  }
                }}
                placeholder="Search Invoice No (e.g. MS-POS-000068), Customer Name, or Mobile..."
              />
              <button type="submit" className="ex-btn" disabled={searchingBills}>
                {searchingBills ? 'Searching…' : 'Load Invoice'}
              </button>
            </form>

            {!loadedSale && (
              <div className="ex-table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
                {matchedBills.length === 0 ? (
                  <p className="ex-sub" style={{ padding: 16 }}>
                    {searchingBills ? 'Loading bills…' : 'No eligible active bills found.'}
                  </p>
                ) : (
                  <table className="ex-table">
                    <thead>
                      <tr>
                        <th>Invoice No</th>
                        <th>Date</th>
                        <th>Customer</th>
                        <th>Sarees</th>
                        <th className="r">Total</th>
                        <th className="r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchedBills.map((b) => {
                        const bItems = Array.isArray(b.items) ? b.items : [];
                        return (
                          <tr key={b.id}>
                            <td><strong>{b.invoice_no}</strong></td>
                            <td>{fmtDateTime(b.created_at)}</td>
                            <td>{b.customer_name || 'Walk-in'}{b.customer_phone ? ` (${b.customer_phone})` : ''}</td>
                            <td>{bItems.map((it: Row) => `${it.name} ×${it.quantity}`).join(', ') || '—'}</td>
                            <td className="r"><strong>{moneyWhole(Number(b.total_paise || 0))}</strong></td>
                            <td className="r">
                              <button
                                type="button"
                                className="ex-btn ex-btn-outline"
                                onClick={() => void handleLoadInvoice(String(b.id))}
                              >
                                Select Bill
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {loadingInvoice && <p className="ex-sub" style={{ marginTop: 12 }}>Loading invoice items…</p>}

            {loadedSale && (
              <>
                <div
                  style={{
                    marginTop: 14,
                    padding: '12px 16px',
                    borderRadius: 12,
                    background: '#faf5ee',
                    border: '1px solid #e6d7c3',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: 10,
                    fontSize: 13,
                  }}
                >
                  <div><small style={{ color: '#6b5853', display: 'block' }}>Invoice Number</small><strong>{loadedSale.invoice_no}</strong></div>
                  <div><small style={{ color: '#6b5853', display: 'block' }}>Invoice Date</small><strong>{fmtDateTime(loadedSale.created_at)}</strong></div>
                  <div><small style={{ color: '#6b5853', display: 'block' }}>Customer Name</small><strong>{loadedSale.customer_name || 'Walk-in Customer'}</strong></div>
                  <div><small style={{ color: '#6b5853', display: 'block' }}>Mobile Number</small><strong>{loadedSale.customer_phone || '—'}</strong></div>
                  <div><small style={{ color: '#6b5853', display: 'block' }}>Total Invoice Amount</small><strong>{moneyWhole(Number(loadedSale.total_paise || 0))}</strong></div>
                </div>

                <div className="ex-table-wrap">
                  <table className="ex-table">
                    <thead>
                      <tr>
                        <th>Purchased Saree</th>
                        <th>Barcode</th>
                        <th className="r">Purchased</th>
                        <th className="r">Eligible</th>
                        <th className="r">Selling Price</th>
                        <th className="r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {eligibleItems.map((it) => {
                        const selected = returnedList.some((x) => x.product_id === it.product_id);
                        return (
                          <tr key={it.product_id}>
                            <td>
                              <div className="ex-prod-cell">
                                {it.image_path ? (
                                  <img src={it.image_path} alt={it.name} className="ex-thumb" />
                                ) : (
                                  <span className="ex-thumb" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>👘</span>
                                )}
                                <div>
                                  <strong>{it.name}</strong>
                                  {it.design && <small style={{ display: 'block', color: '#6b5853' }}>Design: {it.design}</small>}
                                </div>
                              </div>
                            </td>
                            <td>{it.barcode || it.sku}</td>
                            <td className="r">{it.purchased_qty}</td>
                            <td className="r">
                              <span className={`ex-pill ${it.remaining_qty === 0 ? 'warn' : 'ok'}`}>
                                {it.remaining_qty} left
                              </span>
                            </td>
                            <td className="r">{moneyWhole(it.unit_value_paise)}</td>
                            <td className="r">
                              <button
                                type="button"
                                className={selected ? 'ex-btn' : 'ex-btn ex-btn-outline'}
                                disabled={it.remaining_qty <= 0}
                                onClick={() => toggleReturnItem(it)}
                              >
                                {it.remaining_qty <= 0 ? 'Already Returned' : selected ? '✓ Selected' : 'Select to Return'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* 2 & 3. Return Product & Select New Saree */}
          {loadedSale && (
            <div className="ex-grid-2">
              {/* Return Product Section */}
              <section className="ex-card">
                <h3 className="ex-title">2. Return Product Section</h3>
                <p className="ex-sub">Set return quantity and physical condition check.</p>
                {returnedList.length === 0 ? (
                  <p className="ex-sub" style={{ marginTop: 16 }}>
                    Select one or more purchased sarees from the original bill above.
                  </p>
                ) : (
                  <div className="ex-table-wrap">
                    <table className="ex-table">
                      <thead>
                        <tr>
                          <th>Old Saree</th>
                          <th>Return Qty</th>
                          <th>Condition</th>
                          <th className="r">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {returnedList.map((r) => (
                          <tr key={r.product_id}>
                            <td>
                              <strong>{r.name}</strong>
                              <small style={{ display: 'block', color: '#6b5853' }}>
                                {r.barcode || r.sku}{r.design ? ` · ${r.design}` : ''}
                              </small>
                            </td>
                            <td>
                              <input
                                type="number"
                                min={1}
                                max={r.remaining_qty}
                                value={r.return_qty}
                                onChange={(e) => {
                                  const q = Math.min(r.remaining_qty, Math.max(1, Math.floor(Number(e.target.value) || 1)));
                                  setReturnedList((prev) =>
                                    prev.map((x) => (x.product_id === r.product_id ? { ...x, return_qty: q } : x)),
                                  );
                                }}
                                style={{ width: 64, padding: '4px 8px', borderRadius: 8, border: '1px solid #dfcbb2' }}
                              />
                            </td>
                            <td>
                              <select
                                value={r.condition}
                                onChange={(e) => {
                                  const cond = e.target.value === 'damaged' ? 'damaged' : 'saleable';
                                  setReturnedList((prev) =>
                                    prev.map((x) => (x.product_id === r.product_id ? { ...x, condition: cond } : x)),
                                  );
                                }}
                                style={{ padding: '5px 8px', borderRadius: 8, border: '1px solid #dfcbb2' }}
                              >
                                <option value="saleable">Saleable (Restore Stock)</option>
                                <option value="damaged">Damaged (Do Not Restock)</option>
                              </select>
                            </td>
                            <td className="r"><strong>{moneyWhole(r.unit_value_paise * r.return_qty)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Select New Saree */}
              <section className="ex-card">
                <h3 className="ex-title">3. Select New Saree (Replacement)</h3>
                <p className="ex-sub">Search by Saree Name, Design Number, or scan Barcode.</p>
                <form
                  className="ex-search-bar"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void searchReplacementProducts(prodQuery, false);
                  }}
                >
                  <input
                    ref={prodInputRef}
                    type="search"
                    value={prodQuery}
                    onChange={(e) => {
                      const v = e.target.value;
                      setProdQuery(v);
                      if (!v.trim()) setProdResults([]);
                    }}
                    placeholder="Scan barcode or search saree name / design..."
                  />
                  <button type="submit" className="ex-btn" disabled={searchingProds}>
                    {searchingProds ? 'Searching…' : 'Search'}
                  </button>
                  <button
                    type="button"
                    className="ex-btn ex-btn-outline"
                    onClick={() => setCameraOpen(true)}
                  >
                    <Icon name="camera" /> Scan
                  </button>
                </form>

                {prodResults.length > 0 && (
                  <div className="ex-table-wrap" style={{ maxHeight: 240, overflowY: 'auto' }}>
                    <table className="ex-table">
                      <thead>
                        <tr><th>Saree</th><th className="r">Stock</th><th className="r">Price</th><th className="r">Add</th></tr>
                      </thead>
                      <tbody>
                        {prodResults.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <div className="ex-prod-cell">
                                {p.image_path ? <img src={p.image_path} alt={p.name} className="ex-thumb" /> : null}
                                <div>
                                  <strong>{p.name}</strong>
                                  <small style={{ display: 'block', color: '#6b5853' }}>{p.barcode || p.sku}</small>
                                </div>
                              </div>
                            </td>
                            <td className="r">
                              <span className={`ex-pill ${p.available <= 0 ? 'warn' : 'ok'}`}>
                                {p.available} pcs
                              </span>
                            </td>
                            <td className="r">{moneyWhole(p.total_unit_paise)}</td>
                            <td className="r">
                              <button
                                type="button"
                                className="ex-btn ex-btn-outline"
                                disabled={p.available <= 0}
                                onClick={() => addReplacementProduct(p)}
                              >
                                {p.available <= 0 ? 'Out of Stock' : '+ Add'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {replacementList.length > 0 && (
                  <div className="ex-table-wrap">
                    <table className="ex-table">
                      <thead>
                        <tr><th>Selected New Saree</th><th>Qty</th><th className="r">Price</th><th className="r">Remove</th></tr>
                      </thead>
                      <tbody>
                        {replacementList.map((r) => (
                          <tr key={r.id}>
                            <td>
                              <strong>{r.name}</strong>
                              <small style={{ display: 'block', color: '#6b5853' }}>{r.barcode || r.sku}</small>
                            </td>
                            <td>
                              <input
                                type="number"
                                min={1}
                                max={r.available}
                                value={r.quantity}
                                onChange={(e) => {
                                  const q = Math.min(r.available, Math.max(1, Math.floor(Number(e.target.value) || 1)));
                                  setReplacementList((prev) =>
                                    prev.map((x) => (x.id === r.id ? { ...x, quantity: q } : x)),
                                  );
                                }}
                                style={{ width: 64, padding: '4px 8px', borderRadius: 8, border: '1px solid #dfcbb2' }}
                              />
                            </td>
                            <td className="r"><strong>{moneyWhole(r.total_unit_paise * r.quantity)}</strong></td>
                            <td className="r">
                              <button
                                type="button"
                                className="ex-btn ex-btn-outline"
                                onClick={() => setReplacementList((prev) => prev.filter((x) => x.id !== r.id))}
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 4. Automatic Price Difference & Payment Handling */}
          {loadedSale && returnedList.length > 0 && replacementList.length > 0 && (
            <section className="ex-card">
              <h3 className="ex-title">4. Price Difference &amp; Payment Handling</h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: 12,
                  marginTop: 12,
                }}
              >
                <div style={{ padding: 12, borderRadius: 10, background: '#faf5ee', border: '1px solid #e6d7c3' }}>
                  <small style={{ color: '#6b5853', display: 'block' }}>Returned Saree Value</small>
                  <strong style={{ fontSize: 18 }}>{moneyWhole(returnedTotalPaise)}</strong>
                </div>
                <div style={{ padding: 12, borderRadius: 10, background: '#faf5ee', border: '1px solid #e6d7c3' }}>
                  <small style={{ color: '#6b5853', display: 'block' }}>Replacement Saree Value</small>
                  <strong style={{ fontSize: 18 }}>{moneyWhole(replacementTotalPaise)}</strong>
                </div>
              </div>

              {differencePaise > 0 && (
                <>
                  <div className="ex-diff-banner pay">
                    <strong>CUSTOMER TO PAY:</strong>
                    <span className="ex-diff-amt">{moneyWhole(differencePaise)}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>Payment Method:</span>
                    {(['cash', 'upi', 'card'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={payMethod === m ? 'ex-btn' : 'ex-btn ex-btn-outline'}
                        onClick={() => setPayMethod(m)}
                      >
                        {m.toUpperCase()}
                      </button>
                    ))}
                    {payMethod === 'card' && (
                      <input
                        type="text"
                        value={cardRef}
                        onChange={(e) => setCardRef(e.target.value)}
                        placeholder="Card approval / RRN (min 4 chars)"
                        style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #dfcbb2', minWidth: 220 }}
                      />
                    )}
                  </div>
                </>
              )}

              {differencePaise < 0 && (
                <>
                  <div className="ex-diff-banner refund">
                    <strong>CUSTOMER REFUND / STORE CREDIT:</strong>
                    <span className="ex-diff-amt">{moneyWhole(Math.abs(differencePaise))}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
                    <button
                      type="button"
                      className={lowerChoice === 'store_credit' ? 'ex-btn' : 'ex-btn ex-btn-outline'}
                      onClick={() => setLowerChoice('store_credit')}
                    >
                      Convert Balance into Store Credit
                    </button>
                    <button
                      type="button"
                      className={lowerChoice === 'refund' ? 'ex-btn' : 'ex-btn ex-btn-outline'}
                      onClick={() => setLowerChoice('refund')}
                    >
                      Refund Balance to Customer
                    </button>
                    {lowerChoice === 'refund' && (
                      <select
                        value={refundMethod}
                        onChange={(e) => setRefundMethod(e.target.value === 'upi' ? 'upi' : 'cash')}
                        style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #dfcbb2' }}
                      >
                        <option value="cash">Cash Refund</option>
                        <option value="upi">UPI Refund</option>
                      </select>
                    )}
                  </div>
                </>
              )}

              {differencePaise === 0 && (
                <div className="ex-diff-banner even">
                  <strong>NO ADDITIONAL PAYMENT REQUIRED.</strong>
                  <span className="ex-diff-amt">00 Rs</span>
                </div>
              )}

              <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional exchange remarks..."
                  style={{ flex: '1 1 260px', height: 40, padding: '8px 12px', borderRadius: 10, border: '1px solid #dfcbb2' }}
                />
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="ex-btn ex-btn-outline"
                    onClick={() => setPreviewOpen(true)}
                  >
                    Preview Receipt
                  </button>
                  <button
                    type="button"
                    className="ex-btn"
                    disabled={!canExchange}
                    onClick={() => void handleCompleteExchange()}
                  >
                    {submitting ? 'Completing Exchange…' : 'Complete Exchange'}
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {/* 11. Exchange History */}
      {view === 'history' && (
        <section className="ex-card">
          <div className="ex-head">
            <div>
              <h3 className="ex-title">Exchange History</h3>
              <p className="ex-sub">
                Total Exchanges: <strong>{historySummary.totalCount}</strong> · Collected: <strong>{moneyWhole(Number(historySummary.collectedPaise || 0))}</strong> · Refunded: <strong>{moneyWhole(Number(historySummary.refundedPaise || 0))}</strong> · Store Credit: <strong>{moneyWhole(Number(historySummary.creditPaise || 0))}</strong>
              </p>
            </div>
            <button type="button" className="ex-btn ex-btn-outline" onClick={() => void loadHistory()}>
              ↻ Refresh
            </button>
          </div>

          <div className="ex-search-bar">
            {(['all', 'today', 'week', 'month', 'custom'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={historyRange === r ? 'ex-btn' : 'ex-btn ex-btn-outline'}
                onClick={() => {
                  setHistoryRange(r);
                  if (r !== 'custom') void loadHistory(r, historyFrom, historyTo, historySearch);
                }}
              >
                {pretty(r)}
              </button>
            ))}
            <input
              type="search"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadHistory(historyRange, historyFrom, historyTo, historySearch);
              }}
              placeholder="Filter by Exchange Ref, Invoice No, Customer..."
            />
            <button
              type="button"
              className="ex-btn"
              onClick={() => void loadHistory(historyRange, historyFrom, historyTo, historySearch)}
            >
              Filter
            </button>
          </div>

          {historyRange === 'custom' && (
            <div className="ex-search-bar">
              <input type="date" value={historyFrom} onChange={(e) => setHistoryFrom(e.target.value)} />
              <input type="date" value={historyTo} onChange={(e) => setHistoryTo(e.target.value)} />
            </div>
          )}

          <div className="ex-table-wrap">
            {loadingHistory ? (
              <p className="ex-sub" style={{ padding: 20 }}>Loading exchange history…</p>
            ) : historyRows.length === 0 ? (
              <p className="ex-sub" style={{ padding: 20 }}>No exchange records found.</p>
            ) : (
              <table className="ex-table">
                <thead>
                  <tr>
                    <th>Exchange Ref</th>
                    <th>Original Invoice</th>
                    <th>Customer</th>
                    <th>Date</th>
                    <th>Returned Saree</th>
                    <th>Replacement Saree</th>
                    <th className="r">Difference</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th className="r">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows.map((ex) => {
                    const diff = Number(ex.difference_paise || 0);
                    const retArr = Array.isArray(ex.returned_items) ? ex.returned_items : [];
                    const repArr = Array.isArray(ex.replacement_items) ? ex.replacement_items : [];
                    return (
                      <tr key={ex.id}>
                        <td><strong>{ex.exchange_no}</strong></td>
                        <td>{ex.invoice_no}</td>
                        <td>{ex.customer_name || 'Walk-in'}</td>
                        <td>{fmtDateTime(ex.created_at)}</td>
                        <td>{retArr.map((x: Row) => `${x.name} ×${x.quantity}`).join(', ')}</td>
                        <td>{repArr.map((x: Row) => `${x.name} ×${x.quantity}`).join(', ')}</td>
                        <td className="r">
                          <strong style={{ color: diff > 0 ? '#991b1b' : diff < 0 ? '#581c87' : '#166534' }}>
                            {diff > 0 ? `+${moneyWhole(diff)}` : diff < 0 ? `−${moneyWhole(Math.abs(diff))}` : '00 Rs'}
                          </strong>
                        </td>
                        <td>{pretty(String(ex.payment_status || ''))}</td>
                        <td><span className="ex-pill ok">{pretty(String(ex.status || 'completed'))}</span></td>
                        <td className="r">
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="ex-btn ex-btn-outline"
                              onClick={() => {
                                setCompletedExchange(null);
                                setDetailExchange(ex);
                                setPreviewOpen(true);
                              }}
                            >
                              View
                            </button>
                            <button
                              type="button"
                              className="ex-btn ex-btn-outline"
                              onClick={() => openPrintPdf(String(ex.id), '80mm')}
                            >
                              Print
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* Camera Barcode Scanner */}
      <CameraScannerModal
        open={cameraOpen}
        onDetected={async (code: string) => {
          setCameraOpen(false);
          if (code) await searchReplacementProducts(code, true);
          return { ok: true, message: code };
        }}
        onClose={() => setCameraOpen(false)}
      />

      {/* Exchange Receipt Preview & Print Modal */}
      {typeof document !== 'undefined' &&
        previewOpen &&
        createPortal(
          <div
            className="cat-modal-backdrop luxury-admin-shell"
            role="dialog"
            aria-modal="true"
            onClick={() => {
              setPreviewOpen(false);
              setDetailExchange(null);
            }}
          >
            <div
              className="cat-modal-card"
              style={{ maxWidth: 640, width: '96%', maxHeight: '90vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="cat-modal-header">
                <h2>{activeReceipt ? `Exchange Receipt · ${activeReceipt.exchange_no}` : 'Exchange Receipt Preview'}</h2>
                <button
                  type="button"
                  className="cat-close-btn"
                  onClick={() => {
                    setPreviewOpen(false);
                    setDetailExchange(null);
                  }}
                >
                  ✕
                </button>
              </div>
              <div className="cat-modal-body" style={{ display: 'grid', gap: 12, fontSize: 13 }}>
                <div style={{ textAlign: 'center', borderBottom: '1px solid #e6d7c3', paddingBottom: 10 }}>
                  <strong style={{ fontSize: 17, color: '#4a0d1d' }}>மகரந்தம் சில்க்ஸ் · Magarantham Silks</strong>
                  <div style={{ fontSize: 12, color: '#6b5853', marginTop: 2 }}>EXCHANGE / RETURN RECEIPT</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <span>Exchange Ref: <strong>{activeReceipt ? activeReceipt.exchange_no : 'PREVIEW'}</strong></span>
                  <span>Original Invoice: <strong>{activeReceipt ? activeReceipt.invoice_no : loadedSale?.invoice_no}</strong></span>
                  <span>Date &amp; Time: <strong>{activeReceipt ? fmtDateTime(activeReceipt.created_at) : fmtDateTime(new Date().toISOString())}</strong></span>
                  <span>Customer: <strong>{activeReceipt ? activeReceipt.customer_name || 'Walk-in' : loadedSale?.customer_name || 'Walk-in'}</strong></span>
                </div>

                <div style={{ borderTop: '1px dashed #dfcbb2', paddingTop: 8 }}>
                  <strong style={{ color: '#4a0d1d' }}>Returned Saree(s):</strong>
                  {(activeReceipt ? activeReceipt.returned_items : returnedList).map((r: Row, i: number) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                      <span>{r.name} × {r.quantity || r.return_qty} ({pretty(String(r.condition || 'saleable'))})</span>
                      <strong>{moneyWhole(Number(r.line_value_paise ?? Number(r.unit_value_paise || 0) * Number(r.return_qty || 1)))}</strong>
                    </div>
                  ))}
                </div>

                <div style={{ borderTop: '1px dashed #dfcbb2', paddingTop: 8 }}>
                  <strong style={{ color: '#4a0d1d' }}>Replacement Saree(s):</strong>
                  {(activeReceipt ? activeReceipt.replacement_items : replacementList).map((r: Row, i: number) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                      <span>{r.name} × {r.quantity}</span>
                      <strong>{moneyWhole(Number(r.line_value_paise ?? Number(r.total_unit_paise || 0) * Number(r.quantity || 1)))}</strong>
                    </div>
                  ))}
                </div>

                <div style={{ borderTop: '1px solid #e6d7c3', paddingTop: 8, display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Returned Value</span>
                    <span>{moneyWhole(Number(activeReceipt ? activeReceipt.returned_total_paise : returnedTotalPaise))}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Replacement Value</span>
                    <span>{moneyWhole(Number(activeReceipt ? activeReceipt.replacement_total_paise : replacementTotalPaise))}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, color: '#4a0d1d' }}>
                    <span>Difference</span>
                    <span>{moneyWhole(Math.abs(Number(activeReceipt ? activeReceipt.difference_paise : differencePaise)))}</span>
                  </div>
                </div>
              </div>
              <div className="cat-modal-footer" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {activeReceipt ? (
                  <>
                    <button type="button" className="ex-btn" onClick={() => openPrintPdf(String(activeReceipt.id), '80mm')}>
                      Print 80mm
                    </button>
                    <button type="button" className="ex-btn ex-btn-outline" onClick={() => openPrintPdf(String(activeReceipt.id), '58mm')}>
                      Print 58mm
                    </button>
                    <button type="button" className="ex-btn ex-btn-outline" onClick={() => openPrintPdf(String(activeReceipt.id), 'a4')}>
                      Print A4
                    </button>
                  </>
                ) : (
                  <button type="button" className="ex-btn" disabled={!canExchange} onClick={() => void handleCompleteExchange()}>
                    {submitting ? 'Completing…' : 'Complete Exchange'}
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
