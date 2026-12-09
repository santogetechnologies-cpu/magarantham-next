'use client';
import { Icon } from "@/components/icon";
import React, { useEffect, useRef, useState } from 'react';
import { code128Barcode } from '@/lib/barcode';
import { money, unitPrice } from '@/lib/core';
import { api } from '../api';
import { References, Row, useERP } from './shared';

type PrintableLabel = {
  key: string;
  unitId?: string;
  barcode: string;
  productId?: string;
  name: string;
  sku: string;
  pricePaise: number;
  gstEnabled: boolean;
  gstBps: number;
  isMsu: boolean;
  printedAt?: string | null;
};

export function Labels({ refs }: { refs: References }) {
  const [product, setProduct] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const productBoxRef = useRef<HTMLDivElement | null>(null);
  const [purchase, setPurchase] = useState('');
  const [quantity, setQuantity] = useState('');
  const [after, setAfter] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [rows, setRows] = useState<PrintableLabel[]>([]);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paper, setPaper] = useState<'a4' | 'roll'>('a4');
  const [widthInput, setWidthInput] = useState('90');
  const [heightInput, setHeightInput] = useState('35');
  const width = Math.min(200, Math.max(20, Number(widthInput) || (paper === 'roll' ? 80 : 90)));
  const height = Math.min(200, Math.max(15, Number(heightInput) || 35));
  const { busy, send, notice } = useERP();

  const products = refs.products || [];
  const selectedProductObj = products.find((p) => p.id === product);
  const selectedProductLabel = selectedProductObj
    ? `${selectedProductObj.sku} · ${selectedProductObj.name}`
    : 'All products (in-stock MSU stickers)';
  const filteredProducts = (() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.sku || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q),
    );
  })();

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (productBoxRef.current && !productBoxRef.current.contains(e.target as Node)) {
        setProductMenuOpen(false);
        setProductSearch('');
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const pur = new URLSearchParams(window.location.search).get('purchase_id') || '';
    setPurchase(pur);
    void load(0, '', pur);
  }, []);

  async function load(cursor = 0, prodId = product, purId = purchase, qtyVal = quantity) {
    setLoading(true);
    try {
      const clampedQty = Math.min(500, Math.max(1, Math.round(Number(qtyVal) || 20)));
      const r = await api<Row>(
        `/api/erp/labels?quantity=${clampedQty}&after=${cursor}${
          prodId ? `&product_id=${prodId}` : ''
        }${purId ? `&purchase_id=${purId}` : ''}`,
      );
      const unitRows = (r.rows || []) as Row[];
      if (unitRows.length > 0) {
        const msuLabels: PrintableLabel[] = unitRows.map((u) => {
          const gstEnabled =
            u.products?.gst_enabled !== undefined && u.products?.gst_enabled !== null
              ? Boolean(u.products.gst_enabled)
              : true;
          const gstBps = gstEnabled
            ? Math.min(10000, Math.max(0, Number(u.products?.gst_bps ?? 500)))
            : 0;
          return {
            key: `u-${u.id}`,
            unitId: String(u.id),
            barcode: String(u.barcode),
            name: String(u.products?.name || 'Saree'),
            sku: String(u.products?.sku || ''),
            productId: String(u.product_id || ''),
            pricePaise: Number(u.products?.price_paise || 0),
            gstEnabled,
            gstBps,
            isMsu: true,
            printedAt: u.printed_at || null,
          };
        });
        const explicitCount = qtyVal.trim() !== '' ? clampedQty : 0;
        if (prodId && explicitCount > msuLabels.length) {
          const chosen = products.find((p) => p.id === prodId);
          if (chosen) {
            const code = String(chosen.barcode || chosen.sku || 'MS-001');
            const extraCount = explicitCount - msuLabels.length;
            const cGstEnabled =
              chosen.gst_enabled !== undefined && chosen.gst_enabled !== null
                ? Boolean(chosen.gst_enabled)
                : true;
            const cGstBps = cGstEnabled
              ? Math.min(10000, Math.max(0, Number(chosen.gst_bps ?? 500)))
              : 0;
            const extraLabels: PrintableLabel[] = Array.from({ length: extraCount }, (_, idx) => ({
              key: `sku-${chosen.id}-${idx}`,
              barcode: code,
              name: String(chosen.name || 'Saree'),
              sku: String(chosen.sku || ''),
              productId: String(chosen.id),
              pricePaise: Number(chosen.price_paise || 0),
              gstEnabled: cGstEnabled,
              gstBps: cGstBps,
              isMsu: false,
            }));
            msuLabels.push(...extraLabels);
          }
        }
        setRows(msuLabels);
        setAfter(cursor);
        setNext(r.nextAfter);
      } else if (prodId) {
        // Fallback: generate printable Code 39 SKU barcode stickers for the selected saree
        const chosen = products.find((p) => p.id === prodId);
        if (chosen) {
          const code = String(chosen.barcode || chosen.sku || 'MS-001');
          const count = Math.min(100, Math.max(1, clampedQty));
          const cGstEnabled =
            chosen.gst_enabled !== undefined && chosen.gst_enabled !== null
              ? Boolean(chosen.gst_enabled)
              : true;
          const cGstBps = cGstEnabled
            ? Math.min(10000, Math.max(0, Number(chosen.gst_bps ?? 500)))
            : 0;
          const generated: PrintableLabel[] = Array.from({ length: count }, (_, idx) => ({
            key: `sku-${chosen.id}-${idx}`,
            barcode: code,
            name: String(chosen.name || 'Saree'),
            sku: String(chosen.sku || ''),
            productId: String(chosen.id),
            pricePaise: Number(chosen.price_paise || 0),
            gstEnabled: cGstEnabled,
            gstBps: cGstBps,
            isMsu: false,
          }));
          setRows(generated);
          setAfter(0);
          setNext(null);
        } else {
          setRows([]);
          setAfter(0);
          setNext(null);
        }
      } else {
        setRows([]);
        setAfter(0);
        setNext(null);
      }
      setLoadedOnce(true);
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePrint() {
    if (!rows.length) {
      notice('Click "Load stock labels" first to generate stickers to print.');
      return;
    }
    const msuIds = rows.filter((r) => r.isMsu && r.unitId).map((r) => r.unitId!);
    if (msuIds.length > 0) {
      const ok = await send('labels', { ids: msuIds });
      if (!ok) return;
    }
    window.print();
  }

  const msuCount = rows.filter((r) => r.isMsu).length;
  const previouslyPrinted = rows.filter((r) => r.printedAt).length;

  return (
    <div className="erp-print-host sp-root">
      <form
        className="form-panel"
        onSubmit={(e) => {
          e.preventDefault();
          void load(0);
        }}
      >
        <h2 style={{ marginBottom: 6 }}>Print Stock &amp; Barcode Stickers.</h2>
        <p style={{ color: 'var(--erp-text-muted)', marginBottom: 18 }}>
          Each physical piece added to stock receives a unique MSU barcode. If a saree has no MSU stickers yet, selecting it prepares scannable SKU barcode stickers ready to print.
        </p>

        <div className="form-grid">
          <div ref={productBoxRef} style={{ position: 'relative' }}>
            <label style={{ display: 'block' }}>
              Product
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  role="combobox"
                  aria-expanded={productMenuOpen}
                  aria-label="Product (All products or search saree)"
                  value={productMenuOpen ? productSearch : selectedProductLabel}
                  placeholder="Search saree by name, SKU or barcode..."
                  onFocus={() => {
                    setProductMenuOpen(true);
                    setProductSearch('');
                  }}
                  onClick={() => setProductMenuOpen(true)}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    if (!productMenuOpen) setProductMenuOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setProductMenuOpen(false);
                      setProductSearch('');
                    } else if (e.key === 'Enter' && productMenuOpen) {
                      e.preventDefault();
                      const first = filteredProducts[0];
                      if (productSearch.trim() && first) {
                        setProduct(first.id);
                        setProductMenuOpen(false);
                        setProductSearch('');
                        void load(0, first.id, purchase);
                      } else if (!productSearch.trim()) {
                        setProduct('');
                        setProductMenuOpen(false);
                        void load(0, '', purchase);
                      }
                    }
                  }}
                  style={{ paddingRight: 36, cursor: 'pointer' }}
                />
                <button
                  type="button"
                  aria-label="Toggle product list"
                  onClick={() => {
                    setProductMenuOpen((open) => {
                      if (open) setProductSearch('');
                      return !open;
                    });
                  }}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 'none',
                    background: 'transparent',
                    color: '#6B4F47',
                    fontSize: 13,
                    cursor: 'pointer',
                    padding: '4px 6px',
                  }}
                >
                  {productMenuOpen ? '▲' : '▼'}
                </button>
              </div>
            </label>
            {productMenuOpen && (
              <div
                role="listbox"
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  right: 0,
                  zIndex: 40,
                  marginTop: 4,
                  maxHeight: 280,
                  overflowY: 'auto',
                  background: '#FFFFFF',
                  border: '1px solid #DFCBB2',
                  borderRadius: 10,
                  boxShadow: '0 10px 26px rgba(43, 10, 20, 0.14)',
                }}
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={product === ''}
                  onClick={() => {
                    setProduct('');
                    setProductMenuOpen(false);
                    setProductSearch('');
                    void load(0, '', purchase);
                  }}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 12px',
                    border: 'none',
                    borderBottom: '1px solid #F3ECE3',
                    background: product === '' ? '#FAF5EE' : '#FFFFFF',
                    color: '#800020',
                    fontWeight: 700,
                    fontSize: 13.5,
                    cursor: 'pointer',
                  }}
                >
                  All products (in-stock MSU stickers)
                </button>
                {filteredProducts.length === 0 ? (
                  <div style={{ padding: '12px', fontSize: 13, color: '#7A625E' }}>
                    No matching sarees found.
                  </div>
                ) : (
                  filteredProducts.map((p) => {
                    const active = p.id === product;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setProduct(p.id);
                          setProductMenuOpen(false);
                          setProductSearch('');
                          void load(0, p.id, purchase);
                        }}
                        style={{
                          display: 'block',
                          width: '100%',
                          textAlign: 'left',
                          padding: '9px 12px',
                          border: 'none',
                          borderBottom: '1px solid #F8F3EC',
                          background: active ? '#800020' : '#FFFFFF',
                          color: active ? '#FFFFFF' : '#2B1D19',
                          fontWeight: active ? 700 : 500,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        {p.sku} · {p.name}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
          <label>
            Purchase ID (optional)
            <input
              value={purchase}
              onChange={(e) => setPurchase(e.target.value)}
              placeholder="Leave blank for all"
            />
          </label>
          <label>
            Stickers in this batch (maximum 500)
            <input
              type="number"
              min={1}
              max={500}
              placeholder="0"
              value={quantity}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setQuantity('');
                  void load(0, product, purchase, '');
                  return;
                }
                const num = Number(raw);
                if (!Number.isNaN(num)) {
                  const nextVal = String(Math.max(0, Math.min(500, Math.floor(num))));
                  setQuantity(nextVal);
                  if (Number(nextVal) >= 1) {
                    void load(0, product, purchase, nextVal);
                  }
                }
              }}
            />
          </label>
          <label>
            Paper
            <select
              value={paper}
              onChange={(e) => {
                const nextPaper = e.target.value === 'roll' ? 'roll' : 'a4';
                setPaper(nextPaper);
                setWidthInput(nextPaper === 'roll' ? '80' : '90');
              }}
            >
              <option value="a4">A4 sticker sheet · 2 columns</option>
              <option value="roll">Single-label roll</option>
            </select>
          </label>
          <label>
            Sticker width (mm)
            <input
              type="text"
              inputMode="decimal"
              value={widthInput}
              placeholder="90"
              onChange={(e) => {
                const clean = e.target.value.replace(/[^0-9.]/g, '');
                setWidthInput(clean);
              }}
              onBlur={() => {
                const n = Number(widthInput);
                if (!widthInput || Number.isNaN(n) || n < 20) {
                  setWidthInput(paper === 'roll' ? '80' : '90');
                } else if (n > 200) {
                  setWidthInput('200');
                }
              }}
            />
          </label>
          <label>
            Sticker height (mm)
            <input
              type="text"
              inputMode="decimal"
              value={heightInput}
              placeholder="35"
              onChange={(e) => {
                const clean = e.target.value.replace(/[^0-9.]/g, '');
                setHeightInput(clean);
              }}
              onBlur={() => {
                const n = Number(heightInput);
                if (!heightInput || Number.isNaN(n) || n < 15) {
                  setHeightInput('35');
                } else if (n > 200) {
                  setHeightInput('200');
                }
              }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
          <button type="submit" className="button" disabled={busy || loading}>
            {loading ? 'Loading Stickers…' : 'Load Stock Labels'}
          </button>
          <button
            type="button"
            className="button gold-btn"
            disabled={busy || loading || rows.length === 0}
            onClick={() => void handlePrint()}
          >
            <Icon name="printer" /> Print Labels{rows.length > 0 ? ` (${rows.length})` : ''}
          </button>
        </div>

        <p className="subtle" style={{ marginTop: 12 }}>
          Labels use Code 128, which most scanners read by default. Print at 100% scale with quiet margins. Test one label on your printer before printing a full batch.
        </p>
      </form>

      {/* Preview Toolbar */}
      {rows.length > 0 ? (
        <div className="form-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <strong style={{ color: 'var(--erp-maroon)' }}>
              {msuCount > 0
                ? `${rows.length} unique MSU stock stickers ready to print.`
                : `${rows.length} SKU barcode stickers ready to print.`}
            </strong>
            {previouslyPrinted > 0 && (
              <span style={{ display: 'block', fontSize: 12, color: 'var(--erp-text-muted)' }}>
                {previouslyPrinted} sticker{previouslyPrinted === 1 ? '' : 's'} had a previous print request.
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="button gold-btn"
              disabled={busy}
              onClick={() => void handlePrint()}
            >
              <Icon name="printer" /> Print {rows.length} Labels
            </button>
            <button
              type="button"
              className="button outline-btn mini-btn"
              onClick={() => void load(after)}
            >
              ↻ Refresh Batch
            </button>
            {next !== null && (
              <button
                type="button"
                className="button outline-btn mini-btn"
                onClick={() => void load(next)}
              >
                Next Batch →
              </button>
            )}
            {after > 0 && (
              <button
                type="button"
                className="button outline-btn mini-btn"
                onClick={() => void load(0)}
              >
                ← First Batch
              </button>
            )}
          </div>
        </div>
      ) : loadedOnce && !loading ? (
        <div className="sp-empty-card">
          <h3>No stock stickers loaded</h3>
          <p>
            Select a specific saree from the <strong>Product</strong> dropdown above and click <strong>Load Stock Labels</strong> to generate printable SKU barcode stickers, or receive stock in Purchases to generate unique MSU unit stickers.
          </p>
        </div>
      ) : null}

      {/* Printable Barcode Sticker Sheet */}
      {rows.length > 0 && (
        <div
          className={`erp-print labels-sheet ${paper === 'roll' ? 'label-roll' : ''}`}
          style={{
            gridTemplateColumns: `repeat(${paper === 'roll' ? 1 : 2}, ${width}mm)`,
          }}
        >
          <style>{`@media print{@page{size:${
            paper === 'roll' ? `${width}mm ${height}mm` : 'A4'
          };margin:${paper === 'roll' ? '0' : '10mm'};}}`}</style>
          {rows.map((r) => {
            // Code 128: standard retail symbology, compact enough for small thermal labels
            const b = code128Barcode(r.barcode);
            return (
              <article
                className="stock-sticker"
                key={r.key}
                style={{ width: `${width}mm`, height: `${height}mm` }}
              >
                <b>{r.name}</b>
                <small>{r.sku}</small>
                {(() => {
                  // The rate POS charges today: list price less any running discount, plus product GST.
                  const current = products.find((x) => x.id === r.productId);
                  const list = Number(current?.price_paise ?? r.pricePaise);
                  const now = current ? unitPrice(current as never) : list;
                  const gstEnabled = current
                    ? current.gst_enabled !== undefined && current.gst_enabled !== null
                      ? Boolean(current.gst_enabled)
                      : true
                    : r.gstEnabled;
                  const gstBps = gstEnabled
                    ? Math.min(10000, Math.max(0, Number(current?.gst_bps ?? r.gstBps ?? 500)))
                    : 0;
                  const gstPaise = gstEnabled && gstBps > 0 ? Math.round((now * gstBps) / 10000) : 0;
                  const listGstPaise = gstEnabled && gstBps > 0 ? Math.round((list * gstBps) / 10000) : 0;
                  const totalWithGst = now + gstPaise;
                  const listWithGst = list + listGstPaise;
                  const gstPct = Number((gstBps / 100).toFixed(2));
                  return list > 0 ? (
                    <strong className="sticker-price">
                      {now < list && <s>{money(listWithGst)}</s>}
                      Rate: {money(totalWithGst)}
                      {gstPaise > 0 && (
                        <small style={{ fontSize: '9px', fontWeight: 600 }}>
                          (Incl. {gstPct}% GST)
                        </small>
                      )}
                    </strong>
                  ) : (
                    <strong className="sticker-price">Rate: not set</strong>
                  );
                })()}
                <svg
                  viewBox={`0 0 ${b.width} 46`}
                  role="img"
                  aria-label={`Barcode ${r.barcode}`}
                  preserveAspectRatio="none"
                  shapeRendering="crispEdges"
                >
                  <rect width={b.width} height={46} fill="white" />
                  {b.bars.map((bar, i) => (
                    <rect
                      key={i}
                      x={bar.x}
                      y={2}
                      width={bar.width}
                      height={42}
                      fill="black"
                    />
                  ))}
                </svg>
                <span>{r.barcode}</span>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
