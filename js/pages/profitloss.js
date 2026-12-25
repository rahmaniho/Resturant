/* ============================================================
   صفحه گزارش سود و زیان
   ============================================================ */

import { profitLoss, compareWithPrevious, menuItemProfit } from '../services/reportService.js';
import { listFoods } from '../services/menuService.js';
import { buildJournal } from '../services/journalService.js';
import { getSettings } from '../core/settings.js';
import { icon, toast, openModal, datePickerHTML, setDateValue, emptyState, buildTable } from '../ui/components.js';
import { fmtMoney, fmtPercent, fmtDate, fmtDateLong, toFa, escapeHtml, todayJalali, currentJalaliMonth, downloadBlob, toEn, addDaysJalali, daysInMonth, jalaliMonthRange, lastMonths, fmtQty, MONTHS } from '../core/utils.js';

export const path = 'profitloss';
export const title = 'گزارش سود و زیان';
export const iconKey = 'chart';

let range = null;

export async function render(root) {
  const m = currentJalaliMonth();
  range = range || { from: m.from, to: m.to };

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>گزارش سود و زیان</h2>
        <div class="spacer"></div>
        <div class="flex" style="gap:8px;flex-wrap:wrap">
          ${datePickerHTML('r-from', range.from, { style: 'width:190px' })}
          <span class="text-muted">تا</span>
          ${datePickerHTML('r-to', range.to, { style: 'width:190px' })}
          <button class="btn btn-primary btn-sm" id="r-apply" type="button">نمایش</button>
          <button class="btn btn-outline btn-sm" id="r-month" type="button">ماه جاری</button>
          <button class="btn btn-outline btn-sm" id="r-excel" type="button">${icon('excel')} اکسل</button>
          <button class="btn btn-outline btn-sm" id="r-print" type="button">${icon('pdf')} چاپ</button>
          <button class="btn btn-outline btn-sm" id="r-pdf" type="button">${icon('pdf')} PDF</button>
          <button class="btn btn-outline btn-sm" id="r-journal" type="button" title="همه رویدادهای مالی بازه در یک جدول زمانی (برای حسابدار)">${icon('menuBook')} دفتر روزنامه</button>
        </div>
      </div>

      <div class="flex flex-wrap mb-16" style="gap:7px">
        <span class="text-sm text-muted">بازه سریع:</span>
        <button class="chip" data-preset="today" type="button">امروز</button>
        <button class="chip" data-preset="7" type="button">۷ روز اخیر</button>
        <button class="chip" data-preset="30" type="button">۳۰ روز اخیر</button>
        <button class="chip" data-preset="month" type="button">ماه جاری</button>
        <button class="chip" data-preset="year" type="button">سال جاری</button>
      </div>

      <div id="report-area"><div class="empty-state"><p>در حال محاسبه…</p></div></div>

      <div class="card mt-16" id="mi-card">
        <div class="card-title">${icon('menuBook')} سود و زیان یک قلم منو (ماه به ماه)
          <small class="text-muted" style="font-weight:400">تعداد فروش، تخفیف سرشکن، بهای تمام‌شده و سود/زیان هر غذا در یک ماه دلخواه</small>
        </div>
        <div class="flex flex-wrap" style="gap:12px;align-items:flex-end">
          <div class="field" style="min-width:180px">
            <label for="mi-month">ماه</label>
            <select class="select" id="mi-month"></select>
          </div>
          <div class="field" style="flex:1;min-width:230px">
            <label for="mi-food">قلم منو</label>
            <select class="select" id="mi-food"></select>
          </div>
          <button class="btn btn-primary" id="mi-show" type="button">${icon('chart')} نمایش</button>
        </div>
        <div id="mi-result" class="mt-16"></div>
      </div>
    </div>`;

  // کارت «سود و زیان یک قلم منو»: پر کردن انتخاب ماه و قلم منو + محاسبه
  (async () => {
    try {
      const monthSel = root.querySelector('#mi-month');
      const foodSel = root.querySelector('#mi-food');
      if (!monthSel || !foodSel) return;
      const months = lastMonths(12);
      monthSel.innerHTML = months.slice().reverse().map((l) => {
        const [jy] = l.key.split('-');
        return `<option value="${l.key}">${MONTHS[Number(l.key.split('-')[1]) - 1]} ${toFa(jy)}</option>`;
      }).join('');
      const foods = await listFoods({ includeInactive: false });
      foodSel.innerHTML = foods.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)} — ${fmtMoney(f.price)} تومان</option>`).join('')
        || '<option value="">غذایی در منو نیست</option>';
      const show = async () => {
        const result = root.querySelector('#mi-result');
        const key = monthSel.value;
        const foodId = foodSel.value;
        if (!foodId) { result.innerHTML = `<div class="alert info">${icon('info')}<div>ابتدا غذایی در منو ثبت کنید.</div></div>`; return; }
        const [jy, jm] = key.split('-').map(Number);
        const { from, to } = jalaliMonthRange(jy, jm);
        result.innerHTML = '<div class="empty-state"><p>در حال محاسبه…</p></div>';
        try {
          const r = await menuItemProfit({ from, to, foodId });
          if (!r.qty) {
            result.innerHTML = `<div class="alert info">${icon('info')}<div>در این ماه فروشی برای «${escapeHtml(r.foodName || foodSel.selectedOptions[0]?.textContent || '')}» ثبت نشده.</div></div>`;
            return;
          }
          const pos = r.profit >= 0;
          result.innerHTML = `
            <div class="summary-rows">
              <div class="s-row"><span class="label">میزان فروش این قلم</span><span class="value"><b>${fmtQty(r.qty)}</b> پرس در ${toFa(r.orders)} سند فروش</span></div>
              <div class="s-row"><span class="label">درآمد ناخالص</span><span class="value mono-num">${fmtMoney(r.revenue)} تومان</span></div>
              ${r.discountShare > 0 ? `<div class="s-row"><span class="label">تخفیف سرشکن‌شدهٔ این قلم</span><span class="value mono-num text-danger">−${fmtMoney(r.discountShare)} تومان</span></div>` : ''}
              <div class="s-row"><span class="label">درآمد خالص</span><span class="value mono-num">${fmtMoney(r.netRevenue)} تومان</span></div>
              <div class="s-row"><span class="label">بهای تمام‌شده (از نسخهٔ ثبت‌شده هنگام فروش)</span><span class="value mono-num text-danger">−${fmtMoney(r.cogs)} تومان</span></div>
              <div class="s-row total ${pos ? 'pos' : 'neg'}"><span class="label"><b>${pos ? 'سود' : 'زیان'} این قلم در ماه</b></span><span class="value mono-num"><b class="${pos ? 'text-success' : 'text-danger'}">${fmtMoney(Math.abs(r.profit))} تومان</b></span></div>
              <div class="s-row"><span class="label">حاشیهٔ سود</span><span class="value mono-num">${fmtPercent(r.margin)}</span></div>
              <div class="s-row"><span class="label">سود/زیان هر پرس</span><span class="value mono-num">${fmtMoney(r.avgProfit)} تومان</span></div>
            </div>
            <div class="text-sm text-muted mt-8">تخفیف کل هر سند به نسبت سهم این قلم از مبلغ ناخالص همان سند از درآمد کسر شده است. بهای تمام‌شدهٔ صفر یعنی رسپی/قیمت خرید مواد برای آن قلم ثبت نشده.</div>`;
        } catch (e) {
          result.innerHTML = `<div class="alert danger">${icon('alert')}<div>${escapeHtml(e.message || 'خطا در محاسبه')}</div></div>`;
        }
      };
      root.querySelector('#mi-show').addEventListener('click', show);
      show();
    } catch (e) {
      console.error(e);
    }
  })();

  root.querySelector('#r-apply').addEventListener('click', () => {
    const from = toEn(root.querySelector('#r-from').value).trim();
    const to = toEn(root.querySelector('#r-to').value).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      toast('تاریخ‌ها را از ستون‌ها انتخاب کنید', 'warn');
      return;
    }
    range = { from, to };
    load();
  });
  root.querySelector('#r-month').addEventListener('click', () => {
    const mm = currentJalaliMonth();
    range = { from: mm.from, to: mm.to };
    setDateValue(root, 'r-from', range.from);
    setDateValue(root, 'r-to', range.to);
    load();
  });

  // بازه‌های سریع
  root.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    const kind = b.dataset.preset;
    const today = todayJalali();
    if (kind === 'today') range = { from: today, to: today };
    else if (kind === '7') range = { from: addDaysJalali(today, -6), to: today };
    else if (kind === '30') range = { from: addDaysJalali(today, -29), to: today };
    else if (kind === 'month') { const m = currentJalaliMonth(); range = { from: m.from, to: m.to }; }
    else if (kind === 'year') {
      const m = currentJalaliMonth();
      const last = daysInMonth(m.jy, 12);
      range = { from: `${m.jy}-01-01`, to: `${m.jy}-12-${String(last).padStart(2, '0')}` };
    }
    setDateValue(root, 'r-from', range.from);
    setDateValue(root, 'r-to', range.to);
    root.querySelectorAll('[data-preset]').forEach((x) => x.classList.toggle('active', x === b));
    load();
  }));
  root.querySelector('#r-journal').addEventListener('click', () => {
    journalModal(range.from, range.to).catch((e) => toast(e.message || 'خطا در ساخت دفتر روزنامه', 'error'));
  });
  root.querySelector('#r-excel').addEventListener('click', exportExcel);
  root.querySelector('#r-pdf').addEventListener('click', exportPdf);
  root.querySelector('#r-print').addEventListener('click', async () => {
    const sheet = document.getElementById('pnl-sheet');
    if (!sheet) return;
    try {
      const { printSheet } = await import('../core/exporters.js');
      await printSheet(sheet, { width: 794 });
      toast('پنجره چاپ باز شد');
    } catch (e) { toast(e.message || 'خطا در چاپ', 'error'); }
  });

  await load();
}

let lastData = null;
let lastCmp = null;

async function load() {
  const area = document.getElementById('report-area');
  const data = await profitLoss(range.from, range.to);
  const cmp = await compareWithPrevious(range.from, range.to);
  lastData = data;
  lastCmp = cmp;
  const p = data.profit;

  area.innerHTML = `
    <div class="export-sheet" id="pnl-sheet">
      <div class="section-head">
        <h2>سود و زیان ${escapeHtml(data.from)} تا ${escapeHtml(data.to)}</h2>
        <div class="spacer"></div>
        <span class="badge">${toFa(data.salesCount)} سند فروش</span>
      </div>

      <div class="kpi-grid">
        <div class="kpi gold"><div class="kpi-label">درآمد فروش</div><div class="kpi-value">${fmtMoney(data.revenue)}<span class="unit">تومان</span></div></div>
        <div class="kpi"><div class="kpi-label">سود ناخالص</div><div class="kpi-value ${p.gross >= 0 ? 'text-success' : 'text-danger'}">${fmtMoney(p.gross)}<span class="unit">تومان</span></div><div class="kpi-sub">حاشیه: ${fmtPercent(p.grossMargin)}</div></div>
        <div class="kpi ${p.net >= 0 ? 'good' : 'bad'}"><div class="kpi-label">سود خالص</div><div class="kpi-value">${fmtMoney(p.net)}<span class="unit">تومان</span></div><div class="kpi-sub">حاشیه: ${fmtPercent(p.netMargin)}</div></div>
      </div>

      ${renderComparison(cmp)}

      <div class="grid-2">
        <div class="card">
          <div class="card-title">محاسبه سود</div>
          <div class="summary-rows">
            <div class="s-row"><span class="label">جمع فروش (بدون تخفیف)</span><span class="mono-num">${fmtMoney(data.grossSales)}</span></div>
            <div class="s-row"><span class="label">تخفیفات</span><span class="mono-num text-danger">−${fmtMoney(data.discount)}</span></div>
            <div class="s-row sub"><span class="label">درآمد خالص فروش</span><span class="mono-num">${fmtMoney(data.revenue)}</span></div>
            <div class="s-row"><span class="label">بهای تمام‌شده کالای فروخته‌شده</span><span class="mono-num text-danger">−${fmtMoney(data.cogs)}</span></div>
            <div class="s-row pos"><span class="label"><b>سود ناخالص</b></span><span class="mono-num"><b>${fmtMoney(p.gross)}</b></span></div>
            <div class="s-row"><span class="label">ضایعات انبار</span><span class="mono-num text-danger">−${fmtMoney(data.waste)}</span></div>
            <div class="s-row"><span class="label">مجموع هزینه‌ها (${toFa(data.expensesByCategory.length)} دسته)</span><span class="mono-num text-danger">−${fmtMoney(data.expensesTotal)}</span></div>
            <div class="s-row total"><span class="label">سود خالص</span><span class="mono-num">${fmtMoney(p.net)}</span></div>
          </div>
        </div>

        <div class="card">
          <div class="card-title">ترکیب پرداخت خریداران</div>
          <div class="summary-rows">
            <div class="s-row"><span class="label">نقدی</span><span class="mono-num">${fmtMoney(data.payments.cash)}</span></div>
            <div class="s-row"><span class="label">کارت‌خوان</span><span class="mono-num">${fmtMoney(data.payments.card)}</span></div>
            <div class="s-row"><span class="label">نسیه (دریافت‌نشده)</span><span class="mono-num">${fmtMoney(data.payments.credit)}</span></div>
            <div class="s-row sub"><span class="label">جمع</span><span class="mono-num">${fmtMoney(data.revenue)}</span></div>
          </div>
          <div class="card-title mt-16">گردش نقدی بازه</div>
          <div class="summary-rows">
            <div class="s-row pos"><span class="label">ورودی صندوق</span><span class="mono-num">${fmtMoney(data.cashflow.in)}</span></div>
            <div class="s-row neg"><span class="label">خروجی صندوق</span><span class="mono-num">${fmtMoney(data.cashflow.out)}</span></div>
            <div class="s-row"><span class="label">خالص گردش</span><span class="mono-num"><b>${fmtMoney(data.cashflow.net)}</b></span></div>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-16">
        <div class="card">
          <div class="card-title">هزینه‌ها به تفکیک</div>
          ${data.expensesByCategory.length ? `
            <div class="table-wrap">
            <table class="data" style="min-width:0">
              <thead><tr><th>دسته</th><th class="num">مبلغ</th><th class="num">سهم</th></tr></thead>
              <tbody>
                ${data.expensesByCategory.map((c) => `
                  <tr>
                    <td>${escapeHtml(c.name)}</td>
                    <td class="num">${fmtMoney(c.amount)}</td>
                    <td class="num">${fmtPercent(data.expensesTotal ? (c.amount / data.expensesTotal) * 100 : 0, 0)}</td>
                  </tr>`).join('')}
              </tbody>
            </table></div>` : '<div class="text-muted text-sm">هزینه‌ای در این بازه ثبت نشده</div>'}
        </div>
        <div class="card">
          <div class="card-title">روند ۶ ماه اخیر (سود خالص)</div>
          <div class="chart-box sm"><canvas id="ch-trend"></canvas></div>
        </div>
      </div>
    </div>`;

  drawTrend(data.trend);
}

/**
 * کارت مقایسه با بازه قبلی هم‌طول
 * good=true یعنی افزایش خوب است (درآمد/سود)؛ false یعنی کاهش خوب (هزینه/ضایعات)
 */
function renderComparison(cmp) {
  const rows = [
    { label: 'درآمد فروش', key: 'revenue', money: true, good: true },
    { label: 'سود ناخالص', key: 'gross', money: true, good: true },
    { label: 'سود خالص', key: 'net', money: true, good: true },
    { label: 'تعداد فروش', key: 'salesCount', money: false, good: true },
    { label: 'مجموع هزینه‌ها', key: 'expenses', money: true, good: false },
    { label: 'ضایعات انبار', key: 'waste', money: true, good: false },
  ];
  const cell = (v, money) => (money ? `${fmtMoney(v)} <span style="color:#888;font-size:11px">تومان</span>` : toFa(v));
  const deltaHtml = (cur, prev, good) => {
    const diff = cur - prev;
    if (prev === 0) {
      if (cur === 0) return '<span class="text-muted">بدون تغییر</span>';
      return `<span class="${good ? 'text-success' : 'text-danger'}">${good ? '↑' : '↓'} جدید</span>`;
    }
    const pct = (diff / Math.abs(prev)) * 100;
    const up = diff > 0;
    const neutral = diff === 0;
    const cls = neutral ? 'text-muted' : ((up === good) ? 'text-success' : 'text-danger');
    const arrow = neutral ? '→' : (up ? '↑' : '↓');
    const sign = up ? '+' : '−';
    return `<span class="${cls}"><b>${arrow} ${fmtPercent(Math.abs(pct), 0)}</b></span>
      <span style="color:#999;font-size:11px" dir="ltr">(${sign}${fmtMoney(Math.abs(diff))})</span>`;
  };
  return `
    <div class="card mt-16" id="compare-card">
      <div class="card-title">مقایسه با بازه قبلی (${toFa(cmp.days)} روز)</div>
      <div class="text-muted text-sm" style="margin-bottom:10px">
        بازه فعلی ${fmtDate(cmp.from)} تا ${fmtDate(cmp.to)} &nbsp;در برابر&nbsp; بازه قبلی ${fmtDate(cmp.prevFrom)} تا ${fmtDate(cmp.prevTo)}
      </div>
      <div class="table-wrap">
      <table class="data" style="min-width:0">
        <thead>
          <tr>
            <th>شاخص</th>
            <th class="num">بازه فعلی</th>
            <th class="num">بازه قبلی</th>
            <th class="num">تغییر</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td>${r.label}</td>
              <td class="num">${cell(cmp.curr[r.key], r.money)}</td>
              <td class="num">${cell(cmp.prev[r.key], r.money)}</td>
              <td class="num">${deltaHtml(cmp.curr[r.key], cmp.prev[r.key], r.good)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
      </div>
    </div>`;
}

function drawTrend(trend) {
  const Chart = window.Chart;
  if (!Chart || !document.getElementById('ch-trend')) return;
  const cs = getComputedStyle(document.documentElement);
  const gold = cs.getPropertyValue('--gold-500').trim() || '#d4a017';
  const green = cs.getPropertyValue('--green-700').trim() || '#14503d';
  const grid = cs.getPropertyValue('--chart-grid').trim() || '#eee';
  const text = cs.getPropertyValue('--chart-text').trim() || '#666';
  Chart.defaults.font.family = "'Vazirmatn', Tahoma, sans-serif";
  Chart.defaults.plugins = Chart.defaults.plugins || {};
  Chart.defaults.plugins.tooltip = {
    backgroundColor: cs.getPropertyValue('--surface').trim() || '#FFF9EE',
    titleColor: cs.getPropertyValue('--text').trim() || '#292724',
    bodyColor: cs.getPropertyValue('--text').trim() || '#292724',
    borderColor: cs.getPropertyValue('--border-strong').trim() || '#8D7965',
    borderWidth: 1.5,
    cornerRadius: 8,
    padding: 12,
    rtl: true,
    textDirection: 'rtl',
    boxPadding: 6,
    usePointStyle: true,
    titleFont: { family: "'Vazirmatn'", weight: '800' },
    bodyFont: { family: "'Vazirmatn'" },
  };
  Chart.defaults.color = text;

  new Chart(document.getElementById('ch-trend'), {
    type: 'line',
    data: {
      labels: trend.map((t) => t.label),
      datasets: [
        { label: 'درآمد', data: trend.map((t) => t.revenue), borderColor: green, backgroundColor: 'transparent', tension: 0.35, borderWidth: 2 },
        { label: 'سود خالص', data: trend.map((t) => t.net), borderColor: gold, backgroundColor: 'transparent', tension: 0.35, borderWidth: 2 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { rtl: true, position: 'bottom' }, tooltip: { rtl: true } },
      scales: {
        x: { grid: { display: false } },
        y: { grid: { color: grid }, ticks: { callback: (v) => toFa(Number(v).toLocaleString('en-US')) } },
      },
    },
  });
}

function exportExcel() {
  if (!lastData) return;
  import('../core/exporters.js').then(async ({ exportTableExcel }) => { try {
    const d = lastData;
    await exportTableExcel(`profit-loss-${d.from}-${d.to}`, 'سود و زیان', [
      { key: 'item', label: 'شرح' },
      { key: 'value', label: 'مبلغ (تومان)' },
    ], [
      { item: 'جمع فروش', value: d.grossSales },
      { item: 'تخفیفات', value: -d.discount },
      { item: 'درآمد خالص فروش', value: d.revenue },
      { item: 'بهای تمام‌شده', value: -d.cogs },
      { item: 'سود ناخالص', value: d.profit.gross },
      { item: 'ضایعات', value: -d.waste },
      { item: 'مجموع هزینه‌ها', value: -d.expensesTotal },
      { item: 'سود خالص', value: d.profit.net },
      ...d.expensesByCategory.map((c) => ({ item: `هزینه: ${c.name}`, value: -c.amount })),
      { item: 'نقدی دریافتی', value: d.payments.cash },
      { item: 'کارت‌خوان', value: d.payments.card },
      { item: 'نسیه', value: d.payments.credit },
      ...(lastCmp ? [
        { item: `بازه قبلی (${lastCmp.prevFrom} تا ${lastCmp.prevTo}) — درآمد`, value: lastCmp.prev.revenue },
        { item: 'بازه قبلی — سود ناخالص', value: lastCmp.prev.gross },
        { item: 'بازه قبلی — سود خالص', value: lastCmp.prev.net },
        { item: 'بازه قبلی — هزینه‌ها', value: -lastCmp.prev.expenses },
      ] : []),
    ]);
    toast('فایل اکسل ساخته شد');
    } catch (e) { toast(e.message || 'خطا در ساخت اکسل', 'error'); } });
}

async function exportPdf() {
  if (!lastData) return;
  try {
    const { exportReportPdf } = await import('../core/exporters.js');
    toast('در حال ساخت PDF…', 'info', 2500);
    const d = lastData;
    const cmp = lastCmp;
    const s = getSettings();
    const money = (n) => fmtMoney(n);
    const deltaCell = (cur, prev) => {
      if (!prev) return cur ? 'جدید' : '۰';
      const diff = cur - prev;
      const pct = (diff / Math.abs(prev)) * 100;
      return `${diff >= 0 ? '+' : '−'}${fmtPercent(Math.abs(pct), 0)} (${diff >= 0 ? '+' : '−'}${money(Math.abs(diff))})`;
    };

    const blocks = [
      { type: 'kpis', items: [
        { label: 'درآمد فروش', value: `${money(d.revenue)} تومان` },
        { label: 'سود ناخالص', value: `${money(d.profit.gross)} تومان` },
        { label: 'سود خالص', value: `${money(d.profit.net)} تومان` },
      ] },
      { type: 'table', title: 'محاسبه سود', columns: [{ label: 'شرح' }, { label: 'مبلغ (تومان)', align: 'num' }],
        rows: [
          ['جمع فروش (بدون تخفیف)', money(d.grossSales)],
          ['تخفیفات', `−${money(d.discount)}`],
          ['درآمد خالص فروش', money(d.revenue)],
          ['بهای تمام‌شده کالای فروخته‌شده', `−${money(d.cogs)}`],
          ['سود ناخالص', money(d.profit.gross)],
          ['ضایعات انبار', `−${money(d.waste)}`],
          ['مجموع هزینه‌ها', `−${money(d.expensesTotal)}`],
        ],
        totals: ['سود خالص', money(d.profit.net)] },
      ...(cmp ? [{ type: 'table', title: `مقایسه با بازه قبلی (${toFa(cmp.days)} روز: ${fmtDateLong(cmp.prevFrom)} تا ${fmtDateLong(cmp.prevTo)})`,
        columns: [{ label: 'شاخص' }, { label: 'بازه فعلی', align: 'num' }, { label: 'بازه قبلی', align: 'num' }, { label: 'تغییر', align: 'num' }],
        rows: [
          ['درآمد فروش', money(cmp.curr.revenue), money(cmp.prev.revenue), deltaCell(cmp.curr.revenue, cmp.prev.revenue)],
          ['سود ناخالص', money(cmp.curr.gross), money(cmp.prev.gross), deltaCell(cmp.curr.gross, cmp.prev.gross)],
          ['سود خالص', money(cmp.curr.net), money(cmp.prev.net), deltaCell(cmp.curr.net, cmp.prev.net)],
          ['تعداد فروش', toFa(cmp.curr.salesCount), toFa(cmp.prev.salesCount), deltaCell(cmp.curr.salesCount, cmp.prev.salesCount)],
          ['مجموع هزینه‌ها', money(cmp.curr.expenses), money(cmp.prev.expenses), deltaCell(cmp.curr.expenses, cmp.prev.expenses)],
          ['ضایعات انبار', money(cmp.curr.waste), money(cmp.prev.waste), deltaCell(cmp.curr.waste, cmp.prev.waste)],
        ] }] : []),
      { type: 'table', title: 'هزینه‌ها به تفکیک', columns: [{ label: 'دسته' }, { label: 'مبلغ (تومان)', align: 'num' }],
        rows: d.expensesByCategory.length
          ? d.expensesByCategory.map((c) => [c.name, money(c.amount)])
          : [['هزینه‌ای در این بازه ثبت نشده', '—']],
        totals: ['جمع هزینه‌ها', money(d.expensesTotal)] },
      { type: 'table', title: 'ترکیب پرداخت خریداران', columns: [{ label: 'شیوه' }, { label: 'مبلغ (تومان)', align: 'num' }],
        rows: [
          ['نقدی', money(d.payments.cash)],
          ['کارت‌خوان', money(d.payments.card)],
          ['نسیه (دریافت‌نشده)', money(d.payments.credit)],
        ],
        totals: ['جمع', money(d.revenue)] },
      { type: 'table', title: 'گردش نقدی بازه', columns: [{ label: 'ردیف' }, { label: 'مبلغ (تومان)', align: 'num' }],
        rows: [
          ['ورودی صندوق', money(d.cashflow.in)],
          ['خروجی صندوق', `−${money(d.cashflow.out)}`],
        ],
        totals: ['خالص گردش', money(d.cashflow.net)] },
      { type: 'note', text: `تعداد اسناد فروش: ${toFa(d.salesCount)} | بازه گزارش: ${fmtDateLong(d.from)} تا ${fmtDateLong(d.to)}` },
    ];

    await exportReportPdf({
      title: 'گزارش سود و زیان',
      subtitle: 'گزارش رسمی مالی',
      range: `از ${fmtDateLong(d.from)} تا ${fmtDateLong(d.to)}`,
      brand: s.restaurantName || 'صبحانه‌سرای آفتاب',
      logo: s.restaurantLogo || './icons/logo.png',
      blocks,
    }, `profit-loss-${d.from}-${d.to}.pdf`);
    toast('PDF ساخته شد');
  } catch (e) {
    toast(e.message || 'خطا در ساخت PDF', 'error');
  }
}
/** دفتر روزنامه — همه رویدادهای مالی بازه در یک جدول زمانی */
async function journalModal(from, to) {
  const j = await buildJournal({ from, to });
  const t = j.totals;
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr)">
      <div class="kpi"><div class="kpi-label">${icon('box')} تعداد ردیف</div><div class="kpi-value" style="font-size:20px">${toFa(t.count)}<span class="unit">سند</span></div><div class="kpi-sub">${toFa(t.cashCount)} نقدی • ${toFa(t.accrualCount)} تعهدی</div></div>
      <div class="kpi good"><div class="kpi-label">کل ورودی</div><div class="kpi-value" style="font-size:18px">${fmtMoney(t.in)}<span class="unit">تومان</span></div></div>
      <div class="kpi bad"><div class="kpi-label">کل خروجی</div><div class="kpi-value" style="font-size:18px">${fmtMoney(t.out)}<span class="unit">تومان</span></div></div>
      <div class="kpi gold"><div class="kpi-label">خالص گردش</div><div class="kpi-value" style="font-size:18px">${fmtMoney(t.net)}<span class="unit">تومان</span></div></div>
    </div>
    <div class="text-muted text-sm mt-8 mb-8">بازه ${fmtDate(from)} تا ${fmtDate(to)} — ردیف‌های «تعهدی» بدون جابه‌جایی پول‌اند (تعهدات شرکا، طلب نسیه، مالیات/اندوخته تقسیم سود). جمع ورودی و خروجی دقیقاً با «دخل و صندوق» برابر است.</div>
    <div class="table-wrap" style="max-height:44vh;overflow:auto">
      <table class="data" style="min-width:0">
        <thead><tr><th class="num">#</th><th>تاریخ</th><th>نوع</th><th>شرح</th><th class="num">ورودی</th><th class="num">خروجی</th><th>اثر</th></tr></thead>
        <tbody>
          ${j.rows.length ? j.rows.map((r) => `
            <tr class="${r.accrual ? 'journal-accrual' : ''}">
              <td class="num">${toFa(r.idx)}</td>
              <td style="white-space:nowrap">${escapeHtml(fmtDate(r.date))}${r.time ? ` <span class="text-muted text-sm">${toFa(r.time)}</span>` : ''}</td>
              <td style="white-space:nowrap">${escapeHtml(r.kind)}</td>
              <td class="truncate" style="max-width:300px" title="${escapeHtml(r.description)}">${escapeHtml(r.description)}</td>
              <td class="num">${r.cashIn ? fmtMoney(r.cashIn) : ''}</td>
              <td class="num">${r.cashOut ? fmtMoney(r.cashOut) : ''}</td>
              <td class="text-sm text-muted">${r.accrual ? 'تعهدی' : 'نقدی'}</td>
            </tr>`).join('') : '<tr><td colspan="7" class="text-muted">رویدادی در این بازه ثبت نشده</td></tr>'}
        </tbody>
        ${j.rows.length ? `<tfoot><tr><th colspan="4">جمع</th><th class="num">${fmtMoney(t.in)}</th><th class="num">${fmtMoney(t.out)}</th><th class="num">${fmtMoney(t.net)}</th></tr></tfoot>` : ''}
      </table>
    </div>`;

  const modal = openModal({
    title: 'دفتر روزنامه — همه رویدادهای مالی',
    content,
    size: 'wide',
    footer: `<button class="btn btn-outline" data-pdf type="button">${icon('pdf')} PDF (چندبرگه‌ای)</button><button class="btn btn-outline" data-excel type="button">${icon('excel')} اکسل</button><button class="btn btn-ghost" data-close type="button">بستن</button>`,
  });
  modal.foot.querySelector('[data-close]').addEventListener('click', modal.close);

  modal.foot.querySelector('[data-excel]').addEventListener('click', async () => {
    try {
      const { exportTableExcel } = await import('../core/exporters.js');
      await exportTableExcel(`journal-${j.from}-${j.to}`, 'دفتر روزنامه', [
        { key: 'idx', label: 'ردیف' },
        { key: 'date', label: 'تاریخ' },
        { key: 'time', label: 'ساعت' },
        { key: 'kind', label: 'نوع' },
        { key: 'description', label: 'شرح' },
        { key: 'cashIn', label: 'ورودی (تومان)' },
        { key: 'cashOut', label: 'خروجی (تومان)' },
        { key: 'accrualType', label: 'اثر' },
      ], j.rows.map((r) => ({ ...r, accrualType: r.accrual ? 'تعهدی' : 'نقدی' })));
      toast('فایل اکسل ساخته شد');
    } catch (e) { toast(e.message || 'خطا در ساخت اکسل', 'error'); }
  });

  modal.foot.querySelector('[data-pdf]').addEventListener('click', async () => {
    try {
      toast('در حال ساخت PDF…', 'info', 2500);
      const { exportElementPdf } = await import('../core/exporters.js');
      const el = buildJournalSheet(j);
      document.body.appendChild(el);
      try {
        await exportElementPdf(el, `journal-${j.from}-${j.to}.pdf`, { landscape: true, fitPage: false, margin: 10 });
        toast('PDF ساخته شد');
      } finally { el.remove(); }
    } catch (e) { toast(e.message || 'خطا در ساخت PDF', 'error'); }
  });
}

/** برگه PDF چندبرگه‌ای دفتر روزنامه (خارج از صفحه ساخته می‌شود) */
function buildJournalSheet(j) {
  const t = j.totals;
  const s = getSettings();
  const el = document.createElement('div');
  el.className = 'export-sheet';
  el.style.cssText = "position:fixed;right:-10000px;top:0;width:1080px;background:#fff;color:#111;padding:24px;font-family:'Vazirmatn',Tahoma,sans-serif;font-size:12px";
  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0f3d2e;padding-bottom:10px;margin-bottom:12px">
      <div>
        <h2 style="font-size:21px;color:#0f3d2e;margin:0">دفتر روزنامه — ${escapeHtml(fmtDate(j.from))} تا ${escapeHtml(fmtDate(j.to))}</h2>
        <div style="font-size:12px;color:#555;margin-top:4px">${escapeHtml(s.restaurantName || '')} — همه رویدادهای مالی؛ ردیف‌های تعهدی بدون جابه‌جایی پول‌اند</div>
      </div>
      <div style="font-size:11px;color:#777;text-align:left">${escapeHtml(s.restaurantName || '')}<br/>تولید: ${toFa(new Date().toLocaleString('fa-IR'))}</div>
    </div>
    <table style="width:100%;border-collapse:collapse">
      <thead><tr>${['#', 'تاریخ', 'نوع', 'شرح', 'ورودی (تومان)', 'خروجی (تومان)', 'اثر'].map((h, i) => `<th style="border:1px solid #d8d2c4;background:#efe8d8;padding:5px 7px;font-size:11.5px;text-align:${i >= 4 ? 'left' : 'right'}">${h}</th>`).join('')}</tr></thead>
      <tbody>
        ${j.rows.map((r) => `<tr>
          <td style="border:1px solid #e2ddd0;padding:4px 7px;text-align:left">${toFa(r.idx)}</td>
          <td style="border:1px solid #e2ddd0;padding:4px 7px;white-space:nowrap">${escapeHtml(fmtDate(r.date))}${r.time ? ` ${toFa(r.time)}` : ''}</td>
          <td style="border:1px solid #e2ddd0;padding:4px 7px;white-space:nowrap">${escapeHtml(r.kind)}</td>
          <td style="border:1px solid #e2ddd0;padding:4px 7px">${escapeHtml(r.description)}</td>
          <td style="border:1px solid #e2ddd0;padding:4px 7px;text-align:left">${r.cashIn ? fmtMoney(r.cashIn) : ''}</td>
          <td style="border:1px solid #e2ddd0;padding:4px 7px;text-align:left">${r.cashOut ? fmtMoney(r.cashOut) : ''}</td>
          <td style="border:1px solid #e2ddd0;padding:4px 7px">${r.accrual ? 'تعهدی' : 'نقدی'}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr style="background:#efe8d8;font-weight:800">
        <td colspan="4" style="border:1px solid #d8d2c4;padding:6px 7px">جمع (${toFa(t.count)} ردیف)</td>
        <td style="border:1px solid #d8d2c4;padding:6px 7px;text-align:left">${fmtMoney(t.in)}</td>
        <td style="border:1px solid #d8d2c4;padding:6px 7px;text-align:left">${fmtMoney(t.out)}</td>
        <td style="border:1px solid #d8d2c4;padding:6px 7px">خالص: ${fmtMoney(t.net)}</td>
      </tr></tfoot>
    </table>
    <div style="margin-top:12px;font-size:10.5px;color:#777">میزینو | MIZINO — دفتر روزنامه؛ برای ثبت‌های رسمی حسابداری از همین فایل استفاده کنید.</div>`;
  return el;
}
