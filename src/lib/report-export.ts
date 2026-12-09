import { csvCell } from '@/lib/barcode';

export function exportReportCsv(filename: string, rows: unknown[][]) {
  const body = `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
  const blob = new Blob([body], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const escHtml = (v: unknown) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export function exportReportExcel(
  filename: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: unknown[][],
) {
  const thead = `<tr>${headers.map((h) => `<th style="background:#800020;color:#ffffff;font-weight:bold;padding:6px 10px;border:1px solid #d8c8b8;">${escHtml(h)}</th>`).join('')}</tr>`;
  const tbody = rows
    .map(
      (r) =>
        `<tr>${r
          .map(
            (c) =>
              `<td style="padding:5px 10px;border:1px solid #e5d8ca;">${escHtml(c)}</td>`,
          )
          .join('')}</tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head><meta charset="utf-8" /></head>
<body>
  <table>
    <tr><td colspan="${Math.max(1, headers.length)}" style="font-size:16px;font-weight:bold;color:#800020;">Magarantham Silks — ${escHtml(title)}</td></tr>
    <tr><td colspan="${Math.max(1, headers.length)}" style="font-size:12px;color:#555555;">${escHtml(subtitle)}</td></tr>
    <tr><td colspan="${Math.max(1, headers.length)}"></td></tr>
    ${thead}
    ${tbody}
  </table>
</body>
</html>`;

  const blob = new Blob([`\uFEFF${html}`], {
    type: 'application/vnd.ms-excel;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  a.click();
  URL.revokeObjectURL(url);
}
