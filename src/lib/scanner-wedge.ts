/**
 * USB barcode scanners behave like a very fast keyboard. This turns their key presses into one code,
 * whether the scanner ends with Enter, with Tab, or with nothing at all, and whatever keyboard
 * language Windows is set to.
 */
const SYMBOLS: Record<string, string> = { Minus: "-", Slash: "/", Period: ".", NumpadSubtract: "-", NumpadDivide: "/", NumpadDecimal: "." };

/** The character a key stands for; falls back to the physical key when a non-English layout is active. */
export function scannedChar(key: string, code: string): string {
  if (key.length === 1 && key >= " " && key <= "~") return key;
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1];
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
  if (digit) return digit[1];
  return SYMBOLS[code] || "";
}

const GAP_MS = 120; // a longer pause starts a new code
const IDLE_MS = 160; // scanners with no suffix: the code is finished after this silence
const SCANNER_SPEED_MS = 45; // average gap between keys; people type much slower

export function createWedge(onScan: (code: string) => void) {
  let buffer = "";
  let first = 0;
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fast = () => buffer.length >= 4 && (last - first) / (buffer.length - 1) <= SCANNER_SPEED_MS;
  const reset = () => {
    clearTimeout(timer);
    buffer = "";
  };
  return {
    reset,
    /**
     * Feed one key press. `submitsItself` is true for the scan box, where Enter already submits the form.
     * Returns true when the key was used up and the browser should not act on it.
     */
    key(key: string, code: string, now: number, submitsItself = false): boolean {
      if (now - last > GAP_MS) reset();
      if (key === "Enter" || key === "Tab") {
        const done = buffer;
        const scanned = fast();
        reset();
        if (submitsItself && key === "Enter") return false;
        if (done.length >= 3 && (scanned || (key === "Enter" && !submitsItself))) {
          onScan(done);
          return true;
        }
        return false;
      }
      const ch = scannedChar(key, code);
      if (!ch) return false;
      if (!buffer) first = now;
      buffer += ch;
      last = now;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const done = buffer;
        const scanned = fast();
        reset();
        if (scanned) onScan(done);
      }, IDLE_MS);
      return false;
    },
  };
}
