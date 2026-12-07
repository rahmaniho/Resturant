/* ============================================================
   صفحه شرکا — سرمایه، برداشت، وام، تقسیم سود و مانده حساب هر شریک
   ============================================================ */

import {
  listPartners, addPartner, updatePartner, deletePartner,
  partnersOverview, partnerSummary, addPartnerEntry, deletePartnerEntry,
  previewDistribution, commitDistribution, distributionHistory, currentMonthRange,
  ENTRY_TYPES,
} from '../services/partnerService.js';
import {
  icon, toast, confirmDialog, emptyState, openModal,
  fieldText, fieldNum, fieldTextarea, fieldSelect, fieldDate,
} from '../ui/components.js';
import { fmtMoney, fmtDate, toFa, toEn, escapeHtml, num, todayJalali } from '../core/utils.js';
import { exportTableExcel, exportReportPdf, buildReportDocument, printSheet } from '../core/exporters.js';
import { getSettings } from '../core/settings.js';

export const path = 'partners';
export const title = 'شرکا';
export const iconKey = 'users';

let ctx = null;

export async function render(root) {
  const overview = await partnersOverview();
  const history = await distributionHistory(6);
  ctx = { overview, history };

  const { rows, totals, shareTotal, activeCount } = overview;
  const shareWarn = shareTotal > 100.0001
    ? `<div class="alert warn">${icon('alert')}<div>جمع درصد شرکای فعال <b>${toFa(shareTotal)}٪</b> است؛ باید حداکثر ۱۰۰٪ باشد. درصدها را اصلاح کنید.</div></div>`
    : shareTotal < 99.9999 && activeCount
      ? `<div class="alert info">${icon('info')}<div>جمع درصد شرکای فعال <b>${toFa(shareTotal)}٪</b> است؛ در تقسیم سود، <b>${toFa(Number((100 - shareTotal).toFixed(2)))}٪</b> باقی‌مانده در کسب‌وکار می‌ماند.</div></div>`
      : '';

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>شرکا و تقسیم سود</h2>
        <div class="spacer"></div>
        <button class="btn btn-primary" id="btn-new" type="button">${icon('plus')} شریک جدید</button>
        <button class="btn btn-gold" id="btn-dist" type="button">${icon('chart')} تقسیم سود</button>
        <button class="btn btn-outline" id="btn-pdf" type="button">${icon('pdf')} PDF</button>
        <button class="btn btn-outline" id="btn-print" type="button">${icon('pdf')} چاپ</button>
        <button class="btn btn-outline" id="btn-excel" type="button">${icon('excel')} اکسل</button>
      </div>

      <div class="kpi-grid kpi-5">
        <div class="kpi"><div class="kpi-label">${icon('users')} شرکای فعال</div><div class="kpi-value">${toFa(activeCount)}<span class="unit">نفر</span></div><div class="kpi-sub">${toFa(rows.length)} شریک ثبت‌شده</div></div>
        <div class="kpi good"><div class="kpi-label">${icon('arrowIn')} جمع آورده (سرمایه)</div><div class="kpi-value">${fmtMoney(totals.capital)}<span class="unit">تومان</span></div></div>
        <div class="kpi bad"><div class="kpi-label">${icon('arrowOut')} جمع برداشت‌ها</div><div class="kpi-value">${fmtMoney(totals.withdraw)}<span class="unit">تومان</span></div></div>
        <div class="kpi gold"><div class="kpi-label">${icon('wallet')} مانده حساب شرکا</div><div class="kpi-value">${fmtMoney(totals.equity)}<span class="unit">تومان</span></div></div>
        <div class="kpi"><div class="kpi-label">${icon('expense')} بدهی به شرکا (وام)</div><div class="kpi-value">${fmtMoney(totals.loanBalance)}<span class="unit">تومان</span></div></div>
      </div>

      ${shareWarn}

      <div class="alert info mb-16">${icon('info')}<div>
        <b>آورده</b> مانده حساب شریک را زیاد می‌کند و به صندوق اضافه می‌شود؛ <b>برداشت</b> مانده را کم و از صندوق کسر می‌کند.
        <b>سهم سود</b> فقط تعهد است و تا وقتی پرداخت نشود از صندوق کم نمی‌شود. <b>وام شریک</b> بدهی کسب‌وکار است، نه سرمایه.
      </div></div>

      <div class="card" id="list"></div>
      <div class="card mt-16" id="dist-card"></div>
    </div>`;

  root.querySelector('#btn-new').addEventListener('click', () => partnerModal());
  root.querySelector('#btn-dist').addEventListener('click', () => distributionModal());
  root.querySelector('#btn-pdf').addEventListener('click', async () => {
    try {
      toast('در حال ساخت PDF…', 'info', 2500);
      await exportReportPdf(partnersDocCfg(overview), `partners-${todayJalali()}.pdf`);
      toast('گزارش شرکا آماده شد');
    } catch (e) { toast(e.message, 'error'); }
  });
  root.querySelector('#btn-print').addEventListener('click', async () => {
    try {
      await printPartners();
      toast('نسخه چاپی آماده شد');
    } catch (e) { toast(e.message, 'error'); }
  });
  root.querySelector('#btn-excel').addEventListener('click', async () => {
    try {
      await exportTableExcel(`partners-${todayJalali()}`, 'شرکا', [
        { key: 'name', label: 'شریک' },
        { key: 'sharePercent', label: 'درصد سهم سود' },
        { key: 'capital', label: 'آورده' },
        { key: 'withdraw', label: 'برداشت' },
        { key: 'profit', label: 'سهم سود ثبت‌شده' },
        { key: 'loss', label: 'سهم زیان' },
        { key: 'loanBalance', label: 'وام/بدهی' },
        { key: 'equity', label: 'مانده حساب' },
      ], rows);
      toast('اکسل شرکا ساخته شد');
    } catch (e) { toast(e.message, 'error'); }
  });

  renderList();
  renderDistributionCard();
}

function renderList() {
  const el = document.getElementById('list');
  const { rows } = ctx.overview;
  if (!rows.length) {
    el.innerHTML = emptyState({
      title: 'شریکی ثبت نشده',
      text: 'شرکا را با درصد سهم سود تعریف کنید تا آورده، برداشت و تقسیم سود برای هر نفر محاسبه شود',
      actionHtml: '<button class="btn btn-primary" id="empty-new" type="button">افزودن شریک</button>',
      iconName: 'users',
    });
    el.querySelector('#empty-new')?.addEventListener('click', () => partnerModal());
    return;
  }

  el.innerHTML = `
    <div class="table-wrap">
      <table class="data" id="partners-table">
        <thead><tr>
          <th>شریک</th>
          <th class="num">سهم سود</th>
          <th class="num">آورده</th>
          <th class="num">برداشت</th>
          <th class="num">سهم سود ثبت‌شده</th>
          <th class="num">وام/بدهی</th>
          <th class="num">مانده حساب</th>
          <th></th>
        </tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr data-id="${escapeHtml(r.id)}" ${r.active ? '' : 'style="opacity:.55"'}>
              <td style="min-width:170px">
                <b style="white-space:nowrap">${escapeHtml(r.name)}</b>
                ${r.active ? '' : '<span class="badge">غیرفعال</span>'}
                ${r.role ? `<div class="text-muted text-sm" style="white-space:nowrap">${escapeHtml(r.role)}</div>` : ''}
              </td>
              <td class="num">${toFa(r.sharePercent)}٪</td>
              <td class="num">${fmtMoney(r.capital)}</td>
              <td class="num">${fmtMoney(r.withdraw)}</td>
              <td class="num">${fmtMoney(r.profit - r.loss)}</td>
              <td class="num">${fmtMoney(r.loanBalance)}</td>
              <td class="num ${r.equity < 0 ? 'text-danger' : ''}"><b>${fmtMoney(r.equity)}</b></td>
              <td class="actions" style="white-space:nowrap">
                <button class="btn btn-ghost" data-move="${escapeHtml(r.id)}" title="ثبت حرکت" type="button">${icon('plus')}</button>
                <button class="btn btn-ghost" data-ledger="${escapeHtml(r.id)}" title="ریز حساب" type="button">${icon('eye')}</button>
                <button class="btn btn-ghost" data-edit="${escapeHtml(r.id)}" title="ویرایش" type="button">${icon('edit')}</button>
                <button class="btn btn-ghost" data-del="${escapeHtml(r.id)}" title="حذف" type="button">${icon('trash')}</button>
              </td>
            </tr>`).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#efe8d8;font-weight:800">
            <td>جمع</td>
            <td class="num">${toFa(ctx.overview.shareTotal)}٪</td>
            <td class="num">${fmtMoney(ctx.overview.totals.capital)}</td>
            <td class="num">${fmtMoney(ctx.overview.totals.withdraw)}</td>
            <td class="num">${fmtMoney(ctx.overview.totals.profit - ctx.overview.totals.loss)}</td>
            <td class="num">${fmtMoney(ctx.overview.totals.loanBalance)}</td>
            <td class="num">${fmtMoney(ctx.overview.totals.equity)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>`;

  el.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => entryModal(b.dataset.move)));
  el.querySelectorAll('[data-ledger]').forEach((b) => b.addEventListener('click', () => ledgerModal(b.dataset.ledger)));
  el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => partnerModal(b.dataset.edit)));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const row = ctx.overview.rows.find((r) => r.id === b.dataset.del);
    const ok = await confirmDialog(`شریک «${row?.name || ''}» حذف شود؟`, { danger: true, confirmText: 'حذف' });
    if (!ok) return;
    try {
      await deletePartner(b.dataset.del);
      toast('شریک حذف شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  }));
}

function renderDistributionCard() {
  const el = document.getElementById('dist-card');
  const rows = ctx.history || [];
  el.innerHTML = `
    <div class="card-title">${icon('chart')} تقسیم سودهای ثبت‌شده</div>
    ${rows.length ? `
      <div class="table-wrap">
        <table class="data" style="min-width:0">
          <thead><tr><th>بازه</th><th>مبنا</th><th class="num">تعداد شریک</th><th class="num">مالیات</th><th class="num">اندوخته</th><th class="num">مبلغ تقسیم‌شده</th></tr></thead>
          <tbody>${rows.map((d) => `
            <tr>
              <td>${escapeHtml(fmtDate(d.from))} تا ${escapeHtml(fmtDate(d.to))}</td>
              <td>${d.basis === 'capital' ? 'نسبت سرمایه' : 'درصد سهم'}</td>
              <td class="num">${toFa(d.count)}</td>
              <td class="num">${d.tax == null ? '—' : fmtMoney(d.tax)}</td>
              <td class="num">${d.reserve == null ? '—' : fmtMoney(d.reserve)}</td>
              <td class="num ${d.total < 0 ? 'text-danger' : ''}">${fmtMoney(d.total)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<div class="text-muted text-sm">هنوز تقسیم سودی ثبت نشده است. با دکمه «تقسیم سود» سود بازه دلخواه را بین شرکا تقسیم کنید.</div>'}`;
}

/* ---------- مودال شریک ---------- */

function partnerModal(id = null) {
  const p = id ? ctx.overview.rows.find((r) => r.id === id) : null;
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldText({ id: 'p-name', label: 'نام شریک', value: p?.name || '', placeholder: 'مثلاً علی رضایی' })}
      ${fieldNum({ id: 'p-share', label: 'درصد سهم سود (٪)', value: p ? num(p.sharePercent, 0) : '', placeholder: '0', hint: 'جمع درصد شرکای فعال حداکثر ۱۰۰٪' })}
      ${fieldText({ id: 'p-role', label: 'نقش (اختیاری)', value: p?.role || '', placeholder: 'مثلاً شریک فعال / سرمایه‌گذار' })}
      ${fieldText({ id: 'p-phone', label: 'تلفن (اختیاری)', value: p?.phone || '', placeholder: '0912…' })}
      ${fieldDate({ id: 'p-joined', label: 'تاریخ شروع شراکت', value: p?.joinedAt || todayJalali() })}
      ${fieldSelect({ id: 'p-active', label: 'وضعیت', options: [{ value: '1', label: 'فعال' }, { value: '0', label: 'غیرفعال' }], value: p ? (p.active ? '1' : '0') : '1', placeholder: null, hint: 'فقط شرکای فعال در تقسیم سود شرکت می‌کنند' })}
    </div>
    <div class="mt-8">${fieldTextarea({ id: 'p-notes', label: 'یادداشت', value: p?.notes || '', placeholder: 'توافق‌ها، شرایط خروج و…', rows: 2 })}</div>`;

  const modal = openModal({
    title: p ? `ویرایش شریک — ${p.name}` : 'افزودن شریک',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${p ? 'ذخیره تغییرات' : 'افزودن شریک'}</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    const payload = {
      name: content.querySelector('#p-name').value,
      sharePercent: num(content.querySelector('#p-share').value, 0),
      role: content.querySelector('#p-role').value,
      phone: content.querySelector('#p-phone').value,
      joinedAt: toEn(content.querySelector('#p-joined').value).trim() || todayJalali(),
      active: content.querySelector('#p-active').value === '1',
      notes: content.querySelector('#p-notes').value,
    };
    try {
      if (p) await updatePartner(p.id, payload);
      else await addPartner(payload);
      modal.close();
      toast(p ? 'شریک ویرایش شد' : 'شریک افزوده شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

/* ---------- مودال حرکت حساب شریک ---------- */

async function entryModal(partnerId) {
  const partners = await listPartners();
  const partner = partners.find((p) => p.id === partnerId);
  if (!partner) { toast('شریک یافت نشد', 'error'); return; }

  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({
        id: 'e-type',
        label: 'نوع حرکت',
        options: Object.entries(ENTRY_TYPES).map(([value, def]) => ({ value, label: def.label })),
        value: 'capital', placeholder: null,
      })}
      ${fieldNum({ id: 'e-amount', label: 'مبلغ (تومان)', placeholder: '0' })}
      ${fieldDate({ id: 'e-date', label: 'تاریخ', value: todayJalali() })}
    </div>
    <div class="mt-8">${fieldText({ id: 'e-note', label: 'شرح (اختیاری)', placeholder: 'مثلاً واریز به حساب کسب‌وکار' })}</div>
    <div class="alert info mt-8">${icon('info')}<div id="e-hint"></div></div>`;

  const typeSel = content.querySelector('#e-type');
  const hint = content.querySelector('#e-hint');
  const syncHint = () => {
    const def = ENTRY_TYPES[typeSel.value];
    const cashTxt = def.cash === 'in' ? 'به صندوق اضافه می‌شود' : def.cash === 'out' ? 'از صندوق کسر می‌شود' : 'روی صندوق اثری ندارد';
    const eqTxt = def.equity > 0 ? 'مانده حساب شریک را زیاد می‌کند' : def.equity < 0 ? 'مانده حساب شریک را کم می‌کند' : 'روی مانده سرمایه اثر ندارد';
    hint.innerHTML = `«${escapeHtml(def.label)}» ${eqTxt} و ${cashTxt}.`;
  };
  typeSel.addEventListener('change', syncHint);
  syncHint();

  const modal = openModal({
    title: `ثبت حرکت — ${partner.name}`,
    content,
    footer: `<button class="btn btn-primary" data-save type="button">ثبت</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const noteVal = content.querySelector('#e-note').value.trim();
      if (typeSel.value === 'adjust' && !noteVal) {
        toast('برای «اصلاح حساب» نوشتن شرح الزامی است', 'warn');
        return;
      }
      await addPartnerEntry({
        partnerId: partner.id,
        type: typeSel.value,
        amount: content.querySelector('#e-amount').value,
        date: toEn(content.querySelector('#e-date').value).trim() || todayJalali(),
        note: noteVal,
      });
      modal.close();
      toast('حرکت ثبت شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

/* ---------- مودال ریز حساب شریک ---------- */

async function ledgerModal(partnerId) {
  const sum = await partnerSummary(partnerId);
  const content = document.createElement('div');
  const rows = sum.entries || [];
  content.innerHTML = `
    <div class="kpi-grid" style="grid-template-columns:repeat(2,1fr)">
      <div class="kpi gold"><div class="kpi-label">مانده حساب</div><div class="kpi-value">${fmtMoney(sum.equity)}<span class="unit">تومان</span></div></div>
      <div class="kpi"><div class="kpi-label">وام/بدهی به شریک</div><div class="kpi-value">${fmtMoney(sum.loanBalance)}<span class="unit">تومان</span></div></div>
    </div>
    <div class="card-title mt-16" style="margin-bottom:8px">${icon('eye')} ترکیب مانده حساب</div>
    <div class="summary-rows mb-16">
      <div class="s-row"><span class="label">سرمایه (آورده)</span><span class="value mono-num">${fmtMoney(sum.capital)}</span></div>
      <div class="s-row"><span class="label">سود انباشته ثبت‌شده</span><span class="value mono-num text-success">+${fmtMoney(sum.profit)}</span></div>
      ${sum.loss ? `<div class="s-row"><span class="label">سهم زیان</span><span class="value mono-num text-danger">−${fmtMoney(sum.loss)}</span></div>` : ''}
      ${sum.adjust ? `<div class="s-row"><span class="label">اصلاح حساب</span><span class="value mono-num">${fmtMoney(sum.adjust)}</span></div>` : ''}
      <div class="s-row"><span class="label">برداشت‌ها</span><span class="value mono-num text-danger">−${fmtMoney(sum.withdraw)}</span></div>
      <div class="s-row"><span class="label">ماندهٔ قابل برداشت (سود انباشتهٔ خالص منهای برداشت‌ها، حداکثر)</span><span class="value mono-num"><b>${fmtMoney(Math.max(0, sum.profit - sum.loss - sum.withdraw))}</b></span></div>
    </div>
    ${rows.length ? `
      <div class="table-wrap mt-16" style="max-height:44vh;overflow:auto">
        <table class="data" id="ledger-table" style="min-width:0">
          <thead><tr><th>تاریخ</th><th>نوع</th><th class="num">مبلغ</th><th>شرح</th><th></th></tr></thead>
          <tbody>${rows.map((e) => {
            const def = ENTRY_TYPES[e.type] || { label: e.type, equity: 1 };
            const sign = def.equity < 0 || def.liability < 0 ? '−' : '+';
            const cls = sign === '−' ? 'text-danger' : 'text-success';
            return `<tr data-id="${escapeHtml(e.id)}">
              <td>${escapeHtml(fmtDate(e.date))}</td>
              <td>${escapeHtml(def.label)}</td>
              <td class="num ${cls}">${sign}${fmtMoney(e.amount)}</td>
              <td>${escapeHtml(e.note || '—')}</td>
              <td><button class="btn btn-ghost" data-del-entry="${escapeHtml(e.id)}" title="حذف" type="button">${icon('trash')}</button></td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>` : '<div class="alert info mt-16">هنوز حرکتی برای این شریک ثبت نشده است.</div>'}`;

  const modal = openModal({
    title: `ریز حساب — ${sum.name}`,
    content, size: 'wide',
    footer: `<button class="btn btn-primary" data-move type="button">${icon('plus')} حرکت جدید</button><button class="btn btn-ghost" data-cancel type="button">بستن</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-move]').addEventListener('click', () => { modal.close(); entryModal(partnerId); });
  content.querySelectorAll('[data-del-entry]').forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog('این حرکت حذف شود؟ سند صندوق مرتبط هم برداشته می‌شود.', { danger: true, confirmText: 'حذف' });
    if (!ok) return;
    try {
      await deletePartnerEntry(b.dataset.delEntry);
      modal.close();
      toast('حرکت حذف شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  }));
}

/* ---------- مودال تقسیم سود ---------- */

function distributionModal() {
  if (!ctx.overview.rows.length) { toast('ابتدا شریک تعریف کنید', 'warn'); return; }
  const def = currentMonthRange();
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldDate({ id: 'd-from', label: 'از تاریخ', value: def.from })}
      ${fieldDate({ id: 'd-to', label: 'تا تاریخ', value: def.to })}
      ${fieldSelect({ id: 'd-basis', label: 'مبنای تقسیم', options: [
        { value: 'percent', label: 'درصد سهم سود هر شریک' },
        { value: 'capital', label: 'نسبت سرمایه (آورده) هر شریک' },
      ], value: 'percent', placeholder: null })}
      ${fieldNum({ id: 'd-tax', label: 'مالیات (٪ از سود خالص)', value: 0, hint: 'اختیاری' })}
      ${fieldNum({ id: 'd-reserve', label: 'اندوخته (٪ از سود خالص)', value: 0, hint: 'اختیاری' })}
    </div>
    <div id="d-preview" class="mt-16"></div>`;

  const modal = openModal({
    title: 'تقسیم سود بین شرکا',
    content, size: 'wide',
    footer: `<button class="btn btn-outline" data-preview type="button">${icon('eye')} پیش‌نمایش</button><button class="btn btn-primary" data-save type="button">ثبت تقسیم سود</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);

  const args = () => ({
    from: toEn(content.querySelector('#d-from').value).trim(),
    to: toEn(content.querySelector('#d-to').value).trim(),
    basis: content.querySelector('#d-basis').value,
    taxPercent: num(content.querySelector('#d-tax').value, 0),
    reservePercent: num(content.querySelector('#d-reserve').value, 0),
  });

  const showPreview = async () => {
    const box = content.querySelector('#d-preview');
    box.innerHTML = '<div class="text-muted text-sm">در حال محاسبه…</div>';
    try {
      const pv = await previewDistribution(args());
      box.innerHTML = `
        <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">
          <div class="kpi"><div class="kpi-label">سود خالص بازه</div><div class="kpi-value">${fmtMoney(pv.net)}<span class="unit">تومان</span></div></div>
          <div class="kpi"><div class="kpi-label">مالیات + اندوخته</div><div class="kpi-value">${fmtMoney(pv.tax + pv.reserve)}<span class="unit">تومان</span></div></div>
          <div class="kpi gold"><div class="kpi-label">سود قابل تقسیم</div><div class="kpi-value">${fmtMoney(pv.pool)}<span class="unit">تومان</span></div></div>
        </div>
        <div class="table-wrap mt-16" style="max-height:40vh;overflow:auto">
          <table class="data" style="min-width:0">
            <thead><tr><th>شریک</th><th class="num">وزن تقسیم</th><th class="num">سهم</th></tr></thead>
            <tbody>${pv.rows.map((r) => `
              <tr>
                <td>${escapeHtml(r.name)}</td>
                <td class="num">${pv.basis === 'capital' ? fmtMoney(r.weight) : `${toFa(r.sharePercent)}٪`}</td>
                <td class="num ${r.amount < 0 ? 'text-danger' : ''}"><b>${fmtMoney(r.amount)}</b></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${pv.unallocated ? `<div class="alert info mt-8">${icon('info')}<div>${fmtMoney(pv.unallocated)} تومان در کسب‌وکار باقی می‌ماند (جمع درصد شرکا ۱۰۰٪ نیست).</div></div>` : ''}
        ${pv.isLoss ? `<div class="alert warn mt-8">${icon('alert')}<div>این بازه زیان دارد؛ سهم هر شریک به‌صورت «سهم زیان» ثبت می‌شود.</div></div>` : ''}`;
    } catch (e) {
      box.innerHTML = `<div class="alert warn">${icon('alert')}<div>${escapeHtml(e.message)}</div></div>`;
    }
  };

  modal.foot.querySelector('[data-preview]').addEventListener('click', showPreview);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const res = await commitDistribution({ ...args(), date: args().to });
      modal.close();
      if (res.created.length) toast(`سهم ${toFa(res.created.length)} شریک ثبت شد`);
      else toast('برای این بازه قبلاً تقسیم سود ثبت شده است', 'warn');
      if (res.skipped.length) toast(`${toFa(res.skipped.length)} شریک قبلاً ثبت شده بودند`, 'warn', 4500);
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });

  showPreview();
}

/* ---------- سند گزارش شرکا ---------- */

export function partnersDocCfg(overview) {
  const s = getSettings();
  const o = overview || ctx?.overview;
  const rows = o?.rows || [];
  const totals = o?.totals || {};
  const today = todayJalali();
  return {
    title: 'صورت وضعیت شرکا',
    subtitle: 'سرمایه، برداشت و سهم سود',
    range: fmtDate(today),
    brand: s.restaurantName || 'صبحانه‌سرای آفتاب',
    logo: s.restaurantLogo || './icons/logo.png',
    blocks: [
      { type: 'kpis', items: [
        { label: 'جمع آورده (سرمایه)', value: `${fmtMoney(totals.capital || 0)} تومان` },
        { label: 'جمع برداشت‌ها', value: `${fmtMoney(totals.withdraw || 0)} تومان` },
        { label: 'مانده حساب شرکا', value: `${fmtMoney(totals.equity || 0)} تومان` },
        { label: 'بدهی به شرکا (وام)', value: `${fmtMoney(totals.loanBalance || 0)} تومان` },
      ] },
      { type: 'table', title: 'وضعیت هر شریک', columns: [
        { label: 'شریک' }, { label: 'سهم سود' }, { label: 'آورده', align: 'num' },
        { label: 'برداشت', align: 'num' }, { label: 'سهم سود ثبت‌شده', align: 'num' },
        { label: 'وام/بدهی', align: 'num' }, { label: 'مانده حساب', align: 'num' },
      ],
        rows: rows.length
          ? rows.map((r) => [
            r.name,
            `${toFa(r.sharePercent)}٪`,
            fmtMoney(r.capital),
            fmtMoney(r.withdraw),
            fmtMoney(r.profit - r.loss),
            fmtMoney(r.loanBalance),
            fmtMoney(r.equity),
          ])
          : [['—', '—', '—', '—', '—', '—', '—']],
        totals: ['جمع', `${toFa(o?.shareTotal || 0)}٪`, fmtMoney(totals.capital || 0), fmtMoney(totals.withdraw || 0), fmtMoney((totals.profit || 0) - (totals.loss || 0)), fmtMoney(totals.loanBalance || 0), fmtMoney(totals.equity || 0)] },
      { type: 'note', text: `مانده حساب شریک = آورده + سهم سود − برداشت ± اصلاحات | تاریخ گزارش: ${fmtDate(today)}` },
      { type: 'text', text: 'امضای شرکا: ______________          ______________          ______________' },
    ],
  };
}

/** چاپ مستقیم صورت وضعیت شرکا (تک‌صفحه‌ای) */
export async function printPartners() {
  let doc = null;
  try {
    doc = buildReportDocument(partnersDocCfg(ctx?.overview));
    doc.style.position = 'fixed';
    doc.style.right = '-20000px';
    doc.style.top = '0';
    document.body.appendChild(doc);
    await printSheet(doc, { width: 794 });
  } finally {
    doc?.remove();
  }
}
