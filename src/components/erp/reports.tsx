'use client';
import { useEffect, useMemo, useState } from 'react';
import { indiaDate } from '@/lib/barcode';
import { money } from '@/lib/core';
import { exportReportCsv, exportReportExcel } from '@/lib/report-export';
import { api } from '../api';
import { Row, useERP } from './shared';
import './reports.css';

type DatePreset =
  | 'today'
  | 'yesterday'
  | 'week'
  | 'month'
  | 'last_month'
  | 'last_3_months'
  | 'year'
  | 'custom';

type ReportTab =
  | 'overview'
  | 'saree_sales'
  | 'stock'
  | 'gst'
  | 'expenses'
  | 'profit'
  | 'customers'
  | 'refunds'
  | 'trends';

type DrillDown =
  | null
  | { type: 'bills'; title: string; dateFilter?: string; monthFilter?: string; categoryFilter?: string; productFilter?: string }
  | { type: 'category'; category: string }
  | { type: 'product_bills'; productId: string; productName: string }
  | { type: 'customer'; customer: Row }
  | { type: 'stock_list'; mode: 'all' | 'low' | 'out'; title: string };

function shift(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonths(ym: string, delta: number) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function monthEnd(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

function fmtDate(iso: string) {
  if (!iso) return '—';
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

function fmtRange(from: string, to: string) {
  return from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`;
}

const pretty = (s: string) =>
  String(s || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export function Reports() {
  const today = indiaDate();
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthYm = addMonths(today.slice(0, 7), -1);
  const last3Ym = addMonths(today.slice(0, 7), -2);
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const weekStart = shift(today, -((dow + 6) % 7));
  const yesterday = shift(today, -1);

  const [preset, setPreset] = useState<DatePreset>('month');
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [appliedRange, setAppliedRange] = useState<[string, string]>([monthStart, today]);
  const [data, setData] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<ReportTab>('overview');
  const [drill, setDrill] = useState<DrillDown>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Common Filters
  const [showFilters, setShowFilters] = useState(false);
  const [fCategory, setFCategory] = useState('');
  const [fSubcategory, setFSubcategory] = useState('');
  const [fSaree, setFSaree] = useState('');
  const [fColour, setFColour] = useState('');
  const [fPayment, setFPayment] = useState('');
  const [fCustomer, setFCustomer] = useState('');
  const [fGstRate, setFGstRate] = useState('');
  const [productSort, setProductSort] = useState<'qty' | 'sales'>('qty');
  const [drillSearch, setDrillSearch] = useState('');

  const { notice } = useERP();

  async function loadReport(f = from, t = to) {
    setLoading(true);
    try {
      const res = await api<Row>(`/api/admin/finance-report?from=${f}&to=${t}`);
      setData(res);
      setAppliedRange([f, t]);
    } catch (e) {
      notice((e as Error).message || 'Could not load report.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReport(monthStart, today);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyPreset(next: DatePreset) {
    setPreset(next);
    if (next === 'custom') return;
    let nf = monthStart;
    let nt = today;
    if (next === 'today') {
      nf = today;
      nt = today;
    } else if (next === 'yesterday') {
      nf = yesterday;
      nt = yesterday;
    } else if (next === 'week') {
      nf = weekStart;
      nt = today;
    } else if (next === 'month') {
      nf = monthStart;
      nt = today;
    } else if (next === 'last_month') {
      nf = `${lastMonthYm}-01`;
      nt = monthEnd(lastMonthYm);
    } else if (next === 'last_3_months') {
      nf = `${last3Ym}-01`;
      nt = today;
    } else if (next === 'year') {
      nf = yearStart;
      nt = today;
    }
    setFrom(nf);
    setTo(nt);
    void loadReport(nf, nt);
  }

  function clearFilters() {
    setFCategory('');
    setFSubcategory('');
    setFSaree('');
    setFColour('');
    setFPayment('');
    setFCustomer('');
    setFGstRate('');
  }

  const hasActiveFilters = Boolean(
    fCategory || fSubcategory || fSaree || fColour || fPayment || fCustomer || fGstRate,
  );

  const summary = (data?.summary || {}) as Row;
  const stock = (data?.stock || null) as Row | null;
  const gst = (data?.gst || {}) as Row;
  const refundSummary = (data?.refundSummary || {}) as Row;
  const expenses = (data?.expenses || null) as Row | null;

  const billLineItems = Array.isArray(data?.billLineItems) ? (data.billLineItems as Row[]) : [];
  const billsList = Array.isArray(data?.billsList) ? (data.billsList as Row[]) : [];
  const categorySales = Array.isArray(data?.categorySales) ? (data.categorySales as Row[]) : [];
  const subcategorySales = Array.isArray(data?.subcategorySales) ? (data.subcategorySales as Row[]) : [];
  const colourSales = Array.isArray(data?.colourSales) ? (data.colourSales as Row[]) : [];
  const productSales = Array.isArray(data?.productSales) ? (data.productSales as Row[]) : [];
  const stockItems = Array.isArray(stock?.items) ? (stock.items as Row[]) : [];
  const customerDetails = Array.isArray(data?.customerDetails) ? (data.customerDetails as Row[]) : [];
  const refundsList = Array.isArray(data?.refundsList) ? (data.refundsList as Row[]) : [];
  const dailyRows = Array.isArray(data?.daily) ? (data.daily as Row[]) : [];
  const monthlyRows = Array.isArray(data?.monthly) ? (data.monthly as Row[]) : [];

  // Filter options derived from real data
  const filterOptions = useMemo(() => {
    const cats = new Set<string>();
    const subs = new Set<string>();
    const cols = new Set<string>();
    const rates = new Set<string>();
    for (const r of stockItems) {
      if (r.category) cats.add(String(r.category));
      if (r.subcategory) subs.add(String(r.subcategory));
    }
    for (const r of productSales) {
      if (r.mainCategory) cats.add(String(r.mainCategory));
      if (r.subcategory) subs.add(String(r.subcategory));
      if (r.colour) cols.add(String(r.colour));
    }
    for (const r of colourSales) {
      if (r.colour) cols.add(String(r.colour));
    }
    for (const r of (gst?.byRate || []) as Row[]) {
      rates.add(String(r.ratePct));
    }
    return {
      categories: [...cats].sort(),
      subcategories: [...subs].sort(),
      colours: [...cols].sort(),
      gstRates: [...rates].sort((a, b) => Number(b) - Number(a)),
    };
  }, [stockItems, productSales, colourSales, gst]);

  // Filtered Product Sales
  const filteredProductSales = useMemo(() => {
    const sQ = fSaree.trim().toLowerCase();
    const list = productSales.filter((p) => {
      if (fCategory && p.mainCategory !== fCategory) return false;
      if (fSubcategory && p.subcategory !== fSubcategory) return false;
      if (fColour && !String(p.colour || '').toLowerCase().includes(fColour.toLowerCase())) return false;
      if (sQ && !String(p.name || '').toLowerCase().includes(sQ) && !String(p.sku || '').toLowerCase().includes(sQ)) return false;
      if (fGstRate) {
        const approxPct = p.totalSales - p.gst > 0 ? Number(((p.gst / (p.totalSales - p.gst)) * 100).toFixed(2)) : 0;
        if (Math.abs(approxPct - Number(fGstRate)) > 0.2) return false;
      }
      return true;
    });
    return [...list].sort((a, b) =>
      productSort === 'sales'
        ? Number(b.totalSales || 0) - Number(a.totalSales || 0)
        : Number(b.piecesSold || 0) - Number(a.piecesSold || 0),
    );
  }, [productSales, fCategory, fSubcategory, fColour, fSaree, fGstRate, productSort]);

  // Filtered Bills
  const filteredBills = useMemo(() => {
    const cQ = fCustomer.trim().toLowerCase();
    return billsList.filter((b) => {
      if (fPayment && !String(b.paymentMethods || '').toLowerCase().includes(fPayment.toLowerCase())) return false;
      if (
        cQ &&
        !String(b.customerName || '').toLowerCase().includes(cQ) &&
        !String(b.customerPhone || '').toLowerCase().includes(cQ) &&
        !String(b.invoiceNo || '').toLowerCase().includes(cQ)
      ) {
        return false;
      }
      return true;
    });
  }, [billsList, fPayment, fCustomer]);

  // Filtered Stock
  const filteredStockItems = useMemo(() => {
    const sQ = fSaree.trim().toLowerCase();
    return stockItems.filter((it) => {
      if (fCategory && it.category !== fCategory) return false;
      if (fSubcategory && it.subcategory !== fSubcategory) return false;
      if (fColour && !String(it.colour || '').toLowerCase().includes(fColour.toLowerCase())) return false;
      if (sQ && !String(it.name || '').toLowerCase().includes(sQ) && !String(it.sku || '').toLowerCase().includes(sQ)) return false;
      return true;
    });
  }, [stockItems, fCategory, fSubcategory, fColour, fSaree]);

  // Filtered Expenses
  const filteredExpenses = useMemo(() => {
    const items = Array.isArray(expenses?.items) ? (expenses.items as Row[]) : [];
    const sQ = fSaree.trim().toLowerCase();
    return items.filter((ex) => {
      if (fPayment && String(ex.method || '').toLowerCase() !== fPayment.toLowerCase()) return false;
      if (
        sQ &&
        !String(ex.description || '').toLowerCase().includes(sQ) &&
        !String(ex.category || '').toLowerCase().includes(sQ) &&
        !String(ex.payee || '').toLowerCase().includes(sQ)
      ) {
        return false;
      }
      return true;
    });
  }, [expenses, fPayment, fSaree]);

  // Filtered Customers
  const filteredCustomers = useMemo(() => {
    const cQ = fCustomer.trim().toLowerCase();
    if (!cQ) return customerDetails;
    return customerDetails.filter(
      (c) =>
        String(c.name || '').toLowerCase().includes(cQ) ||
        String(c.phone || '').toLowerCase().includes(cQ),
    );
  }, [customerDetails, fCustomer]);

  async function downloadPdf(payload: {
    title: string;
    filename: string;
    summaryRows?: { label: string; value: string }[];
    headers?: string[];
    rows?: (string | number)[][];
  }) {
    setPdfBusy(true);
    try {
      const res = await fetch('/api/admin/finance-report/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: payload.title,
          subtitle: `Period: ${fmtRange(appliedRange[0], appliedRange[1])} (IST)`,
          summaryRows: payload.summaryRows || [],
          headers: payload.headers || [],
          rows: (payload.rows || []).slice(0, 500),
          filename: payload.filename,
        }),
      });
      if (!res.ok) throw new Error('Could not generate PDF report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      notice((e as Error).message || 'PDF export failed.');
    } finally {
      setPdfBusy(false);
    }
  }

  function buildExportPayload(target: ReportTab): {
    title: string;
    filenameBase: string;
    summaryRows: { label: string; value: string }[];
    headers: string[];
    rows: (string | number)[][];
  } {
    const [rf, rt] = appliedRange;
    if (target === 'saree_sales') {
      return {
        title: 'Product-Wise Saree Sales Report',
        filenameBase: `saree-sales-${rf}-to-${rt}`,
        summaryRows: [
          { label: 'Total Sarees Sold (Pieces)', value: `${Number(summary.units || 0)} pcs` },
          { label: 'Total Sales Amount', value: money(Number(summary.posTotal || 0)) },
        ],
        headers: ['Saree Name', 'Category', 'Subcategory', 'Colour', 'SKU', 'Pieces Sold', 'Selling Price', 'Discount', 'GST', 'Total Sales'],
        rows: filteredProductSales.map((p) => [
          p.name,
          p.mainCategory,
          p.subcategory,
          p.colour,
          p.sku,
          p.piecesSold,
          Number(p.sellingPrice || 0) / 100,
          Number(p.discount || 0) / 100,
          Number(p.gst || 0) / 100,
          Number(p.totalSales || 0) / 100,
        ]),
      };
    }
    if (target === 'stock') {
      return {
        title: 'Complete Stock Report',
        filenameBase: `stock-report-${rf}-to-${rt}`,
        summaryRows: [
          { label: 'Opening Stock', value: `${Number(stock?.openingStock || 0)} pcs` },
          { label: 'New Stock Received', value: `${Number(stock?.received || 0)} pcs` },
          { label: 'Sold Quantity', value: `${Number(stock?.sold || 0)} pcs` },
          { label: 'Closing Available Stock', value: `${Number(stock?.availablePieces || 0)} pcs` },
        ],
        headers: ['Saree Name', 'SKU', 'Category', 'Colour', 'Opening', 'Received', 'Sold', 'Returned', 'Damaged', 'Available'],
        rows: filteredStockItems.map((it) => [
          it.name,
          it.sku,
          it.category,
          it.colour,
          it.openingStock,
          it.received,
          it.sold,
          it.returned,
          it.damaged,
          it.available,
        ]),
      };
    }
    if (target === 'gst') {
      return {
        title: 'GST Summary Report',
        filenameBase: `gst-report-${rf}-to-${rt}`,
        summaryRows: [
          { label: 'Total Taxable Sales', value: money(Number(gst.taxableSales || 0)) },
          { label: 'CGST', value: money(Number(gst.cgst || 0)) },
          { label: 'SGST', value: money(Number(gst.sgst || 0)) },
          { label: 'IGST', value: money(Number(gst.igst || 0)) },
          { label: 'Total GST Collected', value: money(Number(gst.totalGst || 0)) },
        ],
        headers: ['Saree Name', 'SKU', 'GST Rate %', 'Taxable Sales (Rs)', 'GST Amount (Rs)'],
        rows: ((gst.byProduct || []) as Row[]).map((r) => [
          r.name,
          r.sku,
          `${r.ratePct}%`,
          Number(r.taxableSales || 0) / 100,
          Number(r.gstAmount || 0) / 100,
        ]),
      };
    }
    if (target === 'expenses') {
      return {
        title: 'Expense Report',
        filenameBase: `expense-report-${rf}-to-${rt}`,
        summaryRows: [{ label: 'Total Expenses', value: money(Number(expenses?.total || 0)) }],
        headers: ['Date', 'Category', 'Expense Name / Description', 'Payee', 'Method', 'Amount (Rs)'],
        rows: filteredExpenses.map((e) => [
          e.date,
          e.category,
          e.description,
          e.payee || '—',
          pretty(e.method),
          Number(e.amount || 0) / 100,
        ]),
      };
    }
    if (target === 'profit') {
      return {
        title: 'Business Profit Report',
        filenameBase: `profit-report-${rf}-to-${rt}`,
        summaryRows: [
          { label: 'Net Sales (excluding GST)', value: money(Number(summary.netSalesExclGst || 0)) },
          { label: 'Cost of Goods Sold (COGS)', value: money(Number(summary.cogs || 0)) },
          { label: 'Gross Profit', value: money(Number(summary.grossProfit || 0)) },
          { label: 'Operating Expenses', value: money(Number(summary.expenses || 0)) },
          { label: 'Net Profit', value: money(Number(summary.estProfit || 0)) },
        ],
        headers: ['Saree Name', 'Qty Sold', 'Revenue (Rs)', 'Cost (Rs)', 'Profit (Rs)'],
        rows: ((data?.topProducts || []) as Row[]).map((p) => [
          p.name,
          p.qty,
          Number(p.revenue || 0) / 100,
          Number(p.cost || 0) / 100,
          Number(p.profit || 0) / 100,
        ]),
      };
    }
    if (target === 'customers') {
      return {
        title: 'Customer Report',
        filenameBase: `customer-report-${rf}-to-${rt}`,
        summaryRows: [
          { label: 'Total Customers', value: String(summary.totalCustomers || 0) },
          { label: 'New Customers', value: String(summary.newCustomers || 0) },
          { label: 'Repeat Customers', value: String(summary.repeatCustomers || 0) },
        ],
        headers: ['Customer Name', 'Mobile', 'Bills', 'Pieces', 'Total Purchase (Rs)', 'Last Purchase Date'],
        rows: filteredCustomers.map((c) => [
          c.name,
          c.phone,
          c.bills,
          c.pieces,
          Number(c.total || 0) / 100,
          c.lastPurchaseDate,
        ]),
      };
    }
    if (target === 'refunds') {
      return {
        title: 'Returns & Refunds Report',
        filenameBase: `refund-report-${rf}-to-${rt}`,
        summaryRows: [
          { label: 'Total Returned Sarees', value: `${Number(refundSummary.totalReturnedPieces || 0)} pcs` },
          { label: 'Total Refunded Amount', value: money(Number(refundSummary.totalRefundedAmount || 0)) },
        ],
        headers: ['Refund No', 'Invoice No', 'Customer', 'Type', 'Reason', 'Method', 'Amount (Rs)', 'Date'],
        rows: refundsList.map((r) => [
          r.refund_no,
          r.invoice_no,
          r.customer_name || 'Walk-in',
          pretty(r.refund_type),
          r.refund_reason,
          pretty(r.refund_method),
          Number(r.total_refund_paise || 0) / 100,
          String(r.created_at || '').slice(0, 10),
        ]),
      };
    }
    if (target === 'trends') {
      return {
        title: 'Daily & Monthly Sales Trend Report',
        filenameBase: `sales-trends-${rf}-to-${rt}`,
        summaryRows: [
          { label: 'Total Sales', value: money(Number(summary.gross || 0)) },
          { label: 'Total Pieces Sold', value: `${Number(summary.units || 0)} pcs` },
        ],
        headers: ['Date', 'POS Bills', 'Pieces Sold', 'POS Sales (Rs)', 'Online Sales (Rs)', 'Total (Rs)'],
        rows: dailyRows.map((d) => [
          d.date,
          d.bills,
          d.pieces,
          Number(d.pos || 0) / 100,
          Number(d.online || 0) / 100,
          (Number(d.pos || 0) + Number(d.online || 0)) / 100,
        ]),
      };
    }
    return {
      title: 'Complete Business Report',
      filenameBase: `complete-business-report-${rf}-to-${rt}`,
      summaryRows: [
        { label: 'Total Sales Amount', value: money(Number(summary.gross || 0)) },
        { label: 'Total Sarees Sold (Pieces)', value: `${Number(summary.units || 0)} pcs` },
        { label: 'Total Completed Bills', value: String(summary.posBills || 0) },
        { label: 'Total Customers', value: String(summary.totalCustomers || 0) },
        { label: 'Total Returns', value: money(Number(summary.returns || 0)) },
        { label: 'Total Discounts', value: money(Number(summary.discounts || 0)) },
        { label: 'Total Expenses', value: expenses ? money(Number(expenses.total || 0)) : 'No access' },
        { label: 'GST Collected (Separate from Profit)', value: money(Number(summary.taxCollected || 0)) },
        { label: 'Net Sales', value: money(Number(summary.net || 0)) },
        { label: 'Available Stock Pieces', value: stock ? `${Number(stock.availablePieces || 0)} pcs` : 'No access' },
      ],
      headers: ['Category', 'Pieces Sold', 'Sales Amount (Rs)'],
      rows: categorySales.map((c) => [c.category, c.piecesSold, Number(c.salesAmount || 0) / 100]),
    };
  }

  function handleExport(kind: 'csv' | 'excel' | 'pdf') {
    const p = buildExportPayload(tab);
    if (kind === 'csv') {
      exportReportCsv(`${p.filenameBase}.csv`, [
        ...p.summaryRows.map((s) => ['Summary', s.label, s.value]),
        [],
        p.headers,
        ...p.rows,
      ]);
    } else if (kind === 'excel') {
      exportReportExcel(
        `${p.filenameBase}.xls`,
        p.title,
        `Period: ${fmtRange(appliedRange[0], appliedRange[1])} (IST)`,
        p.headers,
        p.rows,
      );
    } else {
      void downloadPdf({
        title: p.title,
        filename: `${p.filenameBase}.pdf`,
        summaryRows: p.summaryRows,
        headers: p.headers,
        rows: p.rows,
      });
    }
  }

  return (
    <div className="rp-wrap">
      {/* Top Filter & Export Bar */}
      <section className="rp-card">
        <div className="rp-head">
          <div>
            <h2 className="rp-title">Magarantham Silks — Business Reports</h2>
            <p className="rp-sub">
              Complete live summary of saree sales, stock ledger, GST, expenses, profit &amp; customers.
            </p>
          </div>
          <div className="rp-actions-row">
            <span className="rp-range-pill">📅 {fmtRange(appliedRange[0], appliedRange[1])}</span>
            {data && (
              <>
                <button type="button" className="rp-pill-btn" onClick={() => handleExport('csv')}>
                  ⬇ CSV
                </button>
                <button type="button" className="rp-pill-btn" onClick={() => handleExport('excel')}>
                  ⬇ Excel
                </button>
                <button
                  type="button"
                  className="rp-pill-btn"
                  disabled={pdfBusy}
                  onClick={() => handleExport('pdf')}
                >
                  {pdfBusy ? 'PDF…' : '⬇ PDF'}
                </button>
                <button type="button" className="rp-pill-btn" onClick={() => window.print()}>
                  🖨 Print
                </button>
              </>
            )}
          </div>
        </div>

        {/* Date Presets */}
        <div className="rp-filter-row" role="group" aria-label="Date filters">
          {(
            [
              ['today', 'Today'],
              ['yesterday', 'Yesterday'],
              ['week', 'This Week'],
              ['month', 'This Month'],
              ['last_month', 'Last Month'],
              ['last_3_months', 'Last 3 Months'],
              ['year', 'This Year'],
              ['custom', 'Custom Date Range'],
            ] as [DatePreset, string][]
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`rp-filter-btn ${preset === id ? 'on' : ''}`}
              onClick={() => applyPreset(id)}
              disabled={loading}
            >
              {lbl}
            </button>
          ))}
          <button
            type="button"
            className={`rp-filter-btn ${showFilters || hasActiveFilters ? 'on' : ''}`}
            onClick={() => setShowFilters((s) => !s)}
          >
            🔍 Filters{hasActiveFilters ? ' (Active)' : ''}
          </button>
        </div>

        {preset === 'custom' && (
          <form
            className="rp-custom-form"
            onSubmit={(e) => {
              e.preventDefault();
              void loadReport(from, to);
            }}
          >
            <label className="ms-field">
              <span>From Date</span>
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} required />
            </label>
            <label className="ms-field">
              <span>To Date</span>
              <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
            </label>
            <button type="submit" className="ms-btn ms-btn-primary" disabled={loading}>
              {loading ? 'Loading…' : 'Apply Range'}
            </button>
          </form>
        )}

        {/* Common Report Filters */}
        {showFilters && (
          <div className="rp-global-filters">
            <label>
              <span>Category</span>
              <select value={fCategory} onChange={(e) => setFCategory(e.target.value)}>
                <option value="">All Categories</option>
                {filterOptions.categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Subcategory</span>
              <select value={fSubcategory} onChange={(e) => setFSubcategory(e.target.value)}>
                <option value="">All Subcategories</option>
                {filterOptions.subcategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Saree Name / SKU</span>
              <input value={fSaree} onChange={(e) => setFSaree(e.target.value)} placeholder="Search saree..." />
            </label>
            <label>
              <span>Colour</span>
              <select value={fColour} onChange={(e) => setFColour(e.target.value)}>
                <option value="">All Colours</option>
                {filterOptions.colours.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Payment Method</span>
              <select value={fPayment} onChange={(e) => setFPayment(e.target.value)}>
                <option value="">All Methods</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank">Bank</option>
              </select>
            </label>
            <label>
              <span>Customer / Invoice</span>
              <input value={fCustomer} onChange={(e) => setFCustomer(e.target.value)} placeholder="Name, mobile, invoice..." />
            </label>
            <label>
              <span>GST Rate</span>
              <select value={fGstRate} onChange={(e) => setFGstRate(e.target.value)}>
                <option value="">All GST Rates</option>
                {filterOptions.gstRates.map((r) => (
                  <option key={r} value={r}>{r}%</option>
                ))}
              </select>
            </label>
            <div>
              <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={clearFilters}>
                Clear Filters
              </button>
            </div>
          </div>
        )}
      </section>

      {loading && !data && (
        <div className="ms-skeleton-list">
          <span />
          <span />
        </div>
      )}

      {/* 10 Main Summary Cards */}
      {data && !drill && (
        <div className="rp-grid-kpi">
          <button type="button" className="rp-kpi-card" onClick={() => setTab('saree_sales')}>
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Total Sales Amount</span>
              <span className="rp-kpi-icon">₹</span>
            </div>
            <strong className="rp-kpi-value">{money(Number(summary.gross || 0))}</strong>
            <span className="rp-kpi-note">View Saree Sales →</span>
          </button>

          <button type="button" className="rp-kpi-card" onClick={() => setTab('saree_sales')}>
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Total Sarees Sold</span>
              <span className="rp-kpi-icon">👘</span>
            </div>
            <strong className="rp-kpi-value">{Number(summary.units || 0)} pcs</strong>
            <span className="rp-kpi-note">View Sold Sarees →</span>
          </button>

          <button
            type="button"
            className="rp-kpi-card"
            onClick={() => setDrill({ type: 'bills', title: 'Completed POS Bills' })}
          >
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Total Completed Bills</span>
              <span className="rp-kpi-icon">🧾</span>
            </div>
            <strong className="rp-kpi-value">{Number(summary.posBills || 0)}</strong>
            <span className="rp-kpi-note">View Invoices →</span>
          </button>

          <button type="button" className="rp-kpi-card" onClick={() => setTab('customers')}>
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Total Customers</span>
              <span className="rp-kpi-icon">👥</span>
            </div>
            <strong className="rp-kpi-value">{Number(summary.totalCustomers || 0)}</strong>
            <span className="rp-kpi-note">View Customers →</span>
          </button>

          <button type="button" className="rp-kpi-card" onClick={() => setTab('refunds')}>
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Total Returns</span>
              <span className="rp-kpi-icon">↩️</span>
            </div>
            <strong className="rp-kpi-value">{money(Number(summary.returns || 0))}</strong>
            <span className="rp-kpi-note">View Refunds →</span>
          </button>

          <button type="button" className="rp-kpi-card" onClick={() => setTab('saree_sales')}>
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Total Discounts</span>
              <span className="rp-kpi-icon">🏷️</span>
            </div>
            <strong className="rp-kpi-value">{money(Number(summary.discounts || 0))}</strong>
            <span className="rp-kpi-note">View Breakdown →</span>
          </button>

          <button type="button" className="rp-kpi-card" onClick={() => setTab('expenses')}>
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Total Expenses</span>
              <span className="rp-kpi-icon">💸</span>
            </div>
            <strong className="rp-kpi-value">
              {expenses ? money(Number(expenses.total || 0)) : '—'}
            </strong>
            <span className="rp-kpi-note">View Expenses →</span>
          </button>

          <button
            type="button"
            className="rp-kpi-card"
            onClick={() => stock && setDrill({ type: 'stock_list', mode: 'all', title: 'Available Stock List' })}
          >
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Available Stock Pieces</span>
              <span className="rp-kpi-icon">📦</span>
            </div>
            <strong className="rp-kpi-value">
              {stock ? `${Number(stock.availablePieces || 0)} pcs` : '—'}
            </strong>
            <span className="rp-kpi-note">View Stock List →</span>
          </button>

          <button
            type="button"
            className="rp-kpi-card"
            onClick={() => stock && setDrill({ type: 'stock_list', mode: 'low', title: 'Low Stock Sarees' })}
          >
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Low Stock Sarees</span>
              <span className="rp-kpi-icon">⚠️</span>
            </div>
            <strong className="rp-kpi-value">
              {stock ? Number(stock.lowStockCount || 0) : '—'}
            </strong>
            <span className="rp-kpi-note">View Low Stock →</span>
          </button>

          <button
            type="button"
            className="rp-kpi-card"
            onClick={() => stock && setDrill({ type: 'stock_list', mode: 'out', title: 'Out of Stock Sarees' })}
          >
            <div className="rp-kpi-top">
              <span className="rp-kpi-label">Out of Stock Sarees</span>
              <span className="rp-kpi-icon">🚫</span>
            </div>
            <strong className="rp-kpi-value">
              {stock ? Number(stock.outOfStockCount || 0) : '—'}
            </strong>
            <span className="rp-kpi-note">View Out of Stock →</span>
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      {data && !drill && (
        <nav className="rp-tabs" aria-label="Report sections">
          {(
            [
              ['overview', 'Overview'],
              ['saree_sales', 'Saree Sales'],
              ['stock', 'Stock Ledger'],
              ['gst', 'GST Report'],
              ['expenses', 'Expenses'],
              ['profit', 'Profit'],
              ['customers', 'Customers'],
              ['refunds', 'Returns & Refunds'],
              ['trends', 'Daily & Monthly'],
            ] as [ReportTab, string][]
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`rp-tab ${tab === id ? 'on' : ''}`}
              onClick={() => setTab(id)}
            >
              {lbl}
            </button>
          ))}
        </nav>
      )}

      {/* DRILL-DOWN VIEWS */}
      {data && drill && (
        <section className="rp-card">
          <div className="rp-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ms-btn ms-btn-ghost ms-btn-sm"
                onClick={() => {
                  setDrill(null);
                  setDrillSearch('');
                }}
              >
                ← Back
              </button>
              <div>
                <h3 className="rp-title">
                  {drill.type === 'category'
                    ? `${drill.category} — Sarees Sold`
                    : drill.type === 'product_bills'
                      ? `${drill.productName} — Bill Details`
                      : drill.type === 'customer'
                        ? `${drill.customer.name} (${drill.customer.phone})`
                        : drill.title}
                </h3>
                <p className="rp-sub">{fmtRange(appliedRange[0], appliedRange[1])}</p>
              </div>
            </div>
            <input
              type="search"
              value={drillSearch}
              onChange={(e) => setDrillSearch(e.target.value)}
              placeholder="Search inside details..."
              style={{
                height: 34,
                padding: '4px 10px',
                borderRadius: 8,
                border: '1px solid #dfcbb2',
                minWidth: 210,
              }}
            />
          </div>

          {drill.type === 'bills' && (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Bill No</th>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>Payment</th>
                    <th className="r">Pieces</th>
                    <th className="r">Discount</th>
                    <th className="r">GST</th>
                    <th className="r">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBills
                    .filter((b) => {
                      if (drill.dateFilter && b.date !== drill.dateFilter) return false;
                      if (drill.monthFilter && b.month !== drill.monthFilter) return false;
                      const q = drillSearch.trim().toLowerCase();
                      if (
                        q &&
                        !String(b.invoiceNo).toLowerCase().includes(q) &&
                        !String(b.customerName).toLowerCase().includes(q) &&
                        !String(b.customerPhone).toLowerCase().includes(q)
                      ) {
                        return false;
                      }
                      return true;
                    })
                    .map((b) => (
                      <tr key={b.id}>
                        <td><strong>{b.invoiceNo}</strong></td>
                        <td>{fmtDate(b.date)}</td>
                        <td>{b.customerName}{b.customerPhone ? ` (${b.customerPhone})` : ''}</td>
                        <td>{b.paymentMethods}</td>
                        <td className="r">{b.itemsCount}</td>
                        <td className="r">{money(Number(b.discountPaise || 0))}</td>
                        <td className="r">{money(Number(b.taxPaise || 0))}</td>
                        <td className="r"><strong>{money(Number(b.totalPaise || 0))}</strong></td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {drill.type === 'category' && (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Saree Name</th>
                    <th>Subcategory</th>
                    <th>Colour</th>
                    <th>SKU</th>
                    <th className="r">Sold</th>
                    <th className="r">Total Sales</th>
                    <th className="r">Bills</th>
                  </tr>
                </thead>
                <tbody>
                  {productSales
                    .filter(
                      (p) =>
                        p.mainCategory === drill.category &&
                        (!drillSearch.trim() ||
                          String(p.name).toLowerCase().includes(drillSearch.toLowerCase()) ||
                          String(p.sku).toLowerCase().includes(drillSearch.toLowerCase())),
                    )
                    .map((p, idx) => (
                      <tr key={`${p.productId}-${idx}`}>
                        <td><strong>{p.name}</strong></td>
                        <td>{p.subcategory}</td>
                        <td>{p.colour}</td>
                        <td>{p.sku}</td>
                        <td className="r">{p.piecesSold} pcs</td>
                        <td className="r">{money(Number(p.totalSales || 0))}</td>
                        <td className="r">
                          <button
                            type="button"
                            className="rp-pill-btn"
                            onClick={() =>
                              setDrill({
                                type: 'product_bills',
                                productId: p.productId,
                                productName: p.name,
                              })
                            }
                          >
                            View Bills
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {drill.type === 'product_bills' && (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Bill No</th>
                    <th>Bill Date</th>
                    <th>Saree Name</th>
                    <th>SKU / Barcode</th>
                    <th>Colour</th>
                    <th className="r">Qty</th>
                    <th className="r">Selling Price</th>
                    <th className="r">Discount</th>
                    <th className="r">GST</th>
                    <th className="r">Total Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {billLineItems
                    .filter((it) => it.productId === drill.productId)
                    .map((it, idx) => (
                      <tr key={`${it.billId}-${idx}`}>
                        <td><strong>{it.invoiceNo}</strong></td>
                        <td>{fmtDate(it.billDate)}</td>
                        <td>{it.name}</td>
                        <td>{it.barcode || it.sku}</td>
                        <td>{it.colour}</td>
                        <td className="r">{it.quantity}</td>
                        <td className="r">{money(Number(it.sellingPrice || 0))}</td>
                        <td className="r">{money(Number(it.discount || 0))}</td>
                        <td className="r">{money(Number(it.gst || 0))}</td>
                        <td className="r"><strong>{money(Number(it.totalSales || 0))}</strong></td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {drill.type === 'customer' && (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Bill No</th>
                    <th>Date</th>
                    <th>Payment</th>
                    <th className="r">Pieces</th>
                    <th className="r">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(drill.customer.history || []).map((h: Row, idx: number) => (
                    <tr key={`${h.invoiceNo}-${idx}`}>
                      <td><strong>{h.invoiceNo}</strong></td>
                      <td>{fmtDate(h.date)}</td>
                      <td>{h.paymentMethods}</td>
                      <td className="r">{h.pieces} pcs</td>
                      <td className="r"><strong>{money(Number(h.total || 0))}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {drill.type === 'stock_list' && (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Saree Name</th>
                    <th>SKU</th>
                    <th>Category</th>
                    <th>Colour</th>
                    <th className="r">Available</th>
                    <th className="r">Min Level</th>
                    <th className="r">Selling Price</th>
                  </tr>
                </thead>
                <tbody>
                  {stockItems
                    .filter((it) => {
                      if (drill.mode === 'out' && it.available !== 0) return false;
                      if (drill.mode === 'low' && !(it.available > 0 && it.minStockLevel > 0 && it.available <= it.minStockLevel)) return false;
                      const q = drillSearch.trim().toLowerCase();
                      if (q && !String(it.name).toLowerCase().includes(q) && !String(it.sku).toLowerCase().includes(q)) return false;
                      return true;
                    })
                    .map((it) => (
                      <tr key={it.productId}>
                        <td><strong>{it.name}</strong></td>
                        <td>{it.sku}</td>
                        <td>{it.category}</td>
                        <td>{it.colour}</td>
                        <td className="r"><strong>{it.available} pcs</strong></td>
                        <td className="r">{it.minStockLevel}</td>
                        <td className="r">{money(Number(it.price || 0))}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 1: OVERVIEW */}
      {data && !drill && tab === 'overview' && (
        <>
          <div className="rp-grid-2">
            {/* Sales & Payment Summary */}
            <section className="rp-card">
              <h3 className="rp-title">Sales &amp; Payment Summary</h3>
              <p className="rp-sub">Completed sales vs actual money collected (cancelled bills excluded)</p>
              <div className="rp-summary-list">
                <div className="rp-summary-row">
                  <span>Gross Sales (POS + Online)</span>
                  <span className="rp-summary-val">{money(Number(summary.gross || 0))}</span>
                </div>
                <div className="rp-summary-row">
                  <span>Returns &amp; Refunds</span>
                  <span className="rp-summary-val" style={{ color: Number(summary.returns || 0) > 0 ? '#b42318' : undefined }}>
                    {Number(summary.returns || 0) > 0 ? `−${money(Number(summary.returns || 0))}` : money(0)}
                  </span>
                </div>
                <div className="rp-summary-row">
                  <span>Discounts Given</span>
                  <span className="rp-summary-val">{money(Number(summary.discounts || 0))}</span>
                </div>
                <div className="rp-summary-row highlight">
                  <span>Net Sales</span>
                  <span className="rp-summary-val">{money(Number(summary.net || 0))}</span>
                </div>
                {((data.tenders || []) as [string, number][]).map(([meth, amt]) => (
                  <div key={meth} className="rp-summary-row">
                    <span>{meth.toUpperCase()} Received (POS)</span>
                    <span className="rp-summary-val">{money(Number(amt))}</span>
                  </div>
                ))}
                {Number(summary.onlineTotal || 0) > 0 && (
                  <div className="rp-summary-row">
                    <span>Online Payments (Paid Orders)</span>
                    <span className="rp-summary-val">{money(Number(summary.onlineTotal || 0))}</span>
                  </div>
                )}
                {Number(summary.pendingOnlineAmount || 0) > 0 && (
                  <div className="rp-summary-row">
                    <span>Pending / Unpaid Online Orders</span>
                    <span className="rp-summary-val">{money(Number(summary.pendingOnlineAmount || 0))}</span>
                  </div>
                )}
              </div>
            </section>

            {/* GST & Profit Summary */}
            <section className="rp-card">
              <h3 className="rp-title">GST &amp; Profit Snapshot</h3>
              <p className="rp-sub">GST collected is shown separately from business profit</p>
              <div className="rp-summary-list">
                <div className="rp-summary-row">
                  <span>Total Taxable Sales</span>
                  <span className="rp-summary-val">{money(Number(gst.taxableSales || 0))}</span>
                </div>
                <div className="rp-summary-row">
                  <span>GST Collected (CGST {money(Number(gst.cgst || 0))} + SGST {money(Number(gst.sgst || 0))})</span>
                  <span className="rp-summary-val">{money(Number(gst.totalGst || 0))}</span>
                </div>
                <div className="rp-summary-row">
                  <span>Net Sales (excluding GST)</span>
                  <span className="rp-summary-val">{money(Number(summary.netSalesExclGst || 0))}</span>
                </div>
                <div className="rp-summary-row">
                  <span>Cost of Goods Sold (COGS)</span>
                  <span className="rp-summary-val">{money(Number(summary.cogs || 0))}</span>
                </div>
                <div className="rp-summary-row">
                  <span>Operating Expenses</span>
                  <span className="rp-summary-val">{expenses ? money(Number(expenses.total || 0)) : '—'}</span>
                </div>
                <div className="rp-summary-row highlight">
                  <span>Net Profit</span>
                  <span className="rp-summary-val">{money(Number(summary.estProfit || 0))}</span>
                </div>
              </div>
              {Number(summary.missingCostUnits || 0) > 0 && (
                <div className="rp-warn">
                  Profit calculation is incomplete: {summary.missingCostUnits} sold piece(s) do not have a purchase cost entered.
                </div>
              )}
            </section>
          </div>

          {/* Best Selling & Slow Moving Sarees */}
          <div className="rp-grid-2">
            <section className="rp-card">
              <h3 className="rp-title">Top 10 Best Selling Sarees</h3>
              <div className="rp-table-wrap">
                {productSales.length === 0 ? (
                  <p className="rp-empty">No sarees sold in this period.</p>
                ) : (
                  <table className="rp-table">
                    <thead>
                      <tr><th>Saree</th><th>Category</th><th>Colour</th><th className="r">Sold</th><th className="r">Sales</th></tr>
                    </thead>
                    <tbody>
                      {productSales.slice(0, 10).map((p, i) => (
                        <tr key={`${p.productId}-${i}`}>
                          <td>
                            <button
                              type="button"
                              className="rp-link-btn"
                              onClick={() => setDrill({ type: 'product_bills', productId: p.productId, productName: p.name })}
                            >
                              {p.name}
                            </button>
                          </td>
                          <td>{p.mainCategory}</td>
                          <td>{p.colour}</td>
                          <td className="r">{p.piecesSold} pcs</td>
                          <td className="r">{money(Number(p.totalSales || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            <section className="rp-card">
              <h3 className="rp-title">Slow Moving Sarees (Unsold in Period)</h3>
              <div className="rp-table-wrap">
                {!stock || (stock.slowMovers || []).length === 0 ? (
                  <p className="rp-empty">No slow-moving sarees found.</p>
                ) : (
                  <table className="rp-table">
                    <thead>
                      <tr><th>Saree</th><th>Category</th><th className="r">Available</th><th className="r">Last Sale</th></tr>
                    </thead>
                    <tbody>
                      {(stock.slowMovers as Row[]).slice(0, 10).map((s) => (
                        <tr key={s.productId}>
                          <td>{s.name}</td>
                          <td>{s.category}</td>
                          <td className="r">{s.available} pcs</td>
                          <td className="r">{s.lastSaleDate ? fmtDate(s.lastSaleDate) : 'No sales'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>
        </>
      )}

      {/* TAB 2: COMPLETE SAREE SALES REPORT */}
      {data && !drill && tab === 'saree_sales' && (
        <>
          <div className="rp-grid-2">
            <section className="rp-card">
              <h3 className="rp-title">Category-Wise Saree Sales</h3>
              <div className="rp-table-wrap">
                {categorySales.length === 0 ? (
                  <p className="rp-empty">No category sales in this period.</p>
                ) : (
                  <table className="rp-table">
                    <thead>
                      <tr><th>Category</th><th className="r">Pieces Sold</th><th className="r">Sales Amount</th><th className="r">Action</th></tr>
                    </thead>
                    <tbody>
                      {categorySales.map((c) => (
                        <tr key={c.category}>
                          <td><strong>{c.category}</strong></td>
                          <td className="r">{c.piecesSold}</td>
                          <td className="r">{money(Number(c.salesAmount || 0))}</td>
                          <td className="r">
                            <button
                              type="button"
                              className="rp-pill-btn"
                              onClick={() => setDrill({ type: 'category', category: c.category })}
                            >
                              View Details
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            <section className="rp-card">
              <h3 className="rp-title">Colour-Wise Saree Sales</h3>
              <div className="rp-table-wrap">
                {colourSales.length === 0 ? (
                  <p className="rp-empty">No colour sales in this period.</p>
                ) : (
                  <table className="rp-table">
                    <thead>
                      <tr><th>Colour</th><th className="r">Pieces Sold</th><th className="r">Sales Amount</th></tr>
                    </thead>
                    <tbody>
                      {colourSales.map((c) => (
                        <tr key={c.colour}>
                          <td><strong>{c.colour}</strong></td>
                          <td className="r">{c.piecesSold}</td>
                          <td className="r">{money(Number(c.salesAmount || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>

          <section className="rp-card">
            <h3 className="rp-title">Subcategory-Wise Saree Sales</h3>
            <div className="rp-table-wrap">
              {subcategorySales.length === 0 ? (
                <p className="rp-empty">No subcategory sales in this period.</p>
              ) : (
                <table className="rp-table">
                  <thead>
                    <tr><th>Main Category</th><th>Subcategory</th><th className="r">Pieces Sold</th><th className="r">Sales Amount</th></tr>
                  </thead>
                  <tbody>
                    {subcategorySales.map((sc, i) => (
                      <tr key={`${sc.category}-${sc.subcategory}-${i}`}>
                        <td>{sc.category}</td>
                        <td><strong>{sc.subcategory}</strong></td>
                        <td className="r">{sc.piecesSold}</td>
                        <td className="r">{money(Number(sc.salesAmount || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <section className="rp-card">
            <div className="rp-head">
              <div>
                <h3 className="rp-title">Product-Wise Sales Report</h3>
                <p className="rp-sub">Click any saree to view individual bill details</p>
              </div>
              <div className="rp-actions-row">
                <button
                  type="button"
                  className={`rp-filter-btn ${productSort === 'qty' ? 'on' : ''}`}
                  onClick={() => setProductSort('qty')}
                >
                  Sort: Most Sold
                </button>
                <button
                  type="button"
                  className={`rp-filter-btn ${productSort === 'sales' ? 'on' : ''}`}
                  onClick={() => setProductSort('sales')}
                >
                  Sort: Highest Sales
                </button>
              </div>
            </div>
            <div className="rp-table-wrap">
              {filteredProductSales.length === 0 ? (
                <p className="rp-empty">No sarees match the selected filters.</p>
              ) : (
                <table className="rp-table">
                  <thead>
                    <tr>
                      <th>Saree Name</th>
                      <th>Main Category</th>
                      <th>Subcategory</th>
                      <th>Colour</th>
                      <th>SKU / Barcode</th>
                      <th className="r">Pieces Sold</th>
                      <th className="r">Selling Price</th>
                      <th className="r">Discount</th>
                      <th className="r">GST</th>
                      <th className="r">Total Sales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProductSales.map((p, idx) => (
                      <tr key={`${p.productId}-${idx}`}>
                        <td>
                          <button
                            type="button"
                            className="rp-link-btn"
                            onClick={() => setDrill({ type: 'product_bills', productId: p.productId, productName: p.name })}
                          >
                            {p.name}
                          </button>
                        </td>
                        <td>{p.mainCategory}</td>
                        <td>{p.subcategory}</td>
                        <td>{p.colour}</td>
                        <td>{p.barcode || p.sku}</td>
                        <td className="r">{p.piecesSold}</td>
                        <td className="r">{money(Number(p.sellingPrice || 0))}</td>
                        <td className="r">{money(Number(p.discount || 0))}</td>
                        <td className="r">{money(Number(p.gst || 0))}</td>
                        <td className="r"><strong>{money(Number(p.totalSales || 0))}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}

      {/* TAB 3: STOCK LEDGER REPORT */}
      {data && !drill && tab === 'stock' && (
        !stock ? (
          <section className="rp-card"><p className="rp-empty">You do not have permission to view stock details.</p></section>
        ) : (
          <>
            <div className="rp-grid-2">
              <section className="rp-card">
                <h3 className="rp-title">Stock Movement Summary</h3>
                <div className="rp-summary-list">
                  <div className="rp-summary-row"><span>Opening Stock</span><span className="rp-summary-val">{stock.openingStock} pcs</span></div>
                  <div className="rp-summary-row"><span>New Stock Received</span><span className="rp-summary-val">+{stock.received} pcs</span></div>
                  <div className="rp-summary-row"><span>Total Pieces Sold</span><span className="rp-summary-val">−{stock.sold} pcs</span></div>
                  <div className="rp-summary-row"><span>Customer Returns Added</span><span className="rp-summary-val">+{stock.returned} pcs</span></div>
                  <div className="rp-summary-row"><span>Damaged Pieces</span><span className="rp-summary-val">−{stock.damaged} pcs</span></div>
                  <div className="rp-summary-row"><span>Adjustments</span><span className="rp-summary-val">{stock.adjusted >= 0 ? `+${stock.adjusted}` : stock.adjusted} pcs</span></div>
                  <div className="rp-summary-row highlight"><span>Closing Available Stock</span><span className="rp-summary-val">{stock.availablePieces} pcs</span></div>
                  <div className="rp-summary-row"><span>Reserved Stock (Online Holds)</span><span className="rp-summary-val">{stock.reservedTotal} pcs</span></div>
                </div>
              </section>

              <section className="rp-card">
                <h3 className="rp-title">Category-Wise Stock</h3>
                <div className="rp-table-wrap">
                  <table className="rp-table">
                    <thead>
                      <tr><th>Category</th><th className="r">Available Pieces</th><th className="r">Sold Pieces</th></tr>
                    </thead>
                    <tbody>
                      {(stock.byCategoryDetailed as Row[]).map((c) => (
                        <tr key={c.category}>
                          <td><strong>{c.category}</strong></td>
                          <td className="r">{c.availablePieces}</td>
                          <td className="r">{c.soldPieces}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            <section className="rp-card">
              <h3 className="rp-title">Detailed Stock Ledger by Saree</h3>
              <div className="rp-table-wrap">
                <table className="rp-table">
                  <thead>
                    <tr>
                      <th>Saree Name</th>
                      <th>SKU</th>
                      <th>Category</th>
                      <th>Colour</th>
                      <th className="r">Opening</th>
                      <th className="r">Received</th>
                      <th className="r">Sold</th>
                      <th className="r">Returned</th>
                      <th className="r">Damaged</th>
                      <th className="r">Available</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStockItems.map((it) => (
                      <tr key={it.productId}>
                        <td><strong>{it.name}</strong></td>
                        <td>{it.sku}</td>
                        <td>{it.category}</td>
                        <td>{it.colour}</td>
                        <td className="r">{it.openingStock}</td>
                        <td className="r">{it.received}</td>
                        <td className="r">{it.sold}</td>
                        <td className="r">{it.returned}</td>
                        <td className="r">{it.damaged}</td>
                        <td className="r"><strong>{it.available}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )
      )}

      {/* TAB 4: GST REPORT */}
      {data && !drill && tab === 'gst' && (
        <>
          <section className="rp-card">
            <h3 className="rp-title">GST Summary (from Invoice Tax Snapshots)</h3>
            <div className="rp-summary-list">
              <div className="rp-summary-row"><span>Total Taxable Sales</span><span className="rp-summary-val">{money(Number(gst.taxableSales || 0))}</span></div>
              <div className="rp-summary-row"><span>CGST</span><span className="rp-summary-val">{money(Number(gst.cgst || 0))}</span></div>
              <div className="rp-summary-row"><span>SGST</span><span className="rp-summary-val">{money(Number(gst.sgst || 0))}</span></div>
              <div className="rp-summary-row"><span>IGST</span><span className="rp-summary-val">{money(Number(gst.igst || 0))}</span></div>
              <div className="rp-summary-row highlight"><span>Total GST Collected</span><span className="rp-summary-val">{money(Number(gst.totalGst || 0))}</span></div>
            </div>
          </section>

          <div className="rp-grid-2">
            <section className="rp-card">
              <h3 className="rp-title">GST by Rate</h3>
              <div className="rp-table-wrap">
                {(gst.byRate || []).length === 0 ? (
                  <p className="rp-empty">No GST collected in this period.</p>
                ) : (
                  <table className="rp-table">
                    <thead><tr><th>GST %</th><th className="r">Taxable</th><th className="r">CGST</th><th className="r">SGST</th><th className="r">Total GST</th></tr></thead>
                    <tbody>
                      {(gst.byRate as Row[]).map((r) => (
                        <tr key={r.ratePct}>
                          <td><strong>{r.ratePct}%</strong></td>
                          <td className="r">{money(Number(r.taxableSales || 0))}</td>
                          <td className="r">{money(Number(r.cgst || 0))}</td>
                          <td className="r">{money(Number(r.sgst || 0))}</td>
                          <td className="r"><strong>{money(Number(r.gstAmount || 0))}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            <section className="rp-card">
              <h3 className="rp-title">GST by Date</h3>
              <div className="rp-table-wrap">
                {(gst.byDate || []).length === 0 ? (
                  <p className="rp-empty">No GST entries in this period.</p>
                ) : (
                  <table className="rp-table">
                    <thead><tr><th>Date</th><th className="r">Taxable</th><th className="r">CGST</th><th className="r">SGST</th><th className="r">Total GST</th></tr></thead>
                    <tbody>
                      {(gst.byDate as Row[]).map((d) => (
                        <tr key={d.date}>
                          <td>{fmtDate(d.date)}</td>
                          <td className="r">{money(Number(d.taxableSales || 0))}</td>
                          <td className="r">{money(Number(d.cgst || 0))}</td>
                          <td className="r">{money(Number(d.sgst || 0))}</td>
                          <td className="r"><strong>{money(Number(d.gstAmount || 0))}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>

          <section className="rp-card">
            <h3 className="rp-title">GST by Product</h3>
            <div className="rp-table-wrap">
              {(gst.byProduct || []).length === 0 ? (
                <p className="rp-empty">No product-level GST records in this period.</p>
              ) : (
                <table className="rp-table">
                  <thead><tr><th>Saree Name</th><th>SKU</th><th className="r">GST Rate</th><th className="r">Taxable Sales</th><th className="r">GST Amount</th></tr></thead>
                  <tbody>
                    {(gst.byProduct as Row[]).map((p, idx) => (
                      <tr key={`${p.sku}-${idx}`}>
                        <td><strong>{p.name}</strong></td>
                        <td>{p.sku}</td>
                        <td className="r">{p.ratePct}%</td>
                        <td className="r">{money(Number(p.taxableSales || 0))}</td>
                        <td className="r"><strong>{money(Number(p.gstAmount || 0))}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}

      {/* TAB 5: EXPENSE REPORT */}
      {data && !drill && tab === 'expenses' && (
        !expenses ? (
          <section className="rp-card"><p className="rp-empty">You do not have permission to view expenses.</p></section>
        ) : (
          <>
            <div className="rp-grid-2">
              <section className="rp-card">
                <h3 className="rp-title">Category-Wise Expense Summary</h3>
                <div className="rp-table-wrap">
                  <table className="rp-table">
                    <thead><tr><th>Category</th><th className="r">Amount</th></tr></thead>
                    <tbody>
                      {(expenses.byCategory as [string, number][]).map(([c, v]) => (
                        <tr key={c}><td><strong>{c}</strong></td><td className="r">{money(Number(v))}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="rp-card">
                <h3 className="rp-title">Monthly &amp; Daily Expense Summary</h3>
                <div className="rp-table-wrap">
                  <table className="rp-table">
                    <thead><tr><th>Date / Month</th><th className="r">Amount</th></tr></thead>
                    <tbody>
                      {(expenses.byMonth as [string, number][]).map(([m, v]) => (
                        <tr key={`m-${m}`}><td><strong>Month: {m}</strong></td><td className="r"><strong>{money(Number(v))}</strong></td></tr>
                      ))}
                      {(expenses.byDay as [string, number][]).map(([d, v]) => (
                        <tr key={`d-${d}`}><td>{fmtDate(d)}</td><td className="r">{money(Number(v))}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            <section className="rp-card">
              <h3 className="rp-title">All Recorded Expenses ({filteredExpenses.length})</h3>
              <div className="rp-table-wrap">
                {filteredExpenses.length === 0 ? (
                  <p className="rp-empty">No expenses in this period.</p>
                ) : (
                  <table className="rp-table">
                    <thead><tr><th>Date</th><th>Category</th><th>Expense Name</th><th>Method</th><th>Notes / Payee</th><th className="r">Amount</th></tr></thead>
                    <tbody>
                      {filteredExpenses.map((e) => (
                        <tr key={e.id}>
                          <td>{fmtDate(e.date)}</td>
                          <td>{e.category}</td>
                          <td><strong>{e.description}</strong></td>
                          <td>{pretty(e.method)}</td>
                          <td>{e.payee || e.reference || '—'}</td>
                          <td className="r"><strong>{money(Number(e.amount || 0))}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </>
        )
      )}

      {/* TAB 6: PROFIT REPORT */}
      {data && !drill && tab === 'profit' && (
        <section className="rp-card">
          <h3 className="rp-title">Business Profitability Report</h3>
          <p className="rp-sub">Clearly separates Sales Revenue, GST Collected, Cost of Sarees, and Expenses</p>
          <div className="rp-summary-list">
            <div className="rp-summary-row"><span>Sales Revenue (Net Sales incl. GST)</span><span className="rp-summary-val">{money(Number(summary.net || 0))}</span></div>
            <div className="rp-summary-row"><span>Less: GST Collected (tax liability)</span><span className="rp-summary-val">−{money(Number(summary.taxCollected || 0))}</span></div>
            <div className="rp-summary-row highlight"><span>Net Sales (excluding GST)</span><span className="rp-summary-val">{money(Number(summary.netSalesExclGst || 0))}</span></div>
            <div className="rp-summary-row"><span>Less: Cost of Goods Sold (COGS)</span><span className="rp-summary-val">−{money(Number(summary.cogs || 0))}</span></div>
            <div className="rp-summary-row highlight"><span>Gross Profit</span><span className="rp-summary-val">{money(Number(summary.grossProfit || 0))}</span></div>
            <div className="rp-summary-row"><span>Less: Operating Expenses</span><span className="rp-summary-val">−{money(Number(summary.expenses || 0))}</span></div>
            <div className="rp-summary-row highlight">
              <span>Net Profit</span>
              <span className="rp-summary-val" style={{ color: Number(summary.estProfit || 0) < 0 ? '#b42318' : '#157347' }}>
                {money(Number(summary.estProfit || 0))}
              </span>
            </div>
          </div>
          {Number(summary.missingCostUnits || 0) > 0 && (
            <div className="rp-warn">
              Incomplete Profit Warning: {summary.missingCostUnits} sold saree piece(s) have ₹0 purchase cost in the catalogue, so COGS is understated. Add purchase costs in Saree Catalogue for exact profit.
            </div>
          )}
        </section>
      )}

      {/* TAB 7: CUSTOMER REPORT */}
      {data && !drill && tab === 'customers' && (
        <section className="rp-card">
          <h3 className="rp-title">Customer Report</h3>
          <div className="rp-grid-3" style={{ marginTop: 12 }}>
            <div className="rp-summary-list" style={{ marginTop: 0 }}>
              <div className="rp-summary-row"><span>Total Customers</span><span className="rp-summary-val">{Number(summary.totalCustomers || 0)}</span></div>
            </div>
            <div className="rp-summary-list" style={{ marginTop: 0 }}>
              <div className="rp-summary-row"><span>New Customers</span><span className="rp-summary-val">{Number(summary.newCustomers || 0)}</span></div>
            </div>
            <div className="rp-summary-list" style={{ marginTop: 0 }}>
              <div className="rp-summary-row"><span>Repeat Customers</span><span className="rp-summary-val">{Number(summary.repeatCustomers || 0)}</span></div>
            </div>
          </div>
          <div className="rp-table-wrap">
            {filteredCustomers.length === 0 ? (
              <p className="rp-empty">No customer records in this period.</p>
            ) : (
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Customer Name</th>
                    <th>Mobile Number</th>
                    <th className="r">Bills</th>
                    <th className="r">Pieces</th>
                    <th className="r">Total Purchase</th>
                    <th className="r">Last Purchase</th>
                    <th className="r">History</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((c, idx) => (
                    <tr key={`${c.phone}-${idx}`}>
                      <td><strong>{c.name}</strong></td>
                      <td>{c.phone || '—'}</td>
                      <td className="r">{c.bills}</td>
                      <td className="r">{c.pieces} pcs</td>
                      <td className="r"><strong>{money(Number(c.total || 0))}</strong></td>
                      <td className="r">{fmtDate(c.lastPurchaseDate)}</td>
                      <td className="r">
                        <button
                          type="button"
                          className="rp-pill-btn"
                          onClick={() => setDrill({ type: 'customer', customer: c })}
                        >
                          View History
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* TAB 8: RETURNS & REFUNDS REPORT */}
      {data && !drill && tab === 'refunds' && (
        <section className="rp-card">
          <h3 className="rp-title">Returns &amp; Refunds Report</h3>
          <div className="rp-grid-2" style={{ marginTop: 12 }}>
            <div className="rp-summary-list" style={{ marginTop: 0 }}>
              <div className="rp-summary-row"><span>Total Returned Sarees</span><span className="rp-summary-val">{Number(refundSummary.totalReturnedPieces || 0)} pcs</span></div>
              <div className="rp-summary-row"><span>Total Refunded Amount</span><span className="rp-summary-val">{money(Number(refundSummary.totalRefundedAmount || 0))}</span></div>
              <div className="rp-summary-row"><span>Damaged Returns</span><span className="rp-summary-val">{Number(refundSummary.damagedReturnsCount || 0)}</span></div>
            </div>
            <div className="rp-summary-list" style={{ marginTop: 0 }}>
              <div className="rp-summary-row"><span>Full Refunds ({Number(refundSummary.fullRefundsCount || 0)})</span><span className="rp-summary-val">{money(Number(refundSummary.fullRefundsAmount || 0))}</span></div>
              <div className="rp-summary-row"><span>Partial Refunds ({Number(refundSummary.partialRefundsCount || 0)})</span><span className="rp-summary-val">{money(Number(refundSummary.partialRefundsAmount || 0))}</span></div>
            </div>
          </div>
          <div className="rp-table-wrap">
            {refundsList.length === 0 ? (
              <p className="rp-empty">No refund records in this period.</p>
            ) : (
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Refund No</th>
                    <th>Original Invoice</th>
                    <th>Customer</th>
                    <th>Type</th>
                    <th>Reason</th>
                    <th>Method</th>
                    <th className="r">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {refundsList.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.refund_no}</strong></td>
                      <td>{r.invoice_no}</td>
                      <td>{r.customer_name || 'Walk-in Customer'}</td>
                      <td>{pretty(r.refund_type)}</td>
                      <td>{r.refund_reason}</td>
                      <td>{pretty(r.refund_method)}</td>
                      <td className="r"><strong>{money(Number(r.total_refund_paise || 0))}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* TAB 9: DAILY & MONTHLY SALES BREAKDOWN */}
      {data && !drill && tab === 'trends' && (
        <div className="rp-grid-2">
          <section className="rp-card">
            <h3 className="rp-title">Daily Sales Breakdown</h3>
            <p className="rp-sub">Click any date to view individual bills</p>
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr><th>Date</th><th className="r">Bills</th><th className="r">Pieces</th><th className="r">Sales</th></tr>
                </thead>
                <tbody>
                  {dailyRows.map((d) => (
                    <tr key={d.date}>
                      <td>
                        <button
                          type="button"
                          className="rp-link-btn"
                          onClick={() => setDrill({ type: 'bills', title: `Bills on ${fmtDate(d.date)}`, dateFilter: d.date })}
                        >
                          {fmtDate(d.date)}
                        </button>
                      </td>
                      <td className="r">{Number(d.bills || 0)}</td>
                      <td className="r">{Number(d.pieces || 0)} pcs</td>
                      <td className="r"><strong>{money(Number(d.pos || 0) + Number(d.online || 0))}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rp-card">
            <h3 className="rp-title">Monthly Sales Breakdown</h3>
            <p className="rp-sub">Click any month to view individual bills</p>
            <div className="rp-table-wrap">
              {monthlyRows.length === 0 ? (
                <p className="rp-empty">No monthly sales in this period.</p>
              ) : (
                <table className="rp-table">
                  <thead>
                    <tr><th>Month</th><th className="r">Bills</th><th className="r">Pieces</th><th className="r">Sales</th></tr>
                  </thead>
                  <tbody>
                    {monthlyRows.map((m) => (
                      <tr key={m.month}>
                        <td>
                          <button
                            type="button"
                            className="rp-link-btn"
                            onClick={() => setDrill({ type: 'bills', title: `Bills in ${m.month}`, monthFilter: m.month })}
                          >
                            {m.month}
                          </button>
                        </td>
                        <td className="r">{Number(m.bills || 0)}</td>
                        <td className="r">{Number(m.pieces || 0)} pcs</td>
                        <td className="r"><strong>{money(Number(m.pos || 0) + Number(m.online || 0))}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      )}

      <p className="rp-note">
        All figures use India time (IST). Cancelled bills are excluded from sales totals. Stock movements are reconciled from the inventory ledger.
      </p>
    </div>
  );
}
