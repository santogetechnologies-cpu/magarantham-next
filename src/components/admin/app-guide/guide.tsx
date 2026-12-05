"use client";
import { Icon as UiIcon } from "@/components/icon";
import { useEffect, useMemo, useRef, useState } from "react";
import { CAPS, DemoId, Feature, MODULES, MockId, Module, ROLES, RoleId, Screen, WORKFLOWS } from "./data";
import "./guide.css";

/* ---------------------------------------------------------------- icons */
const PATHS: Record<string, string> = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  till: "M4 7h16v13H4zM7 3h10v4H7zM8 11h3M13 11h3M8 15h3M13 15h3",
  bag: "M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2",
  store: "M3 9l2-5h14l2 5M4 9v11h16V9M3 9h18M9 20v-6h6v6",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  box: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  truck: "M2 6h12v10H2zM14 10h4l3 3v3h-7M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6",
  people: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3a4 4 0 0 1 0 8M22 21a7 7 0 0 0-5-6.7",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  crown: "M3 18h18M4 8l4 4 4-7 4 7 4-4-2 10H6z",
  badge: "M12 2l2.4 4.8 5.3.8-3.8 3.7.9 5.3L12 14.1 7.2 16.6l.9-5.3L4.3 7.6l5.3-.8z",
  user: "M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM3 22a9 9 0 0 1 18 0",
  workflow: "M4 4h6v6H4zM14 14h6v6h-6zM7 10v4h7M17 10V7h-7",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5",
  check: "M4 12l5 5L20 6", bolt: "M13 2L4 14h7l-1 8 9-12h-7z", list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4", scan: "M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4M7 12h10",
  camera: "M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", palette: "M12 3a9 9 0 1 0 0 18c1 0 2-1 1-2-1-2 0-3 2-3h3a3 3 0 0 0 3-3c0-5-4-10-9-10zM7.5 12h.01M9 7.5h.01M14 7h.01",
  pause: "M8 5v14M16 5v14", percent: "M19 5L5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9h6M9 13h6M12 7v10", wallet: "M3 7h18v13H3zM3 7l3-4h12l3 4M17 14h.01",
  print: "M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z", chat: "M4 4h16v12H8l-4 4z", receipt: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM8 8h8M8 12h8",
  filter: "M3 5h18l-7 8v6l-4 2v-8z", dot: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", steps: "M3 17h5v-5h5V7h5", image: "M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M15 9h.01",
  flow: "M5 4h6v6H5zM13 14h6v6h-6zM8 10v4a2 2 0 0 0 2 2h3", tabs: "M3 7h18v13H3zM3 7V4h6v3M9 4h6v3", text: "M4 6h16M4 12h16M4 18h10",
  toggle: "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM16 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", arrow: "M5 12h14M13 6l6 6-6 6",
  tag: "M3 12V3h9l9 9-9 9zM7.5 7.5h.01", edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4", trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  plusminus: "M5 8h6M8 5v6M13 17h6", alert: "M12 3l10 18H2zM12 10v5M12 18h.01", barcode: "M4 5v14M7 5v14M10 5v14M14 5v14M16 5v14M20 5v14",
  building: "M4 21V3h10v18M14 9h6v12M7 7h3M7 11h3M7 15h3", ticket: "M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 0 0-4V4H3z", mail: "M3 5h18v14H3zM3 5l9 7 9-7",
  key: "M15 9a4 4 0 1 1-1.2 2.8L3 22l-1-1 2-3h3v-3h3l1.6-1.6", calendar: "M4 5h16v16H4zM4 9h16M8 3v4M16 3v4", rules: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  activity: "M3 12h4l3 8 4-16 3 8h4", sliders: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4", cart: "M3 4h2l2 12h11l2-8H6M9 20h.01M17 20h.01",
  zoom: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5M11 8v6M8 11h6", play: "M7 4l13 8-13 8z", close: "M6 6l12 12M18 6L6 18",
};
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] || PATHS.dot} />
    </svg>
  );
}

const roleCan = (role: RoleId, m: Module) => {
  const r = ROLES.find((x) => x.id === role)!;
  if (m.cap === "staff") return role !== "customer";
  if (role === "billing") return m.id === "pos" || m.id === "expenses";
  return r.caps.includes(m.cap) || (m.id === "access" && role === "superadmin") || (m.id === "discounts" && r.caps.includes("offers")) || (m.id === "staff" && r.caps.includes("attendance")) || (m.id === "expenses" && (r.caps.includes("expenses") || r.caps.includes("reports")));
};

/* ---------------------------------------------------------------- search */
type Hit = { kind: string; label: string; sub: string; module: string; screen?: string; feature?: number; workflow?: string };
function buildIndex(): Hit[] {
  const out: Hit[] = [];
  for (const m of MODULES) {
    out.push({ kind: "Module", label: m.name, sub: m.tagline, module: m.id });
    for (const s of m.screens) {
      out.push({ kind: "Screen", label: s.name, sub: `${m.name} · ${s.summary}`, module: m.id, screen: s.id });
      s.features.forEach((f, i) => out.push({ kind: "Feature", label: f.name, sub: `${m.name} › ${s.name} · ${[f.what, ...(f.options || []), ...(f.rules || [])].join(" ")}`, module: m.id, screen: s.id, feature: i }));
    }
  }
  for (const w of WORKFLOWS) out.push({ kind: "Workflow", label: w.name, sub: `${w.summary} ${w.steps.map((s) => s.title).join(" ")}`, module: "", workflow: w.id });
  return out;
}

/* ================================================================ main */
export function AppWorkflowsGuide() {
  const [role, setRole] = useState<RoleId>("superadmin");
  const [moduleId, setModuleId] = useState<string>("pos");
  const [screenId, setScreenId] = useState<string>("register");
  const [openFeature, setOpenFeature] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [workflowId, setWorkflowId] = useState(WORKFLOWS[0].id);
  const explorerRef = useRef<HTMLElement>(null);
  const flowRef = useRef<HTMLElement>(null);
  const index = useMemo(buildIndex, []);
  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const words = q.split(/\s+/);
    return index.filter((h) => words.every((w) => `${h.label} ${h.sub}`.toLowerCase().includes(w))).slice(0, 12);
  }, [query, index]);

  const mod = MODULES.find((m) => m.id === moduleId)!;
  const screen = mod.screens.find((s) => s.id === screenId) || mod.screens[0];
  const roleObj = ROLES.find((r) => r.id === role)!;

  function openModule(id: string, sid?: string, feature?: number) {
    const m = MODULES.find((x) => x.id === id);
    if (!m) return;
    setModuleId(id);
    setScreenId(sid || m.screens[0].id);
    setOpenFeature(feature ?? null);
    setTimeout(() => explorerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }
  function openHit(h: Hit) {
    setQuery("");
    if (h.workflow) {
      setWorkflowId(h.workflow);
      setTimeout(() => flowRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
    } else openModule(h.module, h.screen, h.feature);
  }

  return (
    <div className="awg">
      {/* HERO */}
      <header className="awg-hero">
        <div className="awg-hero-copy">
          <span className="awg-eyebrow"><Icon name="workflow" size={14} /> App Workflows &amp; Feature Guide</span>
          <h1>Everything Magarantham Silks can do, <em>visually.</em></h1>
          <p>Pick a role, explore its modules, tap the numbered hotspots and try safe demos. Nothing here changes your shop data.</p>
          <div className="awg-search" role="search">
            <Icon name="search" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search any screen, button, rule or workflow… e.g. “refund”, “colour popup”, “tracking”" aria-label="Search the guide" />
            {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><Icon name="close" size={14} /></button>}
            {hits.length > 0 && (
              <ul className="awg-hits" role="listbox">
                {hits.map((h, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => openHit(h)}>
                      <span className={`awg-kind k-${h.kind.toLowerCase()}`}>{h.kind}</span>
                      <strong>{h.label}</strong>
                      <small>{h.sub.slice(0, 120)}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {query.trim().length >= 2 && hits.length === 0 && <div className="awg-hits awg-nohit">No match. Try a simpler word.</div>}
          </div>
        </div>
        <div className="awg-hero-stats" aria-hidden="true">
          <div><b>{ROLES.length}</b><span>roles</span></div>
          <div><b>{MODULES.length}</b><span>modules</span></div>
          <div><b>{MODULES.reduce((s, m) => s + m.screens.length, 0)}</b><span>screens</span></div>
          <div><b>{MODULES.reduce((s, m) => s + m.screens.reduce((t, x) => t + x.features.length, 0), 0)}</b><span>features</span></div>
          <div><b>{WORKFLOWS.length}</b><span>workflows</span></div>
        </div>
      </header>

      {/* ROLES */}
      <section className="awg-section" aria-labelledby="awg-roles">
        <div className="awg-sec-head"><span className="awg-num">01</span><h2 id="awg-roles">Choose a role</h2><p>Each role sees only its modules. The map and grid below light up accordingly.</p></div>
        <div className="awg-roles">
          {ROLES.map((r) => (
            <button key={r.id} type="button" className={`awg-role tone-${r.tone} ${role === r.id ? "on" : ""}`} onClick={() => setRole(r.id)} aria-pressed={role === r.id}>
              <span className="awg-role-ic"><Icon name={r.icon} size={22} /></span>
              <strong>{r.name}</strong>
              <small>{r.who}</small>
            </button>
          ))}
        </div>
        <div className={`awg-role-card tone-${roleObj.tone}`}>
          <div>
            <h3>{roleObj.name}</h3>
            <p className="awg-muted">{roleObj.how}</p>
            <ul className="awg-ticks">{roleObj.does.map((d) => <li key={d}><Icon name="check" size={14} /> {d}</li>)}</ul>
          </div>
          <div className="awg-caps">
            <span className="awg-label">Permissions</span>
            <div>{roleObj.caps.map((c) => <span key={c} className="awg-chip">{CAPS[c]}</span>)}</div>
            {role === "manager" && <p className="awg-note">Managers receive only the permissions the owner ticks for them.</p>}
          </div>
        </div>
      </section>

      {/* MAP */}
      <section className="awg-section" aria-labelledby="awg-map">
        <div className="awg-sec-head"><span className="awg-num">02</span><h2 id="awg-map">Application map</h2><p>How modules feed each other. Tap a module to explore it.</p></div>
        <AppMap role={role} active={moduleId} onOpen={(id) => openModule(id)} />
      </section>

      {/* BENTO */}
      <section className="awg-section" aria-labelledby="awg-modules">
        <div className="awg-sec-head"><span className="awg-num">03</span><h2 id="awg-modules">Modules for {roleObj.name}</h2><p>Faded cards are not available to this role.</p></div>
        <div className="awg-bento">
          {MODULES.map((m, i) => {
            const can = roleCan(role, m);
            return (
              <button key={m.id} type="button" className={`awg-tile tone-${m.tone} ${i % 5 === 0 ? "wide" : ""} ${can ? "" : "off"} ${moduleId === m.id ? "on" : ""}`} onClick={() => openModule(m.id)}>
                <span className="awg-tile-ic"><Icon name={m.icon} size={24} /></span>
                <span className="awg-tile-group">{m.group}</span>
                <strong>{m.name}</strong>
                <small>{m.tagline}</small>
                <span className="awg-tile-meta">{m.screens.length} screen{m.screens.length > 1 ? "s" : ""} · {m.screens.reduce((t, s) => t + s.features.length, 0)} features · {CAPS[m.cap] || "All staff"}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* EXPLORER */}
      <section className="awg-section awg-explorer" ref={explorerRef} aria-labelledby="awg-explore">
        <div className="awg-sec-head"><span className="awg-num">04</span><h2 id="awg-explore">{mod.name}</h2><p>{mod.tagline}</p></div>
        <nav className="awg-crumbs" aria-label="Location">
          <span>{roleObj.name}</span><Icon name="arrow" size={12} /><span>{mod.group}</span><Icon name="arrow" size={12} /><span>{mod.name}</span><Icon name="arrow" size={12} /><b>{screen.name}</b>
        </nav>
        {!roleCan(role, mod) && <div className="awg-warn">The selected role cannot open this module. Required: {CAPS[mod.cap] || "staff login"}.</div>}
        <div className="awg-screen-tabs" role="tablist">
          {mod.screens.map((s) => (
            <button key={s.id} role="tab" aria-selected={s.id === screen.id} className={s.id === screen.id ? "on" : ""} onClick={() => { setScreenId(s.id); setOpenFeature(null); }}>{s.name}</button>
          ))}
        </div>
        <ScreenView screen={screen} open={openFeature} setOpen={setOpenFeature} />
        {mod.links.length > 0 && (
          <div className="awg-related">
            <span className="awg-label">Connected modules</span>
            {mod.links.map((l) => { const m = MODULES.find((x) => x.id === l); return m ? <button key={l} type="button" onClick={() => openModule(l)}><Icon name={m.icon} size={14} /> {m.name}</button> : null; })}
          </div>
        )}
      </section>

      {/* WORKFLOWS */}
      <section className="awg-section" ref={flowRef} aria-labelledby="awg-flows">
        <div className="awg-sec-head"><span className="awg-num">05</span><h2 id="awg-flows">Workflows</h2><p>Who does what, in order. Tap a stage, or press Play for a guided walkthrough.</p></div>
        <Workflows active={workflowId} setActive={setWorkflowId} onOpenModule={(id) => openModule(id)} />
      </section>

      {/* DEMO LAB */}
      <section className="awg-section" aria-labelledby="awg-lab">
        <div className="awg-sec-head"><span className="awg-num">06</span><h2 id="awg-lab">Try it — demo lab</h2><p>Safe sample data. Real rules. Nothing is saved.</p></div>
        <div className="awg-lab">
          {(["pos-colour", "colour-split", "website-toggle", "order-status", "price-calc", "whatsapp-template"] as DemoId[]).map((d) => (
            <div key={d} className="awg-lab-card"><Demo id={d} /></div>
          ))}
        </div>
      </section>

      <footer className="awg-foot">
        <Icon name="alert" size={16} />
        <span>Marked <b className="awg-unv">Unverified</b> = present in the app but not confirmed end-to-end. Payments by Razorpay, WhatsApp auto-send and email OTP are prepared but need setup before use.</span>
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------- map */
function AppMap({ role, active, onOpen }: { role: RoleId; active: string; onOpen: (id: string) => void }) {
  const ids = MODULES.map((m) => m.id);
  const pos = (i: number) => {
    const a = (i / ids.length) * Math.PI * 2 - Math.PI / 2;
    return { x: 50 + 38 * Math.cos(a), y: 50 + 38 * Math.sin(a) };
  };
  const at: Record<string, { x: number; y: number }> = {};
  ids.forEach((id, i) => (at[id] = pos(i)));
  const [hover, setHover] = useState<string | null>(null);
  const focus = hover || active;
  const edges = MODULES.flatMap((m) => m.links.map((l) => [m.id, l] as [string, string])).filter(([a, b]) => at[a] && at[b]);
  return (
    <div className="awg-map">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {edges.map(([a, b], i) => {
          const on = a === focus || b === focus;
          return <line key={i} x1={at[a].x} y1={at[a].y} x2={at[b].x} y2={at[b].y} className={on ? "on" : ""} vectorEffect="non-scaling-stroke" />;
        })}
      </svg>
      <div className="awg-core-label"><b>One stock</b><span>shared by POS &amp; website</span></div>
      {MODULES.map((m) => {
        const p = at[m.id];
        const can = roleCan(role, m);
        return (
          <button key={m.id} type="button" className={`awg-node tone-${m.tone} ${can ? "" : "off"} ${m.id === active ? "on" : ""}`} style={{ left: `${p.x}%`, top: `${p.y}%` }}
            onMouseEnter={() => setHover(m.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(m.id)} onBlur={() => setHover(null)} onClick={() => onOpen(m.id)}>
            <Icon name={m.icon} size={18} />
            <span>{m.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- screen */
function ScreenView({ screen, open, setOpen }: { screen: Screen; open: number | null; setOpen: (n: number | null) => void }) {
  const [zoom, setZoom] = useState(false);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (open != null) cardRefs.current[open]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [open]);
  const jump = (n: number) => setOpen(open === n ? null : n);
  return (
    <div className="awg-screen">
      <p className="awg-summary">{screen.summary}{screen.href && <> <code>{screen.href}</code></>}</p>
      <div className={`awg-screen-grid ${screen.mock || screen.demo ? "" : "solo"}`}>
        {(screen.mock || screen.demo) && (
          <div className="awg-visual">
            {screen.mock && (
              <figure className="awg-mock-wrap">
                <Mock id={screen.mock} onHot={jump} active={open} />
                <figcaption>Illustration with numbered hotspots — tap a number. <button type="button" onClick={() => setZoom(true)}><Icon name="zoom" size={14} /> Zoom</button></figcaption>
              </figure>
            )}
            {screen.demo && <div className="awg-inline-demo"><Demo id={screen.demo} /></div>}
          </div>
        )}
        <div className="awg-features">
          {screen.features.map((f, i) => (
            <div key={f.name} ref={(el) => { cardRefs.current[i] = el; }} className={`awg-feature ${open === i ? "open" : ""}`}>
              <button type="button" className="awg-feature-head" aria-expanded={open === i} onClick={() => jump(i)}>
                <span className="awg-hot">{i + 1}</span>
                <span className="awg-feature-ic"><Icon name={f.icon || "dot"} size={16} /></span>
                <span className="awg-feature-title"><strong>{f.name}</strong><small>{f.what}</small></span>
                {f.unverified && <span className="awg-unv">Unverified</span>}
                <span className="awg-chev" aria-hidden="true">›</span>
              </button>
              {open === i && <FeatureBody f={f} />}
            </div>
          ))}
        </div>
      </div>
      {zoom && screen.mock && (
        <div className="awg-zoom" role="dialog" aria-modal="true" aria-label="Zoomed illustration" onClick={() => setZoom(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <button type="button" className="awg-zoom-x" onClick={() => setZoom(false)} aria-label="Close"><Icon name="close" /></button>
            <Mock id={screen.mock} onHot={(n) => { jump(n); setZoom(false); }} active={open} />
          </div>
        </div>
      )}
    </div>
  );
}

function FeatureBody({ f }: { f: Feature }) {
  return (
    <div className="awg-feature-body">
      {f.how && <div><span className="awg-label">How to use</span><ol className="awg-how">{f.how.map((h) => <li key={h}>{h}</li>)}</ol></div>}
      {f.options && <div><span className="awg-label">Options</span><div className="awg-opts">{f.options.map((o) => <span key={o}>{o}</span>)}</div></div>}
      {f.rules && <div><span className="awg-label">Rules &amp; restrictions</span><ul className="awg-rules">{f.rules.map((r) => <li key={r}><Icon name="shield" size={13} /> {r}</li>)}</ul></div>}
      {f.outcome && <div className="awg-outcome"><Icon name="check" size={14} /> <span><b>Result:</b> {f.outcome}</span></div>}
      {f.unverified && <div className="awg-unv-box"><Icon name="alert" size={14} /> {f.unverified}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- mocks with hotspots */
function Hot({ n, x, y, onHot, active }: { n: number; x: number; y: number; onHot: (n: number) => void; active: number | null }) {
  return <button type="button" className={`awg-pin ${active === n - 1 ? "on" : ""}`} style={{ left: `${x}%`, top: `${y}%` }} onClick={() => onHot(n - 1)} aria-label={`Feature ${n}`}>{n}</button>;
}
function Mock({ id, onHot, active }: { id: MockId; onHot: (n: number) => void; active: number | null }) {
  const pins: Record<MockId, [number, number, number][]> = {
    pos: [[1, 30, 9], [3, 30, 38], [4, 30, 55], [5, 84, 9], [6, 77, 22], [7, 77, 38], [9, 77, 55], [10, 77, 76], [11, 55, 88]],
    "store-setup": [[1, 50, 8], [2, 50, 19], [3, 18, 30], [4, 72, 30], [5, 72, 52], [6, 72, 70], [7, 72, 82], [8, 90, 93]],
    order: [[1, 50, 9], [2, 28, 30], [4, 28, 60], [5, 78, 30], [6, 78, 55], [7, 78, 78], [8, 28, 84]],
  };
  return (
    <div className={`awg-mock m-${id}`}>
      {id === "pos" && (
        <>
          <div className="mk-bar"><span className="mk-input"><UiIcon name="search" /> Scan barcode or search…  <kbd>F3</kbd></span><span className="mk-pill">Hold</span></div>
          <div className="mk-cols">
            <div className="mk-col">
              <div className="mk-row"><b>Korvai Border Kanchipuram</b><span className="mk-chips"><i style={{ background: "#2E7D32" }} />Green 1 <i style={{ background: "#C62828" }} />Red 1 <em>Not set 1</em></span><span>₹14,400</span></div>
              <div className="mk-row"><b>Soft Silk Saree</b><span>× 2</span><span>₹15,000</span></div>
              <div className="mk-row dim"><b>Cotton Saree BA-603</b><span>× 1</span><span>₹2,850</span></div>
            </div>
            <div className="mk-col side">
              <div className="mk-field">Customer · mobile</div>
              <div className="mk-field">Discount ₹ / % · reason</div>
              <div className="mk-field">Round off ₹10 ₹100</div>
              <div className="mk-seg"><span className="on">Cash</span><span>UPI</span><span>Card</span><span>Split</span></div>
              <div className="mk-total">Total <b>₹47,250</b></div>
              <div className="mk-btn">Complete &amp; Print (F10)</div>
            </div>
          </div>
          <div className="mk-toast"><UiIcon name="message" /> Send bill on WhatsApp?</div>
        </>
      )}
      {id === "store-setup" && (
        <>
          <div className="mk-kpis"><span>211 sarees</span><span>12 on website</span><span>199 need setup</span><span>211 POS-ready</span></div>
          <div className="mk-tabs"><span className="on">Needs setup 199</span><span>Partly</span><span>Ready</span><span>POS</span><span>Hidden</span></div>
          <div className="mk-cols">
            <div className="mk-col list"><div className="mk-row on">Pure Tissue Silk Saree</div><div className="mk-row">Korvai Border Saree</div><div className="mk-row">Tussar Munga Silk…</div><div className="mk-row">Kota Doriya Saree…</div></div>
            <div className="mk-col">
              <div className="mk-steps"><span className="ok">1 Colours</span><span>2 Photos</span><span>3 Description</span><span>4 Website</span></div>
              <div className="mk-row"><i style={{ background: "#C62828" }} />Red · 2 pcs · <em>Add photo</em></div>
              <div className="mk-row"><i style={{ background: "#1D4ED8" }} />Blue · 3 pcs · ✓ photo</div>
              <div className="mk-row dim">Colour not set · 1</div>
              <div className="mk-field">Description…</div>
              <div className="mk-switch">● Show on website</div>
              <div className="mk-btn sm">Next saree →</div>
            </div>
          </div>
        </>
      )}
      {id === "order" && (
        <>
          <div className="mk-stepper"><span className="ok">Placed</span><span className="ok">Confirmed</span><span className="ok">Packed</span><span>Dispatched</span><span>Delivered</span></div>
          <div className="mk-cols">
            <div className="mk-col"><div className="mk-row"><b>Wedding Saree</b><span>Red × 1</span><span>₹13,350</span></div><div className="mk-field">Proof: UTR 4021…</div><div className="mk-field">Confirm payment · reference</div><div className="mk-field"><UiIcon name="message" /> WhatsApp · Invoice PDF</div></div>
            <div className="mk-col side"><div className="mk-field">Courier ▾ · Tracking ID</div><div className="mk-field">Next status ▾ · note</div><div className="mk-field">Refund · bank reference</div></div>
          </div>
        </>
      )}
      {pins[id].map(([n, x, y]) => <Hot key={n} n={n} x={x} y={y} onHot={onHot} active={active} />)}
    </div>
  );
}

/* ---------------------------------------------------------------- workflows */
function Workflows({ active, setActive, onOpenModule }: { active: string; setActive: (id: string) => void; onOpenModule: (id: string) => void }) {
  const wf = WORKFLOWS.find((w) => w.id === active)!;
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { setStep(0); setPlaying(false); }, [active]);
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => (step < wf.steps.length - 1 ? setStep(step + 1) : setPlaying(false)), 1800);
    return () => clearTimeout(t);
  }, [playing, step, wf.steps.length]);
  const s = wf.steps[step];
  return (
    <div className="awg-flows">
      <div className="awg-flow-pick" role="tablist">
        {WORKFLOWS.map((w) => (
          <button key={w.id} role="tab" aria-selected={w.id === active} className={w.id === active ? "on" : ""} onClick={() => setActive(w.id)}><Icon name={w.icon} size={15} /> {w.name}</button>
        ))}
      </div>
      <p className="awg-muted">{wf.summary}</p>
      <div className="awg-swim" style={{ gridTemplateColumns: `140px repeat(${wf.steps.length}, minmax(120px, 1fr))` }}>
        {wf.lanes.map((lane, li) => (
          <div key={lane.id} className="awg-lane" style={{ display: "contents" }}>
            <div className="awg-lane-name" style={{ gridRow: li + 1 }}><Icon name={lane.icon} size={15} /> {lane.name}</div>
            {wf.steps.map((st, si) => (
              <div key={si} className="awg-cell" style={{ gridRow: li + 1, gridColumn: si + 2 }}>
                {st.lane === lane.id && (
                  <button type="button" className={`awg-stage ${si === step ? "on" : ""} ${si < step ? "done" : ""}`} onClick={() => { setStep(si); setPlaying(false); }}>
                    <span className="awg-hot">{si + 1}</span>{st.title}
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="awg-stage-detail">
        <div className="awg-progress"><i style={{ width: `${((step + 1) / wf.steps.length) * 100}%` }} /></div>
        <div className="awg-stage-row">
          <span className="awg-hot big">{step + 1}</span>
          <div><strong>{s.title}</strong><p>{s.detail}</p></div>
          <div className="awg-stage-btns">
            <button type="button" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>‹ Back</button>
            <button type="button" className="primary" onClick={() => { if (step === wf.steps.length - 1) setStep(0); setPlaying(!playing); }}><Icon name={playing ? "pause" : "play"} size={13} /> {playing ? "Pause" : "Play"}</button>
            <button type="button" onClick={() => setStep(Math.min(wf.steps.length - 1, step + 1))} disabled={step === wf.steps.length - 1}>Next ›</button>
            {s.module && <button type="button" onClick={() => onOpenModule(s.module!)}>Open module</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- demos (sample data only) */
const fmt = (n: number) => `₹${n.toLocaleString("en-IN")}`;
function Demo({ id }: { id: DemoId }) {
  if (id === "pos-colour") return <DemoPosColour />;
  if (id === "colour-split") return <DemoColourSplit />;
  if (id === "website-toggle") return <DemoWebsite />;
  if (id === "order-status") return <DemoOrderStatus />;
  if (id === "price-calc") return <DemoPrice />;
  return <DemoWhatsApp />;
}
function DemoHead({ icon, title, sub }: { icon: string; title: string; sub: string }) {
  return <div className="awg-demo-head"><span><Icon name={icon} size={16} /></span><div><strong>{title}</strong><small>{sub}</small></div><em>Demo</em></div>;
}

function DemoPosColour() {
  const [configured, setConfigured] = useState(true);
  const [stock, setStock] = useState({ Green: 3, Red: 5, Violet: 0, "Colour not set": 2 });
  const [open, setOpen] = useState(false);
  const [bill, setBill] = useState<string[]>([]);
  const opts = configured ? Object.entries(stock) : [["Colour not set", 10] as [string, number]];
  function scan() {
    if (!configured) { setBill((b) => [...b, "Colour not set"]); return; }
    setOpen(true);
  }
  function pick(c: string) {
    setStock((s) => ({ ...s, [c]: (s as Record<string, number>)[c] - 1 }));
    setBill((b) => [...b, c]);
    setOpen(false);
  }
  return (
    <div className="awg-demo">
      <DemoHead icon="scan" title="Scan → colour popup" sub="Saree X · barcode MS-SSMG-07" />
      <label className="awg-toggle"><input type="checkbox" checked={configured} onChange={(e) => { setConfigured(e.target.checked); setBill([]); }} /><span /> Colours set up for this saree</label>
      <button type="button" className="awg-btn" onClick={scan}><Icon name="scan" size={14} /> Scan barcode</button>
      {open && (
        <div className="awg-pop">
          <strong>Which colour is the customer buying?</strong>
          {opts.map(([c, n], i) => (
            <button key={c} type="button" disabled={n < 1} onClick={() => pick(c)}><kbd>{i + 1}</kbd> {c} <small>{n < 1 ? (c === "Violet" ? "sold out · 1 held online" : "sold out") : `${n} in stock`}</small></button>
          ))}
          <button type="button" className="awg-link" onClick={() => setOpen(false)}>Cancel (Esc)</button>
        </div>
      )}
      <div className="awg-demo-out">{bill.length ? <>On the bill: {bill.map((b, i) => <span key={i} className="awg-chip">{b}</span>)}</> : configured ? "Scan to see the popup." : "Not set up → added straight to the bill, no popup."}</div>
    </div>
  );
}
function DemoColourSplit() {
  const [total, setTotal] = useState(10);
  const [rows, setRows] = useState([{ c: "Green", n: 3 }, { c: "Red", n: 5 }]);
  const sum = rows.reduce((s, r) => s + r.n, 0);
  const undef = total - sum;
  return (
    <div className="awg-demo">
      <DemoHead icon="palette" title="Split pieces by colour" sub="Undefined = total − coloured" />
      <label className="awg-field">Total pieces <input type="number" min={0} value={total} onChange={(e) => setTotal(Math.max(0, Number(e.target.value)))} /></label>
      {rows.map((r, i) => (
        <label key={i} className="awg-field">{r.c} <input type="number" min={0} value={r.n} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, n: Math.max(0, Number(e.target.value)) } : x)))} /></label>
      ))}
      <div className="awg-bar">
        {rows.map((r) => <i key={r.c} style={{ flex: r.n, background: r.c === "Green" ? "#2E7D32" : "#C62828" }} title={r.c} />)}
        {undef > 0 && <i style={{ flex: undef }} className="undef" title="Not set" />}
      </div>
      <div className={`awg-demo-out ${undef < 0 ? "bad" : ""}`}>{undef < 0 ? "Refused: colours add up to more than total pieces." : `${sum} coloured · ${undef} not set (POS only until set)`}</div>
    </div>
  );
}
function DemoWebsite() {
  const [photo, setPhoto] = useState(false);
  const [on, setOn] = useState(true);
  const live = photo && on;
  return (
    <div className="awg-demo">
      <DemoHead icon="store" title="When does a saree go online?" sub="Before / after" />
      <label className="awg-toggle"><input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} /><span /> Red colour has a photo</label>
      <label className="awg-toggle"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /><span /> Show on website</label>
      <div className="awg-ba">
        <div className={`awg-card-prev ${live ? "" : "ghost"}`}><div className="img">{photo ? "" : "No photo"}</div><b>Pure Tissue Silk Saree</b><span>₹13,050 · Red</span></div>
        <div className="awg-demo-out">{live ? "Visible on the website. POS ✓" : !photo ? "Hidden online: no colour with a photo yet. POS ✓" : "Hidden online by the toggle. POS ✓"}</div>
      </div>
    </div>
  );
}
function DemoOrderStatus() {
  const flow: Record<string, string[]> = { confirmed: ["packing", "cancelled"], packing: ["shipped", "cancelled"], shipped: ["delivered"], delivered: ["return_requested"], return_requested: ["returned"] };
  const names: Record<string, string> = { confirmed: "Confirmed", packing: "Packed", shipped: "Dispatched", delivered: "Delivered", cancelled: "Cancelled", return_requested: "Return requested", returned: "Returned" };
  const [st, setSt] = useState("confirmed");
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const next = flow[st] || [];
  const [pick, setPick] = useState(next[0] || "");
  useEffect(() => setPick((flow[st] || [])[0] || ""), [st]);
  function apply() {
    if (pick === "shipped" && tracking.trim().length < 2) return setMsg("Refused: add courier + tracking ID first.");
    if (pick === "returned" && note.trim().length < 3) return setMsg("Refused: a note is required after checking the saree.");
    setSt(pick); setMsg(`Status → ${names[pick]}. Customer notified.`);
  }
  return (
    <div className="awg-demo">
      <DemoHead icon="flow" title="Order status rules" sub={`Now: ${names[st]}`} />
      {st === "packing" && <label className="awg-field">Tracking ID <input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="STY501045" /></label>}
      {next.length ? (
        <>
          <label className="awg-field">Next status
            <select value={pick} onChange={(e) => setPick(e.target.value)}>{next.map((n) => <option key={n} value={n}>{names[n]}</option>)}</select>
          </label>
          {pick === "returned" && <label className="awg-field">Note <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Received in good condition" /></label>}
          <button type="button" className="awg-btn" onClick={apply}>Update order status</button>
        </>
      ) : <div className="awg-demo-out">Final status — no further changes. <button type="button" className="awg-link" onClick={() => { setSt("confirmed"); setTracking(""); setNote(""); setMsg(""); }}>Restart</button></div>}
      {msg && <div className={`awg-demo-out ${msg.startsWith("Refused") ? "bad" : ""}`}>{msg}</div>}
    </div>
  );
}
function DemoPrice() {
  const [price, setPrice] = useState(10000);
  const [rule, setRule] = useState(10);
  const [fest, setFest] = useState(5);
  const [counter, setCounter] = useState(0);
  const max = 10;
  const unit = Math.floor((price * (100 - rule)) / 100);
  const offer = Math.floor((unit * fest) / 100);
  const counterOk = counter <= Math.floor(((unit) * max) / 100);
  const total = unit - offer - (counterOk ? counter : 0);
  return (
    <div className="awg-demo">
      <DemoHead icon="percent" title="How the price is worked out" sub="Same in POS and online (counter discount POS only)" />
      <label className="awg-field">Selling price <input type="number" value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value)))} /></label>
      <label className="awg-field">Biggest discount rule % <input type="number" value={rule} onChange={(e) => setRule(Math.min(90, Math.max(0, Number(e.target.value))))} /></label>
      <label className="awg-field">Best festival offer % <input type="number" value={fest} onChange={(e) => setFest(Math.min(90, Math.max(0, Number(e.target.value))))} /></label>
      <label className="awg-field">Counter discount ₹ (max {max}%) <input type="number" value={counter} onChange={(e) => setCounter(Math.max(0, Number(e.target.value)))} /></label>
      <ol className="awg-calc">
        <li>{fmt(price)} − {rule}% rule = <b>{fmt(unit)}</b></li>
        <li>− festival offer {fest}% = <b>{fmt(unit - offer)}</b></li>
        <li>− counter {fmt(counterOk ? counter : 0)} {counterOk ? "" : <span className="bad">(over limit, refused)</span>}</li>
      </ol>
      <div className="awg-demo-out">To pay (before tax): <b>{fmt(total)}</b></div>
    </div>
  );
}
function DemoWhatsApp() {
  const [body, setBody] = useState("Vanakkam {customer_name} 🙏\nThank you for shopping with {store_name}! Bill *{invoice_no}* comes to *{total}*.");
  const values: Record<string, string> = { customer_name: "Priya", store_name: "Magarantham Silks", invoice_no: "MS-POS-000128", total: "₹14,400", date: "01 Dec 2026", items: "• Korvai Border Saree (Red) × 1", store_phone: "+91 75488 18083", order_no: "1042", courier: "The Professional Couriers", tracking_id: "STY501045", tracking_link: "https://…" };
  const out = body.replace(/\{([a-z_]+)\}/g, (m, k) => values[k] ?? m);
  return (
    <div className="awg-demo">
      <DemoHead icon="chat" title="Customise the WhatsApp message" sub="Before (template) → after (what the customer gets)" />
      <textarea className="awg-ta" rows={4} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Template" />
      <div className="awg-chiprow">{["customer_name", "invoice_no", "total", "items", "store_phone"].map((k) => <button key={k} type="button" className="awg-chip" onClick={() => setBody(body + ` {${k}}`)}>{`{${k}}`}</button>)}</div>
      <div className="awg-bubble">{out}</div>
    </div>
  );
}
