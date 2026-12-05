/**
 * How a category photo sits inside its frame: centre point (x, y in %) and zoom.
 * Stored after the address as "#pos=x,y,zoom", so the image file itself never changes.
 */
export type Focal = { src: string; x: number; y: number; zoom: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function parseFocal(path?: string | null): Focal {
  const raw = String(path || "");
  const [src, hash = ""] = raw.split("#");
  const m = /^pos=(-?[\d.]+),(-?[\d.]+),([\d.]+)$/.exec(hash);
  if (!m) return { src, x: 50, y: 50, zoom: 1 };
  return { src, x: clamp(Number(m[1]), 0, 100), y: clamp(Number(m[2]), 0, 100), zoom: clamp(Number(m[3]), 1, 3) };
}

export function withFocal(src: string, x: number, y: number, zoom: number): string {
  const clean = String(src || "").split("#")[0];
  if (!clean) return "";
  if (Math.round(x) === 50 && Math.round(y) === 50 && zoom <= 1.001) return clean;
  return `${clean}#pos=${Math.round(x)},${Math.round(y)},${zoom.toFixed(2)}`;
}

/** Inline style that places the photo the way it was framed. */
export function focalStyle(f: Focal): import("react").CSSProperties {
  return { objectPosition: `${f.x}% ${f.y}%`, transformOrigin: `${f.x}% ${f.y}%`, ["--z" as string]: f.zoom } as import("react").CSSProperties;
}
