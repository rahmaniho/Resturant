/* ============================================================
   موتور مشترک ساخت گزارش‌های اکسل حرفه‌ای (ExcelJS) — سمت کاربر

   اصول:
   - راست‌چین کامل و فونت فارسی‌خوان (Tahoma)، ارقام محاسباتی لاتین برای سازگاری Excel
   - هدر برند + عنوان گزارش + تاریخ تولید + «خلاصه آماری» اختیاری
   - جدول با سرستون سبز، راه‌راه، فریز سطر عنوان، فیلتر ستون‌ها، ردیف جمع با فرمول SUM واقعی
   - صفحه‌آرایی چاپ: A4 افقی/عمودی، حاشیه‌ها، محدوده چاپ، تکرار سرستون‌ها در صفحات
   - نام‌گذاری هوشمند فایل: MIZINO-{نوع}-{از}-{تا}-{زمان}.xlsx
   ============================================================ */

export const BRAND = 'میزینو | MIZINO';
const FONT = 'Tahoma';

const C = {
  greenDark: '0F3D2E',
  green: '14503D',
  gold: 'D4A017',
  goldSoft: 'F7EFD8',
  cream: 'EFE8D8',
  cream2: 'FBF9F4',
  border: 'D8D2C4',
  text: '1F2A24',
  muted: '7D8C85',
  redSoft: 'FDE8E8',
  greenSoft: 'EAF5EE',
  white: 'FFFFFF',
};

export const NUM_FMT = {
  money: '#,##0" تومان"',
  int: '#,##0',
  percent: '0.0"٪"',
};

/** دسترسی به ExcelJS: مرورگر (window.ExcelJS از vendor) یا node (تست‌ها) */
export async function getExcelJS() {
  if (globalThis.ExcelJS) return globalThis.ExcelJS;
  try {
    const mod = await import('exceljs');
    return mod.default || mod;
  } catch {
    throw new Error('کتابخانه ExcelJS بارگذاری نشده است؛ صفحه را تازه کنید');
  }
}

/** نام هوشمند فایل خروجی */
export function smartFileName(type, from, to, ext = 'xlsx') {
  const now = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
  const safe = (v) => String(v || '').replace(/[\\/:*?"<>|]/g, '-').trim().replace(/\s+/g, '-').replace(/-+/g, '-');
  const range = [from, to].filter(Boolean).map(safe).join('_');
  return `MIZINO-${safe(type)}${range ? `-${range}` : ''}-${stamp}.${ext}`;
}

export async function composeWorkbook() {
  const ExcelJS = await getExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND;
  wb.company = BRAND;
  wb.created = new Date();
  wb.modified = new Date();
  try { wb.calcProperties = { fullCalcOnLoad: true }; } catch { /* نسخه‌های قدیمی‌تر */ }
  return wb;
}

/* ---------- استایل‌های مشترک ---------- */
export const thinBorder = {
  top: { style: 'thin', color: { argb: C.border } },
  left: { style: 'thin', color: { argb: C.border } },
  bottom: { style: 'thin', color: { argb: C.border } },
  right: { style: 'thin', color: { argb: C.border } },
};

export function solid(color) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
}

export function baseFont(size = 11, bold = false, color = C.text) {
  return { name: FONT, size, bold, color: { argb: color } };
}

export function paintBrandHeader(ws, { title, subtitle, colCount, brandName, extraTitle = '' }) {
  if (colCount > 1) ws.mergeCells(1, 1, 1, colCount);
  const c1 = ws.getCell(1, 1);
  c1.value = `${brandName || BRAND}${extraTitle ? ` — ${extraTitle}` : ''}`;
  c1.font = baseFont(15, true, C.white);
  c1.fill = solid(C.greenDark);
  c1.alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getRow(1).height = 30;

  if (colCount > 1) ws.mergeCells(2, 1, 2, colCount);
  const c2 = ws.getCell(2, 1);
  const made = new Date().toLocaleString('fa-IR', { dateStyle: 'long', timeStyle: 'short' });
  c2.value = `${title}${subtitle ? ` — ${subtitle}` : ''}  |  تاریخ تولید گزارش: ${made}`;
  c2.font = baseFont(10, false, C.text);
  c2.fill = solid(C.cream);
  c2.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
  ws.getRow(2).height = 20;

  ws.getRow(3).height = 6;
}

export function sectionHead(ws, row, colCount, text) {
  if (colCount > 1) ws.mergeCells(row, 1, row, colCount);
  const c = ws.getCell(row, 1);
  c.value = text;
  c.font = baseFont(11, true, C.greenDark);
  c.fill = solid(C.goldSoft);
  c.alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getRow(row).height = 20;
}

export function kpiRow(ws, row, colCount, label, value, numFmt, kind = 'input') {
  const half = Math.max(1, Math.floor(colCount / 2));
  if (half > 1) ws.mergeCells(row, 1, row, half);
  const lc = ws.getCell(row, 1);
  lc.value = label;
  lc.font = baseFont(10, kind !== 'input', C.text);
  lc.alignment = { horizontal: 'right', vertical: 'middle' };
  lc.border = thinBorder;
  lc.fill = solid(kind === 'total' ? C.cream : (kind === 'calc' ? C.greenSoft : C.cream2));

  if (colCount > half + 1) ws.mergeCells(row, half + 1, row, colCount);
  const vc = ws.getCell(row, half + 1);
  if (value !== undefined) vc.value = value;
  vc.font = baseFont(10, kind !== 'input', C.greenDark);
  vc.alignment = { horizontal: 'left', vertical: 'middle' };
  vc.border = thinBorder;
  vc.fill = solid(kind === 'total' ? C.cream : (kind === 'calc' ? 'FFFFFF' : C.white));
  if (numFmt) vc.numFmt = numFmt;
  ws.getRow(row).height = 20;
  return vc;
}

function headerCell(c) {
  c.font = baseFont(10, true, C.white);
  c.fill = solid(C.green);
  c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  c.border = thinBorder;
}

function dataCell(c, col, rowIndex) {
  const align = col.align || (col.numFmt ? 'left' : 'right'); // RTL: اعداد چپ، متن راست
  c.font = baseFont(10, false, C.text);
  c.alignment = { horizontal: align, vertical: 'middle', wrapText: Boolean(col.wrap) };
  c.border = thinBorder;
  if (col.numFmt) c.numFmt = col.numFmt;
  if (rowIndex % 2 === 1) c.fill = solid(C.cream2);
}

function totalCell(c, col) {
  c.font = baseFont(10, true, C.greenDark);
  c.fill = solid(C.cream);
  c.border = { ...thinBorder, top: { style: 'double', color: { argb: C.greenDark } } };
  c.alignment = { horizontal: col.numFmt ? 'left' : 'right', vertical: 'middle' };
  if (col.numFmt) c.numFmt = col.numFmt;
}

function applyPrint(ws, { orientation = 'landscape', lastColLetter, endRow, headerRow }) {
  ws.pageSetup = {
    orientation,
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0, // ارتفاع نامحدود؛ سرستون‌ها تکرار می‌شوند
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 },
    printArea: `A1:${lastColLetter}${Math.max(endRow, headerRow)}`,
    printTitlesRow: `1:${headerRow}`,
    showGridLines: false,
    showRowColHeaders: false,
    horizontalDpi: 300,
    verticalDpi: 300,
  };
  ws.headerFooter = {
    oddHeader: `&LD&8${BRAND}&R&8تاریخ: &D`,
    oddFooter: '&C&8صفحه &P از &N',
  };
}

/**
 * ساخت یک برگه گزارش استاندارد.
 * @param {object} wb ورک‌بوک ExcelJS
 * @param {object} cfg
 *   name, title, subtitle, brandName
 *   columns: [{header, key, width?, numFmt?, align?, total?:boolean, wrap?}]
 *   rows: object[]
 *   summary: [{label, value, numFmt?}]
 *   orientation: 'landscape'|'portrait'
 */
export function addTableSheet(wb, cfg) {
  const ws = wb.addWorksheet(cfg.name || 'گزارش', { properties: { defaultRowHeight: 17 } });
  const colCount = cfg.columns.length;
  paintBrandHeader(ws, {
    title: cfg.title || 'گزارش',
    subtitle: cfg.subtitle || '',
    colCount,
    brandName: cfg.brandName,
    extraTitle: cfg.extraTitle,
  });

  let rowIdx = 4;
  if (cfg.summary?.length) {
    sectionHead(ws, rowIdx, colCount, 'خلاصه آماری');
    rowIdx += 1;
    for (const item of cfg.summary) {
      kpiRow(ws, rowIdx, colCount, item.label, item.value, item.numFmt);
      rowIdx += 1;
    }
    ws.getRow(rowIdx).height = 6;
    rowIdx += 1;
  }

  const headerRow = rowIdx;
  cfg.columns.forEach((col, i) => {
    const c = ws.getCell(headerRow, i + 1);
    c.value = col.header;
    headerCell(c);
    ws.getColumn(i + 1).width = col.width || 16;
  });
  ws.getRow(headerRow).height = 24;

  const firstDataRow = headerRow + 1;
  cfg.rows.forEach((r, ri) => {
    const rr = firstDataRow + ri;
    cfg.columns.forEach((col, i) => {
      const c = ws.getCell(rr, i + 1);
      const v = r[col.key];
      c.value = v == null ? '' : v;
      dataCell(c, col, ri);
    });
    ws.getRow(rr).height = 19;
  });
  const lastDataRow = firstDataRow + cfg.rows.length - 1;

  let endRow = lastDataRow;
  const totalCols = cfg.columns.map((col, i) => ({ col, i })).filter(({ col }) => col.total);
  if (cfg.rows.length && totalCols.length) {
    const tr = lastDataRow + 1;
    cfg.columns.forEach((col, i) => {
      const c = ws.getCell(tr, i + 1);
      if (col.total) {
        const letter = ws.getColumn(i + 1).letter;
        c.value = { formula: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})` };
      } else if (i === 0) {
        c.value = 'جمع';
      } else {
        c.value = '';
      }
      totalCell(c, col);
    });
    ws.getRow(tr).height = 22;
    endRow = tr;
  }

  if (!cfg.rows.length) {
    ws.mergeCells(firstDataRow, 1, firstDataRow, colCount);
    const c = ws.getCell(firstDataRow, 1);
    c.value = 'داده‌ای برای نمایش در این بازه ثبت نشده است';
    c.font = baseFont(10, false, C.muted);
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    endRow = firstDataRow;
  }

  ws.views = [{
    state: 'frozen',
    ySplit: headerRow,
    rightToLeft: true,
    showGridLines: false,
    zoomScale: 100,
  }];
  if (cfg.rows.length) {
    const lastColLetter = ws.getColumn(colCount).letter;
    ws.autoFilter = `A${headerRow}:${lastColLetter}${lastDataRow}`;
  }
  const lastColLetter = cfg.printLastCol || ws.getColumn(colCount).letter;
  applyPrint(ws, { orientation: cfg.orientation || 'landscape', lastColLetter, endRow, headerRow });
  return { ws, headerRow, firstDataRow, lastDataRow, endRow };
}

/** ذخیرهٔ ورک‌بوک به فایل (مرورگر: دانلود؛ node: بازگرداندن بافر) */
export async function saveWorkbook(wb, filename) {
  const buffer = await wb.xlsx.writeBuffer();
  if (typeof document === 'undefined') return buffer;
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

/** ساخت CSV خام با BOM (برای باز شدن درست فارسی در Excel) */
export function toCsv(columns, rows) {
  const esc = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = columns.map((c) => esc(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => esc(r[c.key])).join(',')).join('\n');
  return `\uFEFF${head}\n${body}`;
}

export function downloadCsv(filename, columns, rows) {
  const csv = toCsv(columns, rows);
  if (typeof document === 'undefined') return csv;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
