import { NextResponse } from 'next/server';
import { service, staff, Fault, failure } from '@/lib/server';
import { uuid } from '@/lib/schemas';
import { generateInvoicePdf, generateThermalPosReceiptPdf } from '@/lib/invoice';
import { verifyPosInvoiceToken } from '@/lib/pos-invoice-token';
import { resolvePosBusiness } from '@/lib/pos-business';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const saleId = uuid.parse(url.searchParams.get('id'));
    const token = url.searchParams.get('token') || '';
    const download = url.searchParams.get('download') === '1';

    if (!verifyPosInvoiceToken(saleId, token)) {
      await staff('pos');
    }

    const db = service();
    const [{ data: sale, error }, { data: posSettings }] = await Promise.all([
      db.from('pos_sales').select('*').eq('id', saleId).maybeSingle(),
      db.from('pos_settings').select('*').eq('id', true).maybeSingle(),
    ]);

    if (error || !sale) throw new Fault(404, 'BILL_NOT_FOUND');

    const items = Array.isArray(sale.items)
      ? sale.items.map((it: Record<string, unknown>) => ({
          name: String(it.name || 'Saree'),
          quantity: Number(it.quantity || 1),
          unit_price_paise: Number(it.unit_paise ?? it.unit_price_paise ?? 0),
          line_total_paise: Number(it.line_paise ?? it.line_total_paise ?? Number(it.unit_paise ?? it.unit_price_paise ?? 0) * Number(it.quantity || 1)),
          gst_enabled: Boolean(it.gst_enabled),
          gst_bps: Number(it.gst_bps || 0),
          gst_paise: Number(it.gst_paise || 0),
        }))
      : [];

    const format = (url.searchParams.get('format') || '').toLowerCase();
    const invoiceNo = String(sale.invoice_no || sale.id);
    const shortNo = invoiceNo.replace(/^MS-/i, '');
    const resolvedBiz = resolvePosBusiness({
      ...(posSettings || {}),
      ...((sale.business as Record<string, unknown>) || {}),
    });

    const pdfBuffer =
      format === 'a4'
        ? await generateInvoicePdf(
            {
              id: String(sale.id),
              number: shortNo,
              created_at: String(sale.created_at || new Date().toISOString()),
              channel: 'POS Counter',
              payment_status: sale.status === 'returned' ? 'RETURNED' : 'PAID',
              subtotal_paise: Number(sale.subtotal_paise || 0),
              discount_paise: Number(sale.discount_paise || 0),
              shipping_paise: 0,
              tax_paise: Number(sale.tax_paise || 0),
              total_paise: Number(sale.total_paise || 0),
              customer_phone: String(sale.customer_phone || ''),
              address: {
                name: String(sale.customer_name || 'Walk-in Customer'),
                phone: String(sale.customer_phone || ''),
              },
              order_items: items,
            },
            {
              brand_name: resolvedBiz.businessName,
              support_phone: resolvedBiz.phone,
              whatsapp_phone: resolvedBiz.phone,
              gstin: resolvedBiz.gstin,
              store_address: resolvedBiz.addressLines.join(' '),
              invoice_prefix: 'MS',
              tax_bps: resolvedBiz.taxBps,
            },
          )
        : await generateThermalPosReceiptPdf(
            {
              id: String(sale.id),
              invoice_no: invoiceNo,
              created_at: String(sale.created_at || new Date().toISOString()),
              status: String(sale.status || 'completed'),
              customer_name: String(sale.customer_name || ''),
              customer_phone: String(sale.customer_phone || ''),
              subtotal_paise: Number(sale.subtotal_paise || 0),
              discount_paise: Number(sale.discount_paise || 0),
              tax_paise: Number(sale.tax_paise || 0),
              total_paise: Number(sale.total_paise || 0),
              cash_received_paise: Number(sale.cash_received_paise || 0),
              change_paise: Number(sale.change_paise || 0),
              tenders: Array.isArray(sale.tenders) ? sale.tenders : [],
              items: Array.isArray(sale.items) ? sale.items : [],
              business: (sale.business as Record<string, unknown>) || null,
            },
            posSettings,
            format === '58' || format === '58mm' ? 58 : format === '80' || format === '80mm' ? 80 : undefined,
          );

    const safeFile = invoiceNo.replace(/[^A-Za-z0-9_-]/g, '-');
    const filename = `Magarantham-Silks-${safeFile}.pdf`;

    return new NextResponse(pdfBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
        'Content-Length': String(pdfBuffer.length),
        'Cache-Control': 'private, no-transform, max-age=3600',
      },
    });
  } catch (e) {
    return failure(e);
  }
}
