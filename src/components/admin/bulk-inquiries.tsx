"use client";
import { Icon } from "@/components/icon";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { money } from "@/lib/core";
import "./bulk-inquiries.css";

type Inquiry = {
  id: string; name: string; phone: string; quantity: number; message: string; status: string; created_at: string;
  email: string; account_name: string; note?: string; quoted_paise?: number | null; expected_on?: string | null;
  delivered_on?: string | null; closed_at?: string | null; updated_at?: string;
};

/** The journey of a bulk order, in order. */
const STEPS: { key: string; label: string; hint: string }[] = [
  { key: "new", label: "New", hint: "Just received" },
  { key: "contacted", label: "Contacted", hint: "You called or messaged" },
  { key: "quoted", label: "Quoted", hint: "Price sent" },
  { key: "confirmed", label: "Confirmed", hint: "Customer agreed" },
  { key: "dispatched", label: "Dispatched", hint: "On the way" },
  { key: "delivered", label: "Delivered", hint: "Reached the customer" },
  { key: "closed", label: "Closed", hint: "All done" },
];
const LABEL: Record<string, string> = { ...Object.fromEntries(STEPS.map((s) => [s.key, s.label])), cancelled: "Cancelled" };
const GROUPS: { key: string; label: string; match: (i: Inquiry) => boolean }[] = [
  { key: "open", label: "To do", match: (i) => i.status === "new" || i.status === "contacted" },
  { key: "progress", label: "In progress", match: (i) => ["quoted", "confirmed", "dispatched"].includes(i.status) },
  { key: "delivered", label: "Delivered", match: (i) => i.status === "delivered" },
  { key: "closed", label: "Closed", match: (i) => i.status === "closed" || i.status === "cancelled" },
  { key: "all", label: "All", match: () => true },
];
const date = (d?: string | null) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
/** The "• name (code), colour × qty" lines the bulk form puts in the message. */
const sareesAsked = (message: string) => message.split("\n").filter((l) => l.startsWith("• ")).map((l) => l.slice(2).trim());
const waNumber = (p: string) => { const d = p.replace(/\D/g, "").replace(/^0+/, ""); return d.length === 10 ? `91${d}` : d; };

export function BulkInquiries({ notice }: { notice: (m: string) => void }) {
  const [rows, setRows] = useState<Inquiry[]>([]);
  const [tracking, setTracking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("open");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  async function load() {
    try {
      const r = await api<{ rows: Inquiry[]; tracking: boolean }>("/api/admin/bulk-inquiries");
      setRows(r.rows);
      setTracking(r.tracking);
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  const counts = useMemo(() => Object.fromEntries(GROUPS.map((g) => [g.key, rows.filter(g.match).length])), [rows]);
  const list = useMemo(() => {
    const g = GROUPS.find((x) => x.key === tab)!;
    const s = q.trim().toLowerCase();
    return rows.filter(g.match).filter((r) => !s || `${r.name} ${r.phone} ${r.email} ${r.message}`.toLowerCase().includes(s));
  }, [rows, tab, q]);

  return (
    <div className="bq">
      {!tracking && (
        <div className="bq-warn" role="alert">
          Delivery tracking needs one database update. Run <code>202612020028_bulk_inquiry_tracking.sql</code> in Supabase, then reload. Until then you can read inquiries and mark them New, Contacted or Closed.
        </div>
      )}
      <div className="bq-kpis">
        {GROUPS.slice(0, 4).map((g) => (
          <button key={g.key} type="button" className={`bq-kpi ${tab === g.key ? "on" : ""} k-${g.key}`} onClick={() => setTab(g.key)}>
            <strong>{counts[g.key] ?? 0}</strong><span>{g.label}</span>
          </button>
        ))}
      </div>
      <div className="bq-tools">
        <div className="bq-tabs" role="tablist">
          {GROUPS.map((g) => <button key={g.key} role="tab" aria-selected={tab === g.key} className={tab === g.key ? "on" : ""} onClick={() => setTab(g.key)}>{g.label} <b>{counts[g.key] ?? 0}</b></button>)}
        </div>
        <input type="search" placeholder="Search name, phone, email or message…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search inquiries" />
      </div>

      {loading ? <p className="bq-empty">Loading inquiries…</p> : list.length === 0 ? (
        <div className="bq-empty"><strong>{tab === "open" ? "Nothing waiting " : "Nothing here"}</strong><span>{tab === "open" ? "Every inquiry has been answered." : "Try another list or clear the search."}</span></div>
      ) : (
        <ul className="bq-list">
          {list.map((r) => <Card key={r.id} r={r} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} tracking={tracking} notice={notice} reload={load} />)}
        </ul>
      )}
    </div>
  );
}

function Card({ r, open, onToggle, tracking, notice, reload }: { r: Inquiry; open: boolean; onToggle: () => void; tracking: boolean; notice: (m: string) => void; reload: () => Promise<void> }) {
  const [note, setNote] = useState(r.note || "");
  const [quote, setQuote] = useState(r.quoted_paise != null ? String(r.quoted_paise / 100) : "");
  const [expected, setExpected] = useState(r.expected_on || "");
  const [delivered, setDelivered] = useState(r.delivered_on || "");
  const [busy, setBusy] = useState(false);
  const idx = STEPS.findIndex((s) => s.key === r.status);
  const cancelled = r.status === "cancelled";
  const statuses = tracking ? [...STEPS.map((s) => s.key), "cancelled"] : ["new", "contacted", "closed"];

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await api<{ message: string }>("/api/admin/bulk-inquiries", { id: r.id, ...body });
      notice(res.message);
      await reload();
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const details = () => ({
    note,
    quoted_rupees: quote === "" ? null : Number(quote),
    expected_on: expected || null,
    delivered_on: delivered || null,
  });
  const next = idx >= 0 && idx < STEPS.length - 1 ? STEPS[idx + 1] : null;

  return (
    <li className={`bq-card s-${r.status} ${open ? "open" : ""}`}>
      <button type="button" className="bq-head" aria-expanded={open} onClick={onToggle}>
        <span className="bq-avatar" aria-hidden="true">{(r.name || "?").trim().slice(0, 1).toUpperCase()}</span>
        <span className="bq-who"><strong>{r.name}</strong><small>{r.phone}{r.email ? ` · ${r.email}` : ""}</small></span>
        <span className="bq-qty"><b>{r.quantity}</b><small>sarees</small></span>
        <span className="bq-date"><small>Received</small>{date(r.created_at)}</span>
        <span className={`bq-pill p-${r.status}`}>{LABEL[r.status] || r.status}</span>
        <span className="bq-chev" aria-hidden="true">›</span>
      </button>

      <div className="bq-items">
        {sareesAsked(r.message).length ? (
          <>
            <b>Sarees asked for</b>
            {sareesAsked(r.message).map((line, i) => <span key={i}>{line}</span>)}
          </>
        ) : (
          <small>No saree was chosen in this inquiry. Call or WhatsApp the customer to ask which one.</small>
        )}
      </div>

      {tracking && !cancelled && (
        <ol className="bq-steps" aria-label="Progress">
          {STEPS.map((s, i) => <li key={s.key} className={i < idx ? "done" : i === idx ? "now" : ""} title={s.hint}><i />{s.label}</li>)}
        </ol>
      )}
      {r.status === "delivered" && <p className="bq-delivered">✓ Delivered on {date(r.delivered_on)}</p>}
      {r.status !== "delivered" && r.expected_on && !["closed", "cancelled"].includes(r.status) && <p className="bq-expect">Expected delivery: {date(r.expected_on)}</p>}

      {open && (
        <div className="bq-body">
          <div className="bq-msg"><span className="bq-label">Customer's message</span><p>{r.message}</p></div>
          <div className="bq-contact">
            <a className="bq-btn" href={`tel:${r.phone}`}><Icon name="call" /> Call</a>
            <a className="bq-btn" href={`https://wa.me/${waNumber(r.phone)}?text=${encodeURIComponent(`Vanakkam ${r.name}, thank you for your bulk inquiry for ${r.quantity} sarees at Magarantham Silks.`)}`} target="_blank" rel="noopener noreferrer"><Icon name="message" /> WhatsApp</a>
            {r.email && <a className="bq-btn" href={`mailto:${r.email}`}><Icon name="mail" /> Email</a>}
          </div>

          <div className="bq-actions">
            {next && !cancelled && tracking && <button type="button" className="bq-btn primary" disabled={busy} onClick={() => void save({ status: next.key, ...details() })}>Mark as {next.label} →</button>}
            {!tracking && r.status !== "closed" && <button type="button" className="bq-btn primary" disabled={busy} onClick={() => void save({ status: "closed" })}>Close inquiry</button>}
            {tracking && !["closed", "cancelled"].includes(r.status) && <button type="button" className="bq-btn" disabled={busy} onClick={() => void save({ status: "closed", ...details() })}>Close</button>}
            {(r.status === "closed" || cancelled) && <button type="button" className="bq-btn" disabled={busy} onClick={() => void save({ status: "contacted" })}>Reopen</button>}
            {tracking && !cancelled && r.status !== "closed" && <button type="button" className="bq-btn danger" disabled={busy} onClick={() => void save({ status: "cancelled" })}>Cancel</button>}
          </div>

          <div className="bq-form">
            <label>Status
              <select value={r.status} disabled={busy} onChange={(e) => void save({ status: e.target.value, ...(tracking ? details() : {}) })}>
                {statuses.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
              </select>
            </label>
            {tracking && (
              <>
                <label>Quoted amount (₹)<input type="number" min={0} step="0.01" value={quote} onChange={(e) => setQuote(e.target.value)} placeholder="e.g. 250000" /></label>
                <label>Expected delivery<input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} /></label>
                <label>Delivered on<input type="date" value={delivered} onChange={(e) => setDelivered(e.target.value)} /></label>
                <label className="wide">Internal note (only staff see this)<textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Called on Monday, wants 40 soft silk in 3 colours, advance ₹50,000." /></label>
                <div className="wide bq-save">
                  <span>{r.quoted_paise != null ? `Quoted ${money(r.quoted_paise)} · ` : ""}Last updated {date(r.updated_at)}</span>
                  <button type="button" className="bq-btn primary" disabled={busy} onClick={() => void save(details())}>Save details</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
