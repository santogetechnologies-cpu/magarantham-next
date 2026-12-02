/**
 * Customisable WhatsApp messages (table public.message_templates, migration 023).
 * Staff press "Open WhatsApp"; wa.me opens with the text filled in and they tap Send.
 */
export const MESSAGE_TEMPLATE_KEYS = ["pos_bill_whatsapp", "order_whatsapp", "order_confirmed_whatsapp", "payment_received_whatsapp", "order_dispatched_whatsapp", "order_delivered_whatsapp", "review_request_whatsapp", "offer_whatsapp"] as const;
export type MessageTemplateKey = (typeof MESSAGE_TEMPLATE_KEYS)[number];

export const MESSAGE_TEMPLATE_LABELS: Record<MessageTemplateKey, { title: string; hint: string }> = {
  pos_bill_whatsapp: { title: "POS bill (after billing at the counter)", hint: "Opens after every counter bill that has a customer mobile number." },
  order_whatsapp: { title: "Online order", hint: "Used from the order page to message the customer about their order." },
  order_dispatched_whatsapp: { title: "Order dispatched", hint: "Used after an order is marked Dispatched, with the courier tracking link." },
  order_confirmed_whatsapp: { title: "Order confirmed", hint: "Sent when an order is confirmed and goes to packing." },
  payment_received_whatsapp: { title: "Payment received", hint: "Sent when a customer's payment is verified." },
  order_delivered_whatsapp: { title: "Order delivered", hint: "Sent when an order is marked Delivered." },
  review_request_whatsapp: { title: "Ask for a review", hint: "A thank-you note asking for a review after delivery." },
  offer_whatsapp: { title: "Offer / festival message", hint: "A starting point for offers you send to customers." },
};

export const DEFAULT_TEMPLATES = {
  pos_bill_whatsapp:
    "Vanakkam {customer_name},\n\nThank you for shopping with {store_name}! Your bill *{invoice_no}* dated {date} comes to *{total}*.\n\n{items}\n\nWe hope you love wearing it. Please visit us again!\n{store_phone}",
  order_whatsapp:
    "Vanakkam {customer_name},\n\nThank you for your order *#{order_no}* with {store_name}. Order total: *{total}*.\n\n{items}\n\nWe will keep you updated at every step.",
  order_dispatched_whatsapp:
    "Vanakkam {customer_name},\n\nGood news! Your {store_name} order *#{order_no}* has been dispatched via {courier}.\nTracking ID: {tracking_id}\nTrack here: {tracking_link}\n\nThank you for shopping with us!",
} as Record<MessageTemplateKey, string>;

DEFAULT_TEMPLATES.order_confirmed_whatsapp = "Vanakkam {customer_name},\n\nYour order *#{order_no}* with {store_name} is confirmed. Total: *{total}*.\n\n{items}\n\nWe are packing it with care!";
DEFAULT_TEMPLATES.payment_received_whatsapp = "Vanakkam {customer_name},\n\nWe have received your payment of *{total}* for order *#{order_no}*. Thank you!\n{store_phone}";
DEFAULT_TEMPLATES.order_delivered_whatsapp = "Vanakkam {customer_name},\n\nYour {store_name} order *#{order_no}* has been delivered. We hope you love it!";
DEFAULT_TEMPLATES.review_request_whatsapp = "Vanakkam {customer_name},\n\nThank you for shopping with {store_name}. If you liked your saree, a short review means the world to us!\n{store_phone}";
DEFAULT_TEMPLATES.offer_whatsapp = "Vanakkam {customer_name},\n\nSpecial offer at {store_name}! Visit us or message us to know more.\n{store_phone}";

export const TEMPLATE_PLACEHOLDERS = [
  "customer_name", "store_name", "invoice_no", "order_no", "total", "items", "date",
  "courier", "tracking_id", "tracking_link", "store_phone",
] as const;

/** Fill {placeholders}; unknown ones are left as typed. Blank lines left by empty values are tidied. */
export function renderTemplate(body: string, values: Partial<Record<(typeof TEMPLATE_PLACEHOLDERS)[number], string>>) {
  return body
    .replace(/\{([a-z_]+)\}/g, (m, k: string) => (k in values ? String(values[k as keyof typeof values] ?? "") : m))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Indian mobile → digits for wa.me (10 digits get the 91 country code). Null when unusable. */
export function whatsappNumber(phone: string): string | null {
  const digits = String(phone || "").replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function whatsappLink(phone: string, text: string): string | null {
  const n = whatsappNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}
