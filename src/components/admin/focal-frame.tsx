"use client";
import { useRef } from "react";
import { focalStyle, parseFocal, withFocal } from "@/lib/focal";

/**
 * Drag the photo to choose what shows inside the landing-page frame, and zoom in or out.
 * Two previews show the arch frame used on the home page and a wide card.
 */
export function FocalFrame({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const f = parseFocal(value);
  const drag = useRef<{ x: number; y: number; fx: number; fy: number; w: number; h: number } | null>(null);

  const set = (x: number, y: number, zoom = f.zoom) => onChange(withFocal(f.src, Math.min(100, Math.max(0, x)), Math.min(100, Math.max(0, y)), zoom));

  const start = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    drag.current = { x: e.clientX, y: e.clientY, fx: f.x, fy: f.y, w: b.width, h: b.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // Dragging right shows more of the left side, like moving a photo in a frame.
    set(d.fx - ((e.clientX - d.x) / d.w) * 100 / f.zoom, d.fy - ((e.clientY - d.y) / d.h) * 100 / f.zoom);
  };
  const end = () => { drag.current = null; };
  const nudge = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === "ArrowLeft") set(f.x - step, f.y);
    else if (e.key === "ArrowRight") set(f.x + step, f.y);
    else if (e.key === "ArrowUp") set(f.x, f.y - step);
    else if (e.key === "ArrowDown") set(f.x, f.y + step);
    else return;
    e.preventDefault();
  };

  if (!f.src) return null;
  const img = <img src={f.src} alt="" draggable={false} style={{ ...focalStyle(f), transform: `scale(${f.zoom})` }} />;
  return (
    <div className="ff">
      <span className="ap-label">Position in the landing page frame</span>
      <small className="ff-hint">Drag the photo to move it. Use the slider to zoom. Arrow keys nudge it.</small>
      <div className="ff-row">
        <div
          className="ff-frame ff-arch"
          role="slider"
          tabIndex={0}
          aria-label="Move the photo inside the frame"
          aria-valuetext={`${Math.round(f.x)}% across, ${Math.round(f.y)}% down`}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={nudge}
        >
          {img}
          <i className="ff-cross" style={{ left: `${f.x}%`, top: `${f.y}%` }} />
        </div>
        <div className="ff-frame ff-wide" aria-hidden="true">{img}</div>
      </div>
      <div className="ff-tools">
        <label>
          Zoom
          <input type="range" min={1} max={3} step={0.05} value={f.zoom} onChange={(e) => set(f.x, f.y, Number(e.target.value))} />
          <b>{f.zoom.toFixed(1)}×</b>
        </label>
        <button type="button" className="text-link" onClick={() => onChange(withFocal(f.src, 50, 50, 1))}>Reset</button>
      </div>
    </div>
  );
}
