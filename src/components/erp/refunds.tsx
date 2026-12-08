'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { money, Profile } from '@/lib/core';
import { Icon } from '@/components/icon';
import { PosRefundModal, downloadRefundReceiptHtml } from './pos-refund-modal';

type Row = Record<string, any>;

export function RefundsManager({ profile }: { profile: Profile }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [summary, setSummary] = useState({
    total_refunds: 0,
    total_refund_amount_paise: 0,
    pending_refunds: 0,
    completed_refunds: 0,
  });
  const [rows, setRows] = useState<Row[]>([]);
  const [eligibleBills, setEligibleBills] = useState<Row[]>([]);

  // Filters
  const [range, setRange] = useState<'all' | 'today' | 'week' | 'month' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'pending'>('all');
  const [searchQ, setSearchQ] = useState('');

  // Modals
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const [pickBillOpen, setPickBillOpen] = useState(false);
  const [detailRefund, setDetailRefund] = useState<Row | null>(null);
  const [verifyingRefund, setVerifyingRefund] = useState<Row | null>(null);
  const [verifyRefInput, setVerifyRefInput] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const isSuperAdmin = profile?.role === 'superadmin';

  const loadRefunds = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('range', range);
      if (range === 'custom' && fromDate && toDate) {
        params.set('from', fromDate);
        params.set('to', toDate);
      }
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (searchQ.trim()) params.set('q', searchQ.trim());

      const res = await api<Row>(`/api/erp/refunds?${params.toString()}`);
      setMigrationRequired(Boolean(res.migration_required));
      setSummary(
        res.summary || {
          total_refunds: 0,
          total_refund_amount_paise: 0,
          pending_refunds: 0,
          completed_refunds: 0,
        },
      );
      setRows(Array.isArray(res.rows) ? res.rows : []);
      setEligibleBills(Array.isArray(res.eligible_bills) ? res.eligible_bills : []);
    } catch (e) {
      setError((e as Error).message || 'Could not load refund management data.');
    } finally {
      setLoading(false);
    }
  }, [range, fromDate, toDate, statusFilter, searchQ]);

  useEffect(() => {
    void loadRefunds();
  }, [loadRefunds]);

  async function handleVerifyPending(e: React.FormEvent) {
    e.preventDefault();
    if (!verifyingRefund) return;
    setVerifyBusy(true);
    setError('');
    try {
      const res = await api<Row>('/api/erp/refunds', {
        action: 'complete_pending',
        refund_id: verifyingRefund.id,
        transaction_ref: verifyRefInput.trim(),
        provider_verified: true,
      });
      setNoticeMsg(res.message || 'Refund marked as completed.');
      setVerifyingRefund(null);
      setVerifyRefInput('');
      await loadRefunds();
    } catch (err) {
      setError((err as Error).message || 'Could not verify refund payout.');
    } finally {
      setVerifyBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Billing Section Sub-Navigation */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          background: '#FFFDF9',
          border: '1px solid #EAD5C0',
          borderRadius: 12,
          padding: '12px 16px',
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/admin/pos" className="button outline-btn mini-btn">
            <Icon name="pos" /> New Bill
          </Link>
          <Link href="/admin/pos?tab=history" className="button outline-btn mini-btn">
            <Icon name="receipt" /> Bill History
          </Link>
          <span
            className="button mini-btn"
            style={{ pointerEvents: 'none', background: '#800020', borderColor: '#800020', color: '#FFFFFF' }}
          >
            <Icon name="receipt" /> Refund Management
          </span>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="button outline-btn mini-btn"
            onClick={() => void loadRefunds()}
            disabled={loading}
          >
            ↻ Refresh
          </button>
          <button
            type="button"
            className="button mini-btn"
            onClick={() => setPickBillOpen(true)}
            disabled={migrationRequired}
          >
            + Issue New Refund
          </button>
        </div>
      </div>

      {migrationRequired && (
        <div className="modal-error-banner" role="alert">
          Refund database setup required: run{' '}
          <code>supabase/migrations/202612070050_pos_refund_management.sql</code> in the Supabase SQL Editor, then click Refresh.
        </div>
      )}

      {error && (
        <div className="modal-error-banner" role="alert">
          {error}
        </div>
      )}
      {noticeMsg && (
        <div
          role="status"
          style={{
            background: '#DCFCE7',
            border: '1px solid #86EFAC',
            color: '#166534',
            padding: '10px 14px',
            borderRadius: 10,
            fontSize: 13.5,
            fontWeight: 600,
          }}
        >
          {noticeMsg}
        </div>
      )}

      {/* Dashboard Summary KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 14,
        }}
      >
        <div style={{ background: '#FFFDF9', border: '1px solid #EAD5C0', borderLeft: '4px solid #800020', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#7A625E', fontWeight: 600 }}>Total Refunds</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#800020', marginTop: 4 }}>{summary.total_refunds}</div>
        </div>
        <div style={{ background: '#FFFDF9', border: '1px solid #EAD5C0', borderLeft: '4px solid #C49A52', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#7A625E', fontWeight: 600 }}>Total Refund Amount</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#2E1818', marginTop: 4 }}>
            {money(summary.total_refund_amount_paise)}
          </div>
        </div>
        <div style={{ background: '#FFFDF9', border: '1px solid #EAD5C0', borderLeft: '4px solid #D97706', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#7A625E', fontWeight: 600 }}>Pending Refunds</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#B45309', marginTop: 4 }}>{summary.pending_refunds}</div>
        </div>
        <div style={{ background: '#FFFDF9', border: '1px solid #EAD5C0', borderLeft: '4px solid #15803D', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#7A625E', fontWeight: 600 }}>Completed Refunds</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#15803D', marginTop: 4 }}>{summary.completed_refunds}</div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          alignItems: 'center',
          background: '#FFFDF9',
          border: '1px solid #EAD5C0',
          borderRadius: 12,
          padding: 14,
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(
            [
              ['all', 'All Time'],
              ['today', 'Today'],
              ['week', 'This Week'],
              ['month', 'This Month'],
              ['custom', 'Custom Date'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`button mini-btn ${range === val ? '' : 'outline-btn'}`}
              onClick={() => setRange(val)}
            >
              {label}
            </button>
          ))}
        </div>

        {range === 'custom' && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="Refund filter start date"
              style={{ height: 36, fontSize: 13 }}
            />
            <span style={{ fontSize: 12, color: '#7A625E' }}>to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Refund filter end date"
              style={{ height: 36, fontSize: 13 }}
            />
          </div>
        )}

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'pending')}
          aria-label="Filter by refund status"
          style={{ height: 36, fontSize: 13, minWidth: 140 }}
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="pending">Pending</option>
        </select>

        <input
          type="search"
          value={searchQ}
          onChange={(e) => setSearchQ(e.target.value)}
          placeholder="Search Refund ID, Invoice No, Customer, Reason..."
          aria-label="Search refunds"
          style={{ flex: '1 1 220px', height: 36, fontSize: 13 }}
        />
      </div>

      {/* Refund History Table */}
      <div style={{ background: '#FFFDF9', border: '1px solid #EAD5C0', borderRadius: 12, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#FAF3EA', borderBottom: '1px solid #EAD5C0' }}>
              <th style={{ padding: '11px 12px', textAlign: 'left', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Refund ID</th>
              <th style={{ padding: '11px 12px', textAlign: 'left', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Original Invoice</th>
              <th style={{ padding: '11px 12px', textAlign: 'left', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Customer</th>
              <th style={{ padding: '11px 12px', textAlign: 'left', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Refund Date</th>
              <th style={{ padding: '11px 12px', textAlign: 'right', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Refund Amount</th>
              <th style={{ padding: '11px 12px', textAlign: 'left', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Method</th>
              <th style={{ padding: '11px 12px', textAlign: 'left', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Reason</th>
              <th style={{ padding: '11px 12px', textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Status</th>
              <th style={{ padding: '11px 12px', textAlign: 'right', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} style={{ padding: 28, textAlign: 'center', color: '#7A625E' }}>
                  Loading refunds…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ padding: 32, textAlign: 'center', color: '#7A625E' }}>
                  No refunds found for the selected filters.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const isPending = r.status === 'pending';
                const dt = r.created_at
                  ? new Date(r.created_at).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : '';
                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid #F3E8DC' }}>
                    <td style={{ padding: '11px 12px', fontWeight: 700, color: '#800020', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                      {r.refund_no}
                    </td>
                    <td style={{ padding: '11px 12px', fontWeight: 600, whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                      {r.invoice_no}
                    </td>
                    <td style={{ padding: '11px 12px', verticalAlign: 'middle', lineHeight: 1.35 }}>
                      <strong>{r.customer_name || 'Walk-in Customer'}</strong>
                      <div style={{ fontSize: 11.5, color: '#7A625E' }}>
                        {r.customer_code || 'Walk-in'}{r.customer_phone ? ` · ${r.customer_phone}` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '11px 12px', whiteSpace: 'nowrap', fontSize: 12.5, verticalAlign: 'middle' }}>
                      {dt}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                      {money(Number(r.total_refund_paise || 0))}
                    </td>
                    <td style={{ padding: '11px 12px', whiteSpace: 'nowrap', verticalAlign: 'middle', lineHeight: 1.35 }}>
                      {String(r.refund_method || '').replace('_', ' ').toUpperCase()}
                      {r.transaction_ref && (
                        <div style={{ fontSize: 11, color: '#7A625E' }}>Ref: {r.transaction_ref}</div>
                      )}
                    </td>
                    <td style={{ padding: '11px 12px', verticalAlign: 'middle', lineHeight: 1.35 }}>
                      <span>{r.refund_reason}</span>
                      <div style={{ fontSize: 11, color: '#7A625E' }}>
                        Stock: {String(r.stock_condition || '').replace('_', ' ')}
                      </div>
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '3px 9px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 700,
                          background: isPending ? '#FEF3C7' : '#DCFCE7',
                          color: isPending ? '#92400E' : '#166534',
                        }}
                      >
                        {isPending ? 'Pending' : 'Completed'}
                      </span>
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                      <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="button outline-btn mini-btn"
                          onClick={() => setDetailRefund(r)}
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="button outline-btn mini-btn"
                          onClick={() => downloadRefundReceiptHtml(r)}
                        >
                          Print
                        </button>
                        {isPending && (
                          <button
                            type="button"
                            className="button mini-btn"
                            onClick={() => {
                              setVerifyingRefund(r);
                              setVerifyRefInput(String(r.transaction_ref || ''));
                            }}
                          >
                            Verify Payout
                          </button>
                        )}
                        {isSuperAdmin && (
                          <button
                            type="button"
                            className="button outline-btn mini-btn"
                            disabled={deletingId === r.id}
                            style={{ color: '#991B1B', borderColor: '#FCA5A5' }}
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  `Delete refund ${r.refund_no} (${money(Number(r.total_refund_paise || 0))} for ${r.invoice_no})? This removes the refund record and reverses any stock adjustment.`,
                                )
                              ) {
                                return;
                              }
                              setDeletingId(String(r.id));
                              setError('');
                              setNoticeMsg('');
                              try {
                                const res = await api<{ message?: string }>(
                                  `/api/erp/refunds?id=${encodeURIComponent(String(r.id))}`,
                                  undefined,
                                  'DELETE',
                                );
                                setNoticeMsg(res.message || `Refund ${r.refund_no} deleted.`);
                                await loadRefunds();
                              } catch (e: unknown) {
                                setError(e instanceof Error ? e.message : 'Could not delete refund.');
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                          >
                            {deletingId === r.id ? 'Deleting…' : 'Delete'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pick Bill Modal when clicking "+ Issue New Refund" */}
      {pickBillOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="cat-modal-backdrop luxury-admin-shell"
          role="dialog"
          aria-modal="true"
          onClick={() => setPickBillOpen(false)}
        >
          <div
            className="cat-modal-card"
            style={{ maxWidth: 680, width: '95%', maxHeight: '84vh', overflowY: 'auto', padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--serif)', color: '#800020' }}>
                Select Eligible Bill to Refund
              </h3>
              <button type="button" className="cat-close-btn" onClick={() => setPickBillOpen(false)}>✕</button>
            </div>
            {eligibleBills.length === 0 ? (
              <p style={{ color: '#7A625E', fontSize: 13.5 }}>
                {profile.role === 'billing'
                  ? 'No eligible completed bills from your register are available to refund.'
                  : 'No eligible completed POS bills with remaining refundable balance were found.'}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {eligibleBills.map((b) => (
                  <div
                    key={b.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: 12,
                      border: '1px solid #EAD5C0',
                      borderRadius: 10,
                      background: '#FFFDF9',
                    }}
                  >
                    <div>
                      <strong style={{ color: '#800020' }}>{b.invoice_no}</strong> ·{' '}
                      <span>{b.customer_name || 'Walk-in Customer'}</span>
                      <div style={{ fontSize: 12, color: '#7A625E' }}>
                        Bill: {money(Number(b.total_paise || 0))} · Remaining Eligible:{' '}
                        <strong style={{ color: '#15803D' }}>{money(Number(b.remaining_refundable_paise || 0))}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="button mini-btn"
                      onClick={() => {
                        setPickBillOpen(false);
                        setSelectedSaleId(String(b.id));
                      }}
                    >
                      Select →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}

      {/* Refund Details View Modal */}
      {detailRefund && typeof document !== 'undefined' && createPortal(
        <div
          className="cat-modal-backdrop luxury-admin-shell"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailRefund(null)}
        >
          <div
            className="cat-modal-card"
            style={{ maxWidth: 680, width: '95%', maxHeight: '86vh', overflowY: 'auto', padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <span className="modal-eyebrow">REFUND DETAILS</span>
                <h3 style={{ margin: 0, fontFamily: 'var(--serif)', color: '#800020' }}>
                  {detailRefund.refund_no} ({detailRefund.invoice_no})
                </h3>
              </div>
              <button type="button" className="cat-close-btn" onClick={() => setDetailRefund(null)}>✕</button>
            </div>
            <div style={{ fontSize: 13, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14, background: '#FAF5EE', padding: 12, borderRadius: 10 }}>
              <div><strong>Customer:</strong> {detailRefund.customer_name || 'Walk-in Customer'}</div>
              <div><strong>Customer ID:</strong> {detailRefund.customer_code || 'Walk-in'}</div>
              <div><strong>Refund Method:</strong> {String(detailRefund.refund_method || '').toUpperCase()}</div>
              <div><strong>Status:</strong> {String(detailRefund.status || '').toUpperCase()}</div>
              <div><strong>Reason:</strong> {detailRefund.refund_reason}</div>
              <div><strong>Stock Condition:</strong> {String(detailRefund.stock_condition || '').replace('_', ' ')}</div>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginBottom: 14 }}>
              <thead>
                <tr style={{ background: '#FAF3EA', borderBottom: '1px solid #EAD5C0' }}>
                  <th style={{ padding: '7px 8px', textAlign: 'left' }}>Saree</th>
                  <th style={{ padding: '7px 8px', textAlign: 'center' }}>Refund Qty</th>
                  <th style={{ padding: '7px 8px', textAlign: 'right' }}>Unit Price</th>
                  <th style={{ padding: '7px 8px', textAlign: 'right' }}>Line Refund</th>
                </tr>
              </thead>
              <tbody>
                {(detailRefund.pos_refund_items || []).map((it: Row) => (
                  <tr key={it.id} style={{ borderBottom: '1px solid #F3E8DC' }}>
                    <td style={{ padding: '7px 8px' }}>{it.product_name}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'center' }}>{it.refund_qty}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right' }}>{money(Number(it.unit_price_paise || 0))}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 700 }}>{money(Number(it.line_refund_paise || 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16, color: '#800020' }}>
                Final Refund: {money(Number(detailRefund.total_refund_paise || 0))}
              </strong>
              <button
                type="button"
                className="button mini-btn"
                onClick={() => downloadRefundReceiptHtml(detailRefund)}
              >
                <Icon name="printer" /> Print / Download Receipt
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Verify Pending External Refund Modal */}
      {verifyingRefund && typeof document !== 'undefined' && createPortal(
        <div
          className="cat-modal-backdrop luxury-admin-shell"
          role="dialog"
          aria-modal="true"
          onClick={() => setVerifyingRefund(null)}
        >
          <div
            className="cat-modal-card"
            style={{ maxWidth: 460, width: '95%', padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', fontFamily: 'var(--serif)', color: '#800020' }}>
              Verify Payout for {verifyingRefund.refund_no}
            </h3>
            <p style={{ fontSize: 13, color: '#6B4F47', marginBottom: 14 }}>
              Confirm the payment provider / UPI / bank refund transaction reference before marking this refund Completed.
            </p>
            <form onSubmit={handleVerifyPending} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label className="input-group">
                <span>Verified Provider Transaction Reference *</span>
                <input
                  required
                  minLength={4}
                  maxLength={100}
                  value={verifyRefInput}
                  onChange={(e) => setVerifyRefInput(e.target.value)}
                  placeholder="Enter UTR / bank refund ID"
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="button outline-btn" onClick={() => setVerifyingRefund(null)}>
                  Cancel
                </button>
                <button type="submit" className="button" disabled={verifyBusy}>
                  {verifyBusy ? 'Saving…' : 'Mark Completed'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {selectedSaleId && (
        <PosRefundModal
          saleId={selectedSaleId}
          onClose={() => setSelectedSaleId(null)}
          onRefundCompleted={() => {
            void loadRefunds();
          }}
        />
      )}
    </div>
  );
}
