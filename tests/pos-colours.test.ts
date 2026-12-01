// POS scan rules for colour stock (src/lib/pos-colours.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { colourOptions, scanDecision, UNDEF } from "../src/lib/pos-colours";

const c = (id: string, colour: string, quantity: number, reserved = 0, image_path = "/a.jpg") => ({ id, colour, quantity, reserved, image_path, colour_hex: "" });
const saree = (stock: number, colours: object[], reserved = 0) => {
  const coloured = (colours as { quantity: number }[]).reduce((s, x) => s + x.quantity, 0);
  return { id: "x", name: "Saree X", stock_on_hand: stock, reserved, colours, undefined_quantity: stock - coloured };
};
const labels = (p: object, line?: object) => colourOptions(p as any, line as any).map((o) => `${o.label}:${o.free}`);

test("not configured: scan adds straight away, no popup", () => {
  const p = saree(5, []);
  assert.deepEqual(scanDecision(p), { action: "add", key: UNDEF });
  assert.deepEqual(labels(p), ["Colour not set:5"]);
});

test("3 colours configured: scan pops up all 3 variants", () => {
  const p = saree(10, [c("g", "Green", 3), c("r", "Red", 5), c("v", "Violet", 2)]);
  assert.deepEqual(scanDecision(p), { action: "ask" });
  assert.deepEqual(labels(p), ["Green:3", "Red:5", "Violet:2"]);
});

test("one colour configured for some pieces, rest not set: popup shows both", () => {
  const p = saree(5, [c("r", "Red", 2)]);
  assert.deepEqual(scanDecision(p), { action: "ask" });
  assert.deepEqual(labels(p), ["Red:2", "Colour not set:3"]);
});

test("one colour configured for every piece: still asks, so the cashier sees the colour", () => {
  const p = saree(2, [c("r", "Red", 2)]);
  assert.deepEqual(scanDecision(p), { action: "ask" });
  assert.deepEqual(labels(p), ["Red:2"]);
});

test("sold-out and online-held colours stay in the popup as unavailable", () => {
  const p = saree(4, [c("g", "Green", 1, 1), c("r", "Red", 0), c("v", "Violet", 3)], 1);
  const opts = colourOptions(p as any);
  assert.deepEqual(opts.map((o) => [o.label, o.free, o.held]), [["Green", 0, 1], ["Red", 0, 0], ["Violet", 3, 0]]);
  assert.deepEqual(scanDecision(p), { action: "ask" });
});

test("pieces already on the bill are counted; nothing left -> no add", () => {
  const p = saree(3, [c("r", "Red", 2)]);
  assert.deepEqual(labels(p, { colours: { r: 2 } }), ["Red:0", "Colour not set:1"]);
  assert.deepEqual(scanDecision(p, { colours: { r: 2, [UNDEF]: 1 } }), { action: "none" });
});
