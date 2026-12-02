import { createHmac, timingSafeEqual } from 'crypto';

function invoiceSecret() {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.CRON_SECRET ||
    'magarantham-pos-invoice-key'
  );
}

export function signPosInvoiceToken(saleId: string): string {
  return createHmac('sha256', invoiceSecret())
    .update(`pos-invoice:${saleId}`)
    .digest('hex')
    .slice(0, 32);
}

export function verifyPosInvoiceToken(saleId: string, token: string): boolean {
  if (!saleId || !token) return false;
  const expected = signPosInvoiceToken(saleId);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(token));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
