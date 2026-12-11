import 'server-only';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { money, moneyWhole } from './core';
import { resolvePosBusiness } from './pos-business';

const TAMIL_REG_PATH = join(process.cwd(), 'public', 'fonts', 'NotoSansTamil-Regular.ttf');
const TAMIL_BOLD_PATH = join(process.cwd(), 'public', 'fonts', 'NotoSansTamil-Bold.ttf');
const HAS_TAMIL_REGEX = /[\u0B80-\u0BFF]/;

function registerTamilFonts(doc: InstanceType<typeof PDFDocument>): { regular: string; bold: string } {
  let regular = 'Helvetica';
  let bold = 'Helvetica-Bold';
  if (existsSync(TAMIL_REG_PATH)) {
    doc.registerFont('TamilRegular', TAMIL_REG_PATH);
    regular = 'TamilRegular';
  }
  if (existsSync(TAMIL_BOLD_PATH)) {
    doc.registerFont('TamilBold', TAMIL_BOLD_PATH);
    bold = 'TamilBold';
  } else if (regular !== 'Helvetica') {
    bold = regular;
  }
  return { regular, bold };
}

export interface InvoiceOrderData {
  id: string;
  number: number | string;
  created_at: string;
  channel?: string;
  payment_status?: string;
  subtotal_paise: number;
  discount_paise?: number;
  shipping_paise?: number;
  tax_paise?: number;
  total_paise: number;
  customer_phone?: string;
  address?: {
    name?: string;
    phone?: string;
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    pin?: string;
  };
  order_items: Array<{
    name: string;
    quantity: number;
    unit_price_paise: number;
    line_total_paise?: number;
    gst_enabled?: boolean;
    gst_bps?: number;
    gst_paise?: number;
  }>;
}

export interface InvoiceStoreSettings {
  brand_name?: string;
  support_email?: string;
  support_phone?: string;
  whatsapp_phone?: string;
  gstin?: string;
  store_address?: string;
  invoice_prefix?: string;
  tax_bps?: number;
}

/**
 * Converts a number to Indian Rupees words (e.g., 4850 -> Four Thousand Eight Hundred and Fifty Rupees Only)
 */
function numberToRupeesWords(num: number): string {
  const a = [
    '', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ',
    'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function inWords(n: number): string {
    if (n === 0) return 'Zero ';
    let str = '';
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    const hundred = Math.floor(n / 100);
    n %= 100;

    if (crore > 0) str += inWords(crore) + 'Crore ';
    if (lakh > 0) str += inWords(lakh) + 'Lakh ';
    if (thousand > 0) str += inWords(thousand) + 'Thousand ';
    if (hundred > 0) str += inWords(hundred) + 'Hundred ';
    if (n > 0) {
      if (str !== '') str += 'and ';
      if (n < 20) str += a[n];
      else str += b[Math.floor(n / 10)] + (n % 10 > 0 ? ' ' + a[n % 10] : ' ');
    }
    return str;
  }

  const intPart = Math.floor(num);
  return `${inWords(intPart).trim()} Rupees Only`;
}

/**
 * Generates an elegant, printable A4 PDF invoice for an order.
 * Follows premium Indian saree boutique invoice styling (Maroon, Gold, clean typography).
 */
export async function generateInvoicePdf(
  order: InvoiceOrderData,
  settings?: InvoiceStoreSettings
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 36,
        info: {
          Title: `Invoice MS-${order.number}`,
          Author: 'Magarantham Silks',
          Subject: `Order Invoice MS-${order.number}`,
        },
      });

      const tamilFonts = registerTamilFonts(doc);

      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const maroon = '#6B1724';
      const gold = '#C49A52';
      const darkText = '#1F2937';
      const mutedText = '#4B5563';
      const tableBorder = '#EAD5C0';
      const tableBg = '#FAF5EE';

      const orderDate = new Date(order.created_at).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });

      const customerPhone = order.customer_phone || order.address?.phone || '—';
      const customerName = order.address?.name || 'Valued Customer';
      const invoicePrefix = settings?.invoice_prefix || 'MS-INV-';
      const invoiceNo = `${invoicePrefix}${order.number}`;
      const orderNo = `MS-${order.number}`;
      const storeAddress = settings?.store_address || 'Tamil Nadu, India';
      const storeGstin = settings?.gstin?.trim() || '';

      // 1. Header Section: Brand & Store Contacts
      doc.rect(36, 36, 523, 76).fill('#FFFDF9');
      doc.rect(36, 36, 523, 76).stroke(tableBorder);

      // Gold top accent strip
      doc.rect(36, 36, 523, 4).fill(gold);

      // Brand Title (uses Tamil font cleanly if brand_name has Tamil script)
      const brandTitle = settings?.brand_name || 'MAGARANTHAM SILKS';
      const brandFont = HAS_TAMIL_REGEX.test(brandTitle) ? tamilFonts.bold : 'Helvetica-Bold';
      doc.fillColor(maroon).fontSize(19).font(brandFont).text(HAS_TAMIL_REGEX.test(brandTitle) ? brandTitle : brandTitle.toUpperCase(), 50, 48);
      doc.fillColor(gold).fontSize(9).font('Helvetica-Bold').text('SILKS · SAREES · CELEBRATIONS', 50, 72);
      doc.fillColor(mutedText).fontSize(8.5).font('Helvetica').text('Exclusive Pure Silk & Handloom Sarees', 50, 86);

      // Store contact info (right side)
      doc.fillColor(darkText).fontSize(8.5).font('Helvetica');
      doc.text(storeAddress, 340, 50, { align: 'right', width: 200 });
      doc.text(`Phone: ${settings?.support_phone || settings?.whatsapp_phone || '+91 98765 43210'}`, 340, 63, { align: 'right', width: 200 });
      doc.text(`Email: ${settings?.support_email || 'support@magaranthamsilks.com'}`, 340, 76, { align: 'right', width: 200 });
      if (storeGstin) {
        doc.text(`GSTIN: ${storeGstin}`, 340, 89, { align: 'right', width: 200 });
      }

      // 2. Invoice Banner
      doc.rect(36, 122, 523, 26).fill(maroon);
      doc.fillColor('#FFFFFF').fontSize(11).font('Helvetica-Bold').text(storeGstin ? 'TAX INVOICE' : 'INVOICE / CASH BILL', 50, 130);
      doc.fillColor('#FDE047').fontSize(9).font('Helvetica-Bold').text(`ORIGINAL FOR RECIPIENT`, 400, 131, { align: 'right', width: 140 });

      // 3. Customer Details & Invoice Metadata (Two columns)
      doc.rect(36, 154, 523, 90).fill('#FFFFFF').stroke(tableBorder);

      // Left Column: Customer & Delivery Address
      doc.fillColor(gold).fontSize(8.5).font('Helvetica-Bold').text('BILLED & DELIVERED TO:', 50, 164);
      doc.fillColor(darkText).fontSize(10).font('Helvetica-Bold').text(customerName, 50, 178);
      doc.fillColor(mutedText).fontSize(8.5).font('Helvetica');
      doc.text(`Mobile: ${customerPhone}`, 50, 192);

      const addrLine1 = order.address?.line1 || '';
      const addrLine2 = order.address?.line2 ? `${order.address.line2}, ` : '';
      const addrCity = `${order.address?.city || ''}, ${order.address?.state || ''} ${order.address?.pin || ''}`;
      doc.text(`${addrLine1}`, 50, 204, { width: 250 });
      doc.text(`${addrLine2}${addrCity}`, 50, 216, { width: 250 });

      // Divider vertical line
      doc.moveTo(310, 158).lineTo(310, 240).lineWidth(0.8).stroke(tableBorder);

      // Right Column: Invoice & Payment Info
      doc.fillColor(gold).fontSize(8.5).font('Helvetica-Bold').text('ORDER INFORMATION:', 325, 164);
      doc.fillColor(mutedText).fontSize(8.5).font('Helvetica');

      doc.text('Invoice Number:', 325, 178);
      doc.fillColor(darkText).font('Helvetica-Bold').text(invoiceNo, 420, 178);

      doc.fillColor(mutedText).font('Helvetica').text('Order Number:', 325, 192);
      doc.fillColor(darkText).font('Helvetica-Bold').text(orderNo, 420, 192);

      doc.fillColor(mutedText).font('Helvetica').text('Order Date:', 325, 206);
      doc.fillColor(darkText).font('Helvetica').text(orderDate, 420, 206);

      doc.fillColor(mutedText).font('Helvetica').text('Payment Method:', 325, 220);
      doc.fillColor(maroon).font('Helvetica-Bold').text((order.channel || 'ONLINE').toUpperCase(), 420, 220);

      doc.fillColor(mutedText).font('Helvetica').text('Payment Status:', 325, 232);
      const isPaid = (order.payment_status || 'paid') === 'paid';
      doc.fillColor(isPaid ? '#166534' : '#991B1B').font('Helvetica-Bold').text((order.payment_status || 'PAID').toUpperCase(), 420, 232);

      // 4. Products Table
      let tableY = 254;

      // Table Header
      doc.rect(36, tableY, 523, 24).fill(tableBg).stroke(tableBorder);
      doc.fillColor(maroon).fontSize(8.5).font('Helvetica-Bold');
      doc.text('#', 46, tableY + 7, { width: 24, align: 'center' });
      doc.text('SARRE DESCRIPTION & ITEM DETAILS', 80, tableY + 7, { width: 260 });
      doc.text('QTY', 350, tableY + 7, { width: 40, align: 'center' });
      doc.text('PRICE (₹)', 400, tableY + 7, { width: 70, align: 'right' });
      doc.text('TOTAL (₹)', 480, tableY + 7, { width: 65, align: 'right' });

      tableY += 24;

      // Table Rows
      const items = order.order_items || [];
      items.forEach((item, index) => {
        const isOdd = index % 2 === 1;
        if (isOdd) {
          doc.rect(36, tableY, 523, 28).fill('#FFFDF9');
        }
        doc.rect(36, tableY, 523, 28).stroke(tableBorder);

        const unitRs = ((item.unit_price_paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
        const lineTotalRs = ((item.line_total_paise || item.quantity * item.unit_price_paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });

        const gstEnabled = Boolean(item.gst_enabled);
        const gstBps = Number(item.gst_bps || 0);
        const gstPaise = Number(item.gst_paise || 0);
        const gstSuffix =
          gstEnabled && (gstBps > 0 || gstPaise > 0)
            ? ` · GST ${Number((gstBps / 100).toFixed(2))}% (₹${(gstPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: gstPaise % 100 === 0 ? 0 : 2 })})`
            : '';

        doc.fillColor(mutedText).fontSize(8.5).font('Helvetica').text(String(index + 1), 46, tableY + 9, { width: 24, align: 'center' });
        doc.fillColor(darkText).fontSize(9).font('Helvetica-Bold').text(`${item.name || 'Silk Saree'}${(item as { colour?: string }).colour ? ` (${(item as { colour?: string }).colour})` : ''}${gstSuffix}`, 80, tableY + 9, { width: 260, lineBreak: false });
        doc.fillColor(darkText).fontSize(9).font('Helvetica').text(String(item.quantity), 350, tableY + 9, { width: 40, align: 'center' });
        doc.fillColor(darkText).fontSize(9).font('Helvetica').text(unitRs, 400, tableY + 9, { width: 70, align: 'right' });
        doc.fillColor(maroon).fontSize(9).font('Helvetica-Bold').text(lineTotalRs, 480, tableY + 9, { width: 65, align: 'right' });

        tableY += 28;
      });

      // 5. Total Calculations & Breakdown
      tableY += 6;
      const discountPaise = order.discount_paise || 0;
      const shippingPaise = order.shipping_paise || 0;
      const subtotalRs = (order.subtotal_paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
      const discountRs = (discountPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
      const shippingRs = shippingPaise > 0
        ? `₹${(shippingPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
        : 'FREE (Complimentary)';
      const finalAmountRs = (order.total_paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });

      const taxPaiseBox = order.tax_paise || 0;
      const summaryBoxH = taxPaiseBox > 0 ? 132 : 110;

      // Left Box: Amount in words & Bank Seal
      doc.rect(36, tableY, 300, summaryBoxH).fill('#FAFAF9').stroke(tableBorder);
      doc.fillColor(gold).fontSize(8).font('Helvetica-Bold').text('TOTAL AMOUNT IN WORDS:', 46, tableY + 12);
      doc.fillColor(darkText).fontSize(9.5).font('Helvetica-Bold')
        .text(numberToRupeesWords(order.total_paise / 100), 46, tableY + 26, { width: 280 });

      doc.fillColor(mutedText).fontSize(8).font('Helvetica')
        .text('• Pure Silk authenticity guaranteed by Magarantham Silks.', 46, tableY + 66)
        .text('• Dry clean pure silk garments only.', 46, tableY + 78)
        .text('• Goods once sold may be exchanged within 7 days with tag intact.', 46, tableY + 90);

      // Right Box: Detailed Breakdown
      doc.rect(342, tableY, 217, summaryBoxH).fill('#FFFFFF').stroke(tableBorder);

      let sumRowY = tableY + 10;
      doc.fillColor(mutedText).fontSize(8.5).font('Helvetica').text('Subtotal:', 354, sumRowY);
      doc.fillColor(darkText).fontSize(8.5).font('Helvetica').text(`₹${subtotalRs}`, 440, sumRowY, { align: 'right', width: 105 });

      if (discountPaise > 0) {
        sumRowY += 16;
        doc.fillColor('#166534').fontSize(8.5).font('Helvetica').text('Discount:', 354, sumRowY);
        doc.text(`-₹${discountRs}`, 440, sumRowY, { align: 'right', width: 105 });
      }

      sumRowY += 16;
      doc.fillColor(mutedText).fontSize(8.5).font('Helvetica').text('Delivery Charges:', 354, sumRowY);
      doc.fillColor(darkText).fontSize(8.5).font('Helvetica').text(shippingRs, 440, sumRowY, { align: 'right', width: 105 });

      sumRowY += 16;
      const taxPaise = order.tax_paise || 0;
      const itemTaxRates = Array.from(
        new Set(
          (order.order_items || [])
            .filter((it) => Boolean(it.gst_enabled) && Number(it.gst_bps || 0) > 0)
            .map((it) => Number(it.gst_bps)),
        ),
      );
      const taxPercent =
        itemTaxRates.length === 1
          ? (itemTaxRates[0] / 100).toFixed(2).replace(/\.00$/, '')
          : itemTaxRates.length > 1
            ? 'Product-wise'
            : settings?.tax_bps
              ? (settings.tax_bps / 100).toFixed(2).replace(/\.00$/, '')
              : '';
      const taxLabel = taxPercent
        ? taxPercent === 'Product-wise'
          ? 'Tax (Product GST):'
          : `Tax (GST ${taxPercent}%):`
        : 'Tax (GST):';
      const taxValue = taxPaise > 0
        ? `₹${(taxPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
        : storeGstin ? 'Included' : 'N/A';
      doc.fillColor(mutedText).fontSize(8.5).font('Helvetica').text(taxLabel, 354, sumRowY);
      doc.fillColor(darkText).fontSize(8.5).font('Helvetica').text(taxValue, 440, sumRowY, { align: 'right', width: 105 });

      if (taxPaise > 0) {
        const cgstP = Math.floor(taxPaise / 2);
        const sgstP = taxPaise - cgstP;
        const cgstRs = (cgstP / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
        const sgstRs = (sgstP / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
        sumRowY += 14;
        doc.fillColor(mutedText).fontSize(7.5).font('Helvetica').text('CGST / SGST:', 354, sumRowY);
        doc.fillColor(darkText).fontSize(7.5).font('Helvetica').text(`₹${cgstRs} + ₹${sgstRs}`, 425, sumRowY, { align: 'right', width: 120 });
      }

      // Final Total Box
      sumRowY += 18;
      doc.rect(342, sumRowY, 217, 28).fill(maroon);
      doc.fillColor('#FFFFFF').fontSize(10).font('Helvetica-Bold').text('FINAL AMOUNT:', 354, sumRowY + 8);
      doc.fillColor('#FDE047').fontSize(12).font('Helvetica-Bold').text(`₹${finalAmountRs}`, 430, sumRowY + 7, { align: 'right', width: 115 });

      // 6. Signatures & Footer
      const footerY = tableY + summaryBoxH + 14;
      doc.rect(36, footerY, 523, 50).fill('#FFFDF9').stroke(tableBorder);

      doc.fillColor(mutedText).fontSize(8).font('Helvetica')
        .text('Thank you for shopping at Magarantham Silks! We cherish being part of your celebrations.', 50, footerY + 12, { align: 'center', width: 495 });

      doc.fillColor(gold).fontSize(7.5).font('Helvetica-Bold')
        .text('MAGARANTHAM SILKS · REGISTERED HANDLOOM SILK HOUSE · COMPUTER GENERATED INVOICE', 50, footerY + 28, { align: 'center', width: 495 });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export interface ThermalPosSaleInput {
  id: string;
  invoice_no: string;
  created_at: string;
  status?: string;
  customer_name?: string;
  customer_phone?: string;
  subtotal_paise: number;
  discount_paise?: number;
  tax_paise?: number;
  total_paise: number;
  cash_received_paise?: number;
  change_paise?: number;
  tenders?: Array<{ method?: string; amount_paise?: number; reference?: string }>;
  items: Array<{
    name?: string;
    sku?: string;
    barcode?: string;
    quantity?: number;
    unit_paise?: number;
    line_paise?: number;
    colours?: Array<{ colour?: string; quantity?: number }>;
    gst_enabled?: boolean;
    gst_bps?: number;
    gst_paise?: number;
  }>;
  business?: Record<string, unknown> | null;
}

/**
 * Generates an 80mm or 58mm thermal POS invoice PDF with embedded Tamil Unicode
 * font, exact center alignment using measured string width, and clean layout.
 */
export async function generateThermalPosReceiptPdf(
  sale: ThermalPosSaleInput,
  posSettings?: Record<string, unknown> | null,
  overridePaperMm?: 58 | 80,
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    try {
      const biz = resolvePosBusiness({ ...(posSettings || {}), ...(sale.business || {}) });
      const paperMm = overridePaperMm || biz.paperMm;
      const pageWidth = Math.round((paperMm * 72) / 25.4 * 100) / 100; // 80mm -> 226.77pt, 58mm -> 164.41pt
      const margin = paperMm === 58 ? 8 : 11;
      const contentWidth = pageWidth - margin * 2;
      const isCompact = paperMm === 58;

      const items = Array.isArray(sale.items) ? sale.items : [];
      const discountPaise = Number(sale.discount_paise || 0);
      const taxPaise = Number(sale.tax_paise || 0);
      const cgstPaise = Math.floor(taxPaise / 2);
      const sgstPaise = taxPaise - cgstPaise;
      const itemTaxRates = Array.from(
        new Set(
          items
            .filter((it) => Boolean(it.gst_enabled) && Number(it.gst_bps || 0) > 0)
            .map((it) => Number(it.gst_bps)),
        ),
      );
      const gstPct =
        itemTaxRates.length === 1
          ? Number((itemTaxRates[0] / 100).toFixed(2))
          : itemTaxRates.length > 1
            ? 0
            : biz.taxBps > 0
              ? Number((biz.taxBps / 100).toFixed(2))
              : 0;
      const gstTotalLabel =
        itemTaxRates.length > 1
          ? 'TAX / GST (Product-wise)'
          : gstPct > 0
            ? `TAX / GST (${gstPct}%)`
            : 'TAX / GST';

      // Measure dynamic item heights before creating the exact-fit single-page PDF
      const estPageHeight = Math.max(
        360,
        320 + items.length * 36 + biz.addressLines.length * 12,
      );

      const doc = new PDFDocument({
        size: [pageWidth, estPageHeight],
        margins: { top: 12, bottom: 10, left: margin, right: margin },
        autoFirstPage: true,
        info: {
          Title: sale.invoice_no || 'POS-Invoice',
          Author: biz.businessName,
        },
      });

      const tamilFonts = registerTamilFonts(doc);
      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const dark = '#111111';
      const muted = '#374151';
      const sepColor = '#4B5563';

      let y = 14;

      // 1. Centered Tamil Business Name on one single line via exact text measurement
      const tamilFontName = HAS_TAMIL_REGEX.test(biz.businessName) ? tamilFonts.bold : 'Helvetica-Bold';
      let titleSize = isCompact ? 12 : 14.5;
      doc.font(tamilFontName).fontSize(titleSize);
      let measuredTitleW = doc.widthOfString(biz.businessName);
      while (measuredTitleW > contentWidth && titleSize > 9) {
        titleSize -= 0.5;
        doc.fontSize(titleSize);
        measuredTitleW = doc.widthOfString(biz.businessName);
      }
      const titleX = Math.max(margin, (pageWidth - measuredTitleW) / 2);
      doc.fillColor(dark).text(biz.businessName, titleX, y, { lineBreak: false });
      y += titleSize + 7;

      // 2. Optional Centered Owner Name
      if (biz.ownerName) {
        doc.font('Helvetica-Bold').fontSize(isCompact ? 9.5 : 10.5).fillColor(dark);
        const ownerW = doc.widthOfString(biz.ownerName);
        doc.text(biz.ownerName, Math.max(margin, (pageWidth - ownerW) / 2), y, { lineBreak: false });
        y += 14;
      }

      // 3. Centered Address Lines & Phone
      doc.font('Helvetica').fontSize(isCompact ? 7.5 : 8.5).fillColor(muted);
      for (const addrLine of biz.addressLines) {
        const lw = doc.widthOfString(addrLine);
        doc.text(addrLine, Math.max(margin, (pageWidth - lw) / 2), y, { lineBreak: false });
        y += 11;
      }
      const phoneW = doc.widthOfString(biz.phone);
      doc.text(biz.phone, Math.max(margin, (pageWidth - phoneW) / 2), y, { lineBreak: false });
      y += 12;

      if (biz.gstin) {
        const gstLine = `GSTIN: ${biz.gstin}`;
        const gw = doc.widthOfString(gstLine);
        doc.text(gstLine, Math.max(margin, (pageWidth - gw) / 2), y, { lineBreak: false });
        y += 11;
      }

      // Separator line
      y += 3;
      doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sepColor).stroke();
      y += 8;

      // 4. Metadata Block (label left, value right)
      const createdAt = sale.created_at ? new Date(sale.created_at) : new Date();
      const dateStr = createdAt.toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const timeStr = createdAt.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

      const drawMetaRow = (label: string, value: string) => {
        doc.font('Helvetica').fontSize(isCompact ? 7.5 : 8.5).fillColor(dark);
        const valW = contentWidth * 0.58;
        const valH = doc.heightOfString(value, { width: valW });
        doc.text(label, margin, y, { width: contentWidth * 0.42, align: 'left' });
        doc.text(value, margin + contentWidth * 0.42, y, { width: valW, align: 'right' });
        y += Math.max(13, valH + 3);
      };

      drawMetaRow('INVOICE NO:', String(sale.invoice_no || ''));
      drawMetaRow('DATE:', `${dateStr}, ${timeStr}`);
      const custDisplay = sale.customer_name?.trim() || 'Walk-in Customer';
      drawMetaRow('CUSTOMER:', sale.customer_phone ? `${custDisplay} (${sale.customer_phone})` : custDisplay);

      // Separator line
      y += 2;
      doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sepColor).stroke();
      y += 7;

      // 5. Items Table Header (ITEM left, QTY center, AMOUNT right)
      const qtyColW = isCompact ? 26 : 32;
      const amtColW = isCompact ? 50 : 62;
      const itemColW = contentWidth - qtyColW - amtColW;
      const qtyX = margin + itemColW;
      const amtX = qtyX + qtyColW;

      doc.font('Helvetica-Bold').fontSize(isCompact ? 7.5 : 8.5).fillColor(dark);
      doc.text('ITEM', margin, y, { width: itemColW, align: 'left' });
      doc.text('QTY', qtyX, y, { width: qtyColW, align: 'center' });
      doc.text('AMOUNT', amtX, y, { width: amtColW, align: 'right' });
      y += 12;

      doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sepColor).stroke();
      y += 7;

      // Items Rows
      for (const it of items) {
        const raw = it as Record<string, unknown>;
        const name = String(it.name || 'Saree');
        const qty = Number(it.quantity || 1);
        const unitPaise = Number(it.unit_paise ?? raw.unit_price_paise ?? 0);
        const amtPaise = Number(it.line_paise ?? raw.line_total_paise ?? unitPaise * qty);
        const colourLabel = Array.isArray(it.colours)
          ? it.colours
              .filter((c) => c?.colour)
              .map((c) => `${c.colour} x${c.quantity || 1}`)
              .join(', ')
          : '';
        const itemGstBps = Number(it.gst_bps || 0);
        const itemGstPaise = Number(it.gst_paise || 0);
        const gstSub =
          Boolean(it.gst_enabled) && (itemGstBps > 0 || itemGstPaise > 0)
            ? `GST ${Number((itemGstBps / 100).toFixed(2))}%: ${moneyWhole(itemGstPaise)}`
            : '';
        const metaParts = [colourLabel, gstSub].filter(Boolean).join(' · ');
        const itemText = metaParts ? `${name}\n${metaParts}` : name;
        const itemFont = HAS_TAMIL_REGEX.test(itemText) ? tamilFonts.regular : 'Helvetica';
        doc.font(itemFont).fontSize(isCompact ? 7.5 : 8.5).fillColor(dark);

        const textHeight = doc.heightOfString(itemText, { width: itemColW - 4 });
        doc.text(itemText, margin, y, { width: itemColW - 4, align: 'left' });
        doc.font('Helvetica').text(String(qty), qtyX, y, { width: qtyColW, align: 'center' });
        doc.text(moneyWhole(amtPaise), amtX, y, { width: amtColW, align: 'right' });
        y += Math.max(14, textHeight + 5);
      }

      // Separator line
      y += 2;
      doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sepColor).stroke();
      y += 8;

      // 6. Totals Block
      const drawTotalRow = (label: string, val: string, boldRow = false) => {
        doc.font(boldRow ? 'Helvetica-Bold' : 'Helvetica').fontSize(boldRow ? (isCompact ? 9 : 10) : (isCompact ? 7.5 : 8.5)).fillColor(dark);
        doc.text(label, margin, y, { width: contentWidth * 0.55, align: 'left' });
        doc.text(val, margin + contentWidth * 0.55, y, { width: contentWidth * 0.45, align: 'right' });
        y += boldRow ? 16 : 13;
      };

      drawTotalRow('SUBTOTAL', moneyWhole(Number(sale.subtotal_paise || 0)));
      drawTotalRow('DISCOUNT', discountPaise > 0 ? `-${moneyWhole(discountPaise)}` : moneyWhole(0));
      drawTotalRow(
        gstTotalLabel,
        taxPaise > 0 ? `+${moneyWhole(taxPaise)}` : moneyWhole(0),
      );
      if (taxPaise > 0) {
        drawTotalRow('CGST', `+${money(cgstPaise)}`);
        drawTotalRow('SGST', `+${money(sgstPaise)}`);
      }

      y += 2;
      doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sepColor).stroke();
      y += 7;

      drawTotalRow('GRAND TOTAL', moneyWhole(Number(sale.total_paise || 0)), true);

      // 7. Payment Method (left aligned)
      const tendersList = Array.isArray(sale.tenders) && sale.tenders.length > 0
        ? sale.tenders.map((t) => String(t.method || 'CASH').toUpperCase()).join(' + ')
        : 'CASH';
      doc.font('Helvetica').fontSize(isCompact ? 7.5 : 8.5).fillColor(dark);
      doc.text(`PAYMENT: ${tendersList}`, margin, y, { width: contentWidth, align: 'left' });
      y += 16;

      // 8. Centered Two-Line Footer (NO sample disclaimer)
      doc.moveTo(margin, y).lineTo(pageWidth - margin, y).lineWidth(0.75).strokeColor(sepColor).stroke();
      y += 9;

      doc.font('Helvetica-Bold').fontSize(isCompact ? 8.5 : 9.5).fillColor(dark);
      const f1 = 'Thank You for Shopping!';
      doc.text(f1, Math.max(margin, (pageWidth - doc.widthOfString(f1)) / 2), y, { lineBreak: false });
      y += 13;

      doc.font('Helvetica').fontSize(isCompact ? 8 : 9).fillColor(muted);
      const f2 = 'Visit Again';
      doc.text(f2, Math.max(margin, (pageWidth - doc.widthOfString(f2)) / 2), y, { lineBreak: false });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
