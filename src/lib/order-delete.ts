/** Ask for confirmation, explaining what happens to the stock, then delete an online order. */
export function confirmOrderDelete(o: { number?: number | string; status?: string; payment_status?: string }): boolean {
  const gone = ["shipped", "delivered", "return_requested"].includes(String(o.status));
  const lines = [
    `Delete online order MS-${o.number} permanently? This cannot be undone.`,
    gone ? "It was already dispatched, so its sarees will NOT be added back to stock." : "Any sarees held for it go back into stock.",
  ];
  if (o.payment_status === "paid") lines.push("This order is marked PAID. Deleting it does not refund the customer.");
  return window.confirm(lines.join("\n\n"));
}
