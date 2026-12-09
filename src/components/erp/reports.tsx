'use client';
import { useEffect, useMemo, useState } from 'react';
import { indiaDate } from '@/lib/barcode';
import { money } from '@/lib/core';
import { api } from '../api';
import { Row, useERP, downloadCSV } from './shared';
import './reports.css';

type QuickReportId =
  | 'sales'
  | 'expenses'
  | 'stock'
  | 'returns'
  | 'customers'
  | 'payments';

type FilterPreset = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

function shift(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatReadableDate(iso: string) {
  if (!iso) return '';
  try {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return iso;
  }
}

function formatDateRangeLabel(from: string, to: string) {
  if (from === to) return formatReadableDate(from);
  return `${formatReadableDate(from)} – ${formatReadableDate(to)}`;
}

const prettyLabel = (s: string) =>
  String(s || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export function Reports() {
  const today = indiaDate();
  const monthStart = `${today.slice(0, 7)}-01`;
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const weekStart = shift(today, -((dow + 6) % 7));
  const yesterday = shift(today, -1);

  const [preset, setPreset] = useState<FilterPreset>('month');
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [appliedRange, setAppliedRange] = useState<[string, string]>([monthStart, today]);
  const [erpData, setErpData] = useState<Row | null>(null);
  const [detailData, setDetailData] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeReport, setActiveReport] = useState<QuickReportId | null>(null);
  const { notice } = useERP();

  async function loadReports(f = from, t = to) {
    setLoading(true);
    try {
      const [erpRes, financeRes] = await Promise.all([
        api<Row>(`/api/erp/reports?from=${f}&to=${t}`),
        api<Row>(`/api/admin/finance-report?from=${f}&to=${t}`).catch(() => null),
      ]);
      setErpData(erpRes);
      setDetailData(financeRes);
      setAppliedRange([f, t]);
    } catch (error) {
      notice((error as Error).message || 'Could not load reports.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReports(monthStart, today);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function selectPreset(nextPreset: FilterPreset) {
    setPreset(nextPreset);
    if (nextPreset === 'custom') return;
    const nextFrom =
      nextPreset === 'today'
        ? today
        : nextPreset === 'yesterday'
          ? yesterday
          : nextPreset === 'week'
            ? weekStart
            : monthStart;
    const nextTo = nextPreset === 'yesterday' ? yesterday : today;
    setFrom(nextFrom);
    setTo(nextTo);
    void loadReports(nextFrom, nextTo);
  }

  const summary = detailData?.summary as Row | undefined;

  // 4 Main Summary Metrics (using actual DB data; POS sales, expenses, completed bills, available stock)
  const totalPosSalesPaise = Number(
    summary?.posTotal ?? erpData?.pos_gross_paise ?? 0,
  );
  const onlineSalesPaise = Number(
    summary?.onlineTotal ?? erpData?.online_currently_paid_paise ?? 0,
  );
  const totalExpensesPaise =
    summary?.expenses !== undefined && summary?.expenses !== null
      ? Number(summary.expenses)
      : erpData?.expenses_paise !== null && erpData?.expenses_paise !== undefined
        ? Number(erpData.expenses_paise)
        : null;
  const totalBillsCount = Number(summary?.posBills ?? erpData?.pos_bills ?? 0);
  const rawStockUnits =
    erpData?.stock_units !== null && erpData?.stock_units !== undefined
      ? Number(erpData.stock_units)
      : detailData?.stock?.pieces !== undefined
        ? Number(detailData.stock.pieces)
        : null;
  const reservedUnits = Number(erpData?.reserved_units ?? 0);
  const availableStockPieces =
    detailData?.stock?.availablePieces !== undefined
      ? Number(detailData.stock.availablePieces)
      : rawStockUnits !== null
        ? Math.max(0, rawStockUnits - reservedUnits)
        : null;

  // Sales Summary figures (keeping exact backend calculations)
  const grossSalesPaise = Number(summary?.gross ?? totalPosSalesPaise + onlineSalesPaise);
  const returnsPaise = Number(summary?.returns ?? erpData?.pos_returns_paise ?? 0);
  const discountsPaise = Number(
    summary?.discounts ?? erpData?.pos_walkin_discount_paise ?? 0,
  );
  const netSalesPaise = Number(summary?.net ?? grossSalesPaise - returnsPaise);
  const gstCollectedPaise = Number(summary?.taxCollected ?? 0);
  const cogsPaise = Number(summary?.cogs ?? 0);

  const tendersList = useMemo(() => {
    if (Array.isArray(detailData?.tenders)) {
      return detailData.tenders as [string, number][];
    }
    return Object.entries((erpData?.pos_tenders || {}) as Record<string, number>);
  }, [detailData, erpData]);
  const tenderTotalPaise = tendersList.reduce((sum, [, v]) => sum + Number(v || 0), 0);

  const refundsList = Array.isArray(detailData?.refundsList)
    ? (detailData.refundsList as Row[])
    : [];
  const refundTotalFromList = refundsList.reduce(
    (sum, r) => sum + Number(r.total_refund_paise || 0),
    0,
  );

  const customerRows = Array.isArray(detailData?.customerDetails)
    ? (detailData.customerDetails as Row[])
    : Array.isArray(detailData?.topCustomers)
      ? (detailData.topCustomers as [string, number][]).map(([phone, total]) => ({
          name: 'Customer',
          phone,
          bills: '—',
          total,
        }))
      : [];

  const stockItems = Array.isArray(detailData?.stock?.items)
    ? (detailData.stock.items as Row[])
    : [];
  const dailyRows = Array.isArray(detailData?.daily) ? (detailData.daily as Row[]) : [];
  const topProducts = Array.isArray(detailData?.topProducts)
    ? (detailData.topProducts as Row[])
    : [];
  const cashiers = Array.isArray(detailData?.cashiers) ? (detailData.cashiers as Row[]) : [];
  const expenseCategories = Array.isArray(detailData?.expenses?.byCategory)
    ? (detailData.expenses.byCategory as [string, number][])
    : [];
  const expenseMethods = Array.isArray(detailData?.expenses?.byMethod)
    ? (detailData.expenses.byMethod as [string, number][])
    : [];
  const expenseDays = Array.isArray(detailData?.expenses?.byDay)
    ? (detailData.expenses.byDay as [string, number][])
    : [];

  function exportSummaryCsv() {
    downloadCSV(`business-summary-${appliedRange[0]}-to-${appliedRange[1]}.csv`, [
      ['Period From', 'Period To', 'Metric', 'Amount (Rs) / Count'],
      [appliedRange[0], appliedRange[1], 'Total POS Sales', totalPosSalesPaise / 100],
      [appliedRange[0], appliedRange[1], 'Online Paid Sales', onlineSalesPaise / 100],
      [appliedRange[0], appliedRange[1], 'Gross Sales', grossSalesPaise / 100],
      [appliedRange[0], appliedRange[1], 'Returns', returnsPaise / 100],
      [appliedRange[0], appliedRange[1], 'Discounts', discountsPaise / 100],
      [appliedRange[0], appliedRange[1], 'Net Sales', netSalesPaise / 100],
      [appliedRange[0], appliedRange[1], 'GST Collected (Separate from Profit)', gstCollectedPaise / 100],
      [appliedRange[0], appliedRange[1], 'Total Expenses', totalExpensesPaise !== null ? totalExpensesPaise / 100 : 'No access'],
      [appliedRange[0], appliedRange[1], 'Completed Bills', totalBillsCount],
      [appliedRange[0], appliedRange[1], 'Available Stock Pieces', availableStockPieces ?? 'No access'],
      ...tendersList.map(([m, v]) => [appliedRange[0], appliedRange[1], `Payment: ${m.toUpperCase()}`, Number(v) / 100]),
    ]);
  }

  function exportQuickReportCsv(id: QuickReportId) {
    const [rFrom, rTo] = appliedRange;
    if (id === 'sales') {
      downloadCSV(`sales-report-${rFrom}-to-${rTo}.csv`, [
        ['Section', 'Date / Name', 'Bills / Qty', 'Amount (Rs)'],
        ...dailyRows.map((d) => ['Daily', d.date, Number(d.bills || 0) + Number(d.orders || 0), (Number(d.pos || 0) + Number(d.online || 0)) / 100]),
        ...topProducts.map((p) => ['Saree Sold', p.name, p.qty, Number(p.revenue || 0) / 100]),
        ...cashiers.map((c) => ['Staff', c.name, c.bills, Number(c.total || 0) / 100]),
      ]);
    } else if (id === 'expenses') {
      downloadCSV(`expense-report-${rFrom}-to-${rTo}.csv`, [
        ['Type', 'Category / Method / Date', 'Amount (Rs)'],
        ...expenseCategories.map(([k, v]) => ['Category', k, Number(v) / 100]),
        ...expenseMethods.map(([k, v]) => ['Payment Method', prettyLabel(k), Number(v) / 100]),
        ...expenseDays.map(([k, v]) => ['Date', k, Number(v) / 100]),
      ]);
    } else if (id === 'stock') {
      downloadCSV(`stock-report-${rFrom}-to-${rTo}.csv`, [
        ['Saree Name', 'SKU', 'Category', 'Available Pieces', 'Total Pieces', 'Purchase Cost (Rs)', 'Selling Price (Rs)', 'Total Selling Value (Rs)'],
        ...stockItems.map((it) => [
          it.name,
          it.sku,
          it.category,
          it.available,
          it.qty,
          Number(it.cost || 0) / 100,
          Number(it.price || 0) / 100,
          Number(it.value || 0) / 100,
        ]),
      ]);
    } else if (id === 'returns') {
      downloadCSV(`returns-refunds-report-${rFrom}-to-${rTo}.csv`, [
        ['Refund No', 'Invoice No', 'Customer', 'Mobile', 'Method', 'Reason', 'Status', 'Refund Amount (Rs)', 'Date'],
        ...refundsList.map((r) => [
          r.refund_no,
          r.invoice_no,
          r.customer_name || 'Walk-in Customer',
          r.customer_phone || '',
          prettyLabel(String(r.refund_method || '')),
          r.refund_reason || '',
          prettyLabel(String(r.status || '')),
          Number(r.total_refund_paise || 0) / 100,
          String(r.created_at || '').slice(0, 10),
        ]),
      ]);
    } else if (id === 'customers') {
      downloadCSV(`customer-report-${rFrom}-to-${rTo}.csv`, [
        ['Customer Name', 'Mobile Number', 'Bills', 'Total Spent (Rs)'],
        ...customerRows.map((c) => [
          c.name || 'Walk-in Customer',
          c.phone,
          c.bills,
          Number(c.total || 0) / 100,
        ]),
      ]);
    } else if (id === 'payments') {
      downloadCSV(`payment-methods-report-${rFrom}-to-${rTo}.csv`, [
        ['Channel / Method', 'Amount (Rs)', 'Share %'],
        ...tendersList.map(([m, v]) => [
          `Shop POS - ${m.toUpperCase()}`,
          Number(v) / 100,
          tenderTotalPaise ? `${((Number(v) / tenderTotalPaise) * 100).toFixed(1)}%` : '0%',
        ]),
        ...(Array.isArray(detailData?.channels)
          ? (detailData.channels as [string, number][]).map(([ch, v]) => [
              `Online - ${prettyLabel(ch)}`,
              Number(v) / 100,
              '',
            ])
          : []),
      ]);
    }
  }

  const quickReports: {
    id: QuickReportId;
    icon: string;
    title: string;
    desc: string;
    metric: string;
  }[] = [
    {
      id: 'sales',
      icon: '🧾',
      title: 'Sales Report',
      desc: 'Daily sales, top sarees sold & staff summary',
      metric: money(netSalesPaise),
    },
    {
      id: 'expenses',
      icon: '💸',
      title: 'Expense Report',
      desc: 'Expenses by category, payment method & date',
      metric: totalExpensesPaise !== null ? money(totalExpensesPaise) : '—',
    },
    {
      id: 'stock',
      icon: '📦',
      title: 'Stock Report',
      desc: 'Available pieces, stock value & unsold sarees',
      metric: availableStockPieces !== null ? `${availableStockPieces} pcs` : '—',
    },
    {
      id: 'returns',
      icon: '↩️',
      title: 'Returns & Refunds Report',
      desc: 'Returned bills & completed refund records',
      metric: money(returnsPaise > 0 ? returnsPaise : refundTotalFromList),
    },
    {
      id: 'customers',
      icon: '👥',
      title: 'Customer Report',
      desc: 'Top customers by mobile number & spending',
      metric: `${customerRows.length} customers`,
    },
    {
      id: 'payments',
      icon: '💳',
      title: 'Payment Methods Report',
      desc: 'Cash, UPI, Card & online payment breakdown',
      metric: money(tenderTotalPaise),
    },
  ];

  return (
    <div className="rp-wrap">
      {/* 1. Simple Date Filter */}
      <section className="rp-card">
        <div className="rp-head">
          <div>
            <h2 className="rp-title">Business Reports</h2>
            <p className="rp-sub">
              Simple summary of your shop sales, expenses, bills and stock.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="rp-range-pill" aria-label="Selected date range">
              📅 {formatDateRangeLabel(appliedRange[0], appliedRange[1])}
            </span>
            {erpData && (
              <button
                type="button"
                className="ms-btn ms-btn-ghost ms-btn-sm"
                onClick={exportSummaryCsv}
              >
                ⬇ Export Summary CSV
              </button>
            )}
          </div>
        </div>

        <div className="rp-filter-row" role="group" aria-label="Report date filter">
          {(
            [
              ['today', 'Today'],
              ['yesterday', 'Yesterday'],
              ['week', 'This Week'],
              ['month', 'This Month'],
              ['custom', 'Custom Date'],
            ] as [FilterPreset, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rp-filter-btn ${preset === id ? 'on' : ''}`}
              onClick={() => selectPreset(id)}
              disabled={loading}
            >
              {label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <form
            className="rp-custom-form"
            onSubmit={(e) => {
              e.preventDefault();
              void loadReports(from, to);
            }}
          >
            <label className="ms-field">
              <span>From Date</span>
              <input
                type="date"
                value={from}
                max={to}
                onChange={(e) => setFrom(e.target.value)}
                required
              />
            </label>
            <label className="ms-field">
              <span>To Date</span>
              <input
                type="date"
                value={to}
                min={from}
                onChange={(e) => setTo(e.target.value)}
                required
              />
            </label>
            <button type="submit" className="ms-btn ms-btn-primary" disabled={loading}>
              {loading ? 'Loading…' : 'Apply Date Range'}
            </button>
          </form>
        )}
      </section>

      {loading && !erpData && (
        <div className="ms-skeleton-list">
          <span />
          <span />
        </div>
      )}

      {erpData && !activeReport && (
        <>
          {/* 2. Four Main Summary Cards */}
          <div className="rp-grid-2">
            <div className="rp-kpi-card">
              <span className="rp-kpi-icon" aria-hidden="true">₹</span>
              <div>
                <span className="rp-kpi-label">Total Sales</span>
                <strong className="rp-kpi-value">{money(totalPosSalesPaise)}</strong>
                <span className="rp-kpi-note">
                  POS counter sales{onlineSalesPaise > 0 ? ` · Online: ${money(onlineSalesPaise)}` : ''}
                </span>
              </div>
            </div>

            <div className="rp-kpi-card">
              <span className="rp-kpi-icon" aria-hidden="true">🧾</span>
              <div>
                <span className="rp-kpi-label">Total Expenses</span>
                <strong className="rp-kpi-value">
                  {totalExpensesPaise !== null ? money(totalExpensesPaise) : '—'}
                </strong>
                <span className="rp-kpi-note">
                  {totalExpensesPaise !== null
                    ? 'Approved business expenses'
                    : 'Requires expense permission'}
                </span>
              </div>
            </div>

            <div className="rp-kpi-card">
              <span className="rp-kpi-icon" aria-hidden="true">🛍️</span>
              <div>
                <span className="rp-kpi-label">Total Bills</span>
                <strong className="rp-kpi-value">{totalBillsCount}</strong>
                <span className="rp-kpi-note">
                  Completed POS bills (cancelled excluded)
                </span>
              </div>
            </div>

            <div className="rp-kpi-card">
              <span className="rp-kpi-icon" aria-hidden="true">📦</span>
              <div>
                <span className="rp-kpi-label">Stock Pieces</span>
                <strong className="rp-kpi-value">
                  {availableStockPieces !== null ? `${availableStockPieces} pcs` : '—'}
                </strong>
                <span className="rp-kpi-note">
                  {availableStockPieces !== null
                    ? reservedUnits > 0
                      ? `Available now (${reservedUnits} held in online orders)`
                      : 'Current available pieces in shop'
                    : 'Requires stock permission'}
                </span>
              </div>
            </div>
          </div>

          {/* 3. Sales Summary */}
          <section className="rp-card">
            <div className="rp-head">
              <div>
                <h3 className="rp-title">Sales Summary</h3>
                <p className="rp-sub">
                  Breakdown for {formatDateRangeLabel(appliedRange[0], appliedRange[1])}
                </p>
              </div>
            </div>
            <div className="rp-summary-list">
              <div className="rp-summary-row">
                <div>
                  <span>Gross Sales</span>
                  {onlineSalesPaise > 0 && (
                    <small>
                      POS: {money(totalPosSalesPaise)} · Online: {money(onlineSalesPaise)}
                    </small>
                  )}
                </div>
                <span className="rp-summary-val">{money(grossSalesPaise)}</span>
              </div>
              <div className="rp-summary-row">
                <div>
                  <span>Returns</span>
                  <small>Returned bills in this period</small>
                </div>
                <span className="rp-summary-val" style={{ color: returnsPaise > 0 ? '#b42318' : undefined }}>
                  {returnsPaise > 0 ? `−${money(returnsPaise)}` : money(0)}
                </span>
              </div>
              <div className="rp-summary-row">
                <div>
                  <span>Discounts</span>
                  <small>Total discounts given on bills</small>
                </div>
                <span className="rp-summary-val">{money(discountsPaise)}</span>
              </div>
              <div className="rp-summary-row highlight">
                <span>Net Sales</span>
                <span className="rp-summary-val">{money(netSalesPaise)}</span>
              </div>
              {gstCollectedPaise > 0 && (
                <div className="rp-summary-row">
                  <div>
                    <span>GST Collected</span>
                    <small>Tax collected on bills (separate from business profit)</small>
                  </div>
                  <span className="rp-summary-val">{money(gstCollectedPaise)}</span>
                </div>
              )}
              {cogsPaise > 0 && totalExpensesPaise !== null && (
                <div className="rp-summary-row">
                  <div>
                    <span>Estimated Profit (after Saree Cost &amp; Expenses)</span>
                    <small>
                      Net Sales − Cost of Sarees ({money(cogsPaise)}) − Expenses ({money(totalExpensesPaise)})
                    </small>
                  </div>
                  <span className="rp-summary-val" style={{ color: Number(summary?.estProfit ?? 0) < 0 ? '#b42318' : '#157347' }}>
                    {money(Number(summary?.estProfit ?? 0))}
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* 4. Quick Reports */}
          <section className="rp-card">
            <div className="rp-head" style={{ marginBottom: 14 }}>
              <div>
                <h3 className="rp-title">Quick Reports</h3>
                <p className="rp-sub">
                  Click any report below to view full details and export CSV.
                </p>
              </div>
            </div>
            <div className="rp-grid-2">
              {quickReports.map((qr) => (
                <button
                  key={qr.id}
                  type="button"
                  className="rp-quick-card"
                  onClick={() => setActiveReport(qr.id)}
                >
                  <span className="rp-quick-left">
                    <span className="rp-kpi-icon" aria-hidden="true">{qr.icon}</span>
                    <span>
                      <span className="rp-quick-title">{qr.title}</span>
                      <span className="rp-quick-desc">{qr.desc}</span>
                    </span>
                  </span>
                  <span className="rp-quick-right">
                    <span className="rp-quick-metric">{qr.metric}</span>
                    <span className="rp-quick-arrow" aria-hidden="true">→</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Detailed View for Selected Quick Report */}
      {erpData && activeReport && (
        <section className="rp-card">
          <div className="rp-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ms-btn ms-btn-ghost ms-btn-sm"
                onClick={() => setActiveReport(null)}
              >
                ← Back to Reports
              </button>
              <div>
                <h3 className="rp-title">
                  {quickReports.find((q) => q.id === activeReport)?.title}
                </h3>
                <p className="rp-sub">
                  {formatDateRangeLabel(appliedRange[0], appliedRange[1])}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="ms-btn ms-btn-primary ms-btn-sm"
              onClick={() => exportQuickReportCsv(activeReport)}
            >
              ⬇ Export CSV
            </button>
          </div>

          {activeReport === 'sales' && (
            <>
              <div className="rp-grid-2" style={{ marginTop: 16 }}>
                <div className="rp-summary-list" style={{ marginTop: 0 }}>
                  <div className="rp-summary-row"><span>POS Sales ({totalBillsCount} bills)</span><span className="rp-summary-val">{money(totalPosSalesPaise)}</span></div>
                  <div className="rp-summary-row"><span>Online Paid Sales ({Number(summary?.onlineOrders || 0)} orders)</span><span className="rp-summary-val">{money(onlineSalesPaise)}</span></div>
                  <div className="rp-summary-row highlight"><span>Net Sales</span><span className="rp-summary-val">{money(netSalesPaise)}</span></div>
                </div>
                <div className="rp-summary-list" style={{ marginTop: 0 }}>
                  <div className="rp-summary-row"><span>Sarees Sold</span><span className="rp-summary-val">{Number(summary?.units || 0)} pcs</span></div>
                  <div className="rp-summary-row"><span>Average Bill</span><span className="rp-summary-val">{money(Number(summary?.avgBill || 0))}</span></div>
                  <div className="rp-summary-row"><span>GST Collected</span><span className="rp-summary-val">{money(gstCollectedPaise)}</span></div>
                </div>
              </div>

              <h4 style={{ margin: '20px 0 6px', color: '#5e0c24' }}>Top Selling Sarees</h4>
              <div className="rp-table-wrap">
                {topProducts.length === 0 ? (
                  <p className="rp-empty">No sarees sold in this date range.</p>
                ) : (
                  <table className="rp-table">
                    <thead>
                      <tr><th>Saree</th><th className="r">Sold Qty</th><th className="r">Sales Amount</th></tr>
                    </thead>
                    <tbody>
                      {topProducts.map((p, idx) => (
                        <tr key={`${p.name}-${idx}`}>
                          <td>{p.name}</td>
                          <td className="r">{p.qty} pcs</td>
                          <td className="r">{money(Number(p.revenue || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <h4 style={{ margin: '20px 0 6px', color: '#5e0c24' }}>Daily Sales</h4>
              <div className="rp-table-wrap">
                {dailyRows.length === 0 ? (
                  <p className="rp-empty">No sales recorded in this date range.</p>
                ) : (
                  <table className="rp-table">
                    <thead>
                      <tr><th>Date</th><th className="r">Bills</th><th className="r">POS Sales</th><th className="r">Online Sales</th><th className="r">Total</th></tr>
                    </thead>
                    <tbody>
                      {dailyRows.map((d) => (
                        <tr key={d.date}>
                          <td>{formatReadableDate(d.date)}</td>
                          <td className="r">{Number(d.bills || 0)}</td>
                          <td className="r">{money(Number(d.pos || 0))}</td>
                          <td className="r">{money(Number(d.online || 0))}</td>
                          <td className="r"><strong>{money(Number(d.pos || 0) + Number(d.online || 0))}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}

          {activeReport === 'expenses' && (
            totalExpensesPaise === null ? (
              <p className="rp-empty">You do not have permission to view expenses.</p>
            ) : (
              <>
                <div className="rp-grid-2" style={{ marginTop: 16 }}>
                  <div>
                    <h4 style={{ margin: '0 0 6px', color: '#5e0c24' }}>By Category</h4>
                    <div className="rp-table-wrap">
                      {expenseCategories.length === 0 ? (
                        <p className="rp-empty">No expenses in this date range.</p>
                      ) : (
                        <table className="rp-table">
                          <thead><tr><th>Category</th><th className="r">Amount</th></tr></thead>
                          <tbody>
                            {expenseCategories.map(([cat, amt]) => (
                              <tr key={cat}><td>{cat}</td><td className="r">{money(Number(amt))}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                  <div>
                    <h4 style={{ margin: '0 0 6px', color: '#5e0c24' }}>By Payment Method</h4>
                    <div className="rp-table-wrap">
                      {expenseMethods.length === 0 ? (
                        <p className="rp-empty">No expenses in this date range.</p>
                      ) : (
                        <table className="rp-table">
                          <thead><tr><th>Method</th><th className="r">Amount</th></tr></thead>
                          <tbody>
                            {expenseMethods.map(([m, amt]) => (
                              <tr key={m}><td>{prettyLabel(m)}</td><td className="r">{money(Number(amt))}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )
          )}

          {activeReport === 'stock' && (
            availableStockPieces === null ? (
              <p className="rp-empty">You do not have permission to view stock.</p>
            ) : (
              <>
                <div className="rp-grid-2" style={{ marginTop: 16 }}>
                  <div className="rp-summary-list" style={{ marginTop: 0 }}>
                    <div className="rp-summary-row"><span>Available Stock Pieces</span><span className="rp-summary-val">{availableStockPieces} pcs</span></div>
                    <div className="rp-summary-row"><span>Total Pieces (including reserved)</span><span className="rp-summary-val">{rawStockUnits ?? 0} pcs</span></div>
                  </div>
                  <div className="rp-summary-list" style={{ marginTop: 0 }}>
                    <div className="rp-summary-row"><span>Stock Value (Purchase Cost)</span><span className="rp-summary-val">{money(Number(detailData?.stock?.atCost || 0))}</span></div>
                    <div className="rp-summary-row"><span>Stock Value (Selling Price)</span><span className="rp-summary-val">{money(Number(detailData?.stock?.atRetail || 0))}</span></div>
                  </div>
                </div>
                <div className="rp-table-wrap">
                  {stockItems.length === 0 ? (
                    <p className="rp-empty">No sarees currently in stock.</p>
                  ) : (
                    <table className="rp-table">
                      <thead>
                        <tr><th>Saree</th><th>Category</th><th className="r">Available</th><th className="r">Selling Price</th><th className="r">Stock Value</th></tr>
                      </thead>
                      <tbody>
                        {stockItems.map((it, idx) => (
                          <tr key={`${it.sku}-${idx}`}>
                            <td>{it.name}</td>
                            <td>{it.category}</td>
                            <td className="r">{it.available} pcs</td>
                            <td className="r">{money(Number(it.price || 0))}</td>
                            <td className="r">{money(Number(it.value || 0))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )
          )}

          {activeReport === 'returns' && (
            <>
              <div className="rp-summary-list">
                <div className="rp-summary-row"><span>Returned Bills Total</span><span className="rp-summary-val">{money(returnsPaise)}</span></div>
                <div className="rp-summary-row"><span>Refund Records ({refundsList.length})</span><span className="rp-summary-val">{money(refundTotalFromList)}</span></div>
              </div>
              <div className="rp-table-wrap">
                {refundsList.length === 0 ? (
                  <p className="rp-empty">No refunds or returns recorded in this date range.</p>
                ) : (
                  <table className="rp-table">
                    <thead>
                      <tr><th>Refund No</th><th>Invoice No</th><th>Customer</th><th>Reason</th><th>Method</th><th className="r">Amount</th></tr>
                    </thead>
                    <tbody>
                      {refundsList.map((r) => (
                        <tr key={r.id}>
                          <td>{r.refund_no}</td>
                          <td>{r.invoice_no}</td>
                          <td>{r.customer_name || 'Walk-in Customer'}</td>
                          <td>{r.refund_reason}</td>
                          <td>{prettyLabel(String(r.refund_method || ''))}</td>
                          <td className="r">{money(Number(r.total_refund_paise || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}

          {activeReport === 'customers' && (
            <div className="rp-table-wrap">
              {customerRows.length === 0 ? (
                <p className="rp-empty">No customer mobile records in this date range.</p>
              ) : (
                <table className="rp-table">
                  <thead>
                    <tr><th>Customer Name</th><th>Mobile Number</th><th className="r">Bills</th><th className="r">Total Spent</th></tr>
                  </thead>
                  <tbody>
                    {customerRows.map((c, idx) => (
                      <tr key={`${c.phone}-${idx}`}>
                        <td>{c.name || 'Walk-in Customer'}</td>
                        <td>{c.phone}</td>
                        <td className="r">{c.bills}</td>
                        <td className="r">{money(Number(c.total || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeReport === 'payments' && (
            <div className="rp-table-wrap">
              {tendersList.length === 0 && (!Array.isArray(detailData?.channels) || detailData.channels.length === 0) ? (
                <p className="rp-empty">No payments recorded in this date range.</p>
              ) : (
                <table className="rp-table">
                  <thead>
                    <tr><th>Payment Method</th><th className="r">Amount Received</th><th className="r">Share</th></tr>
                  </thead>
                  <tbody>
                    {tendersList.map(([method, amt]) => {
                      const pct = tenderTotalPaise ? ((Number(amt) / tenderTotalPaise) * 100).toFixed(0) : '0';
                      return (
                        <tr key={method}>
                          <td>POS · {method.toUpperCase()}</td>
                          <td className="r">{money(Number(amt))}</td>
                          <td className="r">{pct}%</td>
                        </tr>
                      );
                    })}
                    {Array.isArray(detailData?.channels) &&
                      (detailData.channels as [string, number][]).map(([ch, amt]) => (
                        <tr key={ch}>
                          <td>Online · {prettyLabel(ch)}</td>
                          <td className="r">{money(Number(amt))}</td>
                          <td className="r">—</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>
      )}

      <p className="rp-note">
        All figures use India time (IST). Cancelled bills are excluded from sales totals. GST collected is shown separately from business profit.
      </p>
    </div>
  );
}
