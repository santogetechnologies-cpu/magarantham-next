/**
 * POS colour choice for one barcode scan. One saree = one barcode; its pieces may be split by colour
 * (set in Online Store Setup), the rest are "colour not set".
 */
export const UNDEF = 'undef';
export type ColourOption = { key: string; label: string; hex: string; image: string; free: number; held: number };
type Row = Record<string, any>;
type Line = { colours?: Record<string, number> };


/** Colours (and undefined pieces) still free to bill for this saree, after what is already in the bill. */
export function colourOptions(p: Row | undefined, line?: Line): ColourOption[] {
  if (!p) return [];
  const colours: Row[] = Array.isArray(p.colours) ? p.colours : [];
  const inBill = (k: string) => Number(line?.colours?.[k] || 0);
  const colouredQty = colours.reduce((s, c) => s + Number(c.quantity || 0), 0);
  const colouredHeld = colours.reduce((s, c) => s + Number(c.reserved || 0), 0);
  const stock = Number(p.stock_on_hand ?? p.available ?? 0);
  const undefQty = p.undefined_quantity != null ? Number(p.undefined_quantity) : Math.max(0, stock - colouredQty);
  const undefHeld = Math.max(0, Number(p.reserved || 0) - colouredHeld);
  const out: ColourOption[] = colours.map((c) => ({
    key: String(c.id),
    label: String(c.colour),
    hex: String(c.colour_hex || ''),
    image: String(c.image_path || ''),
    free: Math.max(0, Number(c.quantity || 0) - Number(c.reserved || 0) - inBill(String(c.id))),
    held: Number(c.reserved || 0),
  }));
  if (undefQty > 0 || inBill(UNDEF) > 0 || !colours.length) {
    out.push({ key: UNDEF, label: 'Colour not set', hex: '', image: '', free: Math.max(0, undefQty - undefHeld - inBill(UNDEF)), held: undefHeld });
  }
  return out;
}

/**
 * What a scan does: "add" straight away (saree not set up, only "colour not set" pieces),
 * "ask" which colour (any colour is set: show every variant and the unset pieces), or "none" (nothing free).
 */
export function scanDecision(p: Row | undefined, line?: Line): { action: 'add'; key: string } | { action: 'ask' } | { action: 'none' } {
  const free = colourOptions(p, line).filter((o) => o.free > 0);
  if (!free.length) return { action: 'none' };
  const configured = Array.isArray(p?.colours) && p!.colours.length > 0;
  if (configured || free.length > 1) return { action: 'ask' };
  return { action: 'add', key: free[0].key };
}
