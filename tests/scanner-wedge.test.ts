import { test } from "node:test";
import assert from "node:assert/strict";
import { createWedge, scannedChar } from "../src/lib/scanner-wedge";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function type(w: ReturnType<typeof createWedge>, text: string, gap: number, start = 1000, self = false) {
  [...text].forEach((c, i) => w.key(c, "", start + i * gap, self));
  return start + text.length * gap;
}

test("scanner ending with Enter or Tab", () => {
  const got: string[] = [];
  const w = createWedge((c) => got.push(c));
  let t = type(w, "MS-SSMG-02", 10);
  assert.equal(w.key("Enter", "Enter", t), true);
  t = type(w, "890123", 10, 5000, true);
  assert.equal(w.key("Tab", "Tab", t, true), true);
  assert.deepEqual(got, ["MS-SSMG-02", "890123"]);
});

test("scanner with no suffix finishes on silence; slow typing does not", async () => {
  const got: string[] = [];
  const w = createWedge((c) => got.push(c));
  type(w, "ABC12345", 8);
  await wait(220);
  type(w, "silk", 100, 9000);
  await wait(220);
  assert.deepEqual(got, ["ABC12345"]);
});

test("Enter in the scan box is left to the form", () => {
  const got: string[] = [];
  const w = createWedge((c) => got.push(c));
  const t = type(w, "MS-01", 10, 1000, true);
  assert.equal(w.key("Enter", "Enter", t, true), false);
  assert.deepEqual(got, []);
});

test("non-English keyboard layout still reads the code", () => {
  assert.equal(scannedChar("ஹ", "KeyH"), "H");
  assert.equal(scannedChar("௫", "Digit5"), "5");
  assert.equal(scannedChar("-", "Minus"), "-");
  assert.equal(scannedChar("Shift", "ShiftLeft"), "");
});
