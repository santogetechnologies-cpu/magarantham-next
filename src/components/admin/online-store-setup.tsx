"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "../api";
import { ColourStock, money } from "@/lib/core";
import { ColourStockEditor } from "./colour-stock-editor";
import { ProductModal, ProductFormData } from "./product-modal";

type Saree = {
  id: string; name: string; sku: string; barcode: string; description: string; image_path: string;
  price_paise: number; stock: number; reserved: number; published: boolean; category: string; subcategory: string;
  colours: ColourStock[]; undefined_qty: number; free_online: number; ready: boolean; missing_photos: number;
  status: "needs" | "partial" | "live" | "hidden" | "sold_out"; pos_ready: boolean; needs_description: boolean;
};

/** Sub-bar lists. Keys are also the ?tab= values used by the sidebar links. */
export const STORE_SETUP_TABS: { key: string; label: string; hint: string; match: (s: Saree) => boolean }[] = [
  { key: "needs", label: "Needs setup", hint: "In stock, billable at POS, but no colour with a photo yet, so not on the website.", match: (s) => s.status === "needs" },
  { key: "partial", label: "Partly set up", hint: "On the website, but some pieces have no colour or some colours have no photo.", match: (s) => s.status === "partial" },
  { key: "live", label: "Ready for store", hint: "Every piece has a colour with a photo. Fully in sync with POS.", match: (s) => s.status === "live" },
  { key: "pos", label: "Ready for POS", hint: "Everything you can bill at the counter right now, with or without colours and photos.", match: (s) => s.pos_ready },
  { key: "hidden", label: "Hidden from website", hint: "Colours are set but 'Show on website' is off.", match: (s) => s.status === "hidden" },
  { key: "describe", label: "Missing description", hint: "Sarees without a proper description for customers.", match: (s) => s.needs_description },
  { key: "sold_out", label: "Sold out", hint: "No pieces left.", match: (s) => s.status === "sold_out" },
];

const STATUS_LABEL: Record<Saree["status"], [string, string]> = {
  needs: ["Needs setup", "warn"],
  partial: ["Partly set up", "scheduled"],
  live: ["On website", "live"],
  hidden: ["Hidden", "off"],
  sold_out: ["Sold out", "expired"],
};

export function OnlineStoreSetup({ notice }: { notice: (m: string) => void }) {
  const params = useSearchParams();
  const tab = STORE_SETUP_TABS.some((t) => t.key === params.get("tab")) ? String(params.get("tab")) : "needs";
  const [sarees, setSarees] = useState<Saree[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Partial<ProductFormData> | null>(null);
  const [cats, setCats] = useState<{ id: string; parent_id: string | null; name: string; active?: boolean }[]>([]);
  async function openEdit(id: string) {
    try {
      const [p, c] = await Promise.all([
        api<{ product: Partial<ProductFormData> }>(`/api/admin/store-setup?id=${id}`),
        cats.length ? Promise.resolve({ rows: cats }) : api<{ rows: typeof cats }>("/api/erp/product_categories?page=0"),
      ]);
      setCats(c.rows);
      setEditing(p.product);
    } catch (e) {
      notice((e as Error).message);
    }
  }

  async function load(keepSelection = true) {
    try {
      const r = await api<{ sarees: Saree[] }>("/api/admin/store-setup");
      setSarees(r.sarees);
      setError("");
      if (!keepSelection) setSelectedId(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  const current = STORE_SETUP_TABS.find((t) => t.key === tab)!;
  const counts = useMemo(() => Object.fromEntries(STORE_SETUP_TABS.map((t) => [t.key, sarees.filter(t.match).length])), [sarees]);
  const categories = useMemo(() => [...new Set(sarees.map((s) => s.category).filter(Boolean))].sort(), [sarees]);
  const list = useMemo(() => {
    const qq = search.trim().toLowerCase();
    return sarees
      .filter(current.match)
      .filter((s) => !category || s.category === category)
      .filter((s) => !qq || `${s.name} ${s.sku} ${s.barcode} ${s.subcategory} ${s.colours.map((c) => c.colour).join(" ")}`.toLowerCase().includes(qq));
  }, [sarees, current, category, search]);
  const selected = sarees.find((s) => s.id === selectedId) || null;
  useEffect(() => setDesc(selected?.description || ""), [selectedId, selected?.description]);

  const totals = useMemo(() => ({
    pieces: sarees.reduce((t, s) => t + s.stock, 0),
    undefinedPieces: sarees.reduce((t, s) => t + Math.max(0, s.undefined_qty), 0),
    onlinePieces: sarees.reduce((t, s) => t + (s.published ? s.free_online : 0), 0),
  }), [sarees]);

  async function quick(body: Record<string, unknown>) {
    if (!selected) return;
    setBusy(true);
    try {
      const r = await api<{ message: string }>("/api/admin/store-setup", { product_id: selected.id, ...body });
      notice(r.message);
      await load();
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Next saree in the same list, so setup can be done one after another without hunting.
  function nextInList() {
    const i = list.findIndex((s) => s.id === selectedId);
    const next = list[i + 1] || list.find((s) => s.id !== selectedId);
    setSelectedId(next ? next.id : null);
  }

  return (
    <div className="oss">
      <div className="oss-kpis">
        <div className="ms-kpi"><span>Sarees</span><strong>{sarees.length}</strong><small>{totals.pieces} pieces in shop</small></div>
        <div className="ms-kpi"><span>On website</span><strong>{counts.live + counts.partial}</strong><small>{totals.onlinePieces} pieces customers can buy</small></div>
        <div className="ms-kpi"><span>Need setup</span><strong>{counts.needs}</strong><small>{totals.undefinedPieces} pieces without a colour</small></div>
        <div className="ms-kpi"><span>Ready for POS</span><strong>{counts.pos}</strong><small>Bill these at the counter now</small></div>
      </div>

      <nav className="oss-subbar" aria-label="Online store setup lists">
        {STORE_SETUP_TABS.map((t) => (
          <Link key={t.key} href={`/admin/online-store?tab=${t.key}`} className={`oss-tab ${t.key === tab ? "active" : ""}`} aria-current={t.key === tab ? "page" : undefined}
            onClick={() => setSelectedId(null)}>
            {t.label} <b>{counts[t.key] ?? 0}</b>
          </Link>
        ))}
      </nav>
      <p className="oss-hint">{current.hint}</p>

      {error && <div role="alert" className="ms-alert ms-alert-danger">{error}</div>}

      <div className={`oss-layout ${selected ? "has-detail" : ""}`}>
        <section className="ms-card oss-list">
          <div className="oss-tools">
            <input type="search" placeholder="Search name, barcode, colour…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search sarees" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
              <option value="">All categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {loading ? (
            <p className="ms-muted" style={{ padding: 16 }}>Loading sarees…</p>
          ) : list.length === 0 ? (
            <div className="oss-empty">
              <strong>{tab === "needs" ? "All done here 🎉" : "Nothing in this list"}</strong>
              <span>{tab === "needs" ? "Every saree in stock has at least one colour with a photo." : "Try another list or clear the search."}</span>
            </div>
          ) : (
            <ul className="oss-rows">
              {list.map((s) => {
                const [label, badge] = STATUS_LABEL[s.status];
                return (
                  <li key={s.id}>
                    <button type="button" className={`oss-row ${s.id === selectedId ? "active" : ""}`} onClick={() => setSelectedId(s.id)}>
                      {s.image_path ? <img src={s.image_path} alt="" /> : <span className="oss-noimg" aria-hidden="true">No photo</span>}
                      <span className="oss-row-main">
                        <strong>{s.name}</strong>
                        <small><code>{s.barcode}</code> · {s.subcategory || s.category} · {money(s.price_paise)}</small>
                        <small>
                          {s.stock} pcs
                          {s.colours.length > 0 && ` · ${s.colours.map((c) => `${c.colour} ${c.quantity}`).join(", ")}`}
                          {s.undefined_qty > 0 && ` · ${s.undefined_qty} undefined`}
                        </small>
                      </span>
                      <span className={`badge ${badge}`}>{label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {selected && (
          <section className="ms-card oss-detail" aria-label={`Set up ${selected.name}`}>
            <div className="oss-detail-head">
              <div>
                <span className="modal-eyebrow">{selected.category} › {selected.subcategory}</span>
                <h2>{selected.name}</h2>
                <p className="ms-muted">Barcode <code>{selected.barcode}</code> (one barcode for this saree; each piece has its own sticker) · {money(selected.price_paise)}</p>
              </div>
              <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => setSelectedId(null)} aria-label="Close">✕</button>
            </div>

            <ol className="oss-steps">
              <li className={selected.colours.length ? "done" : ""}>Split pieces by colour</li>
              <li className={selected.colours.length && !selected.missing_photos ? "done" : ""}>Add a photo per colour</li>
              <li className={!selected.needs_description ? "done" : ""}>Check the description</li>
              <li className={selected.published && selected.ready ? "done" : ""}>Show on website</li>
            </ol>

            <ColourStockEditor key={selected.id} productId={selected.id} notice={notice} compact onSaved={() => void load()} />

            <div className="oss-block">
              <label className="ms-field">
                <span>Description customers will read</span>
                <textarea rows={3} value={desc} maxLength={2000} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. Kanchipuram pure silk saree with korvai border and rich zari pallu." />
              </label>
              <button type="button" className="ms-btn ms-btn-soft ms-btn-sm" disabled={busy || desc.trim() === selected.description.trim() || desc.trim().length < 15} onClick={() => void quick({ description: desc.trim() })}>
                Save description
              </button>
            </div>

            <div className="oss-block oss-publish">
              <label className="ms-switch">
                <input type="checkbox" checked={selected.published} disabled={busy} onChange={(e) => void quick({ published: e.target.checked })} />
                <span className="ms-switch-track" aria-hidden="true" />
                <span>Show on website</span>
              </label>
              <span className="ms-muted">
                {!selected.ready
                  ? "Not visible yet: add at least one colour with a photo."
                  : selected.published
                    ? `Customers can buy ${selected.free_online} piece${selected.free_online === 1 ? "" : "s"} online.`
                    : "Hidden online. POS billing still works."}
              </span>
            </div>

            <div className="oss-foot">
              <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => void openEdit(selected.id)}>Edit all saree details</button>
              <button type="button" className="ms-btn ms-btn-primary ms-btn-sm" onClick={nextInList}>Next saree →</button>
            </div>
          </section>
        )}
      </div>

      {editing && (
        <div className="oss-modal" role="dialog" aria-modal="true" aria-label="Edit saree">
          <ProductModal
            product={editing}
            categories={cats}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              notice("Saree saved.");
              void load();
            }}
          />
        </div>
      )}
    </div>
  );
}
