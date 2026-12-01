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
    todayInvoices?: number;
    todayCustomers?: number;
  };
  visualizations?: {
    dailySales?: {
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
    staffToday?: {
      id: string;
      name: string;
      department?: string;
      status: "present" | "leave" | "absent";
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

const DONUT_COLORS = [
  "#7A1230",
  "#F472B6",
  "#EAB308",
  "#FB7185",
  "#0EA5E9",
  "#10B981",
];

const AVATAR_TONES = [
  { bg: "#EDE9FE", color: "#5B21B6" },
  { bg: "#FCE7F3", color: "#9D174D" },
  { bg: "#FEF3C7", color: "#92400E" },
  { bg: "#DCFCE7", color: "#166534" },
  { bg: "#E0F2FE", color: "#0369A1" },
  { bg: "#FFE4E6", color: "#9F1239" },
];

function buildSmoothPath(points: { x: number; y: number }[]) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function DashboardOverview({
  data,
  onAdjustStock,
}: {
  data: OverviewData | null;
  onAdjustStock?: (productId: string) => void;
}) {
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
  const dailySales = viz.dailySales || [];
  const stockDist = viz.stockDistribution || [];
  const attendance = viz.attendanceOverview || {
    total: stats.totalEmployees || 0,
    present: stats.presentToday || 0,
    absent: stats.absentToday || 0,
    onLeave: 0,
  };
  const staffToday = viz.staffToday || [];
  const lowStock = viz.lowStockAlerts || [];
  const recentOrders = viz.recentOrders || [];
  const recentMovements = viz.recentMovements || [];

  const sevenDayTotal = dailySales.reduce((s, d) => s + (d.total || 0), 0);
  const maxDaily = Math.max(10000, ...dailySales.map((d) => d.total || 0));
  const chartHeight = 185;
  const chartWidth = 540;
  const padLeft = 46;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const totalCatStock = Math.max(
    1,
    stockDist.reduce((s, c) => s + (c.stock || 0), 0),
  );
  const donutRadius = 52;
  const donutCircumference = 2 * Math.PI * donutRadius;

  let cumulativeOffset = 0;
  const donutSegments = stockDist.map((item, idx) => {
    const share = (item.stock || 0) / totalCatStock;
    const len = share * donutCircumference;
    const seg = {
      ...item,
      pct: Math.round(share * 100),
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
      dashArray: `${Math.max(0, len - 2)} ${donutCircumference}`,
      dashOffset: -cumulativeOffset,
    };
    cumulativeOffset += len;
    return seg;
  });

  const lowCount = stats.lowStockProducts ?? 0;

  return (
    <div className="luxury-dashboard-overview ms-dash-v2">
      {/* 1. Editorial Silk Welcome Banner */}
      <section className="ms-dash-welcome" aria-label="Welcome banner">
        <div className="ms-dash-welcome-copy">
          <span className="ms-dash-welcome-hi">Welcome back,</span>
          <h2 className="ms-dash-welcome-title">Magarantham!</h2>
          <p className="ms-dash-welcome-sub">
            Grow your business with smart ERP solutions…
          </p>
        </div>

        <div className="ms-dash-welcome-tagline" aria-hidden="true">
          <span>Tradition in Every Thread…</span>
          <svg viewBox="0 0 210 18" fill="none">
            <path
              d="M6 12C62 4 148 3 204 10"
              stroke="#7A1230"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div className="ms-dash-welcome-art" aria-hidden="true">
          <img
            src="/assets/hero.jpg"
            alt=""
            className="ms-dash-welcome-img"
          />
        </div>
      </section>

      <TodoStrip />

      {/* 2. 4 Primary KPI Cards */}
      <section className="ms-kpi-row" aria-label="Key Performance Indicators">
        {/* Total Sarees */}
        <Link href="/admin/products" className="ms-kpi-card ms-kpi-maroon">
          <div className="ms-kpi-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <path d="M3 6h18" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
          </div>
          <div className="ms-kpi-body">
            <span className="ms-kpi-label">Total Sarees</span>
            <strong className="ms-kpi-num">{stats.totalProducts ?? 0}</strong>
            <span className="ms-kpi-meta">
              <em>↑ Active</em> catalogue styles
            </span>
          </div>
        </Link>

        {/* Total Stock Pieces */}
        <Link href="/admin/inventory" className="ms-kpi-card ms-kpi-peach">
          <div className="ms-kpi-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
              <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
            </svg>
          </div>
          <div className="ms-kpi-body">
            <span className="ms-kpi-label">Total Stock Pieces</span>
            <strong className="ms-kpi-num">{stats.totalStockQuantity ?? 0}</strong>
            <span className="ms-kpi-meta">
              <em>{data.available ?? stats.totalStockQuantity ?? 0}</em> available in shop
            </span>
          </div>
        </Link>

        {/* Low Stock Sarees */}
        <Link href="/admin/inventory?tab=low" className="ms-kpi-card ms-kpi-blush">
          <div className="ms-kpi-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <path d="M12 9v4M12 17h.01" />
            </svg>
          </div>
          <div className="ms-kpi-body">
            <span className="ms-kpi-label">Low Stock Sarees</span>
            <strong className="ms-kpi-num">{lowCount}</strong>
            <span className={`ms-kpi-meta ${lowCount === 0 ? "good" : "warn"}`}>
              {lowCount === 0 ? "All Good!" : `${stats.outOfStockProducts ?? 0} out of stock`}
            </span>
          </div>
        </Link>

        {/* Total Staff */}
        <Link href="/admin/employees" prefetch={true} className="ms-kpi-card ms-kpi-maroon">
          <div className="ms-kpi-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <div className="ms-kpi-body">
            <span className="ms-kpi-label">Total Staff</span>
            <strong className="ms-kpi-num">{stats.totalEmployees ?? 0}</strong>
            <span className="ms-kpi-meta">
              <em>{attendance.present}</em> present today
            </span>
          </div>
        </Link>
      </section>

      {/* 3. Middle Analytics & Quick Actions Row */}
      <section className="ms-dash-mid">
        {/* Sales Trend */}
        <div className="ms-dash-card ms-sales-card">
          <div className="ms-dash-card-head">
            <div className="ms-dash-card-title">
              <span className="ms-title-ico">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M3 3v18h18" />
                  <path d="m19 9-5 5-4-4-3 3" />
                </svg>
              </span>
              <h3>Sales Trend</h3>
            </div>
            <div className="ms-sales-pills">
              <span className="ms-pill-muted">Last 7 Days</span>
              <span className="ms-pill-blush">
                Total Sales <strong>{money(sevenDayTotal)}</strong>
              </span>
            </div>
          </div>

          <div className="ms-chart-wrap">
            {dailySales.length > 0 ? (
              <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="ms-area-svg">
                <defs>
                  <linearGradient id="msSalesArea" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#E11D48" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#FFF1F2" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {[0, 0.33, 0.66, 1].map((pct, i) => {
                  const y = padTop + plotH * (1 - pct);
                  const valRupees = Math.round((maxDaily * pct) / 100);
                  const label =
                    valRupees >= 1000
                      ? `${Math.round(valRupees / 1000)}k`
                      : String(valRupees);
                  return (
                    <g key={i}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={chartWidth - padRight}
                        y2={y}
                        stroke="#F1E4D8"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 4}
                        textAnchor="end"
                        fontSize="10.5"
                        fill="#8C6F67"
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}

                {(() => {
                  const pts = dailySales.map((d, idx) => {
                    const x =
                      padLeft +
                      (idx / Math.max(1, dailySales.length - 1)) * plotW;
                    const y =
                      padTop + plotH - ((d.total || 0) / maxDaily) * plotH;
                    return { x, y, ...d };
                  });
                  const lineD = buildSmoothPath(pts);
                  const baseY = padTop + plotH;
                  const areaD = `${lineD} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;

                  return (
                    <>
                      <path d={areaD} fill="url(#msSalesArea)" />
                      <path
                        d={lineD}
                        fill="none"
                        stroke="#9F1239"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                      {pts.map((pt, i) => (
                        <g key={i}>
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r="4"
                            fill="#9F1239"
                            stroke="#FFFFFF"
                            strokeWidth="2"
                          >
                            <title>{`${pt.label}: ${money(pt.total || 0)}`}</title>
                          </circle>
                          <text
                            x={pt.x}
                            y={chartHeight - 8}
                            textAnchor="middle"
                            fontSize="10.5"
                            fill="#6B4F47"
                          >
                            {pt.label}
                          </text>
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>
            ) : (
              <div className="empty-chart-fallback">
                <p>No sales recorded in the past 7 days yet.</p>
              </div>
            )}
          </div>
        </div>

        {/* Stock by Saree Category (Donut Chart + Legend) */}
        <div className="ms-dash-card ms-cat-donut-card">
          <div className="ms-dash-card-head">
            <div className="ms-dash-card-title">
              <span className="ms-title-ico">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                  <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                  <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
                </svg>
              </span>
              <h3>Stock by Saree Category</h3>
            </div>
          </div>

          {stockDist.length > 0 ? (
            <div className="ms-donut-layout">
              <div className="ms-donut-svg-wrap">
                <svg viewBox="0 0 140 140" className="ms-donut-svg">
                  <circle
                    cx="70"
                    cy="70"
                    r={donutRadius}
                    fill="none"
                    stroke="#F4EBE2"
                    strokeWidth="20"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.category}
                      cx="70"
                      cy="70"
                      r={donutRadius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="20"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      transform="rotate(-90 70 70)"
                    >
                      <title>{`${seg.category}: ${seg.stock} pcs (${seg.pct}%)`}</title>
                    </circle>
                  ))}
                </svg>
                <div className="ms-donut-center">
                  <strong>{stats.totalStockQuantity ?? 0}</strong>
                  <span>Total</span>
                </div>
              </div>

              <ul className="ms-donut-legend">
                {donutSegments.map((seg) => (
                  <li key={seg.category}>
                    <span
                      className="ms-legend-dot"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="ms-legend-name" title={seg.category}>
                      {seg.category}
                    </span>
                    <strong className="ms-legend-pct">{seg.pct}%</strong>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="empty-state-text">No category stock data available.</p>
          )}
        </div>

        {/* Quick Actions Card */}
        <div className="ms-dash-card ms-quick-card">
          <div className="ms-quick-head">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
            <h3>Quick Actions</h3>
          </div>
          <div className="ms-quick-list">
            <Link href="/admin/products?action=new" className="ms-quick-item">
              <span className="ms-quick-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span>Add New Saree</span>
              <span className="ms-quick-arrow" aria-hidden="true">›</span>
            </Link>
            <Link href="/admin/inventory?action=adjust" className="ms-quick-item">
              <span className="ms-quick-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                  <path d="M16 16h5v5" />
                </svg>
              </span>
              <span>Stock Adjustment</span>
              <span className="ms-quick-arrow" aria-hidden="true">›</span>
            </Link>
            <Link href="/admin/pos" className="ms-quick-item">
              <span className="ms-quick-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="2" y="4" width="20" height="14" rx="2" />
                  <path d="M8 21h8M12 18v3" />
                </svg>
              </span>
              <span>Open POS Register</span>
              <span className="ms-quick-arrow" aria-hidden="true">›</span>
            </Link>
            <Link href="/admin/reports" className="ms-quick-item">
              <span className="ms-quick-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M3 3v18h18" />
                  <path d="M8 17v-5M13 17V7M18 17v-8" />
                </svg>
              </span>
              <span>View Reports</span>
              <span className="ms-quick-arrow" aria-hidden="true">›</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 4. Bottom 2-Column Row: Today's Overview & Staff Attendance */}
      <section className="ms-dash-bot">
        {/* Today's Overview */}
        <div className="ms-dash-card ms-today-card">
          <div className="ms-dash-card-head">
            <div className="ms-dash-card-title">
              <span className="ms-title-ico">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
              </span>
              <h3>Today&apos;s Overview</h3>
            </div>
            <Link href="/admin/sales-reports" className="text-link">
              View Details &rarr;
            </Link>
          </div>

          <div className="ms-today-grid">
            <div className="ms-today-stat">
              <span className="ms-today-ico">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="8" cy="21" r="1" />
                  <circle cx="19" cy="21" r="1" />
                  <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
                </svg>
              </span>
              <strong>{money(stats.todaySales || 0)}</strong>
              <small>Today&apos;s Sales</small>
            </div>
            <div className="ms-today-stat">
              <span className="ms-today-ico">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
                  <path d="M8 7h8M8 11h8M8 15h5" />
                </svg>
              </span>
              <strong>{stats.todayInvoices ?? 0}</strong>
              <small>Invoices</small>
            </div>
            <div className="ms-today-stat">
              <span className="ms-today-ico">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </span>
              <strong>{stats.todayCustomers ?? 0}</strong>
              <small>Customers</small>
            </div>
            <div className="ms-today-stat">
              <span className="ms-today-ico">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 3" />
                </svg>
              </span>
              <strong>{money(stats.monthlySales || 0)}</strong>
              <small>Monthly Revenue</small>
            </div>
          </div>
        </div>

        {/* Staff Attendance (Today) */}
        <div className="ms-dash-card ms-staff-card">
          <div className="ms-dash-card-head">
            <div className="ms-dash-card-title">
              <span className="ms-title-ico">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </span>
              <h3>Staff Attendance (Today)</h3>
            </div>
            <Link href="/admin/attendance" className="text-link" prefetch={true}>
              Manage &rarr;
            </Link>
          </div>

          {staffToday.length > 0 ? (
            <div className="ms-staff-avatars">
              {staffToday.map((emp, idx) => {
                const tone = AVATAR_TONES[idx % AVATAR_TONES.length];
                const initial = (emp.name || "S").trim().charAt(0).toUpperCase();
                return (
                  <div key={emp.id} className="ms-staff-chip">
                    <span
                      className="ms-staff-circle"
                      style={{ background: tone.bg, color: tone.color }}
                    >
                      {initial}
                    </span>
                    <strong className="ms-staff-name" title={emp.name}>
                      {emp.name}
                    </strong>
                    <span className={`ms-staff-pill ${emp.status}`}>
                      {emp.status === "present"
                        ? "Present"
                        : emp.status === "leave"
                          ? "Leave"
                          : "Absent"}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="attendance-pill-stats" style={{ marginTop: 10 }}>
              <div className="att-box present">
                <span className="att-number">{attendance.present}</span>
                <span className="att-label">Present</span>
              </div>
              <div className="att-box absent">
                <span className="att-number">{attendance.absent}</span>
                <span className="att-label">Absent / Off</span>
              </div>
              <div className="att-box leave">
                <span className="att-number">{attendance.onLeave}</span>
                <span className="att-label">On Leave</span>
              </div>
              <div className="att-box total">
                <span className="att-number">{attendance.total}</span>
                <span className="att-label">Total Staff</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 5. Actionable Tables Grid */}
      <section className="dashboard-tables-grid">
        {/* Low Stock Alerts */}
        <div className="table-widget-panel">
          <div className="widget-header">
            <div className="widget-title-group">
              <span className="widget-badge-alert">Alert</span>
              <h3>Low Stock Inventory</h3>
            </div>
            <Link href="/admin/inventory" className="text-link">
              Open Inventory &rarr;
            </Link>
          </div>

          <div className="table-responsive-wrapper">
            <table className="luxury-table">
              <thead>
                <tr>
                  <th>Saree / Style</th>
                  <th>SKU</th>
                  <th>Category</th>
                  <th>Stock</th>
                  <th>Min Level</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {lowStock.length > 0 ? (
                  lowStock.map((item) => (
                    <tr key={item.id}>
                      <td className="product-title-cell">
                        <img
                          src={item.image_path || "/assets/brand-logo.png"}
                          alt={item.name}
                          className="table-thumb"
                        />
                        <span className="table-product-name">{item.name}</span>
                      </td>
                      <td className="sku-cell"><code>{item.sku}</code></td>
                      <td>{item.category}</td>
                      <td>
                        <span
                          className={`stock-badge ${
                            item.stock_on_hand === 0 ? "out" : "low"
                          }`}
                        >
                          {item.stock_on_hand} pcs
                        </span>
                      </td>
                      <td>{item.min_stock_level ?? 0} pcs</td>
                      <td>
                        {onAdjustStock ? (
                          <button
                            type="button"
                            className="button mini-btn"
                            onClick={() => onAdjustStock(item.id)}
                          >
                            + Stock In
                          </button>
                        ) : (
                          <Link
                            href={`/admin/inventory?product=${item.id}`}
                            className="button mini-btn"
                          >
                            Adjust
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="table-empty-cell">
                      &check; All inventory levels are healthy! No low stock alerts.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Orders */}
        <div className="table-widget-panel">
          <div className="widget-header">
            <div className="widget-title-group">
              <span className="widget-badge-gold">Orders</span>
              <h3>Recent Saree Orders</h3>
            </div>
            <Link href="/admin/orders" className="text-link">
              View All Orders &rarr;
            </Link>
          </div>

          <div className="table-responsive-wrapper">
            <table className="luxury-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Channel</th>
                  <th>Amount</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.length > 0 ? (
                  recentOrders.map((ord) => (
                    <tr key={ord.id}>
                      <td>
                        <Link
                          href={`/admin/orders/${ord.id}`}
                          className="order-link-bold"
                        >
                          #{ord.number}
                        </Link>
                      </td>
                      <td>
                        <span className="channel-tag">{ord.channel.toUpperCase()}</span>
                      </td>
                      <td className="money-cell">{money(ord.total_paise)}</td>
                      <td>
                        <span
                          className={`pill-status ${
                            ord.payment_status === "paid"
                              ? "status-paid"
                              : "status-pending"
                          }`}
                        >
                          {ord.payment_status}
                        </span>
                      </td>
                      <td>
                        <span className="status-label-cap">
                          {ord.status.replace("_", " ")}
                        </span>
                      </td>
                      <td className="date-cell">
                        {new Date(ord.created_at).toLocaleDateString("en-IN", {
                          month: "short",
                          day: "numeric",
                        })}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="table-empty-cell">
                      No customer orders placed yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Stock Movements */}
        <div className="table-widget-panel full-width">
          <div className="widget-header">
            <div className="widget-title-group">
              <span className="widget-badge-neutral">Ledger</span>
              <h3>Recent Stock Movement Audit Trail</h3>
            </div>
            <Link href="/admin/inventory" className="text-link">
              Full Ledger &rarr;
            </Link>
          </div>

          <div className="table-responsive-wrapper">
            <table className="luxury-table">
              <thead>
                <tr>
                  <th>Product Saree</th>
                  <th>SKU</th>
                  <th>Adjustment (Delta)</th>
                  <th>Reason</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {recentMovements.length > 0 ? (
                  recentMovements.map((mov) => (
                    <tr key={mov.id}>
                      <td className="font-medium">
                        {mov.products?.name || "Silk Saree"}
                      </td>
                      <td>
                        <code>{mov.products?.sku || mov.product_id.slice(0, 8)}</code>
                      </td>
                      <td>
                        <span
                          className={`delta-badge ${
                            mov.delta > 0 ? "positive" : "negative"
                          }`}
                        >
                          {mov.delta > 0 ? `+${mov.delta}` : mov.delta} pcs
                        </span>
                      </td>
                      <td>{mov.reason}</td>
                      <td className="date-cell">
                        {new Date(mov.created_at).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="table-empty-cell">
                      No stock movement ledger records recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

type Todo = { key: string; label: string; hint: string; href: string; count: number };

/** "What needs doing": one tap to each pending job, only for jobs this person can do. */
function TodoStrip() {
  const [tasks, setTasks] = useState<Todo[] | null>(null);
  useEffect(() => {
    api<{ tasks: Todo[] }>("/api/admin/todo").then((r) => setTasks(r.tasks)).catch(() => setTasks([]));
  }, []);
  if (!tasks) return null;
  const open = tasks.filter((t) => t.count > 0);
  return (
    <section className="todo-strip" aria-label="What needs doing">
      <div className="todo-head">
        <h3>What needs doing</h3>
        <span>{open.length ? `${open.length} job${open.length === 1 ? "" : "s"} waiting` : "All clear — nothing waiting right now."}</span>
      </div>
      {open.length > 0 && (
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
      )}
    </section>
  );
}
