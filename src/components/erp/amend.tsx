'use client';
import { FormEvent, ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { References, Row, useERP } from './shared';

/** Shared popup used by the super admin "Edit" forms. */
function Dialog({ title, hint, busy, onClose, onSubmit, children }: { title: string; hint?: string; busy: boolean; onClose: () => void; onSubmit: () => void; children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="cat-modal-backdrop luxury-admin-shell" onClick={onClose}>
      <div className="cat-modal-card" role="dialog" aria-label={title} style={{ maxWidth: 620, width: '94%' }} onClick={(e) => e.stopPropagation()}>
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>
          <div className="cat-modal-header">
            <h2>{title}</h2>
            <button type="button" className="cat-close-btn" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <div className="cat-modal-body" style={{ display: 'grid', gap: 12 }}>
            {hint && <p className="ms-muted">{hint}</p>}
            {children}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="button outline-btn" onClick={onClose}>Cancel</button>
              <button type="submit" className="button gold-btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

function useSave(done: () => void) {
  const { notice } = useERP();
  const [busy, setBusy] = useState(false);
  const save = async (payload: Row) => {
    setBusy(true);
    try {
      const r = await api<{ message: string }>('/api/admin/amend', payload);
      notice(r.message);
      done();
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, save };
}

const field = (label: string, input: ReactNode) => (
  <label className="ap-field">
    <span className="ap-label">{label}</span>
    {input}
  </label>
);

export function PurchaseEdit({ purchase, refs, productName, onClose, onSaved }: { purchase: Row; refs: References; productName: (id: string) => string; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ supplier_id: purchase.supplier_id as string, supplier_invoice: String(purchase.supplier_invoice || ''), note: String(purchase.note || ''), expected_on: String(purchase.expected_on || '') });
  const [lines, setLines] = useState<{ item_id: string; product_id: string; cost: string; tax: string }[]>(
    (purchase.purchase_items as Row[]).map((i) => ({ item_id: i.id, product_id: i.product_id, cost: String(i.unit_cost_paise / 100), tax: String(i.tax_bps / 100) })),
  );
  const { busy, save } = useSave(onSaved);
  const set = (i: number, patch: Partial<(typeof lines)[number]>) => setLines((all) => all.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <Dialog
      title={`Edit PO-${purchase.number}`}
      hint="Correct the invoice details and prices. To change how many sarees arrived, use Receive or Return."
      busy={busy}
      onClose={onClose}
      onSubmit={() =>
        void save({
          action: 'purchase_details', id: purchase.id, ...form, expected_on: form.expected_on || null,
          lines: lines.map((l) => ({ item_id: l.item_id, unit_cost_paise: Math.round(Number(l.cost) * 100), tax_bps: Math.round(Number(l.tax) * 100) })),
        })
      }
    >
      {field('Supplier', (
        <select className="ap-input" value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>
          {(refs.suppliers || []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      ))}
      {field('Supplier invoice number', <input className="ap-input" maxLength={100} value={form.supplier_invoice} onChange={(e) => setForm({ ...form, supplier_invoice: e.target.value })} />)}
      {field('Expected date', <input className="ap-input" type="date" value={form.expected_on} onChange={(e) => setForm({ ...form, expected_on: e.target.value })} />)}
      {field('Note', <textarea className="ap-textarea" maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />)}
      {lines.map((l, i) => (
        <div key={l.item_id} style={{ display: 'grid', gridTemplateColumns: '1fr 120px 90px', gap: 8, alignItems: 'end' }}>
          <strong style={{ fontSize: 13, paddingBottom: 10 }}>{productName(l.product_id)}</strong>
          {field('Unit cost (₹)', <input className="ap-input" type="number" min={0} step="0.01" required value={l.cost} onChange={(e) => set(i, { cost: e.target.value })} />)}
          {field('Tax %', <input className="ap-input" type="number" min={0} max={100} step="0.01" required value={l.tax} onChange={(e) => set(i, { tax: e.target.value })} />)}
        </div>
      ))}
    </Dialog>
  );
}

export function ExpenseEdit({ expense, refs, onClose, onSaved }: { expense: Row; refs: References; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    category_id: String(expense.category_id), expense_on: String(expense.expense_on), description: String(expense.description || ''),
    amount: String(Number(expense.amount_paise) / 100), method: String(expense.method), reference: String(expense.reference || ''), payee: String(expense.payee || ''),
  });
  const { busy, save } = useSave(onSaved);
  const set = (key: keyof typeof f, value: string) => setF((x) => ({ ...x, [key]: value }));
  return (
    <Dialog
      title="Edit expense"
      busy={busy}
      onClose={onClose}
      onSubmit={() => {
        const { amount, ...rest } = f;
        void save({ action: 'expense', id: expense.id, ...rest, amount_paise: Math.round(Number(amount) * 100) });
      }}
    >
      {field('Category', (
        <select className="ap-input" value={f.category_id} onChange={(e) => set('category_id', e.target.value)}>
          {(refs.expense_categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ))}
      {field('Date', <input className="ap-input" type="date" required value={f.expense_on} onChange={(e) => set('expense_on', e.target.value)} />)}
      {field('Description', <input className="ap-input" required maxLength={500} value={f.description} onChange={(e) => set('description', e.target.value)} />)}
      {field('Amount (₹)', <input className="ap-input" type="number" min={0.01} step="0.01" required value={f.amount} onChange={(e) => set('amount', e.target.value)} />)}
      {field('Paid by', (
        <select className="ap-input" value={f.method} onChange={(e) => set('method', e.target.value)}>
          {['cash', 'upi', 'card', 'bank'].map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
        </select>
      ))}
      {field('Paid to', <input className="ap-input" maxLength={120} value={f.payee} onChange={(e) => set('payee', e.target.value)} />)}
      {field('Reference', <input className="ap-input" maxLength={100} value={f.reference} onChange={(e) => set('reference', e.target.value)} />)}
    </Dialog>
  );
}
