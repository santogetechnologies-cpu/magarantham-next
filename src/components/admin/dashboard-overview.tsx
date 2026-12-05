"use client";
import React, { useEffect, useState } from "react";
import { api } from "../api";
import Link from "next/link";
import { money } from "@/lib/core";

export type OverviewData = {
  profile?: {
    display_name?: string;
    role?: string;
    email?: string;
  };
  orders?: number | null;
  available?: number | null;
  stats?: {
    totalProducts?: number;
    totalStockQuantity?: number;
    lowStockProducts?: number;
    outOfStockProducts?: number;
    totalEmployees?: number;
    presentToday?: number;
    absentToday?: number;
    activeOffers?: number;
    todaySales?: number;
    monthlySales?: number;
    todayInvoicesCount?: number;
    todayCustomersCount?: number;
    avgBillTime?: string;
    sareesGrowthPct?: number;
    stockGrowthPct?: number;
    staffGrowthPct?: number;
  };
  visualizations?: {
    dailySales?: {
      date: string;
      label: string;
      online: number;
      pos: number;
      total: number;
    }[];
    dailySales30?: {
      date: string;
      label: string;
      online: number;
      pos: number;
      total: number;
    }[];
    stockDistribution?: {
      category: string;
      count: number;
      stock: number;
    }[];
    attendanceOverview?: {
      total: number;
      present: number;
      absent: number;
      onLeave: number;
    };
    staffAttendanceList?: {
      id: string;
      name: string;
      department?: string;
      status: string;
    }[];
    lowStockAlerts?: {
      id: string;
      name: string;
      sku: string;
      category: string;
      stock_on_hand: number;
      min_stock_level: number;
      price_paise: number;
      image_path: string;
    }[];
    recentOrders?: {
      id: string;
      number: number;
      total_paise: number;
      status: string;
      payment_status: string;
      channel: string;
      created_at: string;
    }[];
    recentMovements?: {
      id: string;
      product_id: string;
      delta: number;
      reason: string;
      created_at: string;
      products?: {
        name: string;
        sku: string;
      };
    }[];
  };
};

const DONUT_COLORS = ["#850F32", "#E85D83", "#E8B96B", "#A83256", "#C49A52", "#D8A7B1"];

function formatCompactRupees(paise: number): string {
  const rs = Math.round(paise / 100);
  if (rs === 0) return "0k";
  if (rs >= 1000) {
    const k = rs / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return String(rs);
}

function formatGrowth(pct: number | undefined): { text: string; arrow: string; positive: boolean } {
  const val = Number(pct || 0);
  if (val < 0) return { text: `${Math.abs(val)}%`, arrow: "↓", positive: false };
  return { text: `${val}%`, arrow: "↑", positive: true };
}

export function DashboardOverview({
  data,
}: {
  data: OverviewData | null;
  onAdjustStock?: (productId: string) => void;
}) {
  const [salesDays, setSalesDays] = useState<7 | 14 | 30>(7);

  if (!data) {
    return (
      <div className="dashboard-loading-skeleton">
        <div className="skeleton-hero" />
        <div className="skeleton-grid-cards">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton-card" />
          ))}
        </div>
      </div>
    );
  }

  const stats = data.stats || {};
  const viz = data.visualizations || {};
  const allSales30 = viz.dailySales30?.length ? viz.dailySales30 : viz.dailySales || [];
  const salesSeries = allSales30.slice(-salesDays);
  const rangeTotalPaise = salesSeries.reduce((sum, d) => sum + (d.total || 0), 0);

  const stockDist = viz.stockDistribution || [];
  const nonZeroDist = stockDist.filter((c) => (c.stock || 0) > 0);
  const groupedDist =
    nonZeroDist.length > 5
      ? [
          ...nonZeroDist.slice(0, 4),
          {
            category: "Other Sarees",
            count: nonZeroDist.slice(4).reduce((s, c) => s + (c.count || 0), 0),
            stock: nonZeroDist.slice(4).reduce((s, c) => s + (c.stock || 0), 0),
          },
        ]
      : nonZeroDist;
  const totalStockForDonut = Math.max(
    1,
    groupedDist.reduce((s, c) => s + (c.stock || 0), 0),
  );
  const totalStockDisplay = stats.totalStockQuantity ?? stockDist.reduce((s, c) => s + (c.stock || 0), 0);

  const staffList = viz.staffAttendanceList || [];
  const lowStockCount = stats.lowStockProducts ?? 0;

  const sareesGrowth = formatGrowth(stats.sareesGrowthPct);
  const stockGrowth = formatGrowth(stats.stockGrowthPct);
  const staffGrowth = formatGrowth(stats.staffGrowthPct);

  // Sales SVG dimensions & smooth path
  const svgW = 540;
  const svgH = 200;
  const padL = 44;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const rawMax = Math.max(100000, ...salesSeries.map((d) => d.total || 0)); // at least 1,000 Rs scale
  const maxStepRs = Math.ceil(rawMax / 100 / 3000) * 3000 || 3000;
  const maxYPaise = maxStepRs * 100;

  const points = salesSeries.map((d, idx) => {
    const x =
      salesSeries.length <= 1
        ? padL + plotW / 2
        : padL + (idx / (salesSeries.length - 1)) * plotW;
    const ratio = Math.min(1, Math.max(0, (d.total || 0) / maxYPaise));
    const y = padT + plotH - ratio * plotH;
    return { x, y, ...d };
  });

  // Smooth cubic bezier curve
  const linePath = points.reduce((acc, pt, i) => {
    if (i === 0) return `M ${pt.x} ${pt.y}`;
    const prev = points[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
  }, "");

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${padT + plotH} L ${points[0].x} ${padT + plotH} Z`
      : "";

  // Donut segments (largest-remainder percentage rounding so slices always sum to 100%)
  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const rawPcts = groupedDist.map((item) => ((item.stock || 0) / totalStockForDonut) * 100);
  const roundedPcts = rawPcts.map((p) => Math.floor(p));
  let remainderPct = groupedDist.length > 0 ? 100 - roundedPcts.reduce((s, v) => s + v, 0) : 0;
  const orderByFrac = rawPcts
    .map((p, idx) => ({ idx, frac: p - Math.floor(p) }))
    .sort((a, b) => b.frac - a.frac);
  for (const entry of orderByFrac) {
    if (remainderPct <= 0) break;
    roundedPcts[entry.idx] += 1;
    remainderPct -= 1;
  }

  let runningOffset = 0;
  const donutSegments = groupedDist.map((item, idx) => {
    const share = (item.stock || 0) / totalStockForDonut;
    const pct = roundedPcts[idx] ?? 0;
    const dashLen = share * donutCircumference;
    const gap = groupedDist.length > 1 ? 1.5 : 0;
    const seg = {
      ...item,
      pct,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
      dashArray: `${Math.max(1, dashLen - gap)} ${donutCircumference}`,
      dashOffset: -runningOffset,
    };
    runningOffset += dashLen;
    return seg;
  });

  return (
    <div className="ms-ref-dashboard">
      {/* 1. Welcome Banner */}
      <section className="ms-welcome-banner" aria-label="Welcome banner">
        <div className="ms-welcome-copy">
          <p className="ms-welcome-greet">Welcome back,</p>
          <h1 className="ms-welcome-brand">Magarantham!</h1>
          <p className="ms-welcome-sub">
            Grow your business with smart ERP solutions...
          </p>
        </div>
        {/* Flowing silk: layered ribbons drift slowly with a travelling gold sheen */}
        <svg className="ms-silk" viewBox="0 0 800 300" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="silkA" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor="#f3c86f" stopOpacity=".0" />
              <stop offset=".45" stopColor="#f3c86f" stopOpacity=".55" />
              <stop offset="1" stopColor="#b8862f" stopOpacity=".05" />
            </linearGradient>
            <linearGradient id="silkB" x1="0" x2="1">
              <stop offset="0" stopColor="#ffd9e2" stopOpacity="0" />
              <stop offset=".5" stopColor="#ffd9e2" stopOpacity=".28" />
              <stop offset="1" stopColor="#ffd9e2" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="silkShine" x1="0" x2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset=".5" stopColor="#fff6dd" stopOpacity=".55" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g className="ms-silk-r r1"><path d="M0 210 C 160 120, 320 300, 480 190 S 760 90, 960 170 S 1280 260, 1600 150 L 1600 300 L 0 300 Z" fill="url(#silkA)" /></g>
          <g className="ms-silk-r r2"><path d="M0 150 C 200 250, 360 60, 560 150 S 900 240, 1100 120 S 1400 60, 1600 160" fill="none" stroke="url(#silkB)" strokeWidth="38" strokeLinecap="round" /></g>
          <g className="ms-silk-r r3"><path d="M0 240 C 180 170, 380 280, 560 220 S 920 140, 1120 230 S 1420 280, 1600 210" fill="none" stroke="#f3c86f" strokeOpacity=".5" strokeWidth="1.6" /></g>
          <g className="ms-silk-r r4"><path d="M0 120 C 220 60, 420 200, 640 110 S 1000 40, 1200 120 S 1480 190, 1600 100" fill="none" stroke="#f3c86f" strokeOpacity=".35" strokeWidth="1.2" /></g>
          <rect className="ms-silk-shine" x="-300" y="0" width="260" height="300" fill="url(#silkShine)" />
        </svg>
      </section>

      {/* 2. Four Summary Statistics Cards */}
      <section className="ms-stat-row" aria-label="Summary statistics">
        {/* Card 1: Total Sarees */}
        <Link href="/admin/products" className="ms-stat-card ms-stat-burgundy">
          <div className="ms-stat-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <path d="M3 6h18" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
          </div>
          <div className="ms-stat-body">
            <span className="ms-stat-label">Total Sarees</span>
            <strong className="ms-stat-val">{stats.totalProducts ?? 0}</strong>
            <span className="ms-stat-meta">
              <b className="ms-growth-light">{sareesGrowth.arrow} {sareesGrowth.text}</b> vs last month
            </span>
          </div>
        </Link>

        {/* Card 2: Total Stock Pieces */}
        <Link href="/admin/inventory" className="ms-stat-card ms-stat-cream">
          <div className="ms-stat-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
              <path d="m3.3 7 8.7 5 8.7-5" />
              <path d="M12 22V12" />
            </svg>
          </div>
          <div className="ms-stat-body">
            <span className="ms-stat-label">Total Stock Pieces</span>
            <strong className="ms-stat-val">{totalStockDisplay}</strong>
            <span className="ms-stat-meta">
              <b className={stockGrowth.positive ? "ms-growth-ok" : "ms-growth-bad"}>
                {stockGrowth.arrow} {stockGrowth.text}
              </b>{" "}
              vs last month
            </span>
          </div>
        </Link>

        {/* Card 3: Low Stock Sarees */}
        <Link href="/admin/inventory?tab=low" className="ms-stat-card ms-stat-blush">
          <div className="ms-stat-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
            </svg>
          </div>
          <div className="ms-stat-body">
            <span className="ms-stat-label">Low Stock Sarees</span>
            <strong className="ms-stat-val">{lowStockCount}</strong>
            <span className={`ms-stat-status ${lowStockCount === 0 ? "ok" : "warn"}`}>
              {lowStockCount === 0 ? "All Good!" : `${lowStockCount} need restock`}
            </span>
          </div>
        </Link>

        {/* Card 4: Total Staff */}
        <Link href="/admin/employees" className="ms-stat-card ms-stat-burgundy" prefetch={true}>
          <div className="ms-stat-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <div className="ms-stat-body">
            <span className="ms-stat-label">Total Staff</span>
            <strong className="ms-stat-val">{stats.totalEmployees ?? 0}</strong>
            <span className="ms-stat-meta">
              <b className="ms-growth-light">{staffGrowth.arrow} {staffGrowth.text}</b> vs last month
            </span>
          </div>
        </Link>
      </section>

      {/* 3. Main Three-Column Analytics Row */}
      <section className="ms-analytics-3col" aria-label="Analytics and Quick Actions">
        {/* LEFT: Sales Trend */}
        <div className="ms-card ms-sales-card">
          <div className="ms-card-head">
            <div className="ms-card-title">
              <span className="ms-title-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 3v18h18" />
                  <path d="m19 9-5 5-4-4-3 3" />
                </svg>
              </span>
              <h2>Sales Trend</h2>
            </div>
            <div className="ms-sales-controls">
              <select
                aria-label="Sales trend range"
                className="ms-range-select"
                value={salesDays}
                onChange={(e) => setSalesDays(Number(e.target.value) as 7 | 14 | 30)}
              >
                <option value={7}>Last 7 Days</option>
                <option value={14}>Last 14 Days</option>
                <option value={30}>Last 30 Days</option>
              </select>
              <div className="ms-total-sales-pill">
                <small>Total Sales</small>
                <strong>₹{Math.round(rangeTotalPaise / 100).toLocaleString("en-IN")}</strong>
              </div>
            </div>
          </div>

          <div className="ms-sales-chart-wrap">
            {points.length > 0 ? (
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="ms-sales-svg" role="img" aria-label="Daily sales area chart">
                <defs>
                  <linearGradient id="msSalesArea" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#E85D83" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#FCE4EC" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {[0, 1 / 3, 2 / 3, 1].map((pct, i) => {
                  const y = padT + plotH - plotH * pct;
                  const tickPaise = Math.round(maxYPaise * pct);
                  return (
                    <g key={i}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={svgW - padR}
                        y2={y}
                        stroke="#F0E2D3"
                        strokeDasharray={i === 0 ? undefined : "3 3"}
                        strokeWidth="1"
                      />
                      <text
                        x={padL - 8}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="10.5"
                        fill="#7D6262"
                      >
                        {formatCompactRupees(tickPaise)}
                      </text>
                    </g>
                  );
                })}

                <path d={areaPath} fill="url(#msSalesArea)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#850F32"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />

                {points.map((pt, i) => {
                  const showLabel =
                    salesDays === 7 ||
                    i === 0 ||
                    i === points.length - 1 ||
                    (salesDays === 14 ? i % 2 === 0 : i % 5 === 0);
                  return (
                    <g key={pt.date}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={salesDays > 14 ? 2.8 : 4}
                        fill="#850F32"
                        stroke="#FFFDF9"
                        strokeWidth="1.5"
                      >
                        <title>{`${pt.label}: ${money(pt.total)}`}</title>
                      </circle>
                      {showLabel && (
                        <text
                          x={pt.x}
                          y={svgH - 10}
                          textAnchor="middle"
                          fontSize="10.5"
                          fill="#6E5252"
                        >
                          {pt.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            ) : (
              <p className="ms-empty-muted">No sales recorded in this period yet.</p>
            )}
          </div>
        </div>

        {/* MIDDLE: Stock by Saree Category Donut */}
        <div className="ms-card ms-donut-card">
          <div className="ms-card-head">
            <div className="ms-card-title">
              <span className="ms-title-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                  <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
                </svg>
              </span>
              <h2>Stock by Saree Category</h2>
            </div>
          </div>

          <div className="ms-donut-body">
            <div className="ms-donut-wrap">
              <svg viewBox="0 0 124 124" className="ms-donut-svg" role="img" aria-label="Stock by saree category donut chart">
                <circle
                  cx="62"
                  cy="62"
                  r={donutRadius}
                  fill="none"
                  stroke="#F5E9DC"
                  strokeWidth="18"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.category}
                    cx="62"
                    cy="62"
                    r={donutRadius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="18"
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    transform="rotate(-90 62 62)"
                  >
                    <title>{`${seg.category}: ${seg.stock} pcs (${seg.pct}%)`}</title>
                  </circle>
                ))}
              </svg>
              <div className="ms-donut-center">
                <strong>{totalStockDisplay}</strong>
                <span>Total</span>
              </div>
            </div>

            <ul className="ms-donut-legend">
              {donutSegments.length > 0 ? (
                donutSegments.map((seg) => (
                  <li key={seg.category}>
                    <i style={{ backgroundColor: seg.color }} />
                    <span className="ms-leg-name" title={`${seg.stock} pieces · ${seg.count} styles`}>
                      {seg.category}
                    </span>
                    <strong className="ms-leg-pct">{seg.pct}%</strong>
                  </li>
                ))
              ) : (
                <li className="ms-empty-muted">No stock data available</li>
              )}
            </ul>
          </div>
        </div>

        {/* RIGHT: Quick Actions */}
        <div className="ms-card ms-quick-card">
          <div className="ms-quick-head">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
            <h2>Quick Actions</h2>
          </div>
          <div className="ms-quick-list">
            <Link href="/admin/products?action=new" className="ms-quick-row">
              <span className="ms-quick-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span className="ms-quick-text">Add New Saree</span>
              <span className="ms-quick-chev" aria-hidden="true">›</span>
            </Link>
            <Link href="/admin/inventory?action=adjust" className="ms-quick-row">
              <span className="ms-quick-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                  <path d="M16 16h5v5" />
                </svg>
              </span>
              <span className="ms-quick-text">Stock Adjustment</span>
              <span className="ms-quick-chev" aria-hidden="true">›</span>
            </Link>
            <Link href="/admin/pos" className="ms-quick-row">
              <span className="ms-quick-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="14" rx="2" />
                  <path d="M8 21h8M12 18v3" />
                </svg>
              </span>
              <span className="ms-quick-text">Open POS Register</span>
              <span className="ms-quick-chev" aria-hidden="true">›</span>
            </Link>
            <Link href="/admin/reports" className="ms-quick-row">
              <span className="ms-quick-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 3v18h18" />
                  <path d="M18 17V9M13 17V5M8 17v-3" />
                </svg>
              </span>
              <span className="ms-quick-text">View Reports</span>
              <span className="ms-quick-chev" aria-hidden="true">›</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 4. Bottom Two-Column Row */}
      <section className="ms-bottom-2col" aria-label="Today's Overview and Staff Attendance">
        {/* LEFT: Today's Overview */}
        <div className="ms-card ms-today-card">
          <div className="ms-card-head">
            <div className="ms-card-title">
              <span className="ms-title-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="18" x="3" y="4" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
              </span>
              <h2>Today&apos;s Overview</h2>
            </div>
            <Link href="/admin/reports" className="ms-card-link">
              View Details &rarr;
            </Link>
          </div>

          <div className="ms-today-grid">
            <div className="ms-today-metric">
              <span className="ms-today-icon" aria-hidden="true">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="8" cy="21" r="1" />
                  <circle cx="19" cy="21" r="1" />
                  <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
                </svg>
              </span>
              <strong>{money(stats.todaySales || 0)}</strong>
              <span>Today&apos;s Sales</span>
            </div>

            <div className="ms-today-metric">
              <span className="ms-today-icon" aria-hidden="true">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                  <path d="M14 2v6h6M16 13H8M16 17H8" />
                </svg>
              </span>
              <strong>{stats.todayInvoicesCount ?? 0}</strong>
              <span>Invoices</span>
            </div>

            <div className="ms-today-metric">
              <span className="ms-today-icon" aria-hidden="true">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </span>
              <strong>{stats.todayCustomersCount ?? 0}</strong>
              <span>Customers</span>
            </div>

            <div className="ms-today-metric">
              <span className="ms-today-icon" aria-hidden="true">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </span>
              <strong>{stats.avgBillTime || "00:00"}</strong>
              <span>Avg Bill Time</span>
            </div>
          </div>
        </div>

        {/* RIGHT: Staff Attendance (Today) */}
        <div className="ms-card ms-attendance-card">
          <div className="ms-card-head">
            <div className="ms-card-title">
              <span className="ms-title-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </span>
              <h2>Staff Attendance (Today)</h2>
            </div>
            <Link href="/admin/attendance" className="ms-card-link" prefetch={true}>
              Manage &rarr;
            </Link>
          </div>

          <div className="ms-staff-strip">
            {staffList.length > 0 ? (
              staffList.map((emp, idx) => {
                const initial = (emp.name || "S").trim().charAt(0).toUpperCase();
                const firstName = (emp.name || "Staff").trim().split(/\s+/)[0];
                const tone =
                  emp.status === "Present"
                    ? "present"
                    : emp.status === "Leave"
                      ? "leave"
                      : "absent";
                const avatarTone = ["lav", "gold", "rose", "sage"][idx % 4];
                return (
                  <div key={emp.id} className="ms-staff-item">
                    <span className={`ms-staff-avatar tone-${avatarTone}`}>{initial}</span>
                    <strong title={emp.name}>{firstName}</strong>
                    <span className={`ms-att-pill ${tone}`}>{emp.status}</span>
                  </div>
                );
              })
            ) : (
              <p className="ms-empty-muted">No active staff members recorded yet.</p>
            )}
          </div>
        </div>
      </section>

      <TodoStrip />
    </div>
  );
}

type Todo = { key: string; label: string; hint: string; href: string; count: number };

/** "What needs doing": only shown when pending operational tasks exist. */
function TodoStrip() {
  const [tasks, setTasks] = useState<Todo[] | null>(null);
  useEffect(() => {
    api<{ tasks: Todo[] }>("/api/admin/todo")
      .then((r) => setTasks(r.tasks))
      .catch(() => setTasks([]));
  }, []);
  if (!tasks) return null;
  const open = tasks.filter((t) => t.count > 0);
  if (!open.length) return null;
  return (
    <section className="todo-strip" aria-label="What needs doing">
      <div className="todo-head">
        <h3>What needs doing</h3>
        <span>{`${open.length} job${open.length === 1 ? "" : "s"} waiting`}</span>
      </div>
      <div className="todo-grid">
        {open.map((t) => (
          <Link key={t.key} href={t.href} className={`todo-card todo-${t.key}`}>
            <strong>{t.count}</strong>
            <span className="todo-label">{t.label}</span>
            <small>{t.hint}</small>
            <span className="todo-go" aria-hidden="true">Open →</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
