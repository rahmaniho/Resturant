/* ============================================================
   صفحه داشبورد — آمار، نمودارها و هشدارها
   ============================================================ */

import { dashboardData, hourlyHeatmap, monthlyTrend, monthDaysSales } from '../services/reportService.js';
import { showSaleDetail } from './sales.js';
import { getSettings } from '../core/settings.js';
import { ICONS, kpiCard, emptyState, icon, toast } from '../ui/components.js';
import { fmtMoney, fmtToman, fmtDate, fmtDateLong, fmtDateShort, toFa, weekdayOf, escapeHtml, num, todayJalali, addDaysJalali, currentJalaliMonth, MONTHS } from '../core/utils.js';

export const path = 'dashboard';
export const title = 'داشبورد';
export const iconKey = 'dashboard';

function skeletonHTML() {
  return `<div class="page-enter" aria-busy="true">
    <div class="section-head"><div class="skel skel-title"></div><div class="spacer"></div><div class="skel skel-btn"></div></div>
    <div class="skel skel-goal"></div>
    <div class="kpi-grid">${'<div class="skel skel-kpi"></div>'.repeat(6)}</div>
    <div class="grid-2 mt-16"><div class="skel skel-card"></div><div class="skel skel-card"></div></div>
  </div>`;
}

export async function render(root) {
  root.innerHTML = skeletonHTML();
  const d = await dashboardData();

  const goodToday = d.profitToday.net >= 0;
  const chartCards = `
    <div class="grid-2 mt-16">
      <div class="card">
        <div class="card-title">${icon('chart')} فروش ۱۴ روز اخیر</div>
        <div class="chart-box"><canvas id="ch-sales14"></canvas></div>
      </div>
      <div class="card">
        <div class="card-title">${icon('wallet')} ترکیب پرداخت امروز</div>
        <div class="chart-box"><canvas id="ch-pay"></canvas></div>
      </div>
    </div>
    <div class="card mt-16" id="monthly-card">
      <div class="card-title">${icon('chart')} روند ماهانه
        <small class="text-muted" style="font-weight:400">۱۲ ماه اخیر — سری‌ها را با تیک روشن/خاموش کنید</small>
        <div class="spacer"></div>
        <div class="month-toggles" id="month-toggles">
          <label class="chip month-toggle" title="نمایش/مخفی‌سازی سری «فروش»"><input type="checkbox" data-series="revenue" checked> فروش</label>
          <label class="chip month-toggle" title="نمایش/مخفی‌سازی سری «سود خالص»"><input type="checkbox" data-series="profit" checked> سود</label>
          <label class="chip month-toggle" title="نمایش/مخفی‌سازی سری «خرید»"><input type="checkbox" data-series="purchases" checked> خرید</label>
          <label class="chip month-toggle" title="نمایش/مخفی‌سازی سری «هزینه‌ها»"><input type="checkbox" data-series="expenses" checked> هزینه‌ها</label>
        </div>
      </div>
      <div class="chart-box"><canvas id="ch-monthly"></canvas></div>
      <div class="text-sm text-muted mt-8" id="monthly-totals" aria-live="polite"></div>
    </div>
        <div class="card mt-16">
      <div class="card-title">${icon('menuBook')} پرفروش‌ترین غذاها (۳۰ روز اخیر)</div>
      <div class="chart-box sm"><canvas id="ch-top"></canvas></div>
    </div>
    <div class="card mt-16" id="heat-card">
      <div class="card-title">${icon('chart')} ساعت‌های پرفروش
        <span class="text-muted text-sm" style="font-weight:400">روز هفته × ساعت — رنگ بر اساس مبلغ فروش</span>
        <div class="spacer"></div>
        <div class="cat-chips" style="margin:0;padding:0;overflow:visible">
          <button class="chip active" type="button" data-heat="30">۳۰ روز اخیر</button>
          <button class="chip" type="button" data-heat="90">۹۰ روز اخیر</button>
        </div>
      </div>
      <div id="heat-wrap"><div class="empty-state"><p>در حال محاسبه…</p></div></div>
    </div>
    <div class="card mt-16" id="days-card">
      <div class="card-title">${icon('calendar')} تاریخ‌های پرفروش ماه
        <span class="text-muted text-sm" style="font-weight:400">روز × مبلغ فروش — هر چه تیره‌تر، پرفروش‌تر</span>
        <div class="spacer"></div>
        <div class="flex" style="gap:6px;align-items:center">
          <button class="btn btn-ghost btn-sm" id="md-prev" type="button" title="ماه قبل" aria-label="ماه قبل">‹</button>
          <span class="chip" id="md-label" style="cursor:default;font-weight:800"></span>
          <button class="btn btn-ghost btn-sm" id="md-next" type="button" title="ماه بعد" aria-label="ماه بعد">›</button>
        </div>
      </div>
      <div id="md-wrap"><div class="empty-state"><p>در حال محاسبه…</p></div></div>
    </div>`;

  const alerts = [];
  if (d.lowStock.length) {
    alerts.push(`<div class="alert warn">${icon('alert')}<div><b>کمبود موجودی:</b> ${d.lowStock.slice(0, 5).map((i) => escapeHtml(`${i.name} (${fmtMoney(i.stock)} ${escapeHtml(i.baseUnit)})`)).join('، ')}${d.lowStock.length > 5 ? ` و ${toFa(d.lowStock.length - 5)} مورد دیگر` : ''}</div></div>`);
  }
  if (d.expiring.length) {
    const expired = d.expiring.filter((e) => e.expired).length;
    alerts.push(`<div class="alert ${expired ? 'danger' : 'warn'}">${icon('alert')}<div><b>انقضای مواد:</b> ${d.expiring.slice(0, 5).map((i) => escapeHtml(`${i.name}${i.expired ? ' (منقضی)' : ` تا ${fmtDate(i.expiryDate)}`}`)).join('، ')}</div></div>`);
  }
  if (d.supplierDebt > 0) {
    alerts.push(`<div class="alert info">${icon('info')}<div><b>بدهی تأمین‌کنندگان:</b> ${fmtToman(d.supplierDebt)}</div></div>`);
  }
  if (d.creditReceivable > 0) {
    alerts.push(`<div class="alert info">${icon('info')}<div><b>طلب از مشتریان (نسیه):</b> ${fmtToman(d.creditReceivable)}</div></div>`);
  }

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>${escapeHtml(fmtDateLong(d.today))} — ${escapeHtml(weekdayOf(d.today))}</h2>
        <div class="spacer"></div>
        <span class="text-sm text-muted" id="dash-updated" title="زمان آخرین بروزرسانی ارقام"></span>
        <button class="btn btn-outline btn-sm" id="btn-refresh" type="button" title="تازه‌سازی ارقام داشبورد">${icon('refresh')} تازه‌سازی</button>
        <button class="btn btn-gold" id="btn-new-sale" type="button">${icon('cart')} ثبت فروش سریع</button>
      </div>

      ${goalTileHTML(d)}

      <div class="kpi-grid">
        ${kpiCard({ label: 'فروش امروز', value: fmtMoney(d.revenueToday), unit: 'تومان', iconName: 'wallet', sub: `${toFa(d.salesCountToday)} سند • دیروز تا این ساعت: ${fmtMoney(d.vsYesterday.yesterdayPartial)}` })}
        ${kpiCard({ label: 'سود خالص امروز', value: fmtMoney(d.profitToday.net), unit: 'تومان', cls: goodToday ? 'good' : 'bad', iconName: 'chart', sub: `ناخالص: ${fmtMoney(d.profitToday.gross)}` })}
        ${kpiCard({ label: 'موجودی صندوق', value: fmtMoney(d.balance), unit: 'تومان', iconName: 'wallet' })}
        ${kpiCard({ label: 'بدهی تأمین‌کنندگان', value: fmtMoney(d.supplierDebt), unit: 'تومان', cls: d.supplierDebt > 0 ? 'bad' : '', iconName: 'truck' })}
        ${kpiCard({ label: 'طلب نسیه', value: fmtMoney(d.creditReceivable), unit: 'تومان', cls: 'gold', iconName: 'cart' })}
        ${kpiCard({ label: 'هشدار موجودی', value: toFa(d.lowStock.length), unit: 'مورد', cls: d.lowStock.length ? 'bad' : 'good', iconName: 'alert', sub: `${toFa(d.counts.activeFoods)} غذای فعال` })}
      </div>

      ${alerts.length ? `<div class="grid-3 mb-16">${alerts.join('')}</div>` : `<div class="alert success mb-16">${icon('check')}<div>همه هشدارها مردود است؛ وضعیت انبار و مالی نرمال است.</div></div>`}

      ${agingStripHTML(d)}

      <div class="grid-2">
        <div class="card">
          <div class="card-title">${icon('chart')} خلاصه ماه جاری</div>
          <div class="summary-rows">
            <div class="s-row"><span class="label">درآمد فروش</span><span class="value mono-num">${fmtMoney(d.month.revenue)}</span></div>
            <div class="s-row"><span class="label">بهای تمام‌شده</span><span class="value mono-num text-danger">−${fmtMoney(d.month.cogs)}</span></div>
            <div class="s-row"><span class="label">ضایعات</span><span class="value mono-num text-danger">−${fmtMoney(d.month.waste)}</span></div>
            <div class="s-row"><span class="label">هزینه‌ها</span><span class="value mono-num text-danger">−${fmtMoney(d.month.expenses)}</span></div>
            <div class="s-row total"><span class="label">سود خالص ماه</span><span class="value mono-num">${fmtMoney(d.month.profit.net)}</span></div>
          </div>
        </div>
        <div class="card">
          <div class="card-title">${icon('cart')} آخرین فروش‌ها</div>
          ${d.recentSales.length ? `
            <div class="table-wrap">
            <table class="data" style="min-width:0">
              <thead><tr><th>زمان</th><th>اقلام</th><th class="num">مبلغ</th></tr></thead>
              <tbody>
                ${d.recentSales.map((s) => `
                  <tr class="row-click" data-sale="${escapeHtml(String(s.id))}" tabindex="0" role="button" title="نمایش فاکتور فروش">
                    <td>${toFa(s.time)} <span class="text-muted text-sm">${fmtDate(s.date)}</span></td>
                    <td class="truncate mw-200">${escapeHtml(s.items.map((i) => i.foodName).join('، '))}</td>
                    <td class="num">${fmtMoney(s.total)}</td>
                  </tr>`).join('')}
              </tbody>
            </table></div>` : emptyState({ title: 'هنوز فروشی ثبت نشده', text: 'اولین فروش خود را ثبت کنید' })}
        </div>
      </div>

      ${chartCards}

      <div class="dash-foot">
        <span>آخرین سند فروش: ${d.latestSaleAt ? `${fmtDate(d.latestSaleAt.date)} — ساعت ${toFa(d.latestSaleAt.time || '—')}` : 'هنوز فروشی ثبت نشده'}</span>
        <span class="dot" aria-hidden="true">•</span>
        <span>تازه‌سازی دستی — دکمهٔ «تازه‌سازی» بالا</span>
      </div>
    </div>`;

  root.querySelector('#btn-new-sale').addEventListener('click', () => {
    window.location.hash = '#/sales';
  });

  drawCharts(d);
  drawMonthlyChart();

  // نقشه‌گرمای ساعت‌های پرفروش (۳۰ روز پیش‌فرض، قابل تغییر به ۹۰ روز)
  const heatWrap = root.querySelector('#heat-wrap');
  const renderHeat = async (days) => {
    root.querySelectorAll('[data-heat]').forEach((b) => b.classList.toggle('active', Number(b.dataset.heat) === days));
    heatWrap.innerHTML = '<div class="empty-state"><p>در حال محاسبه…</p></div>';
    try {
      const to = todayJalali();
      const from = addDaysJalali(to, -(days - 1));
      heatWrap.innerHTML = heatHTML(await hourlyHeatmap(from, to));
    } catch (e) {
      console.error(e);
      heatWrap.innerHTML = '<div class="alert danger">خطا در محاسبه نقشه‌گرمای فروش</div>';
    }
  };
  root.querySelectorAll('[data-heat]').forEach((b) => {
    b.addEventListener('click', () => renderHeat(Number(b.dataset.heat)));
  });
  renderHeat(30);

  // تاریخ‌های پرفروش ماه (پیش‌فرض: ماه جاری؛ قابل مرور ماه‌های گذشته)
  const mdWrap = root.querySelector('#md-wrap');
  const mdLabel = root.querySelector('#md-label');
  const mdPrev = root.querySelector('#md-prev');
  const mdNext = root.querySelector('#md-next');
  let mdOffset = 0; // ۰ = ماه جاری؛ مقدار منفی = ماه‌های قبل
  const shiftMonth = (jy, jm, delta) => {
    let m = jm + delta; let y = jy;
    while (m <= 0) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return { jy: y, jm: m };
  };
  const renderDays = async () => {
    const cur = currentJalaliMonth();
    const { jy, jm } = shiftMonth(cur.jy, cur.jm, mdOffset);
    mdLabel.textContent = `${MONTHS[jm - 1]} ${toFa(jy)}`;
    mdNext.disabled = mdOffset === 0;
    mdPrev.disabled = mdOffset <= -36;
    mdWrap.innerHTML = '<div class="empty-state"><p>در حال محاسبه…</p></div>';
    try {
      mdWrap.innerHTML = daysHTML(await monthDaysSales(jy, jm));
    } catch (e) {
      console.error(e);
      mdWrap.innerHTML = '<div class="alert danger">خطا در محاسبهٔ فروش روزهای ماه</div>';
    }
  };
  mdPrev.addEventListener('click', () => { mdOffset = Math.max(-36, mdOffset - 1); renderDays(); });
  mdNext.addEventListener('click', () => { mdOffset = Math.min(0, mdOffset + 1); renderDays(); });
  renderDays();

  // کلیک روی فروش‌های اخیر → نمایش فاکتور همان سند
  root.querySelectorAll('[data-sale]').forEach((row) => {
    const open = () => {
      const sale = d.recentSales.find((x) => String(x.id) === row.dataset.sale);
      if (sale) showSaleDetail(sale);
    };
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });

  // حرکت به صفحه مشتریان با کلیک روی نوار نسیه
  const agingEl = root.querySelector('#aging-strip');
  if (agingEl) {
    const go = () => { window.location.hash = '#/customers'; };
    agingEl.addEventListener('click', go);
    agingEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  }

  // دکمه تنظیم هدف (در حالت بدون هدف)
  root.querySelector('#btn-set-goal')?.addEventListener('click', () => { window.location.hash = '#/settings'; });

  // صفحهٔ داشبورد به‌صورت خودکار رفرش نمی‌شود؛ هر وقت خواستی دکمه «تازه‌سازی» را بزن
  const upd = root.querySelector('#dash-updated');
  if (upd) {
    try { upd.textContent = `بروزرسانی: ${new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' }).format(new Date())}`; } catch { /* noop */ }
  }
  root.querySelector('#btn-refresh')?.addEventListener('click', () => { render(root); });
}

/** ساخت جدول نقشه‌گرمای روز × ساعت */
function heatHTML(hd) {
  if (!hd.totalCount) {
    return emptyState({ title: 'فروشی در این بازه نیست', text: 'با ثبت فروش، پیک ساعت‌های شلوغ این‌جا دیده می‌شود' });
  }
  const hourLabel = (h) => `${toFa(String(h).padStart(2, '0'))}:۰۰`;
  const cellAlpha = (rev) => (rev > 0 ? (0.14 + 0.72 * (rev / (hd.maxRevenue || 1))).toFixed(3) : '0');
  const rows = hd.hours.map((h, hi) => {
    const cells = hd.cells[hi].map((c, di) => {
      const a = cellAlpha(c.revenue);
      const bg = c.revenue > 0 ? ` style="background:rgba(20,80,61,${a});${Number(a) > 0.55 ? 'color:#fff;' : ''}"` : '';
      const title = `${hd.dayNames[di]} ${hourLabel(h)} — ${toFa(c.count)} فروش • ${fmtMoney(c.revenue)} تومان`;
      return `<div class="heat-cell${c.revenue > 0 ? ' on' : ''}"${bg} title="${escapeHtml(title)}">${c.count ? toFa(c.count) : ''}</div>`;
    }).join('');
    return `<div class="heat-row"><div class="heat-hour">${hourLabel(h)}</div>${cells}</div>`;
  }).join('');
  const peak = hd.peak ? `<b>${escapeHtml(hd.peak.day)} ساعت ${toFa(String(hd.peak.hour).padStart(2, '0'))}:۰۰</b> — ${toFa(hd.peak.count)} فروش (${fmtMoney(hd.peak.revenue)} تومان)` : '—';
  return `
    <div class="heatmap" role="table" aria-label="نقشه‌گرمای ساعت‌های پرفروش">
      <div class="heat-row heat-head"><div class="heat-hour"></div>${hd.dayNames.map((d) => `<div class="heat-cell head">${escapeHtml(d)}</div>`).join('')}</div>
      ${rows}
    </div>
    <div class="heat-foot">
      <div class="heat-legend"><span class="text-sm text-muted">کم</span><span class="heat-legend-bar" aria-hidden="true"></span><span class="text-sm text-muted">زیاد</span></div>
      <div class="text-sm">پیک: ${peak}</div>
      <div class="text-sm text-muted">${toFa(hd.totalCount)} سند • ${fmtMoney(hd.totalRevenue)} تومان در این بازه</div>
    </div>`;
}

/** ساخت گرید روزهای ماه با شدت رنگ بر اساس مبلغ فروش */
function daysHTML(md) {
  if (!md.totalCount) {
    return emptyState({ title: 'فروشی در این ماه ثبت نشده', text: 'با ثبت فروش، روزهای پرفروش این‌جا دیده می‌شود' });
  }
  const DAY_IDX = [6, 0, 1, 2, 3, 4, 5]; // شنبه..جمعه
  const HEADS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
  const fmtCompact = (n) => {
    if (n >= 1e6) return `${toFa((n / 1e6).toFixed(1))}م`;
    if (n >= 1e3) return `${toFa(Math.round(n / 1e3))}هـ`;
    return toFa(n);
  };
  const alpha = (rev) => (rev > 0 ? (0.14 + 0.74 * (rev / (md.maxRevenue || 1))).toFixed(3) : '0');
  // جای خالی قبل از روز اول (بر اساس روز هفته)
  const firstIdx = DAY_IDX.indexOf(md.days[0]?.weekdayIdx ?? 6);
  const cells = [...Array(Math.max(0, firstIdx)).fill(null), ...md.days];
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  while (rows.length && rows[rows.length - 1].length < 7) rows[rows.length - 1].push(null);

  const grid = rows.map((row) => `<div class="md-row">${row.map((d) => {
    if (!d) return '<div class="md-day-blank"></div>';
    const a = alpha(d.revenue);
    const on = d.revenue > 0;
    const bg = on ? ` style="background:rgba(20,80,61,${a});${Number(a) > 0.55 ? 'color:#fff;' : ''}"` : '';
    const isBest = md.best && d.date === md.best.date;
    const title = `${fmtDate(d.date)} (${d.weekday}) — ${toFa(d.count)} فروش • ${fmtMoney(d.revenue)} تومان`;
    return `<div class="md-day${on ? ' on' : ''}${isBest ? ' best' : ''}"${bg} title="${escapeHtml(title)}"><span class="md-daynum">${toFa(d.day)}</span>${on ? `<span class="md-rev">${fmtCompact(d.revenue)}</span>` : ''}</div>`;
  }).join('')}</div>`).join('');

  const best = md.best
    ? `<b>${escapeHtml(md.best.weekday)} ${toFa(md.best.day)} ${escapeHtml(MONTHS[md.jm - 1])}</b> — ${toFa(md.best.count)} فروش (${fmtMoney(md.best.revenue)} تومان)`
    : '—';
  const top3 = (md.top3 || []).map((d, i) => `<span class="chip" style="cursor:default">${toFa(i + 1)}) ${escapeHtml(d.weekday)} ${toFa(d.day)} ${escapeHtml(MONTHS[md.jm - 1])} — ${fmtMoney(d.revenue)}</span>`).join(' ');
  return `
    <div class="month-days" role="table" aria-label="فروش روزهای ${escapeHtml(md.monthLabel)}">
      <div class="md-row">${HEADS.map((h) => `<div class="md-head">${h}</div>`).join('')}</div>
      ${grid}
    </div>
    <div class="heat-foot">
      <div class="heat-legend"><span class="text-sm text-muted">کم</span><span class="heat-legend-bar" aria-hidden="true"></span><span class="text-sm text-muted">زیاد</span></div>
      <div class="text-sm">پر فروش‌ترین روز: ${best}</div>
      <div class="text-sm text-muted">${toFa(md.totalCount)} سند • ${fmtMoney(md.totalRevenue)} تومان در این ماه</div>
    </div>
    ${top3 ? `<div class="flex flex-wrap mt-8" style="gap:6px;align-items:center"><span class="text-sm text-muted">برترین روزها:</span>${top3}</div>` : ''}`;
}

/** وضعیت تیک‌های نمودار ماهانه (در localStorage ذخیره می‌شود) */
const MONTHLY_STATE_KEY = 'aftab.monthlyTrend.v1';
const MONTHLY_SERIES = ['revenue', 'profit', 'purchases', 'expenses'];

function loadMonthlyState() {
  const def = { revenue: true, profit: true, purchases: true, expenses: true };
  try {
    const raw = JSON.parse(localStorage.getItem(MONTHLY_STATE_KEY) || '{}');
    return { ...def, ...Object.fromEntries(MONTHLY_SERIES.map((k) => [k, raw[k] !== false])) };
  } catch { return def; }
}

function saveMonthlyState(state) {
  try { localStorage.setItem(MONTHLY_STATE_KEY, JSON.stringify(state)); } catch { /* اختیاری */ }
}

/** روند ۱۲ ماههٔ اخیر: فروش، سود خالص، خرید و هزینه‌ها — با تیک‌های روشن/خاموش سری‌ها */
async function drawMonthlyChart() {
  const canvas = document.getElementById('ch-monthly');
  if (!canvas) return;
  const Chart = window.Chart;
  if (!Chart) return; // بدون کتابخانهٔ نمودار اتفاقی نیفتد
  let monthly;
  try {
    monthly = await monthlyTrend(12);
  } catch (e) {
    console.error(e);
    const wrap = document.getElementById('monthly-card');
    if (wrap) wrap.querySelector('.chart-box').innerHTML = '<div class="alert danger">محاسبهٔ روند ماهانه با خطا روبه‌رو شد</div>';
    return;
  }

  const cs = getComputedStyle(document.documentElement);
  const gold = cs.getPropertyValue('--gold-500').trim() || '#d4a017';
  const green = cs.getPropertyValue('--green-700').trim() || '#14503d';
  const brick = '#b85c4a';
  const sage = '#8aa396';
  const grid = cs.getPropertyValue('--chart-grid').trim() || 'rgba(0,0,0,.08)';
  const text = cs.getPropertyValue('--chart-text').trim() || '#666';

  const state = loadMonthlyState();
  const labels = monthly.map((m) => m.fullLabel);
  const dsIndex = { revenue: 0, purchases: 1, expenses: 2, profit: 3 };
  const bar = { type: 'bar', borderRadius: 5, maxBarThickness: 18 };

  destroy('ch-monthly');
  const chart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { ...bar, label: 'فروش', data: monthly.map((m) => m.revenue), backgroundColor: gold, hidden: !state.revenue },
        { ...bar, label: 'خرید', data: monthly.map((m) => m.purchases), backgroundColor: sage, hidden: !state.purchases },
        { ...bar, label: 'هزینه‌ها', data: monthly.map((m) => m.expenses), backgroundColor: brick, hidden: !state.expenses },
        {
          type: 'line', label: 'سود خالص', data: monthly.map((m) => m.profit),
          borderColor: green, backgroundColor: green, tension: 0.35, borderWidth: 2.5,
          pointRadius: 3, fill: false, hidden: !state.profit,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }, // کنترل سری‌ها با تیک‌های بالا است
        tooltip: { rtl: true, callbacks: { label: (c) => ` ${c.dataset.label}: ${fmtMoney(c.raw)} تومان` } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 9 }, maxRotation: 45, autoSkip: false } },
        y: { grid: { color: grid }, ticks: { callback: (v) => toFa(Number(v).toLocaleString('en-US')), font: { size: 10 } } },
      },
    },
  });

  // جمع ۱۲ ماه زیر نمودار
  const sum = (k) => monthly.reduce((a, m) => a + (m[k] || 0), 0);
  const sumEl = document.getElementById('monthly-totals');
  if (sumEl) {
    sumEl.textContent = `جمع ۱۲ ماه — فروش: ${fmtMoney(sum('revenue'))} • سود خالص: ${fmtMoney(sum('profit'))} • خرید: ${fmtMoney(sum('purchases'))} • هزینه‌ها: ${fmtMoney(sum('expenses'))} تومان`;
  }

  document.querySelectorAll('#month-toggles input[data-series]').forEach((cb) => {
    cb.checked = state[cb.dataset.series] !== false;
    cb.closest('.month-toggle')?.classList.toggle('off', !cb.checked);
    cb.addEventListener('change', () => {
      const key = cb.dataset.series;
      state[key] = cb.checked;
      saveMonthlyState(state);
      const idx = dsIndex[key];
      if (chart && chart.data && chart.data.datasets[idx]) {
        chart.data.datasets[idx].hidden = !cb.checked;
        chart.update();
      }
      cb.closest('.month-toggle')?.classList.toggle('off', !cb.checked);
    });
  });
}

function drawCharts(d) {
  const Chart = window.Chart;
  if (!Chart) { toast('نمودارها بارگذاری نشدند', 'warn'); return; }
  const cs = getComputedStyle(document.documentElement);
  const gold = cs.getPropertyValue('--gold-500').trim() || '#d4a017';
  const green = cs.getPropertyValue('--green-700').trim() || '#14503d';
  const grid = cs.getPropertyValue('--chart-grid').trim() || 'rgba(0,0,0,.08)';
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

  const baseOpts = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { rtl: true, labels: { font: { family: "'Vazirmatn'" } } } },
  };

  destroy('ch-sales14');
  new Chart(document.getElementById('ch-sales14'), {
    type: 'bar',
    data: {
      labels: d.series.map((s) => fmtDateShort(s.date)),
      datasets: [{
        label: 'فروش (تومان)',
        data: d.series.map((s) => s.revenue),
        backgroundColor: gold,
        borderRadius: 6,
        maxBarThickness: 26,
      }],
    },
    options: {
      ...baseOpts,
      plugins: { ...baseOpts.plugins, legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 } } },
        y: { grid: { color: grid }, ticks: { callback: (v) => toFa(Number(v).toLocaleString('en-US')), font: { size: 10 } } },
      },
    },
  });

  const split = d.paySplit;
  const hasPay = split.cash + split.card + split.credit > 0;
  destroy('ch-pay');
  new Chart(document.getElementById('ch-pay'), {
    type: 'doughnut',
    data: {
      labels: ['نقدی', 'کارت‌خوان', 'نسیه'],
      datasets: [{
        data: hasPay ? [split.cash, split.card, split.credit] : [1],
        backgroundColor: hasPay ? [green, gold, '#8aa396'] : ['#e6e2d8'],
        borderWidth: 0,
      }],
    },
    options: {
      ...baseOpts,
      cutout: '62%',
      plugins: {
        legend: { position: 'bottom', rtl: true },
        tooltip: { rtl: true, callbacks: { label: (c) => ` ${c.label}: ${fmtMoney(c.raw)} تومان` } },
      },
    },
  });

  destroy('ch-top');
  new Chart(document.getElementById('ch-top'), {
    type: 'bar',
    data: {
      labels: d.topFoods.map((f) => f.name),
      datasets: [{
        label: 'درآمد (تومان)',
        data: d.topFoods.map((f) => f.revenue),
        backgroundColor: green,
        borderRadius: 6,
      }],
    },
    options: {
      ...baseOpts,
      indexAxis: 'y',
      plugins: { legend: { display: false }, tooltip: { rtl: true } },
      scales: {
        x: { grid: { color: grid }, ticks: { callback: (v) => toFa(Number(v).toLocaleString('en-US')) } },
        y: { grid: { display: false } },
      },
    },
  });
}

function destroy(id) {
  const c = window.Chart?.getChart?.(document.getElementById(id));
  c?.destroy();
}
/** کاشی هدف فروش روزانه + مقایسه با دیروزِ همین ساعت */
function goalTileHTML(d) {
  const goal = num(getSettings().dailySalesGoal, 0);
  const rev = d.revenueToday;
  const vs = d.vsYesterday;
  const delta = num(vs.deltaPct, 0);
  const vsBlock = `
    <div class="goal-vs">
      <div class="vs-label">نسبت به دیروز تا همین ساعت</div>
      <div class="vs-row"><span>امروز تا الان</span><b>${fmtMoney(rev)}</b></div>
      <div class="vs-row"><span>دیروز تا این ساعت (${fmtDate(vs.yesterdayDate)})</span><b>${fmtMoney(vs.yesterdayPartial)}</b></div>
      <div class="vs-delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${toFa(Math.abs(delta))}٪ ${delta >= 0 ? 'بیشتر' : 'کمتر'} از دیروز</div>
    </div>`;

  if (!goal) {
    return `
    <div class="goal-tile unset">
      <div class="goal-info">
        <div class="goal-title">هدف فروش روزانه تعریف نشده</div>
        <div class="goal-numbers text-muted">با تعیین یک عدد در تنظیمات، رینگ پیشرفت روزانه این‌جا دیده می‌شود.</div>
        <div class="goal-foot"><button class="btn btn-outline btn-sm" id="btn-set-goal" type="button">${icon('chart')} تنظیم هدف روزانه</button></div>
      </div>
      ${vsBlock}
    </div>`;
  }

  const pct = Math.min(1, rev / goal);
  const R = 33;
  const C = 2 * Math.PI * R;
  const off = (C * (1 - pct)).toFixed(1);
  const pctFa = toFa(Math.round(pct * 100));
  const remaining = Math.max(0, goal - rev);
  return `
    <div class="goal-tile${pct >= 1 ? ' done' : ''}">
      <div class="goal-ring-wrap" role="img" aria-label="پیشرفت هدف فروش روزانه ${pctFa} درصد">
        <svg class="goal-ring" viewBox="0 0 84 84" aria-hidden="true">
          <circle class="ring-bg" cx="42" cy="42" r="${R}" />
          <circle class="ring-fg" cx="42" cy="42" r="${R}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off}" />
        </svg>
        <div class="goal-pct">${pctFa}<span class="goal-pct-sign">٪</span></div>
      </div>
      <div class="goal-info">
        <div class="goal-title">هدف فروش امروز${pct >= 1 ? ' — محقق شد!' : ''}</div>
        <div class="goal-numbers"><b>${fmtMoney(rev)}</b> از ${fmtMoney(goal)} تومان</div>
        <div class="goal-foot text-muted">${pct >= 1 ? 'آفرین! هدف امروز کامل شد.' : `مانده تا هدف: ${fmtMoney(remaining)} تومان`}</div>
      </div>
      ${vsBlock}
    </div>`;
}

/** نوار سن طلب‌های نسیه (۰–۷ / ۸–۳۰ / +۳۰ روز) — کلیک به صفحه مشتریان */
function agingStripHTML(d) {
  const a = d.creditAging;
  if (!a || a.total <= 0) return '';
  return `
    <div class="aging-strip" id="aging-strip" role="button" tabindex="0" title="برای پیگیری نسیه‌ها به صفحه «مشتریان» بروید">
      <div class="aging-head">${icon('users')} <span>سن طلب نسیه</span></div>
      <div class="aging-buckets">
        <span class="aging-pill fresh">تا ۷ روز: ${fmtMoney(a.fresh)}</span>
        <span class="aging-pill mid">۸ تا ۳۰ روز: ${fmtMoney(a.mid)}</span>
        <span class="aging-pill old">بیش از ۳۰ روز: ${fmtMoney(a.old)}</span>
      </div>
      <div class="aging-total mono-num">${fmtMoney(a.total)} <span class="text-muted text-sm">(${toFa(a.count)} سند)</span></div>
      <span class="aging-go">مشتریان</span>
    </div>`;
}
