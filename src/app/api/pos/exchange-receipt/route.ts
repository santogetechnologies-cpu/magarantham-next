import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NextResponse } from 'next/server';
import PDFDocument from 'pdfkit';
import { service, staff, Fault, failure } from '@/lib/server';
import { uuid } from '@/lib/schemas';
import { moneyWhole } from '@/lib/core';
import { resolvePosBusiness } from '@/lib/pos-business';

export const runtime = 'nodejs';

const TAMIL_REG_PATH = join(process.cwd(), 'public', 'fonts', 'NotoSansTamil-Regular.ttf');
const TAMIL_BOLD_PATH = join(process.cwd(), 'public', 'fonts', 'NotoSansTamil-Bold.ttf');
const HAS_TAMIL = /[\u0B80-\u0BFF]/;

type ItemRow = Record<string, unknown>;

export async function GET(req: Request) {
  try {
    await staff('pos');
    const url = new URL(req.url);
    const exId = uuid.parse(url.searchParams.get('id'));
    const format = (url.searchParams.get('format') || '').toLowerCase();

    const db = service();
    const [{ data: ex, error }, { data: posSettings }] = await Promise.all([
      db.from('pos_exchanges').select('*').eq('id', exId).maybeSingle(),
      db.from('pos_settings').select('*').eq('id', true).maybeSingle(),
    ]);
    if (error || !ex) throw new Fault(404, 'EXCHANGE_NOT_FOUND');

    const biz = resolvePosBusiness({
      ...(posSettings || {}),
      ...((ex.business as Record<string, unknown>) || {}),
    });

    const isA4 = format === 'a4';
    const paperMm: 58 | 80 = format === '58' || format === '58mm' ? 58 : format === '80' || format === '80mm' ? 80 : biz.paperMm;
    const pageWidth = isA4 ? 595.28 : Math.round(((paperMm * 72) / 25.4) * 100) / 100;
    const margin = isA4 ? 40 : paperMm === 58 ? 8 : 11;
    const contentWidth = pageWidth - margin * 2;
    const isCompact = !isA4 && paperMm === 58;

    const returnedItems = Array.isArray(ex.returned_items) ? (ex.returned_items as ItemRow[]) : [];
    const replacementItems = Array.isArray(ex.replacement_items) ? (ex.replacement_items as ItemRow[]) : [];

    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      try {
        const estHeight = isA4 ? 841.89 : Math.max(440, 310 + (returnedItems.length + replacementItems.length) * 34);
        const doc = new PDFDocument({
          size: isA4 ? 'A4' : [pageWidth, estHeight],
          margins: { top: margin, bottom: margin, left: margin, right: margin },
          autoFirstPage: true,
        });
        const chunks: Buffer[] = [];
        doc.on('data', (c: Buffer) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        let regFont = 'Helvetica';
        let boldFont = 'Helvetica-Bold';
        if (existsSync(TAMIL_REG_PATH)) {
          doc.registerFont('TamilRegular', TAMIL_REG_PATH);
          regFont = 'TamilRegular';
        }
        if (existsSync(TAMIL_BOLD_PATH)) {
          doc.registerFont('TamilBold', TAMIL_BOLD_PATH);
          boldFont = 'TamilBold';
        }

        const dark = '#111111';
        const muted = '#555555';
        const sep = '#CCCCCC';
        let y = margin + 4;

        const centerText = (text: string, size: number, bold = false, color = dark) => {
          const f = HAS_TAMIL.test(text) ? (bold ? boldFont : regFont) : bold ? 'Helvetica-Bold' : 'Helvetica';
          doc.font(f).fontSize(size).fillColor(color);
          const w = doc.widthOfString(text);
          if (w <= contentWidth) {
            doc.text(text, Math.max(margin, (pageWidth - w) / 2), y, { lineBreak: false });
            y += size + 4;
          } else {
            doc.text(text, margin, y, { width: contentWidth, align: 'center' });
            y += doc.heightOfString(text, { width: contentWidth }) + 3;
          }
        };

        centerText(biz.businessName, isA4 ? 18 : isCompact ? 11.5 : 14, true, '#4A0D1D');
        for (const ln of biz.addressLines) centerText(ln, isA4 ? 9.5 : isCompact ? 7 : 8, false, muted);
        if (biz.phone) centerText(`Ph: ${biz.phone}`, isA4 ? 9.5 : isCompact ? 7 : 8, false, muted);
        y += 2;
        centerText('EXCHANGE / RETURN RECEIPT', isA4 ? 12 : isCompact ? 8.5 : 9.5, true, dark);

        doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sep).stroke();
        y += 7;

        const kv = (k: string, v: string, bold = false) => {
          const fs = isA4 ? 9.5 : isCompact ? 7.5 : 8.5;
          doc.font('Helvetica').fontSize(fs).fillColor(muted).text(k, margin, y, { width: contentWidth * 0.45 });
          doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs).fillColor(dark).text(v, margin + contentWidth * 0.45, y, {
            width: contentWidth * 0.55,
            align: 'right',
          });
          y += fs + 5;
        };

        const dt = ex.created_at ? new Date(String(ex.created_at)) : new Date();
        const dtStr = `${dt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' })}, ${dt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true })}`;

        kv('EXCHANGE REF:', String(ex.exchange_no || ''), true);
        kv('ORIGINAL INVOICE:', String(ex.invoice_no || ''), true);
        kv('DATE & TIME:', dtStr);
        kv('CUSTOMER:', ex.customer_phone ? `${ex.customer_name || 'Walk-in'} (${ex.customer_phone})` : String(ex.customer_name || 'Walk-in Customer'));
        kv('STATUS:', String(ex.status || 'completed').toUpperCase(), true);

        const renderSection = (title: string, rows: ItemRow[], isRet: boolean) => {
          y += 4;
          doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sep).stroke();
          y += 6;
          doc.font('Helvetica-Bold').fontSize(isA4 ? 10 : isCompact ? 7.5 : 8.5).fillColor('#4A0D1D').text(title, margin, y);
          y += isA4 ? 15 : 12;
          for (const it of rows) {
            const name = String(it.name || 'Saree');
            const qty = Number(it.quantity || 1);
            const val = Number(it.line_value_paise || 0);
            const meta = [it.barcode || it.sku, isRet ? `Cond: ${String(it.condition || 'saleable').toUpperCase()}` : null]
              .filter(Boolean)
              .join(' · ');
            const f = HAS_TAMIL.test(name) ? regFont : 'Helvetica-Bold';
            const fs = isA4 ? 9.5 : isCompact ? 7.5 : 8.5;
            doc.font(f).fontSize(fs).fillColor(dark).text(`${name} x${qty}`, margin, y, { width: contentWidth * 0.68 });
            doc.font('Helvetica-Bold').fontSize(fs).fillColor(dark).text(moneyWhole(val), margin + contentWidth * 0.68, y, {
              width: contentWidth * 0.32,
              align: 'right',
            });
            y += fs + 3;
            if (meta) {
              doc.font('Helvetica').fontSize(fs - 1).fillColor(muted).text(meta, margin, y, { width: contentWidth });
              y += fs + 2;
            }
          }
        };

        renderSection('RETURNED SAREE(S)', returnedItems, true);
        renderSection('REPLACEMENT SAREE(S)', replacementItems, false);

        y += 4;
        doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sep).stroke();
        y += 7;

        kv('RETURNED VALUE:', moneyWhole(Number(ex.returned_total_paise || 0)));
        kv('REPLACEMENT VALUE:', moneyWhole(Number(ex.replacement_total_paise || 0)));

        const diff = Number(ex.difference_paise || 0);
        const diffLabel =
          diff > 0
            ? 'CUSTOMER PAID:'
            : diff < 0
              ? ex.settlement_type === 'store_credit'
                ? 'STORE CREDIT ISSUED:'
                : 'REFUNDED TO CUSTOMER:'
              : 'DIFFERENCE:';
        kv(diffLabel, moneyWhole(Math.abs(diff)), true);
        kv('SETTLEMENT / METHOD:', `${String(ex.payment_status || 'settled').toUpperCase()} (${String(ex.payment_method || 'none').toUpperCase()})`);

        y += 4;
        doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sep).stroke();
        y += 8;
        centerText('Thank You for Shopping!', isA4 ? 10.5 : isCompact ? 8 : 9, true, dark);
        centerText('Visit Again', isA4 ? 9.5 : isCompact ? 7.5 : 8.5, false, muted);

        doc.end();
      } catch (err) {
        reject(err);
      }
    });

    const safeFile = String(ex.exchange_no || exId).replace(/[^A-Za-z0-9_-]/g, '-');
    return new NextResponse(pdfBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="Magarantham-Silks-${safeFile}.pdf"`,
        'Content-Length': String(pdfBuffer.length),
      },
    });
  } catch (e) {
    return failure(e);
  }
}
