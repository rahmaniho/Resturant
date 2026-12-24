/* ============================================================
   مرکز گزارش‌های اکسل — ساخت ورک‌بوک حرفه‌ای از داده‌های واقعی برنامه
   ExcelJS (سمت کاربر) — بدون سرور و بدون تغییر هیچ داده‌ای

   قرارداد:
   - هر سازنده، در صورت خالی بودن داده، با پیام فارسی خطا می‌دهد (UI به کاربر نشان می‌دهد)
   - فرمول‌های واقعی Excel در سلول‌های محاسباتی (سود، حاشیه، سهم، ارزش) برای بازبینی حسابدار
   - charts:true (پیش‌فرض) در مرورگر نمودار Chart.js را به‌صورت تصویر PNG داخل شیت می‌گذارد؛
     در node/تست‌ها بی‌صدا نادیده گرفته می‌شود
   ============================================================ */

import {
  composeWorkbook, addTableSheet, saveWorkbook, downloadCsv,
  smartFileName, NUM_FMT, BRAND,
  paintBrandHeader, sectionHead, kpiRow,
} from '../core/excelReport.js';
import { getSettings } from '../core/settings.js';
import { profitLoss } from './reportService.js';
import { listSales, outstandingCredits } from './salesService.js';
import { listExpenses } from './expenseService.js';
import { cashReport } from './cashService.js';
import { listIngredients } from './inventoryService.js';
import {
  num, roundToman, fmtDateShort, weekdayOf, MONTHS,
  jalaliToDate, addDaysJalali, currentJalaliMonth, fmtMoney, fmtQty, toFa,
} from '../core/utils.js';

const FONT = 'Tahoma';
const CH_GREEN = '#14503d';
const CH_GOLD = '#d4a017';

const brandName = () => getSettings().restaurantName || BRAND;
const rangeLabel = (from, to) => `${from || 'ابتدا'} تا ${to || 'امروز'}`;

/* ---------- ابزار داده ---------- */

const sortSalesAsc = (rows) => [...rows].sort((a, b) =>
  String(a.date).localeCompare(String(b.date)) || (a.ts || 0) - (b.ts || 0));

const paymentsOf = (s) => ({
  cash: num(s.payments?.cash, 0),
  card: num(s.payments?.card, 0),
  credit: num(s.payments?.credit, 0),
});

const itemCount = (s) => (s.items || []).reduce((sum, it) => sum + num(it.qty, 0), 0);

function foodsBreakdown(sales) {
  const map = new Map();
  for (const s of sales) {
    for (const it of s.items || []) {
      const cur = map.get(it.foodName) || { name: it.foodName, qty: 0, revenue: 0 };
      cur.qty += num(it.qty, 0);
      cur.revenue = roundToman(cur.revenue + num(it.total, 0));
      map.set(it.foodName, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue || b.qty - a.qty);
}

function monthLabel(key) {
  const [jy, jm] = String(key).split('-').map(Number);
  return `${MONTHS[(jm || 1) - 1] || ''} ${jy || ''}`.trim();
}

function rangeDayCount(from, to) {
  return Math.max(1, Math.round((jalaliToDate(to) - jalaliToDate(from)) / 86400000) + 1);
}

function bucketize(sales, from, to) {
  const dayCount = rangeDayCount(from, to);
  const totalOf = (s) => num(s.total, 0);

  if (dayCount <= 45) {
    const byDay = new Map();
    for (const s of sales) {
      const cur = byDay.get(s.date) || { label: `${fmtDateShort(s.date)} (${weekdayOf(s.date)})`, count: 0, revenue: 0 };
      cur.count += 1;
      cur.revenue = roundToman(cur.revenue + totalOf(s));
      byDay.set(s.date, cur);
    }
    const rows = [];
    let d = from;
    while (d <= to) {
      rows.push(byDay.get(d) || { label: `${fmtDateShort(d)} (${weekdayOf(d)})`, count: 0, revenue: 0 });
      d = addDaysJalali(d, 1);
    }
    const active = rows.filter((x) => x.count > 0);
    const totalRev = rows.reduce((a, x) => a + x.revenue, 0);
    const best = rows.reduce((m, x) => (x.revenue > (m?.revenue || 0) ? x : m), null);
    return {
      granularity: 'day', rows, activeCount: active.length, groupLabel: 'روز',
      avgPerActive: active.length ? roundToman(totalRev / active.length) : 0,
      bestLabel: best && best.revenue > 0 ? best.label : '—',
    };
  }

  const byMonth = new Map();
  for (const s of sales) {
    const key = String(s.date).slice(0, 7);
    const cur = byMonth.get(key) || { label: monthLabel(key), count: 0, revenue: 0 };
    cur.count += 1;
    cur.revenue = roundToman(cur.revenue + totalOf(s));
    byMonth.set(key, cur);
  }
  const rows = [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  const totalRev = rows.reduce((a, x) => a + x.revenue, 0);
  const best = rows.reduce((m, x) => (x.revenue > (m?.revenue || 0) ? x : m), null);
  return {
    granularity: 'month', rows, activeCount: rows.length, groupLabel: 'ماه',
    avgPerActive: rows.length ? roundToman(totalRev / rows.length) : 0,
    bestLabel: best && best.revenue > 0 ? best.label : '—',
  };
}

const SALES_COLUMNS = [
  { header: 'ردیف', key: 'idx', width: 6, numFmt: NUM_FMT.int, align: 'left' },
  { header: 'تاریخ', key: 'date', width: 12 },
  { header: 'ساعت', key: 'time', width: 9 },
  { header: 'مشتری', key: 'customer', width: 16 },
  { header: 'اقلام فروش', key: 'items', width: 44, wrap: true },
  { header: 'تعداد قلم', key: 'qty', width: 10, numFmt: NUM_FMT.int, align: 'left', total: true },
  { header: 'نقدی (تومان)', key: 'cash', width: 15, numFmt: NUM_FMT.money, total: true },
  { header: 'کارت‌خوان (تومان)', key: 'card', width: 16, numFmt: NUM_FMT.money, total: true },
  { header: 'نسیه (تومان)', key: 'credit', width: 14, numFmt: NUM_FMT.money, total: true },
  { header: 'مبلغ کل (تومان)', key: 'total', width: 17, numFmt: NUM_FMT.money, total: true },
];

const salesRows = (sales) => sortSalesAsc(sales).map((s, i) => {
  const pay = paymentsOf(s);
  return {
    idx: i + 1,
    date: s.date,
    time: s.time || '',
    customer: s.customer?.name || '—',
    items: (s.items || []).map((it) => `${it.foodName} ×${num(it.qty, 0)}`).join('، '),
    qty: itemCount(s),
    cash: pay.cash,
    card: pay.card,
    credit: pay.credit,
    total: num(s.total, 0),
  };
});

const csvOf = (columns) => columns
  .filter((c) => c.key !== 'idx')
  .map((c) => ({ label: c.header || c.label || c.key, key: c.key }));

const csvRowsIdx = (rows) => rows.map(({ idx, ...rest }) => rest);

/** ردیف «سهم از درآمد» با فرمول واقعی به سطر جمع */
function fillShareFormulas(sheet, { shareCol = 4, totalCol = 3, firstDataRow, lastDataRow }) {
  const totalRow = lastDataRow + 1;
  const letter = (n) => String.fromCharCode(64 + n); // ستون‌های A..Z کافی است
  for (let i = firstDataRow; i <= lastDataRow; i += 1) {
    const cellRef = sheet.ws.getCell(i, shareCol);
    cellRef.value = { formula: `IF($${letter(totalCol)}$${totalRow}=0,0,${letter(totalCol)}${i}/$${letter(totalCol)}$${totalRow})` };
    cellRef.numFmt = NUM_FMT.percent;
  }
  const shareTotal = sheet.ws.getCell(totalRow, shareCol);
  shareTotal.value = { formula: `IF($${letter(totalCol)}$${totalRow}=0,0,SUM(${letter(shareCol)}${firstDataRow}:${letter(shareCol)}${lastDataRow}))` };
  shareTotal.numFmt = NUM_FMT.percent;
}

/* ---------- تصویر نمودار (только مرورگر) ---------- */

async function chartPng(config, { width = 760, height = 320 } = {}) {
  if (typeof document === 'undefined' || !globalThis.Chart) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.cssText = 'position:fixed;right:-10000px;top:0;background:#fff';
  document.body.appendChild(canvas);
  try {
    const chart = new globalThis.Chart(canvas.getContext('2d'), config);
    await new Promise((r) => setTimeout(r, 140));
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    chart.destroy();
    if (!blob) return null;
    return await blob.arrayBuffer();
  } catch {
    return null;
  } finally {
    canvas.remove();
  }
}

async function embedChart(wb, ws, config, anchor, size) {
  const buffer = await chartPng(config, size);
  if (!buffer) return false;
  const m = /^([A-Z]+)(\d+)$/.exec(anchor);
  const col = m ? [...m[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : 0;
  const row = m ? Number(m[2]) - 1 : 0;
  const imgId = wb.addImage({ buffer, extension: 'png' });
  ws.addImage(imgId, { tl: { col, row }, ext: { width: size?.width || 640, height: size?.height || 300 } });
  return true;
}

/* ---------- برگه سود و زیان با فرمول‌های واقعی ---------- */

function buildProfitSheet(wb, { from, to, pl, name, title }) {
  const colCount = 2;
  const ws = wb.addWorksheet(name);
  paintBrandHeader(ws, { title, subtitle: `دوره ${rangeLabel(from, to)}`, colCount, brandName: brandName() });

  let r = 4;
  sectionHead(ws, r, colCount, 'خلاصه آماری');
  r += 1;
  const kpiStart = r;
  const kpiDefs = [
    { label: 'تعداد سند فروش', numFmt: NUM_FMT.int },
    { label: 'درآمد خالص فروش', numFmt: NUM_FMT.money },
    { label: 'سود ناخالص', numFmt: NUM_FMT.money },
    { label: 'سود خالص', numFmt: NUM_FMT.money },
    { label: 'حاشیه سود خالص', numFmt: NUM_FMT.percent },
  ];
  for (const k of kpiDefs) { kpiRow(ws, r, colCount, k.label, undefined, k.numFmt, 'calc'); r += 1; }
  ws.getRow(r).height = 6;
  r += 1;
  sectionHead(ws, r, colCount, 'محاسبات سود (فرمول‌های واقعی Excel)');
  r += 1;

  const rowDefs = [
    { key: 'gross', label: 'جمع فروش (بدون تخفیف)', raw: pl.grossSales, numFmt: NUM_FMT.money, kind: 'input' },
    { key: 'discount', label: 'تخفیفات', raw: pl.discount, numFmt: NUM_FMT.money, kind: 'input' },
    { key: 'revenue', label: 'درآمد خالص فروش', formula: '{gross}-{discount}', numFmt: NUM_FMT.money, kind: 'calc' },
    { key: 'cogs', label: 'بهای تمام‌شده کالای فروخته‌شده', raw: pl.cogs, numFmt: NUM_FMT.money, kind: 'input' },
    { key: 'grossProfit', label: 'سود ناخالص', formula: '{revenue}-{cogs}', numFmt: NUM_FMT.money, kind: 'calc' },
    { key: 'waste', label: 'ضایعات (ارزش ریالی)', raw: pl.waste, numFmt: NUM_FMT.money, kind: 'input' },
    { key: 'exp', label: 'مجموع هزینه‌ها', raw: pl.expensesTotal, numFmt: NUM_FMT.money, kind: 'input' },
    { key: 'net', label: 'سود خالص', formula: '{grossProfit}-{waste}-{exp}', numFmt: NUM_FMT.money, kind: 'total' },
    { key: 'grossMargin', label: 'حاشیه سود ناخالص', formula: 'IF({revenue}=0,0,{grossProfit}/{revenue})', numFmt: NUM_FMT.percent, kind: 'calc' },
    { key: 'netMargin', label: 'حاشیه سود خالص', formula: 'IF({revenue}=0,0,{net}/{revenue})', numFmt: NUM_FMT.percent, kind: 'calc' },
  ];

  const addr = {};
  let cursor = r;
  for (const d of rowDefs) { addr[d.key] = cursor; cursor += 1; }
  const cell = (key) => `$B$${addr[key]}`;
  const expand = (f) => f.replace(/\{(\w+)\}/g, (_, key) => cell(key));

  const kpiFormulas = [
    { raw: pl.salesCount },
    { formula: expand('{revenue}') },
    { formula: expand('{grossProfit}') },
    { formula: expand('{net}') },
    { formula: expand('{netMargin}') },
  ];
  kpiFormulas.forEach((k, i) => {
    const vc = ws.getCell(kpiStart + i, 2);
    vc.value = k.raw != null ? k.raw : { formula: k.formula };
  });

  for (const d of rowDefs) {
    const rr = addr[d.key];
    const vc = kpiRow(ws, rr, colCount, d.label, undefined, d.numFmt, d.kind);
    vc.value = d.raw != null ? d.raw : { formula: expand(d.formula) };
  }

  ws.getColumn(1).width = 46;
  ws.getColumn(2).width = 26;

  const noteRow = addr.netMargin + 2;
  if (colCount > 1) ws.mergeCells(noteRow, 1, noteRow, colCount);
  const nc = ws.getCell(noteRow, 1);
  nc.value = 'ردیف‌های سبز (محاسباتی) و کرم‌رنگ (جمع) با فرمول واقعی Excel ساخته شده‌اند؛ مقادیر را می‌توانید در سلول‌ها ویرایش و بازبینی کنید.';
  nc.font = { name: FONT, size: 8, italic: true, color: { argb: '7D8C85' } };
  nc.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
  ws.getRow(noteRow).height = 30;

  ws.views = [{ rightToLeft: true, showGridLines: false, state: 'frozen', ySplit: 2 }];
  ws.pageSetup = {
    orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1,
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 },
    printArea: `A1:B${noteRow}`,
    printTitlesRow: '1:2',
    showGridLines: false, showRowColHeaders: false,
  };
  ws.headerFooter = { oddHeader: `&LD&8${BRAND}&R&8تاریخ: &D`, oddFooter: '&C&8صفحه &P از &N' };
  return ws;
}

/* ---------- سازنده‌های هر گزارش (هر کدام { primary } برمی‌گردانند) ---------- */

async function buildManagement(wb, { from, to, charts, ctx }) {
  const pl = await profitLoss(from, to);
  const sales = await listSales({ from, to });
  if (pl.salesCount === 0 && pl.expensesTotal === 0) {
    throw new Error('در این بازه هیچ داده‌ای (فروش یا هزینه) ثبت نشده است؛ بازه دیگری انتخاب کنید');
  }

  buildProfitSheet(wb, { from, to, pl, name: 'خلاصه مدیریتی', title: 'گزارش جامع مدیریتی' });

  const bk = bucketize(sales, from, to);
  const trend = addTableSheet(wb, {
    name: bk.granularity === 'day' ? 'روند روزانه' : 'روند ماهانه',
    title: bk.granularity === 'day' ? 'روند فروش روزانه' : 'روند فروش ماهانه',
    subtitle: `دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: [
      { header: 'بازه', key: 'label', width: 22 },
      { header: 'تعداد فروش', key: 'count', width: 12, numFmt: NUM_FMT.int, align: 'left', total: true },
      { header: 'فروش (تومان)', key: 'revenue', width: 22, numFmt: NUM_FMT.money, total: true },
    ],
    rows: bk.rows,
    summary: [
      { label: bk.granularity === 'day' ? 'روزهای دارای فروش' : 'ماه‌های دارای فروش', value: bk.activeCount, numFmt: NUM_FMT.int },
      { label: `میانگین فروش هر ${bk.groupLabel}`, value: bk.avgPerActive, numFmt: NUM_FMT.money },
      { label: 'بهترین بازه', value: bk.bestLabel },
    ],
    printLastCol: charts ? 'K' : undefined,
  });
  if (charts) {
    await embedChart(wb, trend.ws, {
      type: 'line',
      data: {
        labels: bk.rows.map((x) => x.label),
        datasets: [{ label: 'فروش (تومان)', data: bk.rows.map((x) => x.revenue), borderColor: CH_GOLD, backgroundColor: 'rgba(212,160,23,.15)', fill: true, tension: 0.35, borderWidth: 2 }],
      },
      options: {
        plugins: { legend: { display: false }, title: { display: true, text: 'روند فروش در دوره', font: { family: FONT } } },
        scales: { y: { ticks: { callback: (v) => Number(v).toLocaleString('en-US') } } },
      },
    }, 'E5', { width: 640, height: 300 });
  }

  const tops = foodsBreakdown(sales).slice(0, 10);
  const topSheet = addTableSheet(wb, {
    name: 'پرفروش‌ترین‌ها',
    title: 'پرفروش‌ترین غذاها',
    subtitle: `۱۰ قلم برتر — دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: [
      { header: 'غذا', key: 'name', width: 36 },
      { header: 'تعداد فروش', key: 'qty', width: 13, numFmt: NUM_FMT.int, align: 'left', total: true },
      { header: 'درآمد (تومان)', key: 'revenue', width: 22, numFmt: NUM_FMT.money, total: true },
      { header: 'سهم از درآمد', key: 'share', width: 13, numFmt: NUM_FMT.percent, align: 'left' },
    ],
    rows: tops.map((t) => ({ ...t, share: null })),
    summary: tops.length ? [
      { label: 'مجموع تعداد فروش ۱۰ قلم برتر', value: roundToman(tops.reduce((a, x) => a + x.qty, 0)), numFmt: NUM_FMT.int },
      { label: 'درآمد ۱۰ قلم برتر', value: roundToman(tops.reduce((a, x) => a + x.revenue, 0)), numFmt: NUM_FMT.money },
    ] : [],
    printLastCol: charts ? 'L' : undefined,
  });
  if (tops.length) fillShareFormulas(topSheet, { shareCol: 4, totalCol: 3, ...topSheet });
  if (charts && tops.length) {
    await embedChart(wb, topSheet.ws, {
      type: 'bar',
      data: {
        labels: tops.map((t) => t.name),
        datasets: [{ label: 'درآمد (تومان)', data: tops.map((t) => t.revenue), backgroundColor: CH_GREEN }],
      },
      options: {
        indexAxis: 'y',
        plugins: { legend: { display: false }, title: { display: true, text: 'درآمد ۱۰ قلم برتر', font: { family: FONT } } },
        scales: { x: { ticks: { callback: (v) => Number(v).toLocaleString('en-US') } } },
      },
    }, 'F5', { width: 660, height: 360 });
  }

  const rows = salesRows(sales);
  addTableSheet(wb, {
    name: 'ریز فروش',
    title: 'ریز فروش دوره',
    subtitle: `${pl.salesCount} سند — دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: SALES_COLUMNS,
    rows,
  });
  ctx.primary = { name: 'ریز فروش', columns: csvOf(SALES_COLUMNS), rows: csvRowsIdx(rows) };
}

async function buildSales(wb, { from, to, ctx }) {
  const pl = await profitLoss(from, to);
  if (pl.salesCount === 0) throw new Error('در این بازه فروشی ثبت نشده است؛ بازه دیگری انتخاب کنید');
  const sales = await listSales({ from, to });
  const rows = salesRows(sales);
  addTableSheet(wb, {
    name: 'فروش',
    title: 'گزارش فروش',
    subtitle: `${pl.salesCount} سند — دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: SALES_COLUMNS,
    rows,
    summary: [
      { label: 'تعداد سند فروش', value: pl.salesCount, numFmt: NUM_FMT.int },
      { label: 'مبلغ کل فروش (خالص)', value: pl.revenue, numFmt: NUM_FMT.money },
      { label: 'نقدی دریافتی', value: pl.payments.cash, numFmt: NUM_FMT.money },
      { label: 'کارت‌خوان', value: pl.payments.card, numFmt: NUM_FMT.money },
      { label: 'نسیه (دریافت‌نشده)', value: pl.payments.credit, numFmt: NUM_FMT.money },
    ],
  });
  ctx.primary = { name: 'فروش', columns: csvOf(SALES_COLUMNS), rows: csvRowsIdx(rows) };
}

async function buildProfitLoss(wb, { from, to, ctx }) {
  const pl = await profitLoss(from, to);
  if (pl.salesCount === 0 && pl.expensesTotal === 0) {
    throw new Error('در این بازه هیچ داده‌ای (فروش یا هزینه) ثبت نشده است؛ بازه دیگری انتخاب کنید');
  }
  buildProfitSheet(wb, { from, to, pl, name: 'سود و زیان', title: 'گزارش سود و زیان' });
  ctx.primary = {
    name: 'سود و زیان',
    columns: [{ label: 'عنوان', key: 'label' }, { label: 'مبلغ (تومان)', key: 'value' }],
    rows: [
      { label: 'تعداد سند فروش', value: pl.salesCount },
      { label: 'جمع فروش (بدون تخفیف)', value: pl.grossSales },
      { label: 'تخفیفات', value: pl.discount },
      { label: 'درآمد خالص فروش', value: pl.revenue },
      { label: 'بهای تمام‌شده', value: pl.cogs },
      { label: 'سود ناخالص', value: roundToman(pl.revenue - pl.cogs) },
      { label: 'ضایعات (ارزش)', value: pl.waste },
      { label: 'مجموع هزینه‌ها', value: pl.expensesTotal },
      { label: 'سود خالص', value: roundToman(pl.revenue - pl.cogs - pl.waste - pl.expensesTotal) },
    ],
  };
}

async function buildExpenses(wb, { from, to, ctx }) {
  const expenses = await listExpenses({ from, to });
  if (!expenses.length) throw new Error('در این بازه هزینه‌ای ثبت نشده است؛ بازه دیگری انتخاب کنید');
  const total = roundToman(expenses.reduce((a, e) => a + num(e.amount, 0), 0));

  const byCat = new Map();
  for (const e of expenses) {
    const cur = byCat.get(e.category) || { name: e.category, count: 0, amount: 0 };
    cur.count += 1;
    cur.amount = roundToman(cur.amount + num(e.amount, 0));
    byCat.set(e.category, cur);
  }
  const catRows = [...byCat.values()].sort((a, b) => b.amount - a.amount);
  const catCols = [
    { header: 'دسته هزینه', key: 'name', width: 26 },
    { header: 'تعداد سند', key: 'count', width: 11, numFmt: NUM_FMT.int, align: 'left', total: true },
    { header: 'مبلغ (تومان)', key: 'amount', width: 20, numFmt: NUM_FMT.money, total: true },
    { header: 'سهم از کل', key: 'share', width: 12, numFmt: NUM_FMT.percent, align: 'left' },
  ];
  const catSheet = addTableSheet(wb, {
    name: 'تفکیک دسته',
    title: 'هزینه‌ها به تفکیک دسته',
    subtitle: `دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: catCols,
    rows: catRows.map((x) => ({ ...x, share: null })),
    summary: [
      { label: 'تعداد سند هزینه', value: expenses.length, numFmt: NUM_FMT.int },
      { label: 'مجموع هزینه‌ها', value: total, numFmt: NUM_FMT.money },
    ],
  });
  fillShareFormulas(catSheet, { shareCol: 4, totalCol: 3, ...catSheet });

  const detailRows = expenses.map((e) => ({
    date: e.date,
    category: e.category,
    description: e.description || '—',
    source: e.source === 'card' ? 'حساب بانکی' : 'صندوق',
    amount: num(e.amount, 0),
  }));
  const detailCols = [
    { header: 'تاریخ', key: 'date', width: 12 },
    { header: 'دسته', key: 'category', width: 18 },
    { header: 'شرح', key: 'description', width: 46, wrap: true },
    { header: 'منبع پرداخت', key: 'source', width: 14 },
    { header: 'مبلغ (تومان)', key: 'amount', width: 18, numFmt: NUM_FMT.money, total: true },
  ];
  addTableSheet(wb, {
    name: 'ریز هزینه‌ها',
    title: 'ریز هزینه‌ها',
    subtitle: `${expenses.length} سند — دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: detailCols,
    rows: detailRows,
  });
  ctx.primary = { name: 'ریز هزینه‌ها', columns: csvOf(detailCols), rows: detailRows };
}

async function buildCashbox(wb, { from, to, ctx }) {
  const rep = await cashReport(from, to);
  if (!rep.count) throw new Error('در این بازه گردش صندوق ثبت نشده است؛ بازه دیگری انتخاب کنید');

  const colCount = 2;
  const ws = wb.addWorksheet('خلاصه صندوق');
  paintBrandHeader(ws, { title: 'گزارش صندوق', subtitle: `دوره ${rangeLabel(from, to)}`, colCount, brandName: brandName() });
  let r = 4;
  sectionHead(ws, r, colCount, 'خلاصه آماری');
  r += 1;
  const kpiStart = r;
  const kpiDefs = [
    { label: 'مانده ابتدای دوره', numFmt: NUM_FMT.money },
    { label: 'ورودی دوره', numFmt: NUM_FMT.money },
    { label: 'خروجی دوره', numFmt: NUM_FMT.money },
    { label: 'مانده پایان دوره', numFmt: NUM_FMT.money },
  ];
  for (const k of kpiDefs) { kpiRow(ws, r, colCount, k.label, undefined, k.numFmt, 'calc'); r += 1; }
  ws.getRow(r).height = 6;
  r += 1;
  sectionHead(ws, r, colCount, 'محاسبات (فرمول‌های واقعی Excel)');
  r += 1;

  const rowDefs = [
    { key: 'opening', label: 'مانده ابتدای دوره', raw: rep.opening, numFmt: NUM_FMT.money, kind: 'input' },
    { key: 'in', label: 'مجموع ورودی دوره', raw: rep.inTotal, numFmt: NUM_FMT.money, kind: 'input' },
    { key: 'out', label: 'مجموع خروجی دوره', raw: rep.outTotal, numFmt: NUM_FMT.money, kind: 'input' },
    { key: 'net', label: 'گردش خالص (ورودی − خروجی)', formula: '{in}-{out}', numFmt: NUM_FMT.money, kind: 'calc' },
    { key: 'closing', label: 'مانده پایان دوره', formula: '{opening}+{in}-{out}', numFmt: NUM_FMT.money, kind: 'total' },
  ];
  const addr = {};
  let cursor = r;
  for (const d of rowDefs) { addr[d.key] = cursor; cursor += 1; }
  const cell = (key) => `$B$${addr[key]}`;
  const expand = (f) => f.replace(/\{(\w+)\}/g, (_, key) => cell(key));

  const kpiRefs = [cell('opening'), cell('in'), cell('out'), cell('closing')];
  kpiRefs.forEach((ref, i) => { ws.getCell(kpiStart + i, 2).value = { formula: ref }; });

  for (const d of rowDefs) {
    const rr = addr[d.key];
    const vc = kpiRow(ws, rr, colCount, d.label, undefined, d.numFmt, d.kind);
    vc.value = d.raw != null ? d.raw : { formula: expand(d.formula) };
  }
  ws.getColumn(1).width = 44;
  ws.getColumn(2).width = 26;
  ws.views = [{ rightToLeft: true, showGridLines: false, state: 'frozen', ySplit: 2 }];
  const endRow = addr.closing + 1;
  ws.pageSetup = {
    orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1,
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 },
    printArea: `A1:B${endRow}`,
    printTitlesRow: '1:2',
    showGridLines: false, showRowColHeaders: false,
  };
  ws.headerFooter = { oddHeader: `&LD&8${BRAND}&R&8تاریخ: &D`, oddFooter: '&C&8صفحه &P از &N' };

  const dayRows = rep.byDay.map((d) => ({ date: d.date, in: num(d.in, 0), out: num(d.out, 0), net: num(d.net, 0) }));
  const dayCols = [
    { header: 'تاریخ', key: 'date', width: 12 },
    { header: 'ورودی (تومان)', key: 'in', width: 18, numFmt: NUM_FMT.money, total: true },
    { header: 'خروجی (تومان)', key: 'out', width: 18, numFmt: NUM_FMT.money, total: true },
    { header: 'خالص (تومان)', key: 'net', width: 18, numFmt: NUM_FMT.money, total: true },
  ];
  addTableSheet(wb, {
    name: 'گردش روزانه',
    title: 'گردش روزانه صندوق',
    subtitle: `دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: dayCols,
    rows: dayRows,
  });

  const catSheet = (name, title, rows2) => addTableSheet(wb, {
    name, title,
    subtitle: `دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: [
      { header: 'دسته', key: 'name', width: 28 },
      { header: 'مبلغ (تومان)', key: 'amount', width: 20, numFmt: NUM_FMT.money, total: true },
    ],
    rows: rows2,
  });
  if (rep.byCategoryIn.length) catSheet('ورودی‌ها', 'ورودی‌های صندوق به تفکیک دسته', rep.byCategoryIn);
  if (rep.byCategoryOut.length) catSheet('خروجی‌ها', 'خروجی‌های صندوق به تفکیک دسته', rep.byCategoryOut);

  if (rep.terminals?.length) {
    addTableSheet(wb, {
      name: 'کارت‌خوان‌ها',
      title: 'فروش کارت‌خوان به تفکیک دستگاه',
      subtitle: `دوره ${rangeLabel(from, to)}`,
      brandName: brandName(),
      columns: [
        { header: 'دستگاه', key: 'name', width: 24 },
        { header: 'تعداد فروش', key: 'count', width: 12, numFmt: NUM_FMT.int, align: 'left', total: true },
        { header: 'مبلغ (تومان)', key: 'amount', width: 20, numFmt: NUM_FMT.money, total: true },
      ],
      rows: rep.terminals.map((t) => ({ name: t.name, count: t.count, amount: t.amount })),
    });
  }
  ctx.primary = { name: 'گردش روزانه', columns: csvOf(dayCols), rows: dayRows };
}

async function buildTopFoods(wb, { from, to, charts, ctx }) {
  const sales = await listSales({ from, to });
  if (!sales.length) throw new Error('در این بازه فروشی ثبت نشده است؛ بازه دیگری انتخاب کنید');
  const tops = foodsBreakdown(sales);
  const cols = [
    { header: 'غذا', key: 'name', width: 36 },
    { header: 'تعداد فروش', key: 'qty', width: 13, numFmt: NUM_FMT.int, align: 'left', total: true },
    { header: 'درآمد (تومان)', key: 'revenue', width: 22, numFmt: NUM_FMT.money, total: true },
    { header: 'سهم از درآمد', key: 'share', width: 13, numFmt: NUM_FMT.percent, align: 'left' },
  ];
  const sheet = addTableSheet(wb, {
    name: 'پرفروش‌ترین‌ها',
    title: 'پرفروش‌ترین غذاها',
    subtitle: `${tops.length} قلم — دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: cols,
    rows: tops.map((t) => ({ ...t, share: null })),
    summary: [
      { label: 'تعداد اقلام فروخته‌شده', value: roundToman(tops.reduce((a, x) => a + x.qty, 0)), numFmt: NUM_FMT.int },
      { label: 'کل درآمد دوره', value: roundToman(tops.reduce((a, x) => a + x.revenue, 0)), numFmt: NUM_FMT.money },
    ],
    printLastCol: charts ? 'L' : undefined,
  });
  fillShareFormulas(sheet, { shareCol: 4, totalCol: 3, ...sheet });
  if (charts) {
    const top12 = tops.slice(0, 12);
    await embedChart(wb, sheet.ws, {
      type: 'bar',
      data: {
        labels: top12.map((t) => t.name),
        datasets: [{ label: 'درآمد (تومان)', data: top12.map((t) => t.revenue), backgroundColor: CH_GREEN }],
      },
      options: {
        indexAxis: 'y',
        plugins: { legend: { display: false }, title: { display: true, text: 'درآمد ۱۲ قلم برتر', font: { family: FONT } } },
        scales: { x: { ticks: { callback: (v) => Number(v).toLocaleString('en-US') } } },
      },
    }, 'F5', { width: 660, height: 420 });
  }
  ctx.primary = {
    name: 'پرفروش‌ترین‌ها',
    columns: [{ label: 'غذا', key: 'name' }, { label: 'تعداد فروش', key: 'qty' }, { label: 'درآمد (تومان)', key: 'revenue' }],
    rows: tops,
  };
}

async function buildInventory(wb, { ctx }) {
  const ingredients = await listIngredients();
  if (!ingredients.length) throw new Error('ماده اولیه‌ای ثبت نشده است؛ ابتدا انبار را تکمیل کنید');
  const cols = [
    { header: 'ماده اولیه', key: 'name', width: 32 },
    { header: 'واحد پایه', key: 'baseUnit', width: 10 },
    { header: 'موجودی', key: 'stock', width: 12, numFmt: NUM_FMT.int, align: 'left' },
    { header: 'میانگین موزون (تومان)', key: 'wac', width: 19, numFmt: NUM_FMT.money, align: 'left' },
    { header: 'ارزش موجودی (تومان)', key: 'value', width: 22, numFmt: NUM_FMT.money, total: true },
    { header: 'حد بحرانی', key: 'minStock', width: 11, numFmt: NUM_FMT.int, align: 'left' },
    { header: 'وضعیت', key: 'status', width: 12 },
  ];
  const sheet = addTableSheet(wb, {
    name: 'انبار',
    title: 'گزارش انبار و موجودی',
    subtitle: 'موجودی فعلی مواد اولیه (لحظه تولید گزارش)',
    brandName: brandName(),
    columns: cols,
    rows: ingredients.map((i) => ({
      name: i.name,
      baseUnit: i.baseUnit || '—',
      stock: num(i.stock, 0),
      wac: num(i.wac, 0),
      value: null, // فرمول واقعی: موجودی × میانگین موزون
      minStock: num(i.minStock, 0),
      status: num(i.minStock, 0) > 0 && num(i.stock, 0) <= num(i.minStock, 0) ? 'کم‌موجود' : 'موجود',
    })),
    summary: [
      { label: 'تعداد مواد اولیه', value: ingredients.length, numFmt: NUM_FMT.int },
      { label: 'مواد کم‌موجود', value: ingredients.filter((i) => num(i.minStock, 0) > 0 && num(i.stock, 0) <= num(i.minStock, 0)).length, numFmt: NUM_FMT.int },
    ],
  });
  // ارزش موجودی با فرمول واقعی (C×D) برای بازبینی حسابدار
  for (let i = sheet.firstDataRow; i <= sheet.lastDataRow; i += 1) {
    const vc = sheet.ws.getCell(i, 5);
    vc.value = { formula: `C${i}*D${i}` };
    vc.numFmt = NUM_FMT.money;
  }
  ctx.primary = {
    name: 'انبار',
    columns: csvOf(cols).filter((c) => c.key !== 'value').concat([{ label: 'ارزش (تومان)', key: 'value' }]),
    rows: ingredients.map((i) => ({
      name: i.name, baseUnit: i.baseUnit || '—', stock: num(i.stock, 0), wac: num(i.wac, 0),
      value: roundToman(num(i.stock, 0) * num(i.wac, 0)),
      minStock: num(i.minStock, 0),
      status: num(i.minStock, 0) > 0 && num(i.stock, 0) <= num(i.minStock, 0) ? 'کم‌موجود' : 'موجود',
    })),
  };
}

async function buildDebtors(wb, { from, to, ctx }) {
  const { sales } = await outstandingCredits();
  const inRange = sales.filter((s) => (!from || s.date >= from) && (!to || s.date <= to));
  if (!inRange.length) throw new Error('در این بازه طلب نسیهٔ بازی ثبت نشده است');
  const map = new Map();
  for (const s of inRange) {
    const key = s.customer?.phone || s.customer?.name || 'بدون نام';
    const cur = map.get(key) || { name: s.customer?.name || 'بدون نام', phone: s.customer?.phone || '—', count: 0, last: '', credit: 0 };
    cur.count += 1;
    cur.credit = roundToman(cur.credit + num(s.creditRemaining, 0));
    if (String(s.date) > String(cur.last)) cur.last = s.date;
    map.set(key, cur);
  }
  const rows = [...map.values()].sort((a, b) => b.credit - a.credit);
  const cols = [
    { header: 'مشتری', key: 'name', width: 22 },
    { header: 'تلفن', key: 'phone', width: 15 },
    { header: 'تعداد اسناد', key: 'count', width: 11, numFmt: NUM_FMT.int, align: 'left', total: true },
    { header: 'آخرین فروش', key: 'last', width: 12 },
    { header: 'طلب باقی‌مانده (تومان)', key: 'credit', width: 22, numFmt: NUM_FMT.money, total: true },
  ];
  addTableSheet(wb, {
    name: 'بدهکاران',
    title: 'طلب‌های نسیهٔ باز',
    subtitle: `دوره ${rangeLabel(from, to)}`,
    brandName: brandName(),
    columns: cols,
    rows,
    summary: [
      { label: 'تعداد بدهکاران', value: rows.length, numFmt: NUM_FMT.int },
      { label: 'مجموع طلب‌ها', value: roundToman(rows.reduce((a, x) => a + x.credit, 0)), numFmt: NUM_FMT.money },
    ],
  });
  ctx.primary = { name: 'بدهکاران', columns: csvOf(cols), rows };
}

/* ---------- فهرست انواع گزارش و درگاه خروجی ---------- */

export const REPORT_TYPES = [
  { id: 'management', label: 'گزارش جامع مدیریتی', file: 'گزارش-جامع', charts: true,
    desc: 'فروش، درآمد، هزینه‌ها، سود خالص، حاشیه سود، پرفروش‌ترین‌ها و روند دوره (روزانه/ماهانه) — با فرمول‌های زنده Excel' },
  { id: 'sales', label: 'گزارش فروش', file: 'فروش', charts: false,
    desc: 'ریز فروش دوره با جمع نقدی/کارت‌خوان/نسیه و خلاصه آماری (جمع‌ها با فرمول SUM)' },
  { id: 'profitloss', label: 'سود و زیان', file: 'سود-و-زیان', charts: false,
    desc: 'محاسبه رسمی سود از درآمد تا سود خالص و حاشیه‌ها — فرمول‌های واقعی Excel برای بازبینی حسابدار' },
  { id: 'expenses', label: 'هزینه‌ها', file: 'هزینه‌ها', charts: false,
    desc: 'تفکیک هزینه‌ها به دسته (با سهم از کل) + ریز اسناد هزینه دوره' },
  { id: 'cashbox', label: 'صندوق و دخل', file: 'صندوق', charts: false,
    desc: 'مانده ابتدا/پایان دوره با فرمول، گردش روزانه، ورودی/خروجی به تفکیک دسته و کارت‌خوان‌ها' },
  { id: 'topfoods', label: 'پرفروش‌ترین غذاها', file: 'پرفروش‌ترین‌ها', charts: true,
    desc: 'همه اقلام فروخته‌شده با تعداد و درآمد؛ سهم از درآمد با فرمول + نمودار میله‌ای' },
  { id: 'inventory', label: 'موجودی انبار', file: 'انبار', charts: false,
    desc: 'موجودی و ارزش میانگین موزون همه مواد اولیه (ارزش با فرمول C×D) و وضعیت کم‌موجود' },
  { id: 'debtors', label: 'طلب‌های نسیه', file: 'نسیه', charts: false,
    desc: 'فهرست بدهکاران باز به تفکیک مشتری با جمع طلب‌ها (فرمول SUM)' },
];

const BUILDERS = {
  management: buildManagement,
  sales: buildSales,
  profitloss: buildProfitLoss,
  expenses: buildExpenses,
  cashbox: buildCashbox,
  topfoods: buildTopFoods,
  inventory: buildInventory,
  debtors: buildDebtors,
};

const RANGE_RE = /^\d{4}-\d{2}-\d{2}$/;

function resolveRange(typeId, from, to) {
  const needsRange = typeId !== 'inventory';
  if (!needsRange) return { from: from || '', to: to || '' };
  const m = currentJalaliMonth();
  const f = from || m.from;
  const t = to || m.to;
  if (!RANGE_RE.test(f) || !RANGE_RE.test(t)) {
    throw new Error('فرمت تاریخ نامعتبر است؛ از انتخابگر تاریخ استفاده کنید');
  }
  if (f > t) throw new Error('«از تاریخ» نمی‌تواند بعد از «تا تاریخ» باشد');
  return { from: f, to: t };
}

/**
 * ساخت ورک‌بوک گزارش (بدون دانلود) — برای تست و پیش‌نمایش
 * @returns {{wb: Workbook, filename: string, primary: {name:string, columns:Array, rows:Array}}}
 */
export async function buildReport(typeId, { from, to, charts } = {}) {
  const def = REPORT_TYPES.find((t) => t.id === typeId);
  if (!def) throw new Error('نوع گزارش انتخاب‌شده نامعتبر است');
  const range = resolveRange(typeId, from, to);
  const withCharts = charts === undefined ? !!def.charts : charts !== false;
  const wb = await composeWorkbook();
  const ctx = { primary: null };
  await BUILDERS[typeId](wb, { ...range, charts: withCharts, ctx });
  const stamp = new Date().toLocaleString('fa-IR');
  wb.title = `${def.label} — ${stamp}`;
  return {
    wb,
    filename: smartFileName(def.file, range.from, range.to, 'xlsx'),
    primary: ctx.primary,
    def,
    range,
  };
}

/** ساخت و دانلود فایل Excel */
export async function exportReport(typeId, opts = {}) {
  const { wb, filename } = await buildReport(typeId, opts);
  await saveWorkbook(wb, filename);
  return { filename };
}

/** ساخت و دانلود CSV خام (با BOM برای نمایش درست فارسی در Excel) */
export async function exportReportCsv(typeId, opts = {}) {
  const { filename, primary } = await buildReport(typeId, { ...opts, charts: false });
  const csvName = filename.replace(/\.xlsx$/, '.csv');
  downloadCsv(csvName, primary?.columns || [], primary?.rows || []);
  return { filename: csvName };
}


/* ============================================================
   خروجی PDF گزارش‌ها — همان داده‌های Excel، به‌صورت برگه A4 رسمی
   (بدون فرمول؛ برای حسابداری دقیق همان «دانلود Excel» را بگیرید)
   ============================================================ */

const faMoney = (n) => fmtMoney(num(n, 0));
const faInt = (n) => toFa(num(n, 0));
const faQty = (n) => fmtQty(num(n, 0));
const faPct = (part, total) => (total > 0 ? `${toFa(Math.round((part / total) * 100))}٪` : '۰٪');

const kpi = (label, value) => ({ label, value });
/** numFrom: از این اندیس ستون به بعد، تراز عددی (چپ به راست) اعمال می‌شود */
const tableBlock = (title, columns, rows, totals, numFrom = Infinity) => ({
  type: 'table',
  title,
  columns: columns.map((label, i) => ({ label, align: i >= numFrom ? 'num' : undefined })),
  rows,
  totals,
});

async function mgmtPdf({ from, to }) {
  const pl = await profitLoss(from, to);
  const sales = await listSales({ from, to });
  if (pl.salesCount === 0 && pl.expensesTotal === 0) {
    throw new Error('در این بازه هیچ داده‌ای (فروش یا هزینه) ثبت نشده است؛ بازه دیگری انتخاب کنید');
  }
  const foods = foodsBreakdown(sales);
  const top = foods.slice(0, 10);
  const totQty = top.reduce((a, t) => a + t.qty, 0);
  const totRev = top.reduce((a, t) => a + t.revenue, 0);
  return { blocks: [
    { type: 'kpis', items: [
      kpi('درآمد خالص فروش', `${faMoney(pl.revenue)} تومان`),
      kpi('سود خالص', `${faMoney(pl.profit.net)} تومان`),
      kpi('اسناد فروش', `${faInt(pl.salesCount)} سند`),
      kpi('مجموع هزینه‌ها', `${faMoney(pl.expensesTotal)} تومان`),
    ] },
    tableBlock('خلاصه مدیریتی', ['عنوان', 'مبلغ (تومان)'], [
      ['تعداد سند فروش', faInt(pl.salesCount)],
      ['جمع فروش (بدون تخفیف)', faMoney(pl.grossSales)],
      ['تخفیفات', faMoney(pl.discount)],
      ['درآمد خالص فروش', faMoney(pl.revenue)],
      ['بهای تمام‌شده', faMoney(pl.cogs)],
      ['سود ناخالص', faMoney(pl.profit.gross)],
      ['ضایعات (ارزش)', faMoney(pl.waste)],
      ['مجموع هزینه‌ها', faMoney(pl.expensesTotal)],
      ['سود خالص', faMoney(pl.profit.net)],
    ], undefined, 1),
    tableBlock('پرفروش‌ترین غذاها (۱۰ قلم)', ['غذا', 'تعداد فروش', 'درآمد (تومان)', 'سهم از درآمد'], top.map((t) => [t.name, faInt(t.qty), faMoney(t.revenue), faPct(t.revenue, pl.revenue)]),
      top.length ? ['جمع', faInt(totQty), faMoney(totRev), ''] : undefined, 1),
    { type: 'note', text: 'کامل‌ترین تحلیل (روند روزانه/ماهانه، فرمول‌های زنده و نمودارها) در «دانلود فایل Excel» موجود است.' },
  ] };
}

async function salesPdf({ from, to }) {
  const sales = await listSales({ from, to });
  if (!sales.length) throw new Error('در این بازه فروشی ثبت نشده است؛ بازه دیگری انتخاب کنید');
  const rows = sortSalesAsc(sales).map((s) => {
    const pay = paymentsOf(s);
    return [
      s.date, s.time || '—', s.customer?.name || '—',
      (s.items || []).map((it) => `${it.foodName} ×${num(it.qty, 0)}`).join('، '),
      num(itemCount(s), 0), pay.cash, pay.card, pay.credit, num(s.total, 0),
    ];
  });
  const sumCash = roundToman(rows.reduce((a, r) => a + r[5], 0));
  const sumCard = roundToman(rows.reduce((a, r) => a + r[6], 0));
  const sumCredit = roundToman(rows.reduce((a, r) => a + r[7], 0));
  const sumTotal = roundToman(rows.reduce((a, r) => a + r[8], 0));
  const sumItems = rows.reduce((a, r) => a + r[4], 0);
  const totals = ['جمع', '', '', '', sumItems, sumCash, sumCard, sumCredit, sumTotal];
  return { blocks: [
    { type: 'kpis', items: [
      kpi('تعداد اسناد فروش', `${faInt(sales.length)} سند`),
      kpi('مجموع اقلام', `${faInt(sumItems)} قلم`),
      kpi('نقدی + کارت', `${faMoney(roundToman(sumCash + sumCard))} تومان`),
      kpi('مبلغ کل فروش', `${faMoney(sumTotal)} تومان`),
    ] },
    tableBlock('ریز فروش', ['تاریخ', 'ساعت', 'مشتری', 'اقلام فروش', 'قلم', 'نقدی', 'کارت‌خوان', 'نسیه', 'مبلغ کل (تومان)'],
      rows.map((r, i) => [r[0], r[1], r[2], r[3], faInt(r[4]), faMoney(r[5]), faMoney(r[6]), faMoney(r[7]), faMoney(r[8])]),
      ['جمع', '', '', '', faInt(totals[4]), faMoney(totals[5]), faMoney(totals[6]), faMoney(totals[7]), faMoney(totals[8])], 4),
  ] };
}

async function profitlossPdf({ from, to }) {
  const pl = await profitLoss(from, to);
  if (pl.salesCount === 0 && pl.expensesTotal === 0) {
    throw new Error('در این بازه هیچ داده‌ای (فروش یا هزینه) ثبت نشده است؛ بازه دیگری انتخاب کنید');
  }
  const netMargin = pl.revenue > 0 ? Math.round((pl.profit.net / pl.revenue) * 100) : 0;
  return { blocks: [
    { type: 'kpis', items: [
      kpi('درآمد خالص فروش', `${faMoney(pl.revenue)} تومان`),
      kpi('سود ناخالص', `${faMoney(pl.profit.gross)} تومان`),
      kpi('سود خالص', `${faMoney(pl.profit.net)} تومان`),
      kpi('حاشیه سود خالص', `${toFa(netMargin)}٪`),
    ] },
    tableBlock('سود و زیان', ['عنوان', 'مبلغ (تومان)'], [
      ['تعداد سند فروش', faInt(pl.salesCount)],
      ['جمع فروش (بدون تخفیف)', faMoney(pl.grossSales)],
      ['تخفیفات', faMoney(pl.discount)],
      ['درآمد خالص فروش', faMoney(pl.revenue)],
      ['بهای تمام‌شده', faMoney(pl.cogs)],
      ['سود ناخالص', faMoney(pl.profit.gross)],
      ['ضایعات (ارزش)', faMoney(pl.waste)],
      ['مجموع هزینه‌ها', faMoney(pl.expensesTotal)],
      ['سود خالص', faMoney(pl.profit.net)],
    ], undefined, 1),
    { type: 'note', text: 'برای بازبینی حسابدار با فرمول‌های زنده Excel همین گزارش را «دانلود فایل Excel» بگیرید.' },
  ] };
}

async function expensesPdf({ from, to }) {
  const expenses = await listExpenses({ from, to });
  if (!expenses.length) throw new Error('در این بازه هزینه‌ای ثبت نشده است؛ بازه دیگری انتخاب کنید');
  const total = roundToman(expenses.reduce((a, e) => a + num(e.amount, 0), 0));
  const byCat = new Map();
  for (const e of expenses) {
    const cur = byCat.get(e.category) || { name: e.category, count: 0, amount: 0 };
    cur.count += 1;
    cur.amount = roundToman(cur.amount + num(e.amount, 0));
    byCat.set(e.category, cur);
  }
  const catRows = [...byCat.values()].sort((a, b) => b.amount - a.amount);
  return { blocks: [
    { type: 'kpis', items: [
      kpi('مجموع هزینه‌ها', `${faMoney(total)} تومان`),
      kpi('تعداد سند', `${faInt(expenses.length)} سند`),
      kpi('تعداد دسته', `${faInt(catRows.length)} دسته`),
    ] },
    tableBlock('هزینه‌ها به تفکیک دسته', ['دسته هزینه', 'تعداد سند', 'مبلغ (تومان)', 'سهم از کل'],
      catRows.map((c) => [c.name, faInt(c.count), faMoney(c.amount), faPct(c.amount, total)]),
      ['جمع', faInt(expenses.length), faMoney(total), '۱۰۰٪'], 1),
    tableBlock('ریز هزینه‌ها', ['تاریخ', 'دسته', 'شرح', 'منبع پرداخت', 'مبلغ (تومان)'],
      expenses.map((e) => [e.date, e.category || '—', e.description || `هزینه ${e.category || ''}`.trim(), e.source === 'card' ? 'حساب بانکی' : 'صندوق', faMoney(e.amount)]),
      [`جمع (${faInt(expenses.length)} سند)`, '', '', '', faMoney(total)], 4),
  ] };
}

async function cashboxPdf({ from, to }) {
  const rep = await cashReport(from, to);
  if (!rep.count) throw new Error('در این بازه گردش صندوق ثبت نشده است؛ بازه دیگری انتخاب کنید');
  const blocks = [
    { type: 'kpis', items: [
      kpi('مانده ابتدای دوره', `${faMoney(rep.opening)} تومان`),
      kpi('ورودی دوره', `${faMoney(rep.inTotal)} تومان`),
      kpi('خروجی دوره', `${faMoney(rep.outTotal)} تومان`),
      kpi('مانده پایان دوره', `${faMoney(rep.closing)} تومان`),
    ] },
    tableBlock('گردش روزانه صندوق', ['تاریخ', 'ورودی (تومان)', 'خروجی (تومان)', 'خالص (تومان)'],
      rep.byDay.map((d) => [d.date, faMoney(d.in), faMoney(d.out), faMoney(d.net)]),
      ['جمع دوره', faMoney(rep.inTotal), faMoney(rep.outTotal), faMoney(rep.net)], 1),
  ];
  if (rep.byCategoryIn.length) {
    blocks.push(tableBlock('ورودی‌های صندوق به تفکیک دسته', ['دسته', 'مبلغ (تومان)'],
      rep.byCategoryIn.map((c) => [c.name, faMoney(c.amount)]), ['جمع', faMoney(rep.inTotal)], 1));
  }
  if (rep.byCategoryOut.length) {
    blocks.push(tableBlock('خروجی‌های صندوق به تفکیک دسته', ['دسته', 'مبلغ (تومان)'],
      rep.byCategoryOut.map((c) => [c.name, faMoney(c.amount)]), ['جمع', faMoney(rep.outTotal)], 1));
  }
  if (rep.terminals?.length) {
    blocks.push(tableBlock('فروش کارت‌خوان به تفکیک دستگاه', ['دستگاه', 'تعداد فروش', 'مبلغ (تومان)'],
      rep.terminals.map((t) => [t.name, faInt(t.count), faMoney(t.amount)]),
      ['جمع', faInt(rep.terminals.reduce((a, t) => a + num(t.count, 0), 0)), faMoney(rep.terminals.reduce((a, t) => a + num(t.amount, 0), 0))], 1));
  }
  return { blocks };
}

async function topfoodsPdf({ from, to }) {
  const sales = await listSales({ from, to });
  if (!sales.length) throw new Error('در این بازه فروشی ثبت نشده است؛ بازه دیگری انتخاب کنید');
  const tops = foodsBreakdown(sales);
  const totQty = tops.reduce((a, t) => a + t.qty, 0);
  const totRev = tops.reduce((a, t) => a + t.revenue, 0);
  return { blocks: [
    { type: 'kpis', items: [
      kpi('تعداد اقلام فروخته‌شده', `${faInt(tops.length)} قلم`),
      kpi('مجموع تعداد', `${faInt(totQty)} عدد`),
      kpi('مجموع درآمد', `${faMoney(totRev)} تومان`),
      kpi('پرفروش‌ترین', tops[0]?.name || '—'),
    ] },
    tableBlock('پرفروش‌ترین غذاها', ['غذا', 'تعداد فروش', 'درآمد (تومان)', 'سهم از درآمد'],
      tops.map((t) => [t.name, faInt(t.qty), faMoney(t.revenue), faPct(t.revenue, totRev)]),
      ['جمع', faInt(totQty), faMoney(totRev), '۱۰۰٪'], 1),
  ] };
}

async function inventoryPdf() {
  const ingredients = await listIngredients();
  if (!ingredients.length) throw new Error('هیچ مادهٔ اولیه‌ای تعریف نشده است');
  let totalValue = 0;
  let low = 0;
  const rows = ingredients.map((i) => {
    const value = roundToman(num(i.stock, 0) * num(i.wac, 0));
    totalValue += value;
    const isLow = num(i.minStock, 0) > 0 && num(i.stock, 0) <= num(i.minStock, 0);
    if (isLow) low += 1;
    return [i.name, i.baseUnit || '—', faQty(i.stock), faMoney(i.wac), faMoney(value), isLow ? 'کم‌موجود' : 'موجود'];
  });
  return { blocks: [
    { type: 'kpis', items: [
      kpi('تعداد مواد اولیه', `${faInt(ingredients.length)} ماده`),
      kpi('ارزش کل انبار', `${faMoney(totalValue)} تومان`),
      kpi('کم‌موجود', `${faInt(low)} مورد`),
    ] },
    tableBlock('موجودی انبار (ارزش با میانگین موزون)', ['ماده', 'واحد', 'موجودی', 'بهای میانگین (تومان)', 'ارزش (تومان)', 'وضعیت'],
      rows, ['جمع', '', '', '', faMoney(totalValue), ''], 2),
  ] };
}

async function debtorsPdf({ from, to }) {
  const { sales } = await outstandingCredits();
  const inRange = sales.filter((s) => (!from || s.date >= from) && (!to || s.date <= to));
  if (!inRange.length) throw new Error('در این بازه طلب نسیهٔ بازی ثبت نشده است');
  const map = new Map();
  for (const s of inRange) {
    const key = s.customer?.phone || s.customer?.name || 'بدون نام';
    const cur = map.get(key) || { name: s.customer?.name || 'بدون نام', phone: s.customer?.phone || '—', count: 0, last: '', credit: 0 };
    cur.count += 1;
    cur.credit = roundToman(cur.credit + num(s.creditRemaining, 0));
    if (String(s.date) > String(cur.last)) cur.last = s.date;
    map.set(key, cur);
  }
  const rows = [...map.values()].sort((a, b) => b.credit - a.credit);
  const totCredit = roundToman(rows.reduce((a, r) => a + r.credit, 0));
  const totDocs = rows.reduce((a, r) => a + r.count, 0);
  return { blocks: [
    { type: 'kpis', items: [
      kpi('تعداد بدهکاران', `${faInt(rows.length)} نفر`),
      kpi('مجموع طلب باز', `${faMoney(totCredit)} تومان`),
      kpi('اسناد باز', `${faInt(totDocs)} سند`),
    ] },
    tableBlock('طلب‌های نسیهٔ باز', ['مشتری', 'تلفن', 'تعداد اسناد', 'آخرین فروش', 'طلب باقی‌مانده (تومان)'],
      rows.map((r) => [r.name, r.phone, faInt(r.count), r.last || '—', faMoney(r.credit)]),
      ['جمع', '', faInt(totDocs), '', faMoney(totCredit)], 2),
  ] };
}

const PDF_BUILDERS = {
  management: mgmtPdf,
  sales: salesPdf,
  profitloss: profitlossPdf,
  expenses: expensesPdf,
  cashbox: cashboxPdf,
  topfoods: topfoodsPdf,
  inventory: inventoryPdf,
  debtors: debtorsPdf,
};

/**
 * ساخت تنظیمات برگهٔ PDF یک گزارش (بدون رندر) — برای تست و پیش‌نمایش
 * @returns {{title, subtitle, range, brand, logo, blocks, filename}}
 */
export async function reportPdfCfg(typeId, opts = {}) {
  const def = REPORT_TYPES.find((t) => t.id === typeId);
  if (!def) throw new Error('نوع گزارش انتخاب‌شده نامعتبر است');
  const range = resolveRange(typeId, opts.from, opts.to);
  const built = await PDF_BUILDERS[typeId](range);
  const s = getSettings();
  const rangeTxt = typeId === 'inventory' ? 'موجودی لحظه‌ای (بدون وابستگی به بازه)' : `دوره ${range.from} تا ${range.to}`;
  return {
    title: def.label,
    subtitle: 'گزارش رسمی — خروجی PDF',
    range: rangeTxt,
    brand: s.restaurantName || BRAND,
    logo: s.restaurantLogo || './icons/logo.png',
    blocks: built.blocks,
    filename: smartFileName(def.file, range.from, range.to, 'pdf'),
  };
}

/** ساخت و دانلود PDF گزارش (چندصفحه‌ای برای جدول‌های بلند؛ تک‌برگه برای خلاصه‌ها) */
export async function exportReportPdf(typeId, opts = {}) {
  const cfg = await reportPdfCfg(typeId, opts);
  const { exportReportPdf: renderPdf } = await import('../core/exporters.js');
  const rowCount = cfg.blocks.reduce((a, b) => a + (b.rows?.length || 0), 0);
  await renderPdf(cfg, cfg.filename, { fitPage: rowCount <= 40 });
  return { filename: cfg.filename };
}
