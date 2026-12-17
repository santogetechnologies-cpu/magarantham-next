"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { whatsappLink } from "@/lib/message-templates";
import "./whatsapp-automation.css";

type Rule = { keyword: string; reply: string; enabled: boolean };
type Settings = {
  provider: "manual" | "meta_cloud"; phone_number_id: string; business_account_id: string; display_phone: string;
  auto_reply: boolean; greeting: string; away_enabled: boolean; away_message: string; hours_from: string; hours_to: string;
  rules: Rule[]; triggers: Record<string, boolean>;
};
type Offer = { id: string; title: string; message: string; audience: string; status: string; scheduled_for: string | null; sent_count: number; sent_at: string | null };
type Log = { id: string; direction: "in" | "out"; phone: string; body: string; kind: string; ok: boolean; error: string; created_at: string };
type Payload = { settings: Settings | null; offers: Offer[]; log: Log[]; env: { token: boolean; verify: boolean; secret: boolean } };

const TRIGGERS: [string, string, string][] = [
  ["pos_bill", "Shop bill", "Offer to send the bill on WhatsApp after every counter sale"],
  ["order_placed", "Order placed", "Tell the customer their online order was received"],
  ["payment_received", "Payment received", "Confirm when payment is verified"],
  ["order_dispatched", "Order dispatched", "Send courier and tracking link"],
  ["order_delivered", "Order delivered", "Say it has arrived"],
  ["review_request", "Ask for a review", "A thank-you a few days after delivery"],
];
const AUDIENCES: [string, string][] = [["all", "Everyone"], ["pos_customers", "Shop customers"], ["online_customers", "Online customers"], ["bulk_leads", "Bulk enquiries"]];
const TABS = [["auto", "Auto replies"], ["events", "Order messages"], ["offers", "Offers"], ["connect", "Connect Meta API"], ["log", "Activity"]] as const;
const BLANK: Settings = {
  provider: "manual", phone_number_id: "", business_account_id: "", display_phone: "", auto_reply: false,
  greeting: "Vanakkam 🙏 Welcome to Magarantham Silks! Reply *SAREES* to see our collection, *OFFERS* for today's offers, or *HOURS* for shop timings.",
  away_enabled: false, away_message: "Thank you for messaging Magarantham Silks 🙏 We are away right now and will reply when the shop opens.",
  hours_from: "10:00", hours_to: "21:00", rules: [], triggers: {},
};
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** WhatsApp automation: auto-replies, order messages, offers and the Meta Cloud API connection. */
export function WhatsAppAutomation({ notice }: { notice: (m: string) => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [s, setS] = useState<Settings>(BLANK);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("auto");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState("");
  const dirty = useRef(false);

  const stoppedRef = useRef(false);
  const pull = useCallback(async () => {
    if (stoppedRef.current) return;
    try {
      const r = await api<Payload>("/api/admin/whatsapp");
      setData(r);
      if (!dirty.current && r.settings) setS({ ...BLANK, ...r.settings, rules: r.settings.rules || [], triggers: r.settings.triggers || {} });
      setLive(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    } catch (e) {
      const status = Number((e as { status?: number })?.status || 0);
      if (status === 401 || status === 403) {
        stoppedRef.current = true;
        return;
      }
      if (!data) notice((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Refresh on mount, when tab becomes visible, and every 60s while visible.
  useEffect(() => {
    stoppedRef.current = false;
    void pull();
    const t = setInterval(() => {
      if (!stoppedRef.current && document.visibilityState === "visible") void pull();
    }, 60_000);
    const vis = () => { if (!stoppedRef.current && document.visibilityState === "visible") void pull(); };
    document.addEventListener("visibilitychange", vis);
    return () => { stoppedRef.current = true; clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [pull]);

  const edit = (patch: Partial<Settings>) => { dirty.current = true; setS((x) => ({ ...x, ...patch })); };
  async function call(body: Record<string, unknown>, done?: () => void) {
    setBusy(true);
    try {
      const r = await api<{ message?: string }>("/api/admin/whatsapp", body);
      if (r.message) notice(r.message);
      done?.();
      await pull();
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const save = () => void call({ action: "settings", settings: { ...s, rules: s.rules.filter((r) => r.keyword.trim() && r.reply.trim()) } }, () => { dirty.current = false; });

  return (
    <section className="form-panel wa" style={{ marginTop: 24 }}>
      <div className="wa-head">
        <div>
          <h2>WhatsApp automation {live && <small className="wa-live">● Live · {live}</small>}</h2>
          <p className="subtle">Auto-replies, order messages and offers. Works today with “Open WhatsApp”, and switches to fully automatic when you connect the Meta WhatsApp Business API.</p>
        </div>
        <span className={`wa-mode ${s.provider === "meta_cloud" ? "on" : ""}`}>{s.provider === "meta_cloud" ? "Meta API" : "Manual mode"}</span>
      </div>
      {data && !data.settings && <p className="wa-warn">Run <code>202612020030_whatsapp_automation.sql</code> in Supabase to turn this on.</p>}

      <div className="wa-tabs" role="tablist">
        {TABS.map(([k, l]) => <button type="button" key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === "auto" && (
        <div className="wa-body">
          <label className="wa-switch"><input type="checkbox" checked={s.auto_reply} onChange={(e) => edit({ auto_reply: e.target.checked })} /><span><b>Reply automatically</b><small>Answer customers who message the shop number. Needs the Meta API (see “Connect”).</small></span></label>
          <label className="wa-field">Greeting <small>Sent the first time a new customer messages you</small>
            <textarea rows={3} maxLength={1000} value={s.greeting} onChange={(e) => edit({ greeting: e.target.value })} /></label>
          <label className="wa-switch"><input type="checkbox" checked={s.away_enabled} onChange={(e) => edit({ away_enabled: e.target.checked })} /><span><b>Away message when the shop is closed</b><small>Sent outside the opening hours below</small></span></label>
          <div className="wa-row">
            <label className="wa-field">Opens<input type="time" value={s.hours_from} onChange={(e) => edit({ hours_from: e.target.value })} /></label>
            <label className="wa-field">Closes<input type="time" value={s.hours_to} onChange={(e) => edit({ hours_to: e.target.value })} /></label>
          </div>
          <label className="wa-field">Away message<textarea rows={2} maxLength={1000} value={s.away_message} onChange={(e) => edit({ away_message: e.target.value })} /></label>

          <h3>Quick replies</h3>
          <p className="subtle">When a message contains one of the words, this reply is sent. Separate several words with commas.</p>
          {s.rules.map((r, i) => (
            <div key={i} className="wa-rule">
              <input placeholder="Words, e.g. price, rate" value={r.keyword} onChange={(e) => edit({ rules: s.rules.map((x, j) => (j === i ? { ...x, keyword: e.target.value } : x)) })} />
              <textarea rows={2} placeholder="Reply" value={r.reply} onChange={(e) => edit({ rules: s.rules.map((x, j) => (j === i ? { ...x, reply: e.target.value } : x)) })} />
              <label className="wa-mini"><input type="checkbox" checked={r.enabled} onChange={(e) => edit({ rules: s.rules.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)) })} /> On</label>
              <button type="button" className="text-link" onClick={() => edit({ rules: s.rules.filter((_, j) => j !== i) })}>Remove</button>
            </div>
          ))}
          <div className="button-row">
            <button type="button" className="button secondary" onClick={() => edit({ rules: [...s.rules, { keyword: "", reply: "", enabled: true }] })}>+ Add quick reply</button>
            <button type="button" className="text-link" onClick={() => edit({ rules: [...s.rules, { keyword: "offers, offer, discount", reply: "✨ Today's offers at Magarantham Silks — message us or visit the shop to know more!", enabled: true }, { keyword: "hours, timing, open", reply: "We are open every day. Visit us or message us anytime 🙏", enabled: true }] })}>Add examples</button>
          </div>
          <div className="button-row"><button type="button" className="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save auto replies"}</button></div>
        </div>
      )}

      {tab === "events" && (
        <div className="wa-body">
          <p className="subtle">Choose which moments get a WhatsApp message. The wording of each message is in the “WhatsApp messages” box above.</p>
          {TRIGGERS.map(([k, label, hint]) => (
            <label key={k} className="wa-switch"><input type="checkbox" checked={Boolean(s.triggers[k])} onChange={(e) => edit({ triggers: { ...s.triggers, [k]: e.target.checked } })} /><span><b>{label}</b><small>{hint}</small></span></label>
          ))}
          <div className="button-row"><button type="button" className="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
        </div>
      )}

      {tab === "offers" && <Offers offers={data?.offers || []} call={call} busy={busy} />}

      {tab === "connect" && (
        <div className="wa-body">
          <label className="wa-switch"><input type="checkbox" checked={s.provider === "meta_cloud"} onChange={(e) => edit({ provider: e.target.checked ? "meta_cloud" : "manual" })} /><span><b>Use the Meta WhatsApp Business API</b><small>Off = staff tap “Open WhatsApp”. On = the shop replies automatically.</small></span></label>
          <div className="wa-row">
            <label className="wa-field">Phone number ID<input value={s.phone_number_id} onChange={(e) => edit({ phone_number_id: e.target.value })} placeholder="from Meta → WhatsApp → API setup" /></label>
            <label className="wa-field">Business account ID<input value={s.business_account_id} onChange={(e) => edit({ business_account_id: e.target.value })} /></label>
            <label className="wa-field">Shop WhatsApp number<input value={s.display_phone} onChange={(e) => edit({ display_phone: e.target.value })} placeholder="9876543210" /></label>
          </div>
          <div className="wa-check">
            <h3>Setup checklist</h3>
            <Item ok={Boolean(data?.env.token)} text="Access token added in Vercel as WHATSAPP_ACCESS_TOKEN" />
            <Item ok={Boolean(data?.env.verify)} text="Verify token added in Vercel as WHATSAPP_WEBHOOK_VERIFY_TOKEN" />
            <Item ok={Boolean(data?.env.secret)} text="App secret added in Vercel as WHATSAPP_APP_SECRET (needed for automatic replies)" />
            <Item ok={Boolean(s.phone_number_id)} text="Phone number ID saved above" />
            <p className="subtle">In Meta → WhatsApp → Configuration set the webhook callback URL to <code>{typeof window !== "undefined" ? window.location.origin : ""}/api/webhooks/whatsapp</code>, use your verify token, and subscribe to <b>messages</b>. Keys stay in Vercel, never in this page.</p>
          </div>
          <div className="button-row"><button type="button" className="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save connection"}</button></div>
        </div>
      )}

      {tab === "log" && (
        <div className="wa-body">
          {!data?.log.length ? <p className="subtle">Nothing yet. Automatic messages will appear here.</p> : (
            <ul className="wa-log">
              {data.log.map((l) => (
                <li key={l.id} className={l.direction}>
                  <b>{l.direction === "in" ? "Customer" : "Shop"} · {l.phone}</b><span>{when(l.created_at)}{l.kind && l.direction === "out" ? ` · ${l.kind}` : ""}{!l.ok ? ` · failed: ${l.error}` : ""}</span>
                  <p>{l.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function Item({ ok, text }: { ok: boolean; text: string }) {
  return <p className={`wa-item ${ok ? "ok" : ""}`}><i>{ok ? "✓" : "○"}</i>{text}</p>;
}

function Offers({ offers, call, busy }: { offers: Offer[]; call: (b: Record<string, unknown>, d?: () => void) => Promise<void>; busy: boolean }) {
  const [edit, setEdit] = useState<{ id?: string; title: string; message: string; audience: string } | null>(null);
  const [send, setSend] = useState<{ offer: Offer; people: { phone: string; name: string }[]; done: Set<string> } | null>(null);

  async function open(o: Offer) {
    try {
      const r = await api<{ people: { phone: string; name: string }[] }>("/api/admin/whatsapp", { action: "audience", audience: o.audience });
      setSend({ offer: o, people: r.people, done: new Set() });
    } catch { /* shown by api layer */ }
  }
  return (
    <div className="wa-body">
      <div className="button-row"><button type="button" className="button" onClick={() => setEdit({ title: "", message: "Vanakkam {customer_name} 🙏\n\n✨ ", audience: "all" })}>+ New offer</button></div>
      {edit && (
        <div className="wa-card">
          <label className="wa-field">Offer name<input value={edit.title} maxLength={120} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="e.g. Pongal 20% off" /></label>
          <label className="wa-field">Message <small>{"{customer_name}"} is replaced with each customer’s name</small><textarea rows={5} maxLength={2000} value={edit.message} onChange={(e) => setEdit({ ...edit, message: e.target.value })} /></label>
          <label className="wa-field">Send to<select value={edit.audience} onChange={(e) => setEdit({ ...edit, audience: e.target.value })}>{AUDIENCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <div className="button-row">
            <button type="button" className="button" disabled={busy || !edit.title.trim() || !edit.message.trim()} onClick={() => void call({ action: "offer_save", ...edit }, () => setEdit(null))}>Save offer</button>
            <button type="button" className="text-link" onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>
      )}
      {!offers.length && !edit && <p className="subtle">No offers yet. Create one, then send it to your customers in a tap each.</p>}
      {offers.map((o) => (
        <div key={o.id} className="wa-card">
          <div className="wa-card-top"><b>{o.title}</b><span className={`wa-pill ${o.status}`}>{o.status === "sent" ? `Sent to ${o.sent_count}` : o.status}</span></div>
          <p className="wa-msg">{o.message}</p>
          <small className="subtle">To: {AUDIENCES.find((a) => a[0] === o.audience)?.[1]}</small>
          <div className="button-row">
            <button type="button" className="button" disabled={busy} onClick={() => void open(o)}>Send</button>
            <button type="button" className="text-link" onClick={() => setEdit({ id: o.id, title: o.title, message: o.message, audience: o.audience })}>Edit</button>
            <button type="button" className="text-link" onClick={() => { if (confirm("Delete this offer?")) void call({ action: "offer_delete", id: o.id }); }}>Delete</button>
          </div>
        </div>
      ))}
      {send && (
        <div className="wa-modal" role="dialog" aria-modal="true" onClick={() => setSend(null)}>
          <div className="wa-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="wa-card-top"><b>{send.offer.title}</b><button type="button" className="text-link" onClick={() => setSend(null)}>Close</button></div>
            <p className="subtle">{send.people.length} customers. Tap <b>Open WhatsApp</b> for each, then press Send in WhatsApp. WhatsApp only lets people send one at a time until the Meta API is connected.</p>
            <ul className="wa-people">
              {send.people.map((p) => {
                const text = send.offer.message.replace(/\{customer_name\}/g, p.name || "there");
                return (
                  <li key={p.phone} className={send.done.has(p.phone) ? "done" : ""}>
                    <span>{p.name || "Customer"} <small>{p.phone}</small></span>
                    <a href={whatsappLink(p.phone, text) || "#"} target="_blank" rel="noopener noreferrer" className="button" onClick={() => setSend((x) => (x ? { ...x, done: new Set(x.done).add(p.phone) } : x))}>{send.done.has(p.phone) ? "Opened ✓" : "Open WhatsApp"}</a>
                  </li>
                );
              })}
            </ul>
            <div className="button-row"><button type="button" className="button" disabled={busy} onClick={() => void call({ action: "offer_sent", id: send.offer.id, count: send.done.size }, () => setSend(null))}>Mark as sent ({send.done.size})</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
