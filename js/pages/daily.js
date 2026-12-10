/* ============================================================
   صفحه گزارش روزانه
   ============================================================ */

import { dailyReport } from '../services/reportService.js';
import { getSettings } from '../core/settings.js';
import { icon, toast, emptyState, datePickerHTML, setDateValue } from '../ui/components.js';
import { fmtMoney, fmtDateLong, toFa, escapeHtml, todayJalali, weekdayOf, fmtQty, toEn, num } from '../core/utils.js';

export const path = 'daily';
export const title = 'گزارش روزانه';
export const iconKey = 'calendar';

let date = todayJalali();

export async function render(root) {
  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>گزارش روزانه</h2>
        <div class="spacer"></div>
        ${datePickerHTML('d-date', date, { style: 'width:210px' })}
        <button class="btn btn-primary btn-sm" id="d-apply" type="button">نمایش</button>
        <button class="btn btn-outline btn-sm" id="d-today" type="button">امروز</button>
        <button class="btn btn-outline btn-sm" id="d-excel" type="button">${icon('excel')} اکسل</button>
        <button class="btn btn-outline btn-sm" id="d-print" type="button">${icon('pdf')} چاپ</button>
        <button class="btn btn-outline btn-sm" id="d-pdf" type="button">${icon('pdf')} PDF</button>
      </div>
      <div id="daily-area"><div class="empty-state"><p>در حال محاسبه…</p></div></div>
    </div>`;

  root.querySelector('#d-apply').addEventListener('click', () => {
    const v = toEn(root.querySelector('#d-date').value).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('تاریخ را از ستون‌ها انتخاب کنید', 'warn'); return; }
    date = v;
    load();
  });
  root.querySelector('#d-today').addEventListener('click', () => {
    date = todayJalali();
    setDateValue(root, 'd-date', date);
    load();
  });
  root.querySelector('#d-excel').addEventListener('click', exportExcel);
  root.querySelector('#d-pdf').addEventListener('click', exportPdf);
  root.querySelector('#d-print').addEventListener('click', async () => {
    const sheet = document.getElementById('daily-sheet');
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

/** تفکیک مبلغ کارت‌خوان در یک خط (فقط وقتی بیش از یک دستگاه باشد) */
function cardTerminalInline(list) {
  const rows = (list || []).filter((t) => num(t.amount, 0) > 0);
  if (rows.length < 2) return '';
  return ` <small class="text-muted">(${rows.map((t) => `${escapeHtml(t.name)} ${fmtMoney(t.amount)}`).join(' · ')})</small>`;
}

async function load() {
  const area = document.getElementById('daily-area');
  const d = await dailyReport(date);
  lastData = d;
  const p = d.profit;
  const revDelta = d.vsPrev.revenueDelta;
  const purchasedQty = d.purchases.reduce((a, pu) => a + (pu.lines || []).reduce((x, l) => x + num(l.qty, 0), 0), 0);
  const purchasesPaid = d.purchases.reduce((a, pu) => a + num(pu.paid, 0), 0);
  const purchasesOwed = d.purchases.reduce((a, pu) => a + num(pu.remaining, 0), 0);

  area.innerHTML = `
    <div class="export-sheet" id="daily-sheet">
      <div class="section-head">
        <h2>گزارش ${fmtDateLong(d.date)} — ${weekdayOf(d.date)}</h2>
        <div class="spacer"></div>
        ${revDelta !== 0 ? `<span class="badge ${revDelta > 0 ? 'green' : 'red'}">${revDelta > 0 ? '▲' : '▼'} ${fmtMoney(Math.abs(revDelta))} نسبت به روز قبل</span>` : ''}
      </div>

      <div class="kpi-grid">
        <div class="kpi gold"><div class="kpi-label">فروش امروز</div><div class="kpi-value">${fmtMoney(d.revenue)}<span class="unit">تومان</span></div><div class="kpi-sub">${toFa(d.salesCount)} سند</div></div>
        <div class="kpi"><div class="kpi-label">سود ناخالص</div><div class="kpi-value ${p.gross >= 0 ? 'text-success' : 'text-danger'}">${fmtMoney(p.gross)}</div></div>
        <div class="kpi ${p.net >= 0 ? 'good' : 'bad'}"><div class="kpi-label">سود خالص روز</div><div class="kpi-value">${fmtMoney(p.net)}</div></div>
        <div class="kpi"><div class="kpi-label">گردش نقدی</div><div class="kpi-value ${d.cashflow.net >= 0 ? 'text-success' : 'text-danger'}">${fmtMoney(d.cashflow.net)}</div><div class="kpi-sub">ورود ${fmtMoney(d.cashflow.in)} / خروج ${fmtMoney(d.cashflow.out)}</div></div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title">خلاصه مالی روز</div>
          <div class="summary-rows">
            <div class="s-row"><span class="label">نقدی</span><span class="mono-num">${fmtMoney(d.payments.cash)}</span></div>
            <div class="s-row"><span class="label">کارت‌خوان</span><span class="mono-num">${fmtMoney(d.payments.card)}${cardTerminalInline(d.payments.cardByTerminal)}</span></div>
            <div class="s-row"><span class="label">نسیه</span><span class="mono-num">${fmtMoney(d.payments.credit)}</span></div>
            <div class="s-row"><span class="label">دریافت نسیه امروز — نقدی</span><span class="mono-num text-success">+${fmtMoney(d.creditReceived.cash)}</span></div>
            <div class="s-row"><span class="label">دریافت نسیه امروز — کارتخوان</span><span class="mono-num text-success">+${fmtMoney(d.creditReceived.card)}</span></div>
            <div class="s-row"><span class="label">دریافت نسیه امروز — انتقال به حساب</span><span class="mono-num text-success">+${fmtMoney(d.creditReceived.transfer)}</span></div>
            <div class="s-row sub"><span class="label">درآمد</span><span class="mono-num">${fmtMoney(d.revenue)}</span></div>
            <div class="s-row"><span class="label">بهای تمام‌شده</span><span class="mono-num text-danger">−${fmtMoney(d.cogs)}</span></div>
            <div class="s-row"><span class="label">ضایعات</span><span class="mono-num text-danger">−${fmtMoney(d.wasteValue)}</span></div>
            <div class="s-row"><span class="label">هزینه‌های روز</span><span class="mono-num text-danger">−${fmtMoney(d.expensesTotal)}</span></div>
            <div class="s-row total"><span class="label">سود خالص</span><span class="mono-num">${fmtMoney(p.net)}</span></div>
          </div>
        </div>

        <div class="card">
          <div class="card-title">عملیات انبار و خرید</div>
          <div class="summary-rows">
            <div class="s-row"><span class="label">خریدهای روز</span><span class="mono-num">${toFa(d.purchases.length)} سند — ${toFa(purchasedQty)} قلم — ${fmtMoney(d.purchaseTotal)} تومان</span></div>
            <div class="s-row"><span class="label">مصرف شخصی شرکا</span><span class="mono-num">${toFa(d.personalWithdrawals.length)} مورد — ${fmtMoney(d.personalWithdrawalTotal)} تومان</span></div>
            <div class="s-row"><span class="label">ضایعات ثبت‌شده</span><span class="mono-num">${toFa(d.wasteMovs.length)} مورد</span></div>
            <div class="s-row"><span class="label">شمارش موجودی</span><span class="mono-num">${toFa(d.countsToday.length)} سند</span></div>
            <div class="s-row"><span class="label">کمبود موجودی فعلی</span><span class="mono-num ${d.lowStock.length ? 'text-danger' : 'text-success'}">${toFa(d.lowStock.length)} مورد</span></div>
          </div>
          ${d.wasteMovs.length ? `
            <div class="card-title mt-16" style="font-size:13.5px">جزئیات ضایعات</div>
            <div class="tbl-scroll"><table class="data" style="min-width:440px">
              <thead><tr><th>شرح</th><th class="num">مقدار</th><th class="num">ارزش (تومان)</th></tr></thead>
              <tbody>${d.wasteMovs.map((w) => `
                <tr><td>${escapeHtml(w.note)}${w.kind === 'food' ? ` <span class="badge gold">غذای پخته</span>` : ''}</td><td class="num">${w.kind === 'food' ? `${fmtQty(Math.abs(w.qty))} پرس` : fmtQty(Math.abs(w.qty))}</td><td class="num">${fmtMoney(Math.abs(w.value))}</td></tr>`).join('')}
              </tbody>
            </table></div>` : ''}
        </div>
      </div>

      <div class="card mt-16">
        <div class="card-title">فروش به تفکیک غذا</div>
        ${d.topFoods.length ? `
          <div class="tbl-scroll"><table class="data" style="min-width:480px">
            <thead><tr><th>غذا</th><th class="num">تعداد</th><th class="num">درآمد</th><th class="num">بهای تمام‌شده</th><th class="num">سود</th></tr></thead>
            <tbody>
              ${d.topFoods.map((f) => `
                <tr>
                  <td>${escapeHtml(f.name)}</td>
                  <td class="num">${toFa(f.qty)}</td>
                  <td class="num">${fmtMoney(f.revenue)}</td>
                  <td class="num">${fmtMoney(f.cost)}</td>
                  <td class="num"><b class="${f.revenue - f.cost >= 0 ? 'text-success' : 'text-danger'}">${fmtMoney(f.revenue - f.cost)}</b></td>
                </tr>`).join('')}
            </tbody>
          </table></div>` : '<div class="text-muted text-sm">فروشی در این روز ثبت نشده</div>'}
      </div>

      <div class="card mt-16" id="daily-expenses">
        <div class="card-title">ریز هزینه‌های روز</div>
        ${d.expenses.length ? `
          <div class="tbl-scroll"><table class="data" style="min-width:460px">
            <thead><tr><th>دسته</th><th>شرح</th><th>منبع پرداخت</th><th class="num">مبلغ (تومان)</th></tr></thead>
            <tbody>
              ${d.expenses.map((x) => `
                <tr>
                  <td>${escapeHtml(x.category || '—')}</td>
                  <td>${escapeHtml(x.description || `هزینه ${x.category || ''}`.trim())}</td>
                  <td>${x.source === 'card' ? 'کارت / بانک' : 'نقد (صندوق)'}</td>
                  <td class="num">${fmtMoney(x.amount)}</td>
                </tr>`).join('')}
              <tr style="background:var(--surface-2,#f7f4ec);font-weight:800">
                <td colspan="3">جمع هزینه‌های روز — ${toFa(d.expenses.length)} مورد</td>
                <td class="num">${fmtMoney(d.expensesTotal)}</td>
              </tr>
            </tbody>
          </table></div>` : '<div class="text-muted text-sm">هزینه‌ای در این روز ثبت نشده</div>'}
      </div>

      ${d.purchases.length ? `
      <div class="card mt-16">
        <div class="card-title">خریدهای روز — ریز اقلام</div>
        <div class="tbl-scroll"><table class="data" style="min-width:640px">
          <thead><tr><th>تأمین‌کننده</th><th>اقلام خریداری‌شده</th><th class="num">مقدار</th><th>واحد</th><th class="num">قیمت واحد (تومان)</th><th class="num">مبلغ ردیف (تومان)</th></tr></thead>
          <tbody>${d.purchases.flatMap((pu) => (pu.lines || []).map((l) => `
            <tr>
              <td>${escapeHtml(pu.supplierName || '—')}</td>
              <td>${escapeHtml(l.ingredientName || '—')}</td>
              <td class="num">${fmtQty(l.qty)}</td>
              <td>${escapeHtml(l.unit || '')}</td>
              <td class="num">${fmtMoney(l.unitPrice)}</td>
              <td class="num">${fmtMoney(l.total)}</td>
            </tr>`)).join('')}
            <tr style="background:var(--surface-2,#f7f4ec);font-weight:800">
              <td colspan="5">جمع خریدهای روز — ${toFa(d.purchases.length)} سند خرید، ${toFa(purchasedQty)} قلم</td>
              <td class="num">${fmtMoney(d.purchaseTotal)}</td>
            </tr>
            <tr>
              <td colspan="5">پرداخت‌شده</td>
              <td class="num">${fmtMoney(purchasesPaid)}</td>
            </tr>
            <tr>
              <td colspan="5">بدهی باقی‌مانده به تأمین‌کنندگان</td>
              <td class="num ${purchasesOwed > 0 ? 'text-danger' : ''}">${fmtMoney(purchasesOwed)}</td>
            </tr>
          </tbody>
        </table></div>
      </div>` : ''}

      ${d.personalWithdrawals.length ? `
      <div class="card mt-16">
        <div class="card-title">مصرف شخصی شرکا (خروجی انبار)</div>
        <div class="tbl-scroll"><table class="data" style="min-width:620px">
          <thead><tr><th>روز</th><th>ساعت</th><th>شریک</th><th>مادهٔ برداشت‌شده</th><th class="num">مقدار</th><th>واحد</th><th class="num">مبلغ (بهای خروج)</th><th>شرح</th></tr></thead>
          <tbody>${d.personalWithdrawals.map((w) => `
            <tr>
              <td>${escapeHtml(w.weekday || weekdayOf(w.date))}</td>
              <td>${escapeHtml(w.time || '—')}</td>
              <td><b>${escapeHtml(w.partnerName)}</b></td>
              <td>${escapeHtml(w.ingredientName)}</td>
              <td class="num">${fmtQty(w.qtyBase)}</td>
              <td>${escapeHtml(w.unit)}</td>
              <td class="num">${fmtMoney(w.value)}</td>
              <td>${escapeHtml(wdShortNote(w) || '—')}</td>
            </tr>`).join('')}
            <tr style="background:var(--surface-2,#f7f4ec);font-weight:800">
              <td colspan="6">جمع مصرف شخصی شرکا — ${toFa(d.personalWithdrawals.length)} مورد (کسر از حساب شرکا)</td>
              <td class="num">${fmtMoney(d.personalWithdrawalTotal)}</td>
              <td></td>
            </tr>
          </tbody>
        </table></div>
        <div class="alert info mt-8" style="font-size:12px">مبلغ‌ها به بهای میانگین وزنی لحظهٔ خروج محاسبه و از ماندهٔ حساب همان شریک کسر شده‌اند؛ روی صندوق و بهای تمام‌شدهٔ فروش اثری ندارد.</div>
      </div>` : ''}
    </div>`;
}

/** شرح کوتاه برداشت مصرف شخصی (پیش‌شماره «مصرف شخصی — نام شریک — » را حذف می‌کند) */
function wdShortNote(w) {
  const prefix = `مصرف شخصی — ${w.partnerName} — `;
  const n = w.note || '';
  return n.startsWith(prefix) ? n.slice(prefix.length) : n;
}

/** جمع پرداخت خریدهای روز (از lastData) */
function purchasesPaidOf(d) {
  return (d.purchases || []).reduce((a, pu) => a + num(pu.paid, 0), 0);
}
/** جمع بدهی خریدهای روز (از lastData) */
function purchasesOwedOf(d) {
  return (d.purchases || []).reduce((a, pu) => a + num(pu.remaining, 0), 0);
}

function exportExcel() {
  if (!lastData) return;
  import('../core/exporters.js').then(async ({ exportTableExcel }) => { try {
    const d = lastData;
    await exportTableExcel(`daily-${d.date}`, 'گزارش روزانه', [
      { key: 'item', label: 'شرح' }, { key: 'value', label: 'مقدار' },
    ], [
      { item: 'درآمد فروش', value: d.revenue },
      { item: 'بهای تمام‌شده', value: -d.cogs },
      { item: 'سود ناخالص', value: d.profit.gross },
      { item: 'ضایعات', value: -d.wasteValue },
      { item: 'هزینه‌ها', value: -d.expensesTotal },
      { item: 'سود خالص', value: d.profit.net },
      { item: 'نقدی', value: d.payments.cash },
      { item: 'کارت‌خوان', value: d.payments.card },
      ...(d.payments.cardByTerminal || []).map((t) => ({ item: `کارت‌خوان — ${t.name}`, value: t.amount })),
      { item: 'نسیه', value: d.payments.credit },
      { item: 'ورودی صندوق', value: d.cashflow.in },
      { item: 'خروجی صندوق', value: d.cashflow.out },
      ...d.purchases.flatMap((pu) => (pu.lines || []).map((l) => ({ item: `خرید — ${pu.supplierName || '—'} — ${l.ingredientName} ×${l.qty} ${l.unit || ''}`.replace(/\s+/g, ' ').trim(), value: -num(l.total, 0) }))),
      ...(d.purchases.length ? [
        { item: `جمع خریدهای روز (${d.purchases.length} سند)`, value: -d.purchaseTotal },
        { item: 'پرداخت‌شدهٔ خریدها', value: -purchasesPaidOf(d) },
        { item: 'بدهی تأمین‌کنندگان', value: -purchasesOwedOf(d) },
      ] : []),
      ...d.personalWithdrawals.map((w) => ({ item: `برداشت مصرف شخصی — ${w.partnerName} — ${w.ingredientName} ×${fmtQty(w.qtyBase)} ${w.unit}`.replace(/\s+/g, ' ').trim(), value: -num(w.value, 0) })),
      ...(d.personalWithdrawals.length ? [{ item: `جمع مصرف شخصی شرکا (${d.personalWithdrawals.length} مورد)`, value: -d.personalWithdrawalTotal }] : []),
      ...d.topFoods.map((f) => ({ item: `فروش ${f.name} ×${f.qty}`, value: f.revenue })),
      ...d.expenses.map((x) => ({ item: `هزینه — ${x.category || ''} ${x.description || ''}`.trim(), value: -num(x.amount, 0) })),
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
    const s = getSettings();
    const money = (n) => fmtMoney(n);
    const p = d.profit;

    const blocks = [
      { type: 'kpis', items: [
        { label: 'درآمد روز', value: `${money(d.revenue)} تومان` },
        { label: 'سود ناخالص', value: `${money(p.gross)} تومان` },
        { label: 'سود خالص روز', value: `${money(p.net)} تومان` },
        { label: 'اسناد فروش', value: `${toFa(d.salesCount)} سند` },
      ] },
      { type: 'table', title: 'خلاصه مالی روز', columns: [{ label: 'شرح' }, { label: 'مبلغ (تومان)', align: 'num' }],
        rows: [
          ['نقدی دریافتی', money(d.payments.cash)],
          ['کارت‌خوان', money(d.payments.card)],
          ...((d.payments.cardByTerminal || []).length > 1
            ? [['تفکیک کارت‌خوان‌ها', (d.payments.cardByTerminal || []).map((t) => `${t.name}: ${money(t.amount)}`).join(' · ')]]
            : []),
          ['نسیه', money(d.payments.credit)],
          ['دریافت نسیه — نقدی', d.creditReceived.cash ? `+${money(d.creditReceived.cash)}` : '۰'],
          ['دریافت نسیه — کارتخوان', d.creditReceived.card ? `+${money(d.creditReceived.card)}` : '۰'],
          ['دریافت نسیه — انتقال به حساب', d.creditReceived.transfer ? `+${money(d.creditReceived.transfer)}` : '۰'],
          ['مجموع دریافت نسیه', money(d.creditReceived.total)],
          ['درآمد', money(d.revenue)],
          ['بهای تمام‌شده', `−${money(d.cogs)}`],
          ['ضایعات', `−${money(d.wasteValue)}`],
          ['هزینه‌های روز', `−${money(d.expensesTotal)}`],
        ],
        totals: ['سود خالص', money(p.net)] },
      { type: 'table', title: 'فروش به تفکیک غذا', columns: [
        { label: 'غذا' }, { label: 'تعداد', align: 'num' }, { label: 'درآمد', align: 'num' },
        { label: 'بهای تمام‌شده', align: 'num' }, { label: 'سود', align: 'num' },
      ],
        rows: d.topFoods.length
          ? d.topFoods.map((f) => [f.name, toFa(f.qty), money(f.revenue), money(f.cost), money(f.revenue - f.cost)])
          : [['فروشی در این روز ثبت نشده', '—', '—', '—', '—']] },
      { type: 'table', title: 'ریز هزینه‌های روز', columns: [
        { label: 'دسته' }, { label: 'شرح' }, { label: 'منبع پرداخت' }, { label: 'مبلغ (تومان)', align: 'num' },
      ],
        rows: d.expenses.length
          ? d.expenses.map((x) => [x.category || '—', x.description || `هزینه ${x.category || ''}`.trim(), x.source === 'card' ? 'کارت / بانک' : 'نقد (صندوق)', money(x.amount)])
          : [['—', 'هزینه‌ای در این روز ثبت نشده', '—', '—']],
        totals: [`جمع هزینه‌های روز (${toFa(d.expenses.length)} مورد)`, '', '', money(d.expensesTotal)] },
      ...(d.purchases.length ? [{ type: 'table', title: 'خریدهای روز — ریز اقلام', columns: [
        { label: 'تأمین‌کننده' }, { label: 'اقلام خریداری‌شده' }, { label: 'مقدار', align: 'num' }, { label: 'واحد' }, { label: 'مبلغ ردیف (تومان)', align: 'num' },
      ],
        rows: [
          ...d.purchases.flatMap((pu) => (pu.lines || []).map((l) => [
            pu.supplierName || '—', l.ingredientName || '—', toFa(l.qty), l.unit || '', money(l.total),
          ])),
          ['پرداخت‌شدهٔ خریدها', '', '', '', money(purchasesPaidOf(d))],
          ['بدهی باقی‌مانده به تأمین‌کنندگان', '', '', '', money(purchasesOwedOf(d))],
        ],
        totals: [`جمع خریدهای روز (${toFa(d.purchases.length)} سند)`, '', '', '', money(d.purchaseTotal)] }] : []),
      ...(d.personalWithdrawals.length ? [{ type: 'table', title: 'مصرف شخصی شرکا (خروجی انبار)', columns: [
        { label: 'روز' }, { label: 'شریک' }, { label: 'مادهٔ برداشت‌شده' }, { label: 'مقدار', align: 'num' }, { label: 'واحد' }, { label: 'مبلغ (تومان)', align: 'num' }, { label: 'شرح' },
      ],
        rows: d.personalWithdrawals.map((w) => [w.weekday || weekdayOf(w.date), w.partnerName, w.ingredientName, toFa(w.qtyBase), w.unit, money(w.value), wdShortNote(w) || '—']),
        totals: [`جمع مصرف شخصی (${toFa(d.personalWithdrawals.length)} مورد)`, '', '', '', '', money(d.personalWithdrawalTotal), ''] }] : []),
      { type: 'table', title: 'گردش نقدی روز', columns: [{ label: 'ردیف' }, { label: 'مبلغ (تومان)', align: 'num' }],
        rows: [
          ['ورودی صندوق', money(d.cashflow.in)],
          ['خروجی صندوق', `−${money(d.cashflow.out)}`],
        ],
        totals: ['خالص گردش', money(d.cashflow.net)] },
      { type: 'note', text: `تاریخ: ${fmtDateLong(d.date)} — ${weekdayOf(d.date)} | ضایعات ثبت‌شده: ${toFa(d.wasteMovs.length)} مورد | کمبود موجودی فعلی: ${toFa(d.lowStock.length)} مورد` },
    ];

    await exportReportPdf({
      title: 'گزارش روزانه',
      subtitle: 'گزارش رسمی یک روز',
      range: `${fmtDateLong(d.date)} — ${weekdayOf(d.date)}`,
      brand: s.restaurantName || 'صبحانه‌سرای آفتاب',
      logo: s.restaurantLogo || './icons/logo.png',
      blocks,
    }, `daily-${d.date}.pdf`);
    toast('PDF ساخته شد');
  } catch (e) {
    toast(e.message || 'خطا در ساخت PDF', 'error');
  }
}
