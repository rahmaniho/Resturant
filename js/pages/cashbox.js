/* ============================================================
   صفحه دخل و صندوق — گردش نقدی
   ============================================================ */

import {
  cashBalance, listCashEntries, addCashEntry, deleteCashEntry, cashFlow, cardSalesFlow, cardTerminalsFlow,
  cashReport, ensureInitialCash, accountBalances, createTransfer, deleteTransfer, entryAccount,
} from '../services/cashService.js';
import { getSettings } from '../core/settings.js';
import { creditReceiptsBreakdown } from '../services/salesService.js';
import {
  icon, toast, confirmDialog, buildTable, emptyState, openModal,
  fieldText, fieldNum, fieldDate, fieldSelect, setDateValue,
} from '../ui/components.js';
import { fmtMoney, fmtDate, fmtDateLong, toFa, escapeHtml, num, todayJalali, addDaysJalali, currentJalaliMonth, toEn } from '../core/utils.js';

export const path = 'cashbox';
export const title = 'دخل و صندوق';
export const iconKey = 'wallet';

let ctx = null;
let filters = { from: '', to: '', type: '', account: '' };

export async function render(root) {
  await ensureInitialCash();
  const month = currentMonth();
  ctx = {
    balance: await cashBalance(),
    balances: await accountBalances(),
    entries: await listCashEntries(),
    monthFlow: await cashFlow(month.from, month.to),
    monthCard: await cardSalesFlow(month.from, month.to),
    monthCredit: await creditReceiptsBreakdown(month.from, month.to),
    monthTerminals: await cardTerminalsFlow(month.from, month.to),
  };

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>صندوق و گردش نقدی</h2>
        <div class="spacer"></div>
        <button class="btn btn-primary" id="btn-add" type="button">${icon('plus')} ثبت دریافت/پرداخت</button>
        <button class="btn btn-outline" id="btn-transfer" type="button" title="جابه‌جایی پول بین نقد دخل و حساب بانکی">${icon('refresh')} انتقال نقد ↔ بانک</button>
        <button class="btn btn-outline" id="btn-adjust" type="button" title="افزایش یا کاهش دستی ماندهٔ نقد دخل و حساب بانکی — برای اصلاح مانده پس از پاک‌شدن کش یا اختلاف شمارش">${icon('edit')} اصلاح موجودی</button>
        <button class="btn btn-outline" id="btn-report" type="button">${icon('chart')} گزارش صندوق</button>
        <button class="btn btn-outline" id="btn-excel" type="button">${icon('excel')} اکسل</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi good"><div class="kpi-label">${icon('wallet')} موجودی نقدی دخل</div><div class="kpi-value">${fmtMoney(ctx.balances.cash)}<span class="unit">تومان</span></div><div class="kpi-sub">پول فیزیکی داخل دخل</div></div>
        <div class="kpi"><div class="kpi-label">${icon('wallet')} مانده حساب بانکی</div><div class="kpi-value">${fmtMoney(ctx.balances.bank)}<span class="unit">تومان</span></div><div class="kpi-sub">متصل به کارت‌خوان — فروش کارت‌خوان ماه ${fmtMoney(ctx.monthCard)}</div></div>
        <div class="kpi gold"><div class="kpi-label">${icon('wallet')} جمع کل دخل</div><div class="kpi-value">${fmtMoney(ctx.balances.total)}<span class="unit">تومان</span></div><div class="kpi-sub">نقد + بانک</div></div>
        <div class="kpi good"><div class="kpi-label">${icon('arrowIn')} ورودی ماه جاری</div><div class="kpi-value">${fmtMoney(ctx.monthFlow.in)}<span class="unit">تومان</span></div></div>
        <div class="kpi bad"><div class="kpi-label">${icon('arrowOut')} خروجی ماه جاری</div><div class="kpi-value">${fmtMoney(ctx.monthFlow.out)}<span class="unit">تومان</span></div></div>
        <div class="kpi"><div class="kpi-label">${icon('chart')} خالص ماه جاری</div><div class="kpi-value ${ctx.monthFlow.net >= 0 ? 'text-success' : 'text-danger'}">${fmtMoney(ctx.monthFlow.net)}<span class="unit">تومان</span></div></div>
      </div>


      <div class="card mb-16" id="credit-in-card">
        <div class="card-title">${icon('wallet')} دریافت نسیه ماه جاری — به تفکیک روش دریافت</div>
        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-label">نقدی</div><div class="kpi-value">${fmtMoney(ctx.monthCredit.cash)}<span class="unit">تومان</span></div></div>
          <div class="kpi"><div class="kpi-label">کارتخوان</div><div class="kpi-value">${fmtMoney(ctx.monthCredit.card)}<span class="unit">تومان</span></div></div>
          <div class="kpi"><div class="kpi-label">انتقال به حساب</div><div class="kpi-value">${fmtMoney(ctx.monthCredit.transfer)}<span class="unit">تومان</span></div></div>
          <div class="kpi gold"><div class="kpi-label">جمع دریافت نسیه</div><div class="kpi-value">${fmtMoney(ctx.monthCredit.total)}<span class="unit">تومان</span></div><div class="kpi-sub">${toFa(ctx.monthCredit.count)} دریافت</div></div>
        </div>
      </div>

      <div class="card mb-16" id="card-term-card">
        <div class="card-title">
          ${icon('wallet')} فروش کارت‌خوان ماه جاری — به تفکیک دستگاه
          <div class="spacer"></div>
          <button class="btn btn-outline btn-sm" id="btn-term-excel" type="button">${icon('excel')} اکسل</button>
        </div>
        ${ctx.monthTerminals.length ? `
          <div class="table-wrap">
            <table class="data" style="min-width:0">
              <thead><tr><th>دستگاه</th><th class="num">مبلغ</th><th class="num">تعداد فروش</th><th class="num">سهم</th></tr></thead>
              <tbody>
                ${ctx.monthTerminals.map((t) => `
                  <tr>
                    <td>${escapeHtml(t.name)}</td>
                    <td class="num"><b>${fmtMoney(t.amount)}</b></td>
                    <td class="num">${toFa(t.count)}</td>
                    <td class="num">${ctx.monthCard > 0 ? toFa(Math.round((t.amount / ctx.monthCard) * 100)) + '٪' : '—'}</td>
                  </tr>`).join('')}
              </tbody>
              <tfoot><tr>
                <th>جمع کارت‌خوان‌ها</th>
                <th class="num">${fmtMoney(ctx.monthCard)}</th>
                <th class="num">${toFa(ctx.monthTerminals.reduce((a, t) => a + t.count, 0))}</th>
                <th class="num">۱۰۰٪</th>
              </tr></tfoot>
            </table>
          </div>` : '<div class="empty-state" style="padding:18px 8px"><p>در این ماه فروش کارت‌خوانی ثبت نشده است</p></div>'}
        <div class="hint mt-8">مبالغ هر دستگاه از اسناد فروش (تفکیک ثبت‌شده در زمان فروش) جمع می‌شود؛ فروش‌های قدیمی بدون دستگاه در ردیف «نامشخص» می‌آیند.</div>
      </div>

      <div class="card">
        <div class="table-toolbar">
          <div class="field" style="width:150px"><label>از تاریخ</label><input class="input" id="f-from" dir="ltr" placeholder="1405-01-01" value="${filters.from}" /></div>
          <div class="field" style="width:150px"><label>تا تاریخ</label><input class="input" id="f-to" dir="ltr" placeholder="1405-12-29" value="${filters.to}" /></div>
          <div class="field" style="width:140px"><label>نوع</label>
            <select class="select" id="f-type">
              <option value="">همه</option>
              <option value="in" ${filters.type === 'in' ? 'selected' : ''}>ورود</option>
              <option value="out" ${filters.type === 'out' ? 'selected' : ''}>خروج</option>
            </select>
          </div>
          <div class="field" style="width:150px"><label>حساب</label>
            <select class="select" id="f-account">
              <option value="">همه</option>
              <option value="cash" ${filters.account === 'cash' ? 'selected' : ''}>نقد دخل</option>
              <option value="bank" ${filters.account === 'bank' ? 'selected' : ''}>حساب بانکی</option>
            </select>
          </div>
          <button class="btn btn-outline btn-sm" id="f-apply" type="button" style="align-self:flex-end">اعمال</button>
          <button class="btn btn-ghost btn-sm" id="f-clear" type="button" style="align-self:flex-end">پاک‌سازی</button>
        </div>
        <div id="list"></div>
      </div>
    </div>`;

  root.querySelector('#btn-add').addEventListener('click', () => entryModal());
  root.querySelector('#btn-transfer').addEventListener('click', () => transferModal());
  root.querySelector('#btn-adjust').addEventListener('click', () => adjustModal());
  root.querySelector('#btn-report').addEventListener('click', () => reportModal());
  root.querySelector('#btn-term-excel')?.addEventListener('click', async () => {
    const { exportTableExcel } = await import('../core/exporters.js');
    const month = currentMonth();
    try { await exportTableExcel(`card-terminals-${month.from}-${month.to}`, 'کارتخوان‌ها', [
      { key: 'name', label: 'دستگاه' },
      { key: 'amount', label: 'مبلغ (تومان)' },
      { key: 'count', label: 'تعداد فروش' },
    ], ctx.monthTerminals);
    toast('فایل اکسل ساخته شد'); } catch (e) { toast(e.message || 'خطا در ساخت اکسل', 'error'); }
  });
  root.querySelector('#btn-excel').addEventListener('click', async () => {
    const { exportTableExcel } = await import('../core/exporters.js');
    const rows = await listCashEntries(filters);
    try { await exportTableExcel(`cashbox-${todayJalali()}`, 'صندوق', [
      { key: 'date', label: 'تاریخ' }, { key: 'time', label: 'ساعت' },
      { key: 'typeLabel', label: 'نوع' }, { key: 'accountLabel', label: 'حساب' }, { key: 'category', label: 'دسته' },
      { key: 'methodLabel', label: 'روش دریافت' },
      { key: 'amount', label: 'مبلغ' }, { key: 'description', label: 'شرح' },
    ], rows.map((r) => ({
      ...r,
      typeLabel: r.type === 'in' ? 'ورود' : 'خروج',
      accountLabel: entryAccount(r) === 'bank' ? 'حساب بانکی' : 'نقد دخل',
      methodLabel: r.category === 'دریافت نسیه' ? (r.methodLabel || 'نقدی') : '—',
    })));
    toast('فایل اکسل ساخته شد'); } catch (e) { toast(e.message || 'خطا در ساخت اکسل', 'error'); }
  });
  root.querySelector('#f-apply').addEventListener('click', async () => {
    filters = {
      from: toEn(root.querySelector('#f-from').value).trim(),
      to: toEn(root.querySelector('#f-to').value).trim(),
      type: root.querySelector('#f-type').value,
      account: root.querySelector('#f-account').value,
    };
    await renderList();
  });
  root.querySelector('#f-clear').addEventListener('click', async () => {
    filters = { from: '', to: '', type: '', account: '' };
    await render(document.getElementById('page'));
  });

  await renderList();
}

async function renderList() {
  const el = document.getElementById('list');
  const rows = await listCashEntries(filters);
  if (!rows.length) {
    el.innerHTML = emptyState({ title: 'تراکنشی یافت نشد', text: 'فروش نقدی، دریافت نسیه، خرید، هزینه و ثبت‌های دستی اینجا دیده می‌شوند', iconName: 'wallet' });
    return;
  }
  const table = buildTable({
    columns: [
      { key: 'date', label: 'تاریخ', cls: 'num', width: '95px' },
      { key: 'time', label: 'ساعت', cls: 'num', width: '70px' },
      { key: 'typeLabel', label: 'نوع', render: (r) => (r.type === 'in' ? '<span class="badge green">ورود</span>' : '<span class="badge red">خروج</span>') },
      { key: 'accountLabel', label: 'حساب', render: (r) => (entryAccount(r) === 'bank'
        ? '<span class="badge blue">بانک</span>'
        : '<span class="badge green">نقد</span>') },
      { key: 'category', label: 'دسته' },
      { key: 'methodLabel', label: 'روش دریافت', render: (r) => (r.category === 'دریافت نسیه'
        ? `<span class="badge gold">${escapeHtml(r.methodLabel || 'نقدی')}</span>`
        : '<span class="text-muted">—</span>') },
      { key: 'description', label: 'شرح' },
      { key: 'amountText', label: 'مبلغ', cls: 'num', render: (r) => `<b class="${r.type === 'in' ? 'text-success' : 'text-danger'}">${r.type === 'in' ? '+' : '−'}${fmtMoney(r.amount)}</b>` },
    ],
    rows: rows.map((r) => ({ ...r, amountText: fmtMoney(r.amount), methodLabel: r.methodLabel || '', accountLabel: entryAccount(r) === 'bank' ? 'حساب بانکی' : 'نقد دخل' })),
    searchKeys: ['description', 'category', 'methodLabel', 'accountLabel'],
    excel: { filename: `cash-${todayJalali()}`, sheetName: 'صندوق' },
    rowActions: (r) => {
      if (r.refType === 'transfer') return `<button class="btn btn-ghost btn-sm text-danger" data-del-transfer="${r.refId}" type="button" title="حذف کل انتقال (هر دو سمت)">${icon('trash')} انتقال</button>`;
      if (r.refType === 'manual') return `<button class="btn btn-ghost btn-sm text-danger" data-del="${r.id}" type="button">${icon('trash')}</button>`;
      return '';
    },
    onRender: (wrap) => {
      wrap.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await confirmDialog('این ثبت دستی حذف شود؟', { danger: true, confirmText: 'حذف' });
        if (!ok) return;
        try { await deleteCashEntry(b.dataset.del); toast('حذف شد'); await render(document.getElementById('page')); }
        catch (e) { toast(e.message, 'error'); }
      }));
      wrap.querySelectorAll('[data-del-transfer]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await confirmDialog('این انتقال (هر دو سمت) حذف شود؟ ماندهٔ نقد و بانک به قبل برمی‌گردد.', { danger: true, confirmText: 'حذف انتقال' });
        if (!ok) return;
        try { await deleteTransfer(b.dataset.delTransfer); toast('انتقال حذف شد'); await render(document.getElementById('page')); }
        catch (e) { toast(e.message, 'error'); }
      }));
    },
  });
  el.innerHTML = '';
  el.appendChild(table);
}

/* ---------- گزارش صندوق (بازه دلخواه) ---------- */

let lastReport = null;

/** ساخت برگه گزارش برای PDF/چاپ */
function reportDocCfg(r) {
  const s = getSettings();
  const money = (n) => fmtMoney(n);
  const catTable = (title, list, totalLabel, total) => ({
    type: 'table', title,
    columns: [{ label: 'دسته' }, { label: 'مبلغ (تومان)', align: 'num' }],
    rows: list.length ? list.map((x) => [x.name, money(x.amount)]) : [['در این بازه چیزی ثبت نشده', '—']],
    totals: [totalLabel, money(total)],
  });

  const blocks = [
    { type: 'kpis', items: [
      { label: 'مانده ابتدای دوره', value: `${money(r.opening)} تومان` },
      { label: 'ورودی دوره', value: `${money(r.inTotal)} تومان` },
      { label: 'خروجی دوره', value: `${money(r.outTotal)} تومان` },
      { label: 'مانده پایان دوره', value: `${money(r.closing)} تومان` },
    ] },
    catTable('ورودی‌ها به تفکیک دسته', r.byCategoryIn, 'جمع ورودی', r.inTotal),
    catTable('خروجی‌ها به تفکیک دسته', r.byCategoryOut, 'جمع خروجی', r.outTotal),
    ...(r.terminals.length ? [{
      type: 'table', title: 'فروش کارت‌خوان به تفکیک دستگاه',
      columns: [{ label: 'دستگاه' }, { label: 'تعداد فروش', align: 'num' }, { label: 'مبلغ (تومان)', align: 'num' }],
      rows: r.terminals.map((t) => [t.name, toFa(t.count), money(t.amount)]),
      totals: ['جمع کارت‌خوان', toFa(r.terminals.reduce((a, t) => a + t.count, 0)), money(r.terminals.reduce((a, t) => a + t.amount, 0))],
    }] : []),
    ...(r.byDay.length && r.byDay.length <= 12 ? [{
      type: 'table', title: 'گردش روزانه',
      columns: [{ label: 'تاریخ', align: 'center' }, { label: 'ورودی', align: 'num' }, { label: 'خروجی', align: 'num' }, { label: 'خالص', align: 'num' }],
      rows: r.byDay.map((d) => [fmtDate(d.date), money(d.in), money(d.out), money(d.net)]),
      totals: ['جمع دوره', money(r.inTotal), money(r.outTotal), money(r.net)],
    }] : []),
    { type: 'note', text: `تعداد اسناد صندوق در این بازه: ${toFa(r.count)} | گردش خالص: ${money(r.net)} تومان`
      + (r.byDay.length > 12 ? ' | ریز گردش روزانه در فایل اکسل' : '') },
  ];

  return {
    title: 'گزارش صندوق',
    subtitle: 'گردش نقدی صندوق',
    range: `${fmtDateLong(r.from)} تا ${fmtDateLong(r.to)}`,
    brand: s.restaurantName || 'صبحانه‌سرای آفتاب',
    logo: s.restaurantLogo || './icons/logo.png',
    blocks,
  };
}

/** رسم بدنه گزارش برای بازه انتخاب‌شده */
async function renderReportBody(el, range) {
  el.innerHTML = '<div class="text-muted text-sm">در حال محاسبه…</div>';
  const r = await cashReport(range.from, range.to);
  lastReport = r;

  const catBlock = (title, list, total) => `
    <div class="card">
      <div class="card-title">${title}</div>
      <div class="summary-rows">
        ${list.length
          ? list.map((x) => `<div class="s-row"><span class="label">${escapeHtml(x.name)}</span><span class="mono-num">${fmtMoney(x.amount)}</span></div>`).join('')
          : '<div class="s-row"><span class="label text-muted">در این بازه چیزی ثبت نشده</span><span></span></div>'}
        <div class="s-row total"><span class="label">جمع</span><span class="mono-num">${fmtMoney(total)}</span></div>
      </div>
    </div>`;

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">مانده ابتدای دوره</div><div class="kpi-value">${fmtMoney(r.opening)}<span class="unit">تومان</span></div></div>
      <div class="kpi good"><div class="kpi-label">ورودی دوره</div><div class="kpi-value">${fmtMoney(r.inTotal)}<span class="unit">تومان</span></div></div>
      <div class="kpi bad"><div class="kpi-label">خروجی دوره</div><div class="kpi-value">${fmtMoney(r.outTotal)}<span class="unit">تومان</span></div></div>
      <div class="kpi gold"><div class="kpi-label">مانده پایان دوره</div><div class="kpi-value">${fmtMoney(r.closing)}<span class="unit">تومان</span></div><div class="kpi-sub">گردش خالص ${fmtMoney(r.net)}</div></div>
    </div>

    <div class="grid-2 mt-16">
      ${catBlock('ورودی‌ها به تفکیک دسته', r.byCategoryIn, r.inTotal)}
      ${catBlock('خروجی‌ها به تفکیک دسته', r.byCategoryOut, r.outTotal)}
    </div>

    <div class="card mt-16">
      <div class="card-title">فروش کارت‌خوان به تفکیک دستگاه</div>
      ${r.terminals.length ? `
        <div class="table-wrap"><table class="data" style="min-width:0">
          <thead><tr><th>دستگاه</th><th class="num">تعداد فروش</th><th class="num">مبلغ</th></tr></thead>
          <tbody>${r.terminals.map((t) => `<tr><td>${escapeHtml(t.name)}</td><td class="num">${toFa(t.count)}</td><td class="num">${fmtMoney(t.amount)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><th>جمع</th><th class="num">${toFa(r.terminals.reduce((a, t) => a + t.count, 0))}</th><th class="num">${fmtMoney(r.terminals.reduce((a, t) => a + t.amount, 0))}</th></tr></tfoot>
        </table></div>`
        : '<div class="text-muted text-sm">فروش کارت‌خوانی در این بازه ثبت نشده است</div>'}
    </div>

    <div class="card mt-16">
      <div class="card-title">گردش روزانه <small class="text-muted">(${toFa(r.byDay.length)} روز)</small></div>
      ${r.byDay.length ? `
        <div class="table-wrap" style="max-height:240px;overflow:auto"><table class="data" style="min-width:0">
          <thead><tr><th>تاریخ</th><th class="num">ورودی</th><th class="num">خروجی</th><th class="num">خالص</th></tr></thead>
          <tbody>${r.byDay.map((d) => `<tr><td>${fmtDate(d.date)}</td><td class="num text-success">${fmtMoney(d.in)}</td><td class="num text-danger">${fmtMoney(d.out)}</td><td class="num ${d.net >= 0 ? 'text-success' : 'text-danger'}">${fmtMoney(d.net)}</td></tr>`).join('')}</tbody>
        </table></div>`
        : '<div class="text-muted text-sm">در این بازه گردشی ثبت نشده است</div>'}
    </div>`;
}

function reportModal() {
  const month = currentMonth();
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldDate({ id: 'cr-from', label: 'از تاریخ', value: month.from })}
      ${fieldDate({ id: 'cr-to', label: 'تا تاریخ', value: month.to })}
    </div>
    <div class="flex mt-8" style="gap:6px;flex-wrap:wrap">
      <button class="btn btn-ghost btn-sm" data-quick="today" type="button">امروز</button>
      <button class="btn btn-ghost btn-sm" data-quick="week" type="button">۷ روز اخیر</button>
      <button class="btn btn-ghost btn-sm" data-quick="month" type="button">ماه جاری</button>
    </div>
    <div id="cr-body" class="mt-16"></div>`;

  const modal = openModal({
    title: 'گزارش صندوق',
    content,
    size: 'wide',
    onClose: () => document.removeEventListener('change', onDateChange),
    footer: `<button class="btn btn-primary" data-pdf type="button">${icon('pdf')} PDF</button>
      <button class="btn btn-outline" data-print type="button">${icon('pdf')} چاپ</button>
      <button class="btn btn-outline" data-excel type="button">${icon('excel')} اکسل</button>
      <button class="btn btn-ghost" data-cancel type="button">بستن</button>`,
  });

  const setRange = (from, to) => {
    setDateValue(content, 'cr-from', from);
    setDateValue(content, 'cr-to', to);
  };
  const readRange = () => ({
    from: toEn(content.querySelector('#cr-from').value).trim() || month.from,
    to: toEn(content.querySelector('#cr-to').value).trim() || month.to,
  });
  const refresh = () => renderReportBody(content.querySelector('#cr-body'), readRange());

  // پس از به‌روزرسانی مقدار پنهان توسط شنونده سراسری تاریخ، گزارش دوباره ساخته می‌شود
  function onDateChange(e) {
    if (!content.contains(e.target)) return;
    if (!e.target.matches?.('.dp-day, .dp-month, .dp-year')) return;
    refresh();
  }
  document.addEventListener('change', onDateChange);
  content.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
    const today = todayJalali();
    if (b.dataset.quick === 'today') setRange(today, today);
    else if (b.dataset.quick === 'week') setRange(addDaysJalali(today, -6), today);
    else setRange(month.from, month.to);
    refresh();
  }));

  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-pdf]').addEventListener('click', async () => {
    if (!lastReport) return;
    try {
      const { exportReportPdf } = await import('../core/exporters.js');
      toast('در حال ساخت PDF…', 'info', 2500);
      await exportReportPdf(reportDocCfg(lastReport), `cash-report-${lastReport.from}-${lastReport.to}.pdf`);
      toast('PDF ساخته شد');
    } catch (e) { toast(e.message || 'خطا در ساخت PDF', 'error'); }
  });
  modal.foot.querySelector('[data-print]').addEventListener('click', async () => {
    if (!lastReport) return;
    try {
      const { buildReportDocument, printSheet } = await import('../core/exporters.js');
      const doc = buildReportDocument(reportDocCfg(lastReport));
      doc.style.position = 'fixed';
      doc.style.right = '-20000px';
      document.body.appendChild(doc);
      try { await printSheet(doc, { width: 794 }); } finally { doc.remove(); }
      toast('پنجره چاپ باز شد');
    } catch (e) { toast(e.message || 'خطا در چاپ', 'error'); }
  });
  modal.foot.querySelector('[data-excel]').addEventListener('click', async () => {
    if (!lastReport) return;
    try {
      const { exportTableExcel } = await import('../core/exporters.js');
      const r = lastReport;
      const rows = [
        { date: 'مانده ابتدای دوره', in: '', out: '', net: r.opening },
        ...r.byDay,
        { date: 'مانده پایان دوره', in: r.inTotal, out: r.outTotal, net: r.closing },
      ];
      await exportTableExcel(`cash-report-${r.from}-${r.to}`, 'گزارش صندوق', [
        { key: 'date', label: 'تاریخ' },
        { key: 'in', label: 'ورودی' },
        { key: 'out', label: 'خروجی' },
        { key: 'net', label: 'خالص/مانده' },
      ], rows);
      toast('فایل اکسل ساخته شد');
    } catch (e) { toast(e.message || 'خطا در ساخت اکسل', 'error'); }
  });

  refresh();
}

/** مودال انتقال پول بین نقد دخل و حساب بانکی */
function transferModal() {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({ id: 'tr-dir', label: 'جهت انتقال', options: [
        { value: 'toBank', label: 'واریز — از نقد دخل به حساب بانکی' },
        { value: 'toCash', label: 'برداشت — از حساب بانکی به نقد دخل' },
      ], value: 'toBank', placeholder: null })}
      ${fieldNum({ id: 'tr-amount', label: 'مبلغ (تومان)', placeholder: '0' })}
      ${fieldDate({ id: 'tr-date', label: 'تاریخ', value: todayJalali() })}
    </div>
    <div class="mt-8">${fieldText({ id: 'tr-note', label: 'شرح', placeholder: 'اختیاری — مثلاً واریز روزانه به بانک' })}</div>
    <div class="alert info mt-8">${icon('info')}<div>انتقال، جابه‌جایی پول بین دو بخش دخل است و <b>درآمد یا هزینه محسوب نمی‌شود</b>؛ جمع کل دخل تغییر نمی‌کند.</div></div>`;
  const modal = openModal({
    title: 'انتقال نقد ↔ بانک',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ثبت انتقال</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    const btn = modal.foot.querySelector('[data-save]');
    btn.disabled = true;
    try {
      await createTransfer({
        amount: content.querySelector('#tr-amount').value,
        direction: content.querySelector('#tr-dir').value,
        note: content.querySelector('#tr-note').value,
        date: toEn(content.querySelector('#tr-date').value).trim() || todayJalali(),
      });
      modal.close();
      toast('انتقال ثبت شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message || 'خطا در انتقال', 'error'); btn.disabled = false; }
  });
}

/** مودال «اصلاح موجودی» — افزایش/کاهش دستی ماندهٔ نقد دخل یا حساب بانکی (برای بازیابی پس از پاک‌شدن کش یا اختلاف شمارش) */
function adjustModal() {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({ id: 'aj-account', label: 'حساب', options: [
        { value: 'cash', label: 'نقد دخل (پول فیزیکی)' },
        { value: 'bank', label: 'حساب بانکی (متصل به کارت‌خوان)' },
      ], value: 'cash', placeholder: null })}
      ${fieldSelect({ id: 'aj-dir', label: 'نوع اصلاح', options: [
        { value: 'add', label: 'افزودن به موجودی (+)' },
        { value: 'sub', label: 'کاستن از موجودی (−)' },
      ], value: 'add', placeholder: null })}
      ${fieldNum({ id: 'aj-amount', label: 'مبلغ اصلاح (تومان)', placeholder: '0' })}
      ${fieldDate({ id: 'aj-date', label: 'تاریخ', value: todayJalali() })}
    </div>
    <div class="mt-8">${fieldText({ id: 'aj-reason', label: 'علت اصلاح (الزامی)', placeholder: 'مثلاً «ماندهٔ واقعی دخل پس از پاک‌شدن کش کمتر از سیستم است»' })}</div>
    <div class="alert info mt-8">${icon('info')}<div>این عمل، یک <b>سند اصلاح «موجودی»</b> در گردش دخل ثبت می‌کند (نه فروش و نه هزینه)؛ در گزارش‌ها و اکسل با دستهٔ «اصلاح موجودی» دیده می‌شود و هر زمان با دکمهٔ «حذف» کنار همان ردیف قابل برگشت است. اگر فایل پشتیبان JSON دارید، بهتر است ابتدا از «تنظیمات ← پشتیبان‌گیری ← بازیابی» وارد کنید.</div></div>`;
  const modal = openModal({
    title: 'اصلاح موجودی نقد / بانک',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ثبت اصلاح</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    const btn = modal.foot.querySelector('[data-save]');
    const reason = content.querySelector('#aj-reason').value.trim();
    const amount = num(content.querySelector('#aj-amount').value, 0);
    if (!(amount > 0)) { toast('مبلغ اصلاح باید بزرگ‌تر از صفر باشد', 'error'); return; }
    if (!reason) { toast('علت اصلاح را بنویسید (مثلاً بازیابی پس از پاک‌شدن کش)', 'error'); return; }
    btn.disabled = true;
    try {
      await addCashEntry({
        type: content.querySelector('#aj-dir').value === 'add' ? 'in' : 'out',
        amount,
        category: 'اصلاح موجودی',
        description: reason,
        date: toEn(content.querySelector('#aj-date').value).trim() || todayJalali(),
        account: content.querySelector('#aj-account').value,
      });
      modal.close();
      toast('اصلاح موجودی ثبت شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message || 'خطا در ثبت اصلاح', 'error'); btn.disabled = false; }
  });
}

function entryModal() {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({ id: 'e-type', label: 'نوع', options: [{ value: 'in', label: 'دریافت (ورود)' }, { value: 'out', label: 'پرداخت (خروج)' }], placeholder: null })}
      ${fieldNum({ id: 'e-amount', label: 'مبلغ (تومان)', placeholder: '0' })}
      ${fieldText({ id: 'e-cat', label: 'دسته', placeholder: 'مثلاً تنخواه' })}
      ${fieldSelect({ id: 'e-account', label: 'حساب', options: [{ value: 'cash', label: 'نقد دخل' }, { value: 'bank', label: 'حساب بانکی' }], value: 'cash', placeholder: null })}
      ${fieldDate({ id: 'e-date', label: 'تاریخ', value: todayJalali() })}
    </div>
    <div class="mt-8">${fieldText({ id: 'e-desc', label: 'شرح', placeholder: 'اختیاری' })}</div>
    <div class="alert warn mt-8">${icon('alert')}<div>ثبت دستی فقط برای موارد خارج از فروش/خرید/هزینه است؛ عملیات اصلی از بخش خودشان ثبت می‌شوند.</div></div>`;
  const modal = openModal({
    title: 'ثبت تراکنش صندوق',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">ثبت</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      await addCashEntry({
        type: content.querySelector('#e-type').value,
        amount: content.querySelector('#e-amount').value,
        category: content.querySelector('#e-cat').value || 'دستی',
        description: content.querySelector('#e-desc').value,
        date: toEn(content.querySelector('#e-date').value).trim() || todayJalali(),
        account: content.querySelector('#e-account').value,
      });
      modal.close();
      toast('تراکنش ثبت شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

function currentMonth() {
  const { from, to } = currentJalaliMonth();
  return { from, to };
}
