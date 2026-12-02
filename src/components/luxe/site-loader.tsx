"use client";
import { useEffect, useRef, useState } from "react";
import "./luxe.css";

/**
 * Brand loader: the Magarantham Silks logo drawn on a canvas (arc of light, lamp, letter, unfurling saree,
 * Tamil and English wordmark). Ported from the supplied animation and sped up so the whole thing takes
 * about 2.4 seconds. Shown once per visit; honours reduced-motion.
 */
const SPEED = 3.3;            // animation seconds per real second
const END = 7.8;              // animation time when the shine finishes
const SHINE_AT = 5.5;
const L = 1254;
const LAYERS: Record<string, [number, number]> = { arc: [236, 59], lamp: [262, 149], letter: [397, 193], saree: [370, 214], tamil: [171, 811], silks: [243, 996] };
const CENTER = { x: 627, y: 560 }, FIT = { w: 950, h: 1060 };
const ARC = { x: 591.6, y: 414.7, r: 352.7 };
const SAREE_FROM = { x: 780, y: 235 };
const TAMIL = [[171, 365], [365, 514], [514, 640], [640, 784], [784, 936], [936, 1106]];
const SILKS = [[455, 537], [537, 580], [580, 667], [667, 740], [740, 820]];
const SHINE_MIX: [string, number][] = [["arc", 1], ["lamp", 1], ["silks", 1], ["saree", 0.6], ["letter", 0.22], ["tamil", 0.22]];
const SPARKLES: [number, number, number][] = [[330, 282, 0.9], [1022, 262, 1.2], [420, 1044, 1.4], [840, 1044, 1.5], [600, 68, 1.7]];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const easeOut = (p: number) => 1 - (1 - p) ** 4;
const easeIO = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const easeBack = (p: number) => { const q = p - 1; return 1 + q * q * (2.3 * q + 1.3); };
const mk = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });

function start(cv: HTMLCanvasElement, still: boolean, onDone: () => void, freezeAt: number | null = null) {
  const ctx = cv.getContext("2d")!;
  const IMG: Record<string, HTMLImageElement> = {};
  let W = 0, H = 0, S = 1, BG: HTMLCanvasElement, raf = 0, dead = false;
  let SOFT: Record<string, HTMLCanvasElement> = {}, ARC_BUF: HTMLCanvasElement, SAREE_BUF: HTMLCanvasElement, SHINE_BUF: HTMLCanvasElement;

  const GLOW = mk(128, 128);
  { const c = GLOW.getContext("2d")!, g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,252,240,1)"); g.addColorStop(0.12, "rgba(255,226,160,.9)"); g.addColorStop(0.4, "rgba(232,168,72,.28)"); g.addColorStop(1, "rgba(220,150,60,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128); }

  const blurred = (im: CanvasImageSource & { width: number; height: number }, f: number) => {
    const s = mk(Math.ceil(im.width / f), Math.ceil(im.height / f));
    s.getContext("2d")!.drawImage(im, 0, 0, s.width, s.height);
    return s;
  };

  function resize() {
    let dpr = Math.min(2, devicePixelRatio || 1);
    if (innerWidth * innerHeight * dpr * dpr > 3e6) dpr = Math.sqrt(3e6 / (innerWidth * innerHeight));
    W = cv.width = Math.round(innerWidth * dpr); H = cv.height = Math.round(innerHeight * dpr);
    S = Math.min(W / FIT.w, H / FIT.h) * 0.86;
    BG = mk(W, H);
    const c = BG.getContext("2d")!, R = Math.hypot(W, H);
    const g = c.createRadialGradient(W / 2, H * 0.47, 0, W / 2, H / 2, R * 0.62);
    g.addColorStop(0, "#fff4e6"); g.addColorStop(0.45, "#fbe6d0"); g.addColorStop(1, "#ecc8aa");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  const glow = (x: number, y: number, r: number, a: number) => { if (a <= 0) return; ctx.globalAlpha = Math.min(1, a); ctx.drawImage(GLOW, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; };
  const halo = (t: number) => { const a = easeOut(prog(t, 4.8, 6.4)); if (a <= 0) return; ctx.globalAlpha = 0.5 * a; ctx.drawImage(SOFT.halo, 0, -170, 1280, 1280); ctx.globalAlpha = 1; };
  function arc(t: number) {
    const p = easeIO(prog(t, 0.5, 2.1)); if (p <= 0) return;
    const [x0, y0] = LAYERS.arc;
    if (p >= 1) return void ctx.drawImage(IMG.arc, x0, y0);
    const c = ARC_BUF.getContext("2d")!, head = -8 + p * 162;
    c.globalCompositeOperation = "copy"; c.drawImage(IMG.arc, 0, 0);
    const g = c.createConicGradient((-78 * Math.PI) / 180, ARC.x - x0, ARC.y - y0), u = clamp((350 - head) / 360);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(u, "rgba(0,0,0,0)"); g.addColorStop(Math.min(1, u + 0.016), "#000"); g.addColorStop(1, "#000");
    c.globalCompositeOperation = "destination-in"; c.fillStyle = g; c.fillRect(0, 0, ARC_BUF.width, ARC_BUF.height);
    ctx.drawImage(ARC_BUF, x0, y0);
  }
  function comet(t: number) {
    if (t < 0.5 || t > 2.45) return;
    const head = -8 + easeIO(prog(t, 0.5, 2.1)) * 162, f = Math.min(1, (2.45 - t) / 0.35, (t - 0.5) / 0.15);
    ctx.globalCompositeOperation = "screen";
    for (let i = 9; i >= 0; i--) { const a = ((-88 - head + i * 2.4) * Math.PI) / 180; glow(ARC.x + ARC.r * Math.cos(a), ARC.y + ARC.r * Math.sin(a), i ? 26 - i * 1.6 : 46, f * (i ? 0.5 * (1 - i / 10) : 1)); }
    ctx.globalCompositeOperation = "source-over";
  }
  function lamp(t: number) {
    const p = prog(t, 1.3, 2.4); if (p <= 0) return;
    const [x0, y0] = LAYERS.lamp;
    ctx.globalAlpha = clamp(p * 1.5); ctx.drawImage(IMG.lamp, x0, y0 + (1 - easeOut(p)) * 60); ctx.globalAlpha = 1;
    const f = prog(t, 2.2, 2.45) * (1 - prog(t, 2.45, 3.3));
    if (f > 0) { ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = f; ctx.drawImage(GLOW, 330 - 420, 282 - 12, 840, 24); glow(330, 282, 60, f); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; }
  }
  function focusIn(sharp: HTMLImageElement, soft: HTMLCanvasElement, sx: number, sw: number, x: number, y: number, e: number, a: number) {
    const h = sharp.height, k = soft.width / sharp.width;
    ctx.globalAlpha = a * (1 - e * e); ctx.drawImage(soft, sx * k, 0, sw * k, soft.height, x, y, sw, h);
    ctx.globalAlpha = a * e; ctx.drawImage(sharp, sx, 0, sw, h, x, y, sw, h); ctx.globalAlpha = 1;
  }
  function letter(t: number) {
    const p = prog(t, 1.7, 2.9); if (p <= 0) return;
    const [x0, y0] = LAYERS.letter, e = easeOut(p), s = 1.16 - 0.16 * e;
    ctx.save(); ctx.translate(585, 415); ctx.scale(s, s); ctx.translate(-585, -415);
    if (p < 1) focusIn(IMG.letter, SOFT.letter, 0, IMG.letter.width, x0, y0, e, clamp(p * 2)); else ctx.drawImage(IMG.letter, x0, y0);
    ctx.restore();
  }
  function saree(t: number) {
    const p = prog(t, 2.5, 4.2); if (p <= 0) return;
    const [x0, y0] = LAYERS.saree, im = IMG.saree;
    if (p >= 1 && t > 5) return void ctx.drawImage(im, x0, y0);
    const c = SAREE_BUF.getContext("2d")!, w = im.width, h = im.height;
    const e = easeIO(p), R = -60 + e * 900, amp = 10 * (1 - easeOut(prog(t, 2.5, 5)));
    c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { const dx = amp * Math.sin((y + y0) / 55 - t * 6.5) * clamp((y + y0 - 200) / 200 + 0.3); c.drawImage(im, 0, y, w, 4, dx, y, w, 4); }
    if (p < 1) {
      const ox = SAREE_FROM.x - x0, oy = SAREE_FROM.y - y0;
      const g = c.createRadialGradient(ox, oy, 0, ox, oy, 1000), a = clamp((R - 110) / 1000), z = clamp(R / 1000), on = R > 0 ? "#000" : "rgba(0,0,0,0)";
      g.addColorStop(0, on); g.addColorStop(a, on); g.addColorStop(Math.max(z, a + 1e-4), "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0)");
      c.globalCompositeOperation = "destination-in"; c.fillStyle = g; c.fillRect(0, 0, w, h);
      if (R > 0) {
        const l = c.createRadialGradient(ox, oy, Math.max(0, R - 130), ox, oy, R);
        l.addColorStop(0, "rgba(255,225,160,0)"); l.addColorStop(0.75, `rgba(255,225,160,${0.5 * (1 - e)})`); l.addColorStop(1, "rgba(255,225,160,0)");
        c.globalCompositeOperation = "source-atop"; c.fillStyle = l; c.fillRect(0, 0, w, h);
      }
    }
    ctx.drawImage(SAREE_BUF, x0, y0);
  }
  function tamil(t: number) {
    if (t < 3.5) return;
    const [x0, y0] = LAYERS.tamil, im = IMG.tamil;
    if (t > 5.2) return void ctx.drawImage(im, x0, y0);
    TAMIL.forEach(([a, b], i) => { const p = prog(t, 3.5 + i * 0.11, 4.4 + i * 0.11); if (p <= 0) return; focusIn(im, SOFT.tamil, a - x0, b - a, a, y0 + (1 - easeBack(easeOut(p))) * 46, easeOut(p), clamp(p * 1.8)); });
  }
  function silks(t: number) {
    if (t < 4.5) return;
    const [x0, y0] = LAYERS.silks, im = IMG.silks, h = im.height;
    if (t > 6.2) return void ctx.drawImage(im, x0, y0);
    const e = easeOut(prog(t, 4.6, 5.6)), le = 425 - e * 190, re = 825 + e * 195;
    ctx.drawImage(im, le - x0, 0, 440 - le, h, le, y0, 440 - le, h);
    ctx.drawImage(im, 815 - x0, 0, re - 815, h, 815, y0, re - 815, h);
    const tip = (1 - prog(t, 5.3, 5.8)) * prog(t, 4.6, 4.75);
    ctx.globalCompositeOperation = "screen"; glow(le, 1044, 26, tip); glow(re, 1044, 26, tip); ctx.globalCompositeOperation = "source-over";
    SILKS.forEach(([a, b], i) => { const p = prog(t, 4.6 + i * 0.09, 5.5 + i * 0.09); if (p <= 0) return; ctx.globalAlpha = clamp(p * 1.4); ctx.drawImage(im, a - x0, 0, b - a, h, a + (((a + b) / 2 - 637) * 0.6 * (1 - easeOut(p))), y0, b - a, h); });
    ctx.globalAlpha = 1;
  }
  function shine(p: number) {
    if (p <= 0 || p >= 1) return;
    const c = SHINE_BUF.getContext("2d")!, k = SHINE_BUF.width / L;
    c.setTransform(k, 0, 0, k, 0, 0); c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, L, L);
    for (const [n, a] of SHINE_MIX) { c.globalAlpha = a; c.drawImage(IMG[n], ...LAYERS[n]); }
    c.globalAlpha = 1;
    const pos = -400 + easeIO(p) * 2900, d = 240 / 1.49;
    const g = c.createLinearGradient(pos / 1.49 - d, 0.7 * (pos / 1.49 - d), pos / 1.49 + d, 0.7 * (pos / 1.49 + d));
    ([[0, 0], [0.3, 0.12], [0.5, 0.95], [0.7, 0.12], [1, 0]] as [number, number][]).forEach(([s, a]) => g.addColorStop(s, `rgba(255,236,180,${a})`));
    c.globalCompositeOperation = "source-in"; c.fillStyle = g; c.fillRect(0, 0, L, L);
    ctx.globalCompositeOperation = "screen"; ctx.drawImage(SHINE_BUF, 0, 0, L, L); ctx.globalCompositeOperation = "source-over";
  }
  function twinkle(x: number, y: number, s: number, a: number) {
    if (a <= 0) return;
    ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = a;
    ctx.drawImage(GLOW, x - s, y - s * 0.06, s * 2, s * 0.12); ctx.drawImage(GLOW, x - s * 0.06, y - s, s * 0.12, s * 2);
    ctx.globalAlpha = 1; glow(x, y, s * 0.45, a); ctx.globalCompositeOperation = "source-over";
  }
  function veil(t: number) {
    const fade = 1 - easeIO(prog(t, 1.9, 3.0)); if (fade <= 0) return;
    const open = easeIO(prog(t, 0.7, 2.6)), R = Math.hypot(W, H) * 0.62, r0 = open * R * 0.9;
    const g = ctx.createRadialGradient(W / 2, H / 2, r0, W / 2, H / 2, r0 + R * 0.85);
    g.addColorStop(0, `rgba(40,6,14,${0.97 * fade * (1 - open) ** 2})`); g.addColorStop(1, `rgba(40,6,14,${0.97 * fade})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function render(t: number) {
    if (!W || !H) return;   // zero-size window (hidden tab): nothing to draw yet
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(BG, 0, 0);
    const z = S * (1.07 - 0.07 * easeOut(prog(t, 0, 6.4)));
    const toLogo = () => ctx.setTransform(z, 0, 0, z, W / 2 - CENTER.x * z, H / 2 - CENTER.y * z);
    toLogo(); halo(t); arc(t); lamp(t); letter(t); saree(t); tamil(t); silks(t);
    const pt = t - SHINE_AT;
    if (pt >= 0 && pt < 2.3) { shine(prog(pt, 0, 1.4)); for (const [x, y, d] of SPARKLES) twinkle(x, y, 46, Math.sin(Math.PI * prog(pt, d - 0.3, d + 0.3))); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); veil(t); toLogo(); comet(t);
  }

  const names = Object.keys(LAYERS);
  const t0 = performance.now();
  Promise.all(names.map((k) => new Promise<void>((ok) => { const im = new Image(); im.onload = im.onerror = () => ok(); im.src = `/assets/loader/${k}.webp`; IMG[k] = im; }))).then(() => {
    if (dead) return;
    SOFT = { letter: blurred(blurred(IMG.letter, 3), 3), tamil: blurred(blurred(IMG.tamil, 2), 3), halo: mk(64, 64) };
    { const c = SOFT.halo.getContext("2d")!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "#fffcf4"); g.addColorStop(0.5, "rgba(255,246,230,.45)"); g.addColorStop(1, "rgba(255,240,220,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    ARC_BUF = mk(IMG.arc.width, IMG.arc.height); SAREE_BUF = mk(IMG.saree.width, IMG.saree.height); SHINE_BUF = mk(627, 627);
    resize();
    const onResize = () => { resize(); render(still ? END : Math.min(END, ((performance.now() - tStart) / 1000) * SPEED)); };
    addEventListener("resize", onResize);
    const tStart = performance.now();
    if (freezeAt != null) { render(freezeAt); return; }   // QA: /?loader=3 freezes the loader at animation second 3
    if (still) { render(END); setTimeout(onDone, 1400); return; }
    const loop = () => {
      if (dead) return;
      const t = ((performance.now() - tStart) / 1000) * SPEED;
      render(Math.min(t, END));
      if (t < END) raf = requestAnimationFrame(loop); else onDone();
    };
    raf = requestAnimationFrame(loop);
    void t0;
  });
  return () => { dead = true; cancelAnimationFrame(raf); };
}

export function SiteLoader() {
  const [phase, setPhase] = useState<"show" | "hide" | "gone">("show");
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // Plays on every full page load (moving between pages inside the site does not reload it).
    const q = new URLSearchParams(location.search).get("loader");
    const freeze = q !== null && q !== "" && !Number.isNaN(Number(q)) ? Number(q) : null;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.documentElement.classList.add("ms-loading");
    const stop = start(ref.current!, still, () => setPhase("hide"), freeze);
    const safety = freeze == null ? setTimeout(() => setPhase("hide"), 9000) : 0;   // never trap the visitor
    return () => { stop(); if (safety) clearTimeout(safety); document.documentElement.classList.remove("ms-loading"); };
  }, []);
  useEffect(() => {
    if (phase === "hide") {
      document.documentElement.classList.remove("ms-loading");
      const t = setTimeout(() => setPhase("gone"), 520);
      return () => clearTimeout(t);
    }
  }, [phase]);
  if (phase === "gone") return null;
  return (
    <div className={`site-loader ${phase === "hide" ? "out" : ""}`} role="status" aria-live="polite" aria-label="Loading Magarantham Silks">
      {["arc", "lamp", "letter", "saree", "silks", "tamil"].map((k) => <link key={k} rel="preload" as="image" href={`/assets/loader/${k}.webp`} />)}
      <canvas ref={ref} />
    </div>
  );
}
