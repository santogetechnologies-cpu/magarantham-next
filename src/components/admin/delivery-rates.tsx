"use client";
import { useEffect, useState } from "react";
import { api } from "../api";
import { money } from "@/lib/core";
import { INDIA_STATES } from "@/lib/india-states";
import "./delivery-rates.css";

type Rate = {
  id: string; state: string; pin_prefix: string; min_qty: number; max_qty: number | null;
  base_paise: number; per_saree_paise: number; free_above_paise: number; courier: string; active: boolean;
};
type Form = {
  id?: string; states: string[]; pin_prefix: string; min_qty: string; max_qty: string;
  base: string; per: string; free: string; courier: string; active: boolean;
};
const BLANK: Form = { states: [], pin_prefix: "", min_qty: "1", max_qty: "", base: "0", per: "", free: "", courier: "", active: true };
const OTHERS = "All other states";
const SOUTH = ["Kerala", "Karnataka", "Andhra Pradesh", "Telangana", "Puducherry"];
const toPaise = (v: string) => Math.round(Number(v || 0) * 100);

/** Same matching order as the database: state, then PIN, then the larger "from" quantity. */
export function ruleFor(rows: Rate[], state: string, pin: string, qty: number): Rate | undefined {
  return rows
    .filter((r) => r.active && (!r.state || r.state.toLowerCase() === state.toLowerCase()) && pin.startsWith(r.pin_prefix) && qty >= r.min_qty && (r.max_qty === null || qty <= r.max_qty))
    .sort((a, b) => Number(Boolean(b.state)) - Number(Boolean(a.state)) || b.pin_prefix.length - a.pin_prefix.length || b.min_qty - a.min_qty)[0];
}

export function DeliveryRates({ notice }: { notice: (m: string) => void }) {
  const [rows, setRows] = useState<Rate[]>([]);
  const [fallback, setFallback] = useState({ shipping_paise: 0, free_shipping_above_paise: 0 });
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [test, setTest] = useState({ state: "Tamil Nadu", pin: "", qty: "1", amount: "5000" });

  async function load() {
    try {
      const r = await api<{ rows: Rate[]; fallback: typeof fallback }>("/api/admin/delivery-rates");
      setRows(r.rows);
      if (r.fallback) setFallback(r.fallback);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => { void load(); }, []);

  async function send(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const r = await api<{ message: string }>("/api/admin/delivery-rates", payload);
      notice(r.message);
      setForm(null);
      await load();
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const edit = (r: Rate) => setForm({
    id: r.id, states: [r.state], pin_prefix: r.pin_prefix, min_qty: String(r.min_qty), max_qty: r.max_qty ? String(r.max_qty) : "",
    base: String(r.base_paise / 100), per: String(r.per_saree_paise / 100), free: r.free_above_paise ? String(r.free_above_paise / 100) : "",
    courier: r.courier, active: r.active,
  });
  const toggle = (state: string) => setForm((f) => f && { ...f, states: f.id ? [state] : f.states.includes(state) ? f.states.filter((s) => s !== state) : [...f.states, state] });

  const qty = Math.max(1, Number(test.qty) || 1);
  const hit = ruleFor(rows, test.state, test.pin, qty);
  const goods = toPaise(test.amount);
  const charge = hit
    ? hit.free_above_paise > 0 && goods >= hit.free_above_paise ? 0 : hit.base_paise + hit.per_saree_paise * qty
    : fallback.free_shipping_above_paise > 0 && goods >= fallback.free_shipping_above_paise ? 0 : fallback.shipping_paise;

  return (
    <section className="form-panel dr" style={{ marginBottom: 24 }}>
      <div className="dr-head">
        <div>
          <h2>Delivery charges</h2>
          <p className="subtle">Set what courier costs per state, per saree. The customer sees it at checkout and it is added to the amount they pay.</p>
        </div>
        <button type="button" className="button" onClick={() => setForm({ ...BLANK })}>＋ Add delivery rule</button>
      </div>
      {error && <p className="dr-warn" role="alert">{error}</p>}
      <p className="dr-fallback">
        Where no rule matches, the Store Settings fee applies: <b>{money(fallback.shipping_paise)}</b>
        {fallback.free_shipping_above_paise > 0 && <> (free above {money(fallback.free_shipping_above_paise)})</>}.
      </p>

      {form && (
        <form
          className="dr-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!form.states.length) return window.alert("Choose at least one state.");
            void send({
              action: "save", id: form.id, states: form.states, pin_prefix: form.pin_prefix,
              min_qty: Number(form.min_qty) || 1, max_qty: form.max_qty ? Number(form.max_qty) : null,
              base_paise: toPaise(form.base), per_saree_paise: toPaise(form.per), free_above_paise: toPaise(form.free),
              courier: form.courier, active: form.active,
            });
          }}
        >
          <h3>{form.id ? "Edit rule" : "New rule"}</h3>
          <div className="dr-quick">
            {!form.id && (
              <>
                <button type="button" onClick={() => setForm({ ...form, states: ["Tamil Nadu"] })}>Tamil Nadu</button>
                <button type="button" onClick={() => setForm({ ...form, states: SOUTH })}>Other South India</button>
                <button type="button" onClick={() => setForm({ ...form, states: INDIA_STATES.filter((s) => s !== "Tamil Nadu" && !SOUTH.includes(s)) })}>Rest of India</button>
                <button type="button" onClick={() => setForm({ ...form, states: [] })}>Clear</button>
              </>
            )}
          </div>
          <div className="dr-states">
            {["", ...INDIA_STATES].map((s) => (
              <button type="button" key={s || "others"} className={form.states.includes(s) ? "on" : ""} aria-pressed={form.states.includes(s)} onClick={() => toggle(s)}>
                {s || OTHERS}
              </button>
            ))}
          </div>
          <div className="dr-grid">
            <label>Charge per saree (₹)<input type="number" min={0} step="0.01" required value={form.per} onChange={(e) => setForm({ ...form, per: e.target.value })} placeholder="e.g. 60" /></label>
            <label>Plus a base charge per order (₹)<input type="number" min={0} step="0.01" value={form.base} onChange={(e) => setForm({ ...form, base: e.target.value })} /></label>
            <label>Free delivery above (₹)<input type="number" min={0} step="0.01" value={form.free} onChange={(e) => setForm({ ...form, free: e.target.value })} placeholder="never" /></label>
            <label>From sarees<input type="number" min={1} value={form.min_qty} onChange={(e) => setForm({ ...form, min_qty: e.target.value })} /></label>
            <label>Up to sarees<input type="number" min={1} value={form.max_qty} onChange={(e) => setForm({ ...form, max_qty: e.target.value })} placeholder="no limit" /></label>
            <label>PIN starts with (optional)<input inputMode="numeric" maxLength={6} value={form.pin_prefix} onChange={(e) => setForm({ ...form, pin_prefix: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 629" /></label>
            <label>Courier name (optional)<input maxLength={80} value={form.courier} onChange={(e) => setForm({ ...form, courier: e.target.value })} placeholder="e.g. DTDC" /></label>
            <label className="dr-check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Rule is on</label>
          </div>
          <div className="button-row">
            <button type="submit" className="button" disabled={busy}>{busy ? "Saving…" : `Save${form.states.length > 1 ? ` for ${form.states.length} states` : " rule"}`}</button>
            <button type="button" className="text-link" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="dr-scroll">
        <table className="dr-table">
          <thead><tr><th>State</th><th>PIN</th><th>Sarees</th><th>Per saree</th><th>Base</th><th>Free above</th><th>Courier</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="dr-empty">No rules yet. Add one for Tamil Nadu, then one for “{OTHERS}”.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} className={r.active ? "" : "off"}>
                <td><b>{r.state || OTHERS}</b>{!r.active && <small> (off)</small>}</td>
                <td>{r.pin_prefix ? `${r.pin_prefix}…` : "Any"}</td>
                <td>{r.min_qty}{r.max_qty ? `–${r.max_qty}` : "+"}</td>
                <td>{money(r.per_saree_paise)}</td>
                <td>{r.base_paise ? money(r.base_paise) : "—"}</td>
                <td>{r.free_above_paise ? money(r.free_above_paise) : "—"}</td>
                <td>{r.courier || "—"}</td>
                <td className="dr-actions">
                  <button type="button" className="text-link" onClick={() => edit(r)}>Edit</button>
                  <button type="button" className="text-link dr-del" onClick={() => { if (window.confirm(`Delete the rule for ${r.state || OTHERS}?`)) void send({ action: "delete", id: r.id }); }}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="dr-test">
        <h3>Check a charge</h3>
        <div className="dr-grid">
          <label>State<select value={test.state} onChange={(e) => setTest({ ...test, state: e.target.value })}>{INDIA_STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>PIN<input inputMode="numeric" maxLength={6} value={test.pin} onChange={(e) => setTest({ ...test, pin: e.target.value.replace(/\D/g, "") })} /></label>
          <label>Sarees<input type="number" min={1} value={test.qty} onChange={(e) => setTest({ ...test, qty: e.target.value })} /></label>
          <label>Order value (₹)<input type="number" min={0} value={test.amount} onChange={(e) => setTest({ ...test, amount: e.target.value })} /></label>
        </div>
        <p className="dr-result">Delivery charge: <strong>{charge ? money(charge) : "Free"}</strong> <small>{hit ? `Rule: ${hit.state || OTHERS}${hit.pin_prefix ? ` · PIN ${hit.pin_prefix}` : ""} · from ${hit.min_qty}` : "Store Settings fee"}</small></p>
      </div>
    </section>
  );
}
