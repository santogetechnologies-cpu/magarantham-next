"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import "./cinema-layer.css";

/**
 * Site-wide cinematic layer for the shop (never the admin):
 * film grain, gliding scroll, a soft cursor halo, a curtain between pages, tilting saree photos,
 * magnetic buttons and a footer that rises in. Everything switches off for reduced motion,
 * and the desktop-only parts switch off on touch screens.
 */
export function CinemaLayer() {
  const pathname = usePathname() || "/";
  const off = pathname.startsWith("/admin");
  const [curtain, setCurtain] = useState(0);
  const first = useRef(true);
  const ring = useRef<HTMLDivElement>(null);

  // Curtain lifts off each new page (not the first visit: the logo loader plays then).
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (off || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setCurtain((n) => n + 1);
  }, [pathname, off]);

  useEffect(() => {
    if (off) return;
    const root = document.documentElement;
    root.classList.add("ms-cinema");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const cleanups: (() => void)[] = [() => root.classList.remove("ms-cinema")];

    // Footer rises in when it comes into view.
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("cn-up")), { threshold: 0.15 });
    document.querySelectorAll(".footer").forEach((f) => io.observe(f));
    cleanups.push(() => io.disconnect());

    if (reduced || !fine) return () => cleanups.forEach((c) => c());

    // ---- Gliding scroll: the wheel eases the page instead of jumping. Native scrolling is kept for
    // keyboards, scrollbars, pinch-zoom, open menus and dialogs, and anything that scrolls inside itself.
    let target = scrollY, current = scrollY, raf = 0, gliding = false, last = 0;
    const max = () => document.documentElement.scrollHeight - innerHeight;
    const scrollsInside = (el: Element | null): boolean => {
      if (!(el instanceof Element)) return false;
      for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return true;
      }
      return false;
    };
    const step = (now: number) => {
      // Time-based easing: the glide takes the same time on slow and fast screens.
      const dt = last ? Math.min(100, now - last) : 16;
      last = now;
      current += (target - current) * (1 - Math.exp(-dt / 110));
      if (Math.abs(target - current) < 0.5) current = target;
      window.scrollTo({ top: current, behavior: "instant" as ScrollBehavior });
      if (current !== target) raf = requestAnimationFrame(step);
      else { gliding = false; last = 0; }
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (root.classList.contains("ms-loading") || document.querySelector("dialog[open], [aria-modal='true']")) return;
      if (getComputedStyle(document.body).overflow === "hidden" || scrollsInside(e.target as Element)) return;
      e.preventDefault();
      if (!gliding) { target = current = scrollY; }
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
      target = Math.max(0, Math.min(max(), target + e.deltaY * unit));
      if (!gliding) { gliding = true; raf = requestAnimationFrame(step); }
    };
    const onScroll = () => { if (!gliding) target = current = scrollY; };
    addEventListener("wheel", onWheel, { passive: false });
    addEventListener("scroll", onScroll, { passive: true });
    cleanups.push(() => { cancelAnimationFrame(raf); removeEventListener("wheel", onWheel); removeEventListener("scroll", onScroll); });

    // ---- Cursor halo that grows over links and says "View" over saree photos.
    const r = ring.current;
    let mx = -100, my = -100, rx = -100, ry = -100, loop = 0;
    const follow = () => {
      rx += (mx - rx) * 0.2; ry += (my - ry) * 0.2;
      if (r) r.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      loop = requestAnimationFrame(follow);
    };
    const onMove = (e: PointerEvent) => {
      mx = e.clientX; my = e.clientY;
      const t = e.target as Element;
      if (!(t instanceof Element)) return;
      const view = t.closest?.(".product-photo, .collection-card, .sc-card, .lx-frame, .lx-arch");
      const link = t.closest?.("a, button, [role='button'], summary, label");
      if (r) {
        r.classList.toggle("view", Boolean(view));
        r.classList.toggle("link", !view && Boolean(link));
        r.classList.add("on");
      }
      // Saree photos tilt towards the pointer.
      const card = t.closest?.(".product-photo") as HTMLElement | null;
      if (card) {
        const b = card.getBoundingClientRect();
        card.style.setProperty("--tx", ((e.clientX - b.left) / b.width - 0.5).toFixed(3));
        card.style.setProperty("--ty", ((e.clientY - b.top) / b.height - 0.5).toFixed(3));
      }
      // Main buttons lean towards the pointer.
      const mag = t.closest?.(".lx-btn, .sc-btn, .sc-link, .sc-pill, .button") as HTMLElement | null;
      if (mag && !mag.closest("form, dialog, .mega")) {
        const b = mag.getBoundingClientRect();
        mag.style.translate = `${((e.clientX - b.left) / b.width - 0.5) * 8}px ${((e.clientY - b.top) / b.height - 0.5) * 6}px`;
      }
    };
    const onOut = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!(t instanceof Element)) return;
      const card = t.closest?.(".product-photo") as HTMLElement | null;
      if (card && !card.contains(e.relatedTarget as Node)) { card.style.removeProperty("--tx"); card.style.removeProperty("--ty"); }
      const mag = t.closest?.(".lx-btn, .sc-btn, .sc-link, .sc-pill, .button") as HTMLElement | null;
      if (mag && !mag.contains(e.relatedTarget as Node)) mag.style.translate = "";
    };
    const onLeave = () => r?.classList.remove("on");
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerout", onOut, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    loop = requestAnimationFrame(follow);
    cleanups.push(() => { cancelAnimationFrame(loop); removeEventListener("pointermove", onMove); removeEventListener("pointerout", onOut); document.removeEventListener("pointerleave", onLeave); });

    return () => cleanups.forEach((c) => c());
  }, [off]);

  if (off) return null;
  return (
    <>
      <div className="cn-grain" aria-hidden="true" />
      <div className="cn-ring" ref={ring} aria-hidden="true"><span>View</span></div>
      {curtain > 0 && (
        <div key={curtain} className="cn-curtain" aria-hidden="true">
          <span className="cn-curtain-mark">✦</span>
        </div>
      )}
    </>
  );
}
