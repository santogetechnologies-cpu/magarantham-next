"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { MESSAGE_TEMPLATE_LABELS, MessageTemplateKey, TEMPLATE_PLACEHOLDERS, DEFAULT_TEMPLATES } from "@/lib/message-templates";

type T = { key: MessageTemplateKey; body: string; enabled: boolean };

/** Edit the WhatsApp messages used after POS bills and for online orders. */
export function MessageTemplatesEditor({ notice }: { notice: (m: string) => void }) {
  const [rows, setRows] = useState<T[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const dirty = useRef<Set<string>>(new Set());
  const [live, setLive] = useState("");
  // Refresh on mount, when tab becomes visible, and every 60s while visible.
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const pull = () => {
      if (stop) return;
      api<{ rows: T[] }>("/api/admin/message-templates")
        .then((r) => {
          if (stop) return;
          setRows((cur) => r.rows.map((x) => (dirty.current.has(x.key) ? cur.find((c) => c.key === x.key) || x : x)));
          setLive(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
        })
        .catch((e) => {
          const status = Number((e as { status?: number })?.status || 0);
          if (status === 401 || status === 403) {
            stop = true;
            if (timer) clearInterval(timer);
            return;
          }
          if (!stop && !rows.length) notice((e as Error).message);
        });
    };
    void pull();
    timer = setInterval(() => {
      if (document.visibilityState === "visible") void pull();
    }, 60_000);
    const vis = () => { if (document.visibilityState === "visible") void pull(); };
    document.addEventListener("visibilitychange", vis);
    return () => { stop = true; if (timer) clearInterval(timer); document.removeEventListener("visibilitychange", vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function save(t: T) {
    setBusy(t.key);
    try {
      const r = await api<{ message: string }>("/api/admin/message-templates", t);
      dirty.current.delete(t.key);
      notice(r.message);
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="form-panel" style={{ marginTop: 24 }}>
      <h2>WhatsApp messages {live && <small className="wa-live">● Live · {live}</small>}</h2>
      <p className="subtle">
        Placeholders: {TEMPLATE_PLACEHOLDERS.map((p) => `{${p}}`).join(" ")}. Staff press “Open WhatsApp” and tap Send in WhatsApp.
      </p>
      {rows.map((t) => (
        <div key={t.key} style={{ borderTop: "1px solid #EAD5C0", paddingTop: 14, marginTop: 14 }}>
          <h3 style={{ margin: "0 0 2px" }}>{MESSAGE_TEMPLATE_LABELS[t.key].title}</h3>
          <p className="subtle" style={{ margin: "0 0 8px" }}>{MESSAGE_TEMPLATE_LABELS[t.key].hint}</p>
          {t.key === "pos_bill_whatsapp" && (
            <label className="checkbox-item" style={{ marginBottom: 8 }}>
              <input type="checkbox" checked={t.enabled} onChange={(e) => { dirty.current.add(t.key); setRows((rs) => rs.map((x) => (x.key === t.key ? { ...x, enabled: e.target.checked } : x))); }} />
              <span>Show the WhatsApp popup after every POS bill</span>
            </label>
          )}
          <textarea rows={7} maxLength={2000} value={t.body} style={{ width: "100%" }}
            onChange={(e) => { dirty.current.add(t.key); setRows((rs) => rs.map((x) => (x.key === t.key ? { ...x, body: e.target.value } : x))); }} />
          <div className="button-row" style={{ marginTop: 8 }}>
            <button type="button" className="button" disabled={busy === t.key || !t.body.trim()} onClick={() => void save(t)}>
              {busy === t.key ? "Saving…" : "Save message"}
            </button>
            <button type="button" className="text-link" onClick={() => { dirty.current.add(t.key); setRows((rs) => rs.map((x) => (x.key === t.key ? { ...x, body: DEFAULT_TEMPLATES[t.key] } : x))); }}>
              Reset to default
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
