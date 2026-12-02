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

/* ------------------------------------------------------------------ HERO */
export function LuxHero({ title, text, custom }: { title: string; text: string; custom: boolean }) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || reduced()) return;
    let raf = 0, mx = 0, my = 0, tx = 0, ty = 0;
    const onScroll = () => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -50) return;
      el.style.setProperty("--sy", String(Math.max(0, -r.top)));
    };
    const onMove = (e: PointerEvent) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; };
    const tick = () => {
      mx += (tx - mx) * 0.06; my += (ty - my) * 0.06;
      el.style.setProperty("--mx", mx.toFixed(3)); el.style.setProperty("--my", my.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    onScroll(); raf = requestAnimationFrame(tick);
    addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("pointermove", onMove);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", onScroll); el.removeEventListener("pointermove", onMove); };
  }, []);
  return (
    <section className="lx-hero" ref={root}>
      <div className="lx-hero-glow" aria-hidden="true" />
      <div className="lx-ghost" aria-hidden="true">ம</div>
      <div className="lx-hero-copy">
        <span className="lx-eyebrow lx-fade" style={{ animationDelay: ".1s" }}>மகரந்தம் சில்க்ஸ் <i /> Nagercoil</span>
        <h1>
          {custom ? <Words text={title} delay={0.2} /> : (<><span className="lx-line"><Words text="Wear the" delay={0.2} /></span><span className="lx-line em"><Words text="warmth of silk." delay={0.4} /></span></>)}
        </h1>
        <p className="lx-fade" style={{ animationDelay: ".95s" }}>{custom ? text : "Kanchipuram, soft silk and cotton — chosen for every celebration."}</p>
        <div className="lx-cta lx-fade" style={{ animationDelay: "1.1s" }}>
          <Link href="/shop" className="lx-btn solid">Shop sarees <span>↗</span></Link>
          <a href="#collections" className="lx-btn ghost">Collections</a>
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
    <section className="lx-film" ref={wrap} aria-label="Photo gallery">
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

/* ------------------------------------------------------------------ MOSAIC (columns drift at different speeds) */
const MOODS: { n: number; word: string; col: number; ratio: string }[] = [
  { n: 4, word: "Grace", col: 0, ratio: "3/4" },
  { n: 5, word: "Ritual", col: 0, ratio: "4/5" },
  { n: 3, word: "Story", col: 1, ratio: "3/4.4" },
  { n: 1, word: "Glow", col: 1, ratio: "4/3" },
  { n: 7, word: "Evening", col: 2, ratio: "3/4" },
  { n: 6, word: "Heritage", col: 2, ratio: "4/5" },
];
export function LuxMosaic() {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = root.current; if (!el) return;
    const cols = [...el.querySelectorAll<HTMLElement>(".lx-mcol")];
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { threshold: 0.18 });
    el.querySelectorAll(".lx-tile").forEach((t) => io.observe(t));
    if (reduced()) return () => io.disconnect();
    let raf = 0;
    const speeds = [-40, 70, -20];
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      const p = (innerHeight / 2 - (r.top + r.height / 2)) / innerHeight;
      cols.forEach((c, i) => (c.style.transform = innerWidth > 760 ? `translate3d(0,${p * speeds[i]}px,0)` : ""));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update(); addEventListener("scroll", on, { passive: true });
    return () => { io.disconnect(); cancelAnimationFrame(raf); removeEventListener("scroll", on); };
  }, []);
  return (
    <section className="lx-mosaic" ref={root} aria-label="Moods">
      <div className="lx-mosaic-title" data-reveal>
        <span className="lx-eyebrow">Moods of silk</span>
        <h2>Every drape, <em>a feeling.</em></h2>
      </div>
      <div className="lx-mgrid">
        {[0, 1, 2].map((c) => (
          <div key={c} className="lx-mcol">
            {MOODS.filter((m) => m.col === c).map((m, i) => (
              <figure key={m.n} className="lx-tile" style={{ aspectRatio: m.ratio, transitionDelay: `${(c * 2 + i) * 0.08}s` }}>
                <img src={G(m.n)} alt={`${m.word} mood`} loading="lazy" />
                <figcaption>{m.word}</figcaption>
              </figure>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ BRIDAL FEATURE PHOTO (slow zoom on scroll) */
export function LuxStoryPhoto() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || reduced()) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height)));
      el.style.setProperty("--zp", p.toFixed(3));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update(); addEventListener("scroll", on, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on); };
  }, []);
  return <div className="lx-story-photo" ref={ref}><img src={G(3)} alt="A woman reading in a red silk saree with gold zari" loading="lazy" /></div>;
}
