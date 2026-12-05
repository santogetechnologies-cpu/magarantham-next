"use client";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import "./showcase.css";
import { focalStyle, parseFocal } from "@/lib/focal";
import "./cinema.css";

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Retired stock photos count as "no photo" so the card shows drawn silk art instead. */
const realImage = (path?: string | null) => (path && !/\/assets\/(product-\d+\.jpg|hero\.jpg|brand-logo\.png|placeholder\.svg)/.test(path) ? path : "");

/** Adds .in to every .rv element when it scrolls into view (also for ones that appear later). */
export function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
    const watch = () => el.querySelectorAll(".rv:not(.in)").forEach((t) => io.observe(t));
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true, subtree: true });
    // .cn-scrub elements get --s (0 → 1) as they travel up the screen; also drives the top progress thread.
    let raf = 0;
    const scrub = () => {
      raf = 0;
      el.querySelectorAll<HTMLElement>(".cn-scrub").forEach((x) => {
        const top = x.getBoundingClientRect().top;
        x.style.setProperty("--s", reduced() ? "1" : Math.min(1, Math.max(0, (innerHeight - top) / (innerHeight * 0.65))).toFixed(3));
      });
      const max = document.documentElement.scrollHeight - innerHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(scrub); };
    scrub();
    addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    return () => { io.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, []);
  return <div className={`sc ${className}`} ref={root}><div className="cn-progress" ref={bar} aria-hidden="true" />{children}</div>;
}

/** Section heading: small label, then words rising out of a mask. */
export function Heading({ eyebrow, title, accent, link, linkLabel, fx = "rise" }: { eyebrow: string; title: string; accent?: string; link?: string; linkLabel?: string; fx?: "rise" | "split" | "flip" | "paint" }) {
  const words = [...title.split(" ").map((w) => ({ w, em: false })), ...(accent ? accent.split(" ").map((w) => ({ w, em: true })) : [])];
  return (
    <header className={`sc-head rv fx-${fx}`}>
      <div>
        <span className="sc-eyebrow"><i />{eyebrow}</span>
        <h2 className={fx === "paint" ? "cn-scrub" : undefined} aria-label={words.map((x) => x.w).join(" ")}>
          {words.map((x, i) => (
            <span key={i} className="sc-mask" aria-hidden="true">
              <span style={{ transitionDelay: fx === "flip" || fx === "paint" ? undefined : `${i * 0.08}s` }} className={x.em ? "em" : ""}>
                {fx === "flip" ? [...x.w].map((c, j) => <span key={j} className="cn-letter" style={{ transitionDelay: `${(i * 5 + j) * 0.035}s` }}>{c}</span>) : x.w}&nbsp;
              </span>
            </span>
          ))}
        </h2>
      </div>
      {link && <Link href={link} className="sc-link">{linkLabel} <span>↗</span></Link>}
    </header>
  );
}

export type StackItem = { key: string; name: string; href: string; note: string; image?: string | null };

/** Collections as full-width cards that stack on one another while you scroll. */
export function CollectionStack({ items }: { items: StackItem[] }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || reduced()) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const cards = [...el.querySelectorAll<HTMLElement>(".sc-card")];
      cards.forEach((c, i) => {
        const next = cards[i + 1];
        let covered = 0;
        if (next) {
          const a = c.getBoundingClientRect(), b = next.getBoundingClientRect();
          covered = Math.min(1, Math.max(0, (a.bottom - b.top) / a.height));
        }
        c.style.setProperty("--c", covered.toFixed(3));
        const r = c.getBoundingClientRect();
        c.style.setProperty("--in", Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.75))).toFixed(3));
      });
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, [items.length]);
  return (
    <div className="sc-stack" ref={root}>
      {items.map((it, i) => {
        const framed = parseFocal(it.image);
        const img = realImage(framed.src);
        return (
          <Link key={it.key} href={it.href} className={`sc-card tone-${i % 4}`} style={{ ["--i" as string]: i % 5 }}>
            <div className="sc-card-copy">
              <span className="sc-num">{String(i + 1).padStart(2, "0")} <small>/ {String(items.length).padStart(2, "0")}</small></span>
              <h3>{it.name}</h3>
              <p>{it.note}</p>
              <span className="sc-pill">Explore collection <b>↗</b></span>
            </div>
            <div className="sc-card-art" aria-hidden="true">
              {img ? <img src={img} alt="" loading="lazy" style={focalStyle(framed)} /> : (
                <>
                  <span className="sc-arch a1" /><span className="sc-arch a2" /><span className="sc-arch a3" />
                  <span className="sc-letter">{it.name.slice(0, 1)}</span>
                  <span className="sc-star">✦</span>
                </>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

/** Big editorial list of styles; each row sweeps in colour on hover. */
export function StyleIndex({ items }: { items: string[] }) {
  return (
    <ul className="sc-index cn-scrub">
      {items.map((c, i) => (
        <li key={c}>
          <Link href={`/shop?category=${encodeURIComponent(c)}`}>
            <small>{String(i + 1).padStart(2, "0")}</small>
            <span>{c}</span>
            <b>↗</b>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Closing call to action: the panel opens to full width as it scrolls into view. */
export function BulkFinale() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced()) { el.style.setProperty("--o", "1"); return; }
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--o", Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.7))).toFixed(3));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update(); addEventListener("scroll", on, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on); };
  }, []);
  return (
    <section className="sc-finale" ref={ref}>
      <div className="sc-rings" aria-hidden="true"><i /><i /><i /></div>
      <span className="sc-eyebrow"><i />Weddings · Gifting · Events</span>
      <h2>Planning a <em>celebration?</em></h2>
      <p>Order sarees in bulk, at a better price.</p>
      <Link href="/bulk" className="sc-btn">Bulk purchase <span>↗</span></Link>
    </section>
  );
}
