"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import "./luxe-home.css";

const G = (n: number) => `/assets/gallery/campaign-${n}.webp`;
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Words that slide up from a mask, one after another. */
function Words({ text, delay = 0, className = "" }: { text: string; delay?: number; className?: string }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <span key={i} className={`lx-word ${className}`}><span style={{ animationDelay: `${delay + i * 0.09}s` }}>{w}&nbsp;</span></span>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ HERO
   Three-photo editorial hero. Scrolling pins it: the headline splits apart, the side photos drift away
   and the arch photo opens up to fill the screen, handing over to the look book. */
export function LuxHero({ title, text, custom }: { title: string; text: string; custom: boolean }) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (reduced()) { el.style.setProperty("--p", "0"); return; }
    let raf = 0, mx = 0, my = 0, tx = 0, ty = 0, pending = 0;
    const update = () => {
      pending = 0;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, el.offsetHeight - innerHeight)));
      el.style.setProperty("--p", p.toFixed(4));
    };
    const onScroll = () => { if (!pending) pending = requestAnimationFrame(update); };
    const onMove = (e: PointerEvent) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; };
    const tick = () => {
      mx += (tx - mx) * 0.06; my += (ty - my) * 0.06;
      el.style.setProperty("--mx", mx.toFixed(3)); el.style.setProperty("--my", my.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    update(); raf = requestAnimationFrame(tick);
    addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll);
    el.addEventListener("pointermove", onMove);
    return () => { cancelAnimationFrame(raf); cancelAnimationFrame(pending); removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); el.removeEventListener("pointermove", onMove); };
  }, []);
  return (
    <section className="lx-hero" ref={root} aria-label="Welcome">
      <div className="lx-hero-pin">
        <div className="lx-hero-glow" aria-hidden="true" />
        <div className="lx-ghost" aria-hidden="true">ம</div>
        <div className="lx-hero-copy">
          <span className="lx-eyebrow lx-fade" style={{ animationDelay: ".1s" }}>Nagercoil <i /> Silk &amp; heritage</span>
          <h1>
            {custom ? <Words text={title} delay={0.2} /> : (<><span className="lx-line l1"><Words text="Wear the" delay={0.2} /></span><span className="lx-line l2 em"><Words text="warmth of silk." delay={0.4} /></span></>)}
          </h1>
          <p className="lx-fade" style={{ animationDelay: ".95s" }}>{custom ? text : "Kanchipuram, soft silk and cotton — chosen for every celebration."}</p>
          <div className="lx-cta lx-fade" style={{ animationDelay: "1.1s" }}>
            <Link href="/shop" className="lx-btn solid">Shop sarees <span>↗</span></Link>
            <a href="#moments" className="lx-btn ghost">See the moments</a>
          </div>
          <div className="lx-scroll lx-fade" style={{ animationDelay: "1.5s" }} aria-hidden="true"><i /> Scroll</div>
        </div>

        <div className="lx-stage" aria-hidden="true">
          <svg className="lx-ring" viewBox="0 0 200 200">
            <defs><path id="lxcircle" d="M100,100 m-82,0 a82,82 0 1,1 164,0 a82,82 0 1,1 -164,0" /></defs>
            <text><textPath href="#lxcircle" startOffset="0">SILK ✦ HERITAGE ✦ GRACE ✦ CELEBRATION ✦ SILK ✦ HERITAGE ✦ GRACE ✦</textPath></text>
          </svg>
          <figure className="lx-arch"><img src={G(2)} alt="" fetchPriority="high" /></figure>
          <figure className="lx-float f1"><img src={G(1)} alt="" /></figure>
          <figure className="lx-float f2"><img src={G(6)} alt="" /></figure>
          <span className="lx-spark s1">✦</span><span className="lx-spark s2">✦</span><span className="lx-spark s3">✦</span>
        </div>
        <div className="lx-hero-veil" aria-hidden="true" />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ FILMSTRIP (pinned, scroll moves it sideways) */
const FRAMES: { n: number; word: string; sub: string }[] = [
  { n: 1, word: "Glow", sub: "Warm light, deep silk" },
  { n: 2, word: "Grace", sub: "Gold in every fold" },
  { n: 4, word: "Poise", sub: "A quiet kind of luxury" },
  { n: 3, word: "Story", sub: "Lost in a good book" },
  { n: 5, word: "Ritual", sub: "Draped with care" },
  { n: 6, word: "Heritage", sub: "Old walls, green silk" },
  { n: 7, word: "Evening", sub: "When the light slows" },
];
export function LuxFilmstrip() {
  const wrap = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const w = wrap.current, t = track.current;
    if (!w || !t) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      if (innerWidth < 860 || reduced()) { t.style.transform = ""; return; }
      const r = w.getBoundingClientRect();
      const max = t.scrollWidth - innerWidth + innerWidth * 0.12;
      const p = Math.min(1, Math.max(0, -r.top / (w.offsetHeight - innerHeight)));
      t.style.transform = `translate3d(${-p * Math.max(0, max)}px,0,0)`;
      t.style.setProperty("--p", p.toFixed(4));
      if (bar.current) bar.current.style.transform = `scaleX(${p})`;
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, []);
  return (
    <section className="lx-film" id="moments" ref={wrap} aria-label="Photo gallery">
      <div className="lx-film-pin">
        <div className="lx-film-head" data-reveal>
          <span className="lx-eyebrow">The look book</span>
          <h2>Moments, <em>draped.</em></h2>
        </div>
        <div className="lx-film-track" ref={track}>
          {FRAMES.map((f, i) => (
            <figure key={f.n} className={`lx-frame ${i % 2 ? "low" : ""}`}>
              <div className="lx-frame-img"><img src={G(f.n)} alt={`${f.word} — Magarantham Silks look book`} loading="lazy" /></div>
              <figcaption><b>{String(i + 1).padStart(2, "0")}</b><span>{f.word}</span><small>{f.sub}</small></figcaption>
            </figure>
          ))}
          <div className="lx-frame-end"><span>Find yours</span><Link href="/shop" className="lx-btn solid">Shop sarees <span>↗</span></Link></div>
        </div>
        <div className="lx-film-progress" aria-hidden="true"><div ref={bar} /></div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ QUOTE (words light up as you scroll) */
export function LuxQuote() {
  const ref = useRef<HTMLParagraphElement>(null);
  const text = "A saree is never just cloth. It is a memory, woven in light, worn with love.";
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const words = [...el.querySelectorAll<HTMLElement>("span")];
    if (reduced()) { words.forEach((w) => w.classList.add("on")); return; }
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight * 0.85 - r.top) / (innerHeight * 0.55 + r.height)));
      const lit = Math.round(p * words.length * 1.15);
      words.forEach((w, i) => w.classList.toggle("on", i < lit));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update(); addEventListener("scroll", on, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on); };
  }, []);
  return (
    <section className="lx-quote">
      <span className="lx-eyebrow">Our belief</span>
      <p ref={ref}>{text.split(" ").map((w, i) => <span key={i}>{w} </span>)}</p>
    </section>
  );
}

/* ------------------------------------------------------------------ MARQUEE (a band of words that slides with your scroll) */
export function LuxMarquee() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || reduced()) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      el.style.setProperty("--mq", String(Math.round((r.top - innerHeight / 2) * 0.35)));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update(); addEventListener("scroll", on, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on); };
  }, []);
  const words = ["Kanchipuram", "Soft Silk", "Tussar", "Handloom", "Bridal", "Cotton"];
  return (
    <div className="lx-marquee" ref={ref} aria-hidden="true">
      <div>{[0, 1].map((k) => <span key={k}>{words.map((w) => <b key={w}>{w}<i>✦</i></b>)}</span>)}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ BRIDAL ART (no photo: gold arches that open as you scroll) */
export function LuxStoryPhoto() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || reduced()) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--zp", Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height))).toFixed(3));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update(); addEventListener("scroll", on, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on); };
  }, []);
  return (
    <div className="lx-story-photo" ref={ref} aria-hidden="true">
      {[0, 1, 2, 3].map((i) => <i key={i} className="lx-arc" style={{ ["--i" as string]: i }} />)}
      <span className="lx-story-mark">✦</span>
    </div>
  );
}
