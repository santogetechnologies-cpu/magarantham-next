"use client";
import { useEffect, useMemo, useState } from "react";
import { money } from "@/lib/core";
import { api } from "../api";
import { downloadCSV } from "./shared";
import "./finance-detail.css";

/* eslint-disable @typescript-eslint/no-explicit-any */
type D = any;
const TABS = [
  ["overview", "Overview"], ["sales", "Sales"], ["products", "Products"], ["money", "Payments"],
  ["expenses", "Expenses"], ["suppliers", "Suppliers"], ["stock", "Stock value"],
] as const;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pretty = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(0)}%` : "—");
const short = (n: number) => { const r = n / 100; return r >= 1e7 ? `${(r / 1e7).toFixed(1)}Cr` : r >= 1e5 ? `${(r / 1e5).toFixed(1)}L` : r >= 1e3 ? `${(r / 1e3).toFixed(1)}k` : String(Math.round(r)); };

function Bars({ rows, tone = "brand" }: { rows: [string, number][]; tone?: string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const total = rows.reduce((a, r) => a + r[1], 0);
  if (!rows.length) return <p className="fd-empty">No data in this period.</p>;
  return (
    <div className="fd-bars">
      {rows.map(([k, v]) => (
        <div key={k} className="fd-bar">
          <span title={k}>{pretty(k)}</span>
          <div className="fd-track"><i className={`t-${tone}`} style={{ width: `${(v / max) * 100}%` }} /></div>
          <b>{money(v)}</b><small>{pct(v, total)}</small>
        </div>
      ))}
    </div>
  );
}

function Trend({ data }: { data: { date: string; pos: number; online: number }[] }) {
  const W = 760, H = 220, P = 34;
  const max = Math.max(1, ...data.map((d) => d.pos + d.online));
  const bw = Math.max(2, (W - P * 2) / data.length - 2);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="fd-trend" role="img" aria-label="Daily sales">
      {[0, 0.5, 1].map((g) => (
        <g key={g}><line x1={P} x2={W - 8} y1={H - P - g * (H - P * 2)} y2={H - P - g * (H - P * 2)} stroke="#eee6df" /><text x={4} y={H - P - g * (H - P * 2) + 4} fontSize="10" fill="#7a6e70">{short(max * g)}</text></g>
      ))}
      {data.map((d, i) => {
        const x = P + i * ((W - P * 2) / data.length);
        const hp = (d.pos / max) * (H - P * 2), ho = (d.online / max) * (H - P * 2);
        return (
          <g key={d.date}>
            <title>{`${d.date}: POS ${money(d.pos)} · Online ${money(d.online)}`}</title>
            <rect x={x} y={H - P - hp} width={bw} height={hp} rx="2" fill="#7a1230" />
            <rect x={x} y={H - P - hp - ho} width={bw} height={ho} rx="2" fill="#b8862f" />
            {(data.length <= 14 || i % Math.ceil(data.length / 10) === 0) && <text x={x + bw / 2} y={H - 12} fontSize="10" textAnchor="middle" fill="#7a6e70">{d.date.slice(5)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return <p className="fd-empty">No data in this period.</p>;
  return (
    <div className="fd-scroll">
      <table className="fd-table">
        <thead><tr>{head.map((h, i) => <th key={h} className={i ? "r" : ""}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? "r" : ""}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" | "gold" }) {
  return <div className={`fd-stat ${tone || ""}`}><span>{label}</span><strong>{value}</strong>{sub && <small>{sub}</small>}</div>;
}

export function FinanceDetail({ from, to, refreshKey }: { from: string; to: string; refreshKey: number }) {
  const [d, setD] = useState<D | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("overview");
  useEffect(() => {
    let live = true;
    setErr("");
    api<D>(`/api/admin/finance-report?from=${from}&to=${to}`).then((r) => live && setD(r)).catch((e) => live && setErr((e as Error).message));
    return () => { live = false; };
  }, [from, to, refreshKey]);

  const s = d?.summary;
  const change = useMemo(() => (s?.prevPeriod && s.prevPeriod.total > 0 ? ((s.gross - s.prevPeriod.total) / s.prevPeriod.total) * 100 : null), [s]);
  if (err) return <section className="ms-card"><p className="fd-empty">{err}</p></section>;
  if (!d?.summary || !Array.isArray(d.daily)) return <section className="ms-card"><p className="fd-empty">Loading detailed report…</p></section>;
  const margin = s.net ? (s.grossProfit / s.net) * 100 : 0;
  const hourRows = (d.hours as number[]).map((v, h) => [`${h % 12 || 12}${h < 12 ? "am" : "pm"}`, v] as [string, number]).filter(([, v]) => v > 0);
  const dayRows = (d.weekdays as number[]).map((v, i) => [DAYS[i], v] as [string, number]);

  function exportAll() {
    downloadCSV(`finance-report-${d.from}-to-${d.to}.csv`, [
      ["Section", "Item", "Value (Rs)", "Extra"],
      ["Summary", "Gross sales", s.gross / 100, ""], ["Summary", "Returns", s.returns / 100, ""], ["Summary", "Net sales", s.net / 100, ""],
      ["Summary", "Cost of goods sold", s.cogs / 100, ""], ["Summary", "Gross profit", s.grossProfit / 100, ""], ["Summary", "Expenses", s.expenses / 100, ""], ["Summary", "Estimated profit", s.estProfit / 100, ""],
      ...d.daily.map((x: any) => ["Daily", x.date, (x.pos + x.online) / 100, `POS ${x.pos / 100} | Online ${x.online / 100}`]),
      ...d.topProducts.map((x: any) => ["Product", x.name, x.revenue / 100, `qty ${x.qty} | profit ${x.profit / 100}`]),
      ...d.categories.map(([k, v]: [string, number]) => ["Category", k, v / 100, ""]),
      ...d.tenders.map(([k, v]: [string, number]) => ["POS payment", k, v / 100, ""]),
      ...(d.expenses?.byCategory || []).map(([k, v]: [string, number]) => ["Expense", k, v / 100, ""]),
      ...(d.purchasing?.suppliers || []).map((x: any) => ["Supplier", x.supplier, x.due / 100, `billed ${x.billed / 100} | paid ${x.paid / 100}`]),
    ]);
  }

  return (
    <section className="ms-card fd">
      <div className="ms-card-head">
        <div><h2>Detailed finance report</h2><p>{d.from} to {d.to} · {d.days} day{d.days > 1 ? "s" : ""} · compared with the {d.days} days before</p></div>
        <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={exportAll}>⬇ Export everything (CSV)</button>
      </div>
      <div className="fd-tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === "overview" && (
        <>
          <div className="fd-stats">
            <Stat label="Net sales" value={money(s.net)} sub={change === null ? "No earlier data to compare" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(0)}% vs earlier period`} tone={change !== null && change < 0 ? "bad" : "good"} />
            <Stat label="Gross profit" value={money(s.grossProfit)} sub={`${margin.toFixed(0)}% margin · cost ${money(s.cogs)}`} tone="gold" />
            <Stat label="Expenses" value={money(s.expenses)} sub="Rent, salary, bills…" />
            <Stat label="Estimated profit" value={money(s.estProfit)} sub="After goods cost and expenses" tone={s.estProfit < 0 ? "bad" : "good"} />
          </div>
          <h3 className="fd-h">Sales every day</h3>
          <div className="fd-legend"><i style={{ background: "#7a1230" }} /> Shop (POS) <i style={{ background: "#b8862f" }} /> Online</div>
          <Trend data={d.daily} />
          <div className="fd-stats small">
            <Stat label="Shop sales" value={money(s.posTotal)} sub={`${s.posBills} bills · avg ${money(s.avgBill)}`} />
            <Stat label="Online sales" value={money(s.onlineTotal)} sub={`${s.onlineOrders} paid orders · avg ${money(s.avgOrder)}`} />
            <Stat label="Returns" value={money(s.returns)} sub="Refunded in this period" tone={s.returns ? "bad" : undefined} />
            <Stat label="Discounts given" value={money(s.discounts)} />
            <Stat label="Tax collected" value={money(s.taxCollected)} />
            <Stat label="Sarees sold" value={String(s.units)} />
          </div>
        </>
      )}

      {tab === "sales" && (
        <div className="fd-grid">
          <div><h3 className="fd-h">Busiest hours (shop)</h3><Bars rows={hourRows} /></div>
          <div><h3 className="fd-h">Busiest days (shop)</h3><Bars rows={dayRows} tone="gold" /></div>
          <div><h3 className="fd-h">Online payment channel</h3><Bars rows={d.channels} tone="blue" /></div>
          <div><h3 className="fd-h">Online order status (count)</h3>
            <Table head={["Status", "Orders"]} rows={d.orderStatus.map(([k, v]: [string, number]) => [pretty(k), v])} /></div>
          <div className="wide"><h3 className="fd-h">Sales by cashier</h3>
            <Table head={["Cashier", "Bills", "Sales", "Discount given", "Avg bill"]} rows={d.cashiers.map((c: any) => [c.name, c.bills, money(c.total), money(c.discount), money(Math.round(c.total / Math.max(1, c.bills)))])} /></div>
          <div className="wide"><h3 className="fd-h">Best customers (shop, by mobile)</h3>
            <Table head={["Mobile", "Spent"]} rows={d.topCustomers.map(([k, v]: [string, number]) => [k, money(v)])} /></div>
        </div>
      )}

      {tab === "products" && (
        <div className="fd-grid">
          <div className="wide"><h3 className="fd-h">Best selling sarees</h3>
            <Table head={["Saree", "Sold", "Sales", "Cost", "Profit"]} rows={d.topProducts.map((p: any) => [p.name, p.qty, money(p.revenue), money(p.cost), money(p.profit)])} /></div>
          <div><h3 className="fd-h">Sales by category</h3><Bars rows={d.categories} /></div>
          <div><h3 className="fd-h">Most profitable</h3>
            <Table head={["Saree", "Profit"]} rows={d.topProfit.map((p: any) => [p.name, money(p.profit)])} /></div>
        </div>
      )}

      {tab === "money" && (
        <div className="fd-grid">
          <div><h3 className="fd-h">Shop money received, by method</h3><Bars rows={d.tenders} tone="green" /></div>
          <div><h3 className="fd-h">Where sales came from</h3>
            <Bars rows={[["Shop (POS)", s.posTotal], ["Online", s.onlineTotal]]} tone="gold" /></div>
          <div className="wide">
            <h3 className="fd-h">Money summary</h3>
            <Table head={["Line", "Amount"]} rows={[
              ["Gross sales (shop + online)", money(s.gross)], ["Less: returns", money(-s.returns)], ["Net sales", money(s.net)],
              ["Less: cost of sarees sold", money(-s.cogs)], ["Gross profit", money(s.grossProfit)],
              ["Less: expenses", money(-s.expenses)], ["Estimated profit", money(s.estProfit)],
              ["Tax collected (info)", money(s.taxCollected)], ["Shipping collected (info)", money(s.shippingCollected)],
            ]} />
            <p className="fd-note">Cost uses each saree’s purchase price. Sarees without a purchase price count as ₹0 cost, so profit can look higher than it is.</p>
          </div>
        </div>
      )}

      {tab === "expenses" && (d.expenses ? (
        <div className="fd-grid">
          <div className="wide fd-stats small"><Stat label="Total expenses" value={money(d.expenses.total)} /><Stat label="Of which salary" value={money(d.expenses.payroll)} /><Stat label="Share of net sales" value={pct(d.expenses.total, s.net)} /></div>
          <div><h3 className="fd-h">By category</h3><Bars rows={d.expenses.byCategory} tone="red" /></div>
          <div><h3 className="fd-h">By payment method</h3><Bars rows={d.expenses.byMethod} tone="blue" /></div>
          <div className="wide"><h3 className="fd-h">Day by day</h3>
            <Table head={["Date", "Spent"]} rows={d.expenses.byDay.map(([k, v]: [string, number]) => [k, money(v)])} /></div>
        </div>
      ) : <p className="fd-empty">You don’t have permission to see expenses.</p>)}

      {tab === "suppliers" && (d.purchasing ? (
        <div className="fd-grid">
          <div className="wide fd-stats small"><Stat label="Still to pay suppliers" value={money(d.purchasing.outstanding)} tone={d.purchasing.outstanding ? "bad" : "good"} /><Stat label="Paid to suppliers in period" value={money(d.purchasing.paidInRange)} /></div>
          <div className="wide"><h3 className="fd-h">Supplier balances</h3>
            <Table head={["Supplier", "Bought", "Paid", "Balance"]} rows={d.purchasing.suppliers.map((x: any) => [x.supplier, money(x.billed), money(x.paid), money(x.due)])} /></div>
        </div>
      ) : <p className="fd-empty">You don’t have permission to see purchases.</p>)}

      {tab === "stock" && (d.stock ? (
        <div className="fd-grid">
          <div className="wide fd-stats small">
            <Stat label="Sarees in stock" value={String(d.stock.pieces)} /><Stat label="Stock value (cost)" value={money(d.stock.atCost)} /><Stat label="Stock value (selling)" value={money(d.stock.atRetail)} tone="gold" />
            <Stat label="Without purchase price" value={String(d.stock.noCost)} sub="Add price for exact profit" tone={d.stock.noCost ? "bad" : undefined} />
          </div>
          <div><h3 className="fd-h">Stock value by category (selling)</h3><Bars rows={d.stock.byCategory} /></div>
          <div><h3 className="fd-h">In stock but not sold this period</h3>
            <Table head={["Saree", "Qty", "Value"]} rows={d.stock.slowMovers.map((x: any) => [x.name, x.qty, money(x.value)])} /></div>
        </div>
      ) : <p className="fd-empty">You don’t have permission to see stock.</p>)}
    </section>
  );
}
