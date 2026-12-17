/* ============================================================
   صفحه مشتریان — پروفایل از روی فروش‌ها، طلب نسیه و تسویه حساب
   ============================================================ */

import { settleCustomer, CREDIT_RECEIPT_METHODS } from '../services/salesService.js';
import {
  listMergedCustomers, addCustomer, setSubscription, clearSubscription, countActiveSubs, deleteCustomer,
  updateCustomerIdentity,
} from '../services/customerService.js';
import { icon, toast, buildTable, emptyState, openModal, confirmDialog, fieldNum, fieldText, fieldSelect } from '../ui/components.js';
import { fmtMoney, fmtDate, toFa, num, escapeHtml, todayJalali, addDaysJalali } from '../core/utils.js';

export const path = 'customers';
export const title = 'مشتریان';
export const iconKey = 'users';

let customers = [];

export async function render(root) {
  customers = await listMergedCustomers();
  const debtors = customers.filter((c) => c.credit > 0);
  const totalCredit = debtors.reduce((s, c) => s + c.credit, 0);
  const activeSubs = countActiveSubs(customers);

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>مشتریان</h2>
        <div class="spacer"></div>
        <button class="btn btn-primary btn-sm" id="add-customer" type="button">${icon('plus')} افزودن مشتری</button>
        <span class="badge">ثبت دستی + اسناد فروش</span>
      </div>

      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">${icon('users')} تعداد مشتریان</div><div class="kpi-value">${toFa(customers.length)}</div></div>
        <div class="kpi gold"><div class="kpi-label">${icon('wallet')} بدهکاران نسیه</div><div class="kpi-value">${toFa(debtors.length)}</div></div>
        <div class="kpi ${totalCredit > 0 ? 'bad' : 'good'}"><div class="kpi-label">${icon('chart')} مجموع طلب مشتریان</div><div class="kpi-value">${fmtMoney(totalCredit)}<span class="unit">تومان</span></div></div>
        <div class="kpi ${activeSubs ? 'good' : ''}"><div class="kpi-label">${icon('calendar')} اشتراک فعال</div><div class="kpi-value">${toFa(activeSubs)}</div></div>
      </div>

      <div class="card" id="customers-body"></div>
    </div>`;
  root.querySelector('#add-customer').addEventListener('click', addModal);

  renderTable();
}

function renderTable() {
  const el = document.getElementById('customers-body');
  if (!customers.length) {
    el.innerHTML = emptyState({
      title: 'مشتری‌ای ثبت نشده',
      text: 'مشتری را دستی اضافه کنید یا با ثبت فروش (نام یا تلفن) به‌صورت خودکار بسازید',
      actionHtml: '<button class="btn btn-primary" id="go-sales" type="button">ثبت فروش</button>\n             <button class="btn btn-outline" id="empty-add" type="button">افزودن مشتری</button>',
      iconName: 'users',
    });
    el.querySelector('#go-sales')?.addEventListener('click', () => { location.hash = '#/sales'; });
    el.querySelector('#empty-add')?.addEventListener('click', addModal);
    return;
  }

  const table = buildTable({
    columns: [
      { key: 'name', label: 'نام مشتری', render: (r) => escapeHtml(r.name || '—') },
      { key: 'phone', label: 'تلفن', cls: 'num', render: (r) => (r.phone ? `<span dir="ltr">${escapeHtml(r.phone)}</span>` : '—') },
      { key: 'salesCount', label: 'تعداد خرید', cls: 'num', render: (r) => toFa(r.salesCount) },
      { key: 'itemCount', label: 'تعداد اقلام', cls: 'num', render: (r) => toFa(r.itemCount || 0) },
      { key: 'totalText', label: 'مجموع خرید', cls: 'num' },
      { key: 'creditText', label: 'طلب باقی‌مانده', cls: 'num', render: (r) => (r.credit > 0 ? `<b class="text-danger">${fmtMoney(r.credit)}</b>` : `<span class="text-success">${fmtMoney(0)}</span>`) },
      { key: 'lastDate', label: 'آخرین خرید', cls: 'num', render: (r) => fmtDate(r.lastDate) },
      { key: 'sub', label: 'اشتراک', render: (r) => subBadge(r) },
    ],
    rows: customers.map((c) => ({ ...c, totalText: fmtMoney(c.total), creditText: fmtMoney(c.credit) })),
    searchKeys: ['name', 'phone'],
    excel: { filename: 'customers', sheetName: 'مشتریان' },
    rowActions: (r) => `
      <div class="row-actions">
        ${r.credit > 0 ? `<button class="btn btn-gold btn-sm" data-settle="${escapeHtml(r.key)}" type="button">تسویه حساب</button>` : ''}
        ${r.credit > 0 ? `<button class="btn btn-outline btn-sm" data-statement="${escapeHtml(r.key)}" type="button" title="صورت‌حساب بدهکاری مشتری (چاپ/PDF)">${icon('pdf')} صورت‌حساب</button>` : ''}
        <button class="btn btn-outline btn-sm" data-sub="${escapeHtml(r.key)}" type="button">${icon('calendar')} اشتراک</button>
        <button class="btn btn-ghost btn-sm" data-view="${escapeHtml(r.key)}" type="button" title="سوابق">${icon('eye')}</button>
        <button class="btn btn-ghost btn-sm" data-edit="${escapeHtml(r.key)}" type="button" title="ویرایش مشتری" aria-label="ویرایش مشتری">${icon('edit')}</button>
        <button class="btn btn-ghost btn-sm" data-del="${escapeHtml(r.key)}" type="button" title="حذف از دفترچه مشتریان" aria-label="حذف مشتری">${icon('trash')}</button>
      </div>`,
    onRender: (wrap) => {
      wrap.querySelectorAll('[data-settle]').forEach((b) => {
        b.addEventListener('click', () => {
          const c = customers.find((x) => x.key === b.dataset.settle);
          if (c) settleModal(c);
        });
      });
      wrap.querySelectorAll('[data-statement]').forEach((b) => {
        b.addEventListener('click', () => {
          const c = customers.find((x) => x.key === b.dataset.statement);
          if (c) statementModal(c);
        });
      });
      wrap.querySelectorAll('[data-view]').forEach((b) => {
        b.addEventListener('click', () => {
          const c = customers.find((x) => x.key === b.dataset.view);
          if (c) detailModal(c);
        });
      });
      wrap.querySelectorAll('[data-sub]').forEach((b) => {
        b.addEventListener('click', () => {
          const c = customers.find((x) => x.key === b.dataset.sub);
          if (c) subModal(c);
        });
      });

      wrap.querySelectorAll('[data-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          const c = customers.find((x) => x.key === b.dataset.edit);
          if (c) editModal(c);
        });
      });

      wrap.querySelectorAll('[data-del]').forEach((b) => {
        b.addEventListener('click', async () => {
          const c = customers.find((x) => x.key === b.dataset.del);
          if (c) await deleteModal(c);
        });
      });
    },
  });

  el.innerHTML = '';
  el.appendChild(table);
}

/** برچسب وضعیت اشتراک در جدول */
function subBadge(c) {
  const st = c.subStatus || 'none';
  if (st === 'none' || !c.sub) return '<span class="text-muted">—</span>';
  const plan = escapeHtml(c.sub.plan || 'اشتراک');
  if (st === 'active') return `<span class="badge green">${plan} — فعال</span>`;
  if (st === 'soon') return `<span class="badge gold">${plan} — رو به انقضا</span>`;
  return `<span class="badge red">${plan} — منقضی</span>`;
}

/** اطمینان از وجود رکورد رجیستری برای مشتری (برای اشتراک لازم است) */
async function ensureRegistry(c) {
  if (c.registryId) return c.registryId;
  const name = (c.name || '').trim();
  const phone = (c.phone || '').trim();
  if (!name && !phone) throw new Error('برای این مشتری ابتدا نام یا تلفن ثبت کنید');
  const rec = await addCustomer({ name: name || phone, phone });
  return rec.id;
}

/** مودال افزودن مشتری دستی */
function addModal() {
  const content = document.createElement('div');
  content.innerHTML = `
    ${fieldText({ id: 'nc-name', label: 'نام مشتری *', placeholder: 'مثلاً علی رضایی' })}
    <div class="mt-8">${fieldText({ id: 'nc-phone', label: 'تلفن', placeholder: '0912…', type: 'tel', cls: 'dir-ltr' })}</div>
    <div class="mt-8">${fieldText({ id: 'nc-address', label: 'نشانی', placeholder: 'اختیاری — برای فاکتور رسمی' })}</div>
    <div class="mt-8">${fieldText({ id: 'nc-national', label: 'کد ملی / شناسه ملی', placeholder: 'اختیاری', type: 'text' })}</div>`;

  const modal = openModal({
    title: 'افزودن مشتری جدید',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ثبت مشتری</button>
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const rec = await addCustomer({
        name: content.querySelector('#nc-name').value,
        phone: content.querySelector('#nc-phone').value,
        address: content.querySelector('#nc-address').value,
        nationalId: content.querySelector('#nc-national').value,
      });
      modal.close();
      toast(`مشتری «${rec.name}» ثبت شد`, 'success');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
  content.querySelector('#nc-name').focus();
}

/** مودال ویرایش هویت مشتری — نام/تلفن/نشانی/کد ملی */
function editModal(c) {
  const content = document.createElement('div');
  content.innerHTML = `
    ${fieldText({ id: 'ec-name', label: 'نام مشتری *', value: c.name || '', placeholder: 'مثلاً علی رضایی' })}
    <div class="mt-8">${fieldText({ id: 'ec-phone', label: 'تلفن', value: c.phone || '', placeholder: '0912…', type: 'tel', cls: 'dir-ltr' })}</div>
    <div class="mt-8">${fieldText({ id: 'ec-address', label: 'نشانی', value: c.address || '', placeholder: 'اختیاری — برای فاکتور رسمی' })}</div>
    <div class="mt-8">${fieldText({ id: 'ec-national', label: 'کد ملی / شناسه ملی', value: c.nationalId || '', placeholder: 'اختیاری', type: 'text' })}</div>
    <div class="hint text-muted text-sm mt-8">اسناد فروشِ این مشتری هم با هویت جدید به‌روز می‌شوند (حذف نمی‌شوند).</div>`;

  const modal = openModal({
    title: `ویرایش مشتری — ${c.name || c.phone || 'مشتری'}`,
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ذخیرهٔ تغییرات</button>
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const r = await updateCustomerIdentity(c, {
        name: content.querySelector('#ec-name').value,
        phone: content.querySelector('#ec-phone').value,
        address: content.querySelector('#ec-address').value,
        nationalId: content.querySelector('#ec-national').value,
      });
      modal.close();
      toast(`مشتری به‌روزرسانی شد${r.salesUpdated ? ` — ${toFa(r.salesUpdated)} سند فروش اصلاح شد` : ''}`, 'success');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message || 'خطا در ویرایش مشتری', 'error'); }
  });
  content.querySelector('#ec-name').focus();
}

/** مودال ثبت/ویرایش اشتراک مشتری */
function subModal(c) {
  const content = document.createElement('div');
  const today = todayJalali();
  const sub = c.sub || null;
  content.innerHTML = `
    <div class="summary-rows mb-16">
      <div class="s-row"><span class="label">مشتری</span><span>${escapeHtml(c.name || '—')}${c.phone ? ` — <span dir="ltr">${escapeHtml(c.phone)}</span>` : ''}</span></div>
      <div class="s-row"><span class="label">وضعیت فعلی</span><span>${subBadge(c)}</span></div>
    </div>
    ${fieldText({ id: 'sub-plan', label: 'نام طرح اشتراک *', value: sub?.plan || '', placeholder: 'مثلاً ماهانه ویژه' })}
    <div class="mt-8">${fieldText({ id: 'sub-start', label: 'تاریخ شروع', value: sub?.start || today, placeholder: '1405-01-01' })}</div>
    <div class="mt-8">${fieldText({ id: 'sub-end', label: 'تاریخ پایان', value: sub?.end || addDaysJalali(today, 30), placeholder: '1405-02-01' })}</div>
    <div class="mt-8">${fieldText({ id: 'sub-note', label: 'یادداشت', value: sub?.note || '', placeholder: 'اختیاری' })}</div>
    <div class="hint text-muted text-sm mt-8">تاریخ‌ها به شکل شمسی ۱۴۰۵-۰۱-۰۱ وارد شوند؛ اشتراک تا پایان روز پایان فعال است.</div>`;

  const modal = openModal({
    title: `اشتراک — ${c.name || c.phone || 'مشتری'}`,
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ${sub ? 'به‌روزرسانی اشتراک' : 'ثبت اشتراک'}</button>
             ${sub ? `<button class="btn btn-danger" data-clear type="button">لغو اشتراک</button>` : ''}
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-clear]')?.addEventListener('click', async () => {
    try {
      const id = await ensureRegistry(c);
      await clearSubscription(id);
      modal.close();
      toast('اشتراک لغو شد', 'success');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const id = await ensureRegistry(c);
      await setSubscription(id, {
        plan: content.querySelector('#sub-plan').value,
        start: content.querySelector('#sub-start').value.trim(),
        end: content.querySelector('#sub-end').value.trim(),
        note: content.querySelector('#sub-note').value,
      });
      modal.close();
      toast('اشتراک ثبت شد', 'success');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

/** مودال تسویه حساب — پرداخت کامل = صفر کردن حساب مشتری */
function settleModal(c) {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="summary-rows mb-16">
      <div class="s-row"><span class="label">مشتری</span><span>${escapeHtml(c.name || '—')}${c.phone ? ` — <span dir="ltr">${escapeHtml(c.phone)}</span>` : ''}</span></div>
      <div class="s-row"><span class="label">مجموع خرید</span><span class="mono-num">${fmtMoney(c.total)} تومان</span></div>
      <div class="s-row neg"><span class="label"><b>طلب باقی‌مانده</b></span><span class="mono-num"><b>${fmtMoney(c.credit)} تومان</b></span></div>
    </div>
    ${fieldNum({ id: 'settle-amount', label: 'مبلغ دریافتی (تومان)', value: String(c.credit), placeholder: '0', hint: 'مبلغ کامل = صفر کردن حساب؛ کمتر از کل نیز مجاز است' })}
    ${fieldSelect({ id: 'settle-method', label: 'روش دریافت', options: CREDIT_RECEIPT_METHODS, placeholder: null, hint: 'پول در هر سه حالت وارد صندوق می‌شود؛ فقط شکل ورود ثبت می‌شود' })}
    <div class="mt-8">${fieldText({ id: 'settle-note', label: 'یادداشت', placeholder: 'اختیاری — مثلاً شماره پیگیری واریز' })}</div>
    <div class="alert info mt-8">${icon('info')}<div>روش دریافت روی سند صندوق ثبت می‌شود و در «دخل و صندوق»، گزارش روزانه و کارت مشتری قابل مشاهده است.</div></div>`;

  const modal = openModal({
    title: 'تسویه حساب مشتری',
    content,
    footer: `<button class="btn btn-gold" data-full type="button">${icon('check')} پرداخت کامل و صفر کردن حساب</button>
             <button class="btn btn-primary" data-save type="button">ثبت مبلغ</button>
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);

  const submit = async (amount) => {
    try {
      const r = await settleCustomer({
        key: c.key,
        amount,
        method: content.querySelector('#settle-method').value,
        note: content.querySelector('#settle-note').value.trim(),
      });
      modal.close();
      toast(r.cleared ? `حساب ${c.name || 'مشتری'} صفر شد — ${fmtMoney(r.paid)} تومان (${r.methodLabel}) دریافت شد`
        : `${fmtMoney(r.paid)} تومان (${r.methodLabel}) دریافت شد؛ باقی‌مانده: ${fmtMoney(r.remainingCredit)}`, 'success');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  };

  modal.foot.querySelector('[data-full]').addEventListener('click', () => submit(c.credit));
  modal.foot.querySelector('[data-save]').addEventListener('click', () => {
    const v = content.querySelector('#settle-amount').value;
    if (num(v, 0) <= 0) { toast('مبلغ را وارد کنید', 'warn'); return; }
    submit(v);
  });
}

/** مودال حذف مشتری از دفترچه (اسناد فروش هرگز حذف نمی‌شوند) */
async function deleteModal(c) {
  const name = c.name || c.phone || 'مشتری';
  if (!c.registryId) {
    toast('این مشتری رکورد دفترچه ندارد — فقط روی اسناد فروش ثبت شده است. برای حذف، اسناد فروش او را از صفحه «فروش» حذف کنید.', 'info', 4500);
    return;
  }
  const details = c.salesCount > 0
    ? `${toFa(c.salesCount)} سند فروش به مبلغ ${fmtMoney(c.total)} تومان${c.credit > 0 ? ` با طلب باقی‌ماندهٔ ${fmtMoney(c.credit)} تومان` : ''} حذف نمی‌شود.`
    : 'این مشتری هنوز خریدی ثبت نکرده و کاملاً حذف می‌شود.';
  const ok = await confirmDialog(
    `رکورد «${name}» از دفترچهٔ مشتریان (نام، تلفن، نشانی، کد ملی و اشتراک) حذف شود؟ ${details}`,
    { title: 'حذف مشتری', danger: true, confirmText: 'حذف مشتری' },
  );
  if (!ok) return;
  try {
    await deleteCustomer(c.registryId);
    toast(`مشتری «${name}» از دفترچه حذف شد`, 'success');
    await render(document.getElementById('page'));
  } catch (e) {
    toast(e.message || 'خطا در حذف مشتری', 'error');
  }
}

/** مودال صورت‌حساب بدهکاری — پیش‌نمایش سند رسمی + چاپ و PDF */
function statementModal(c) {
  const outstanding = (c.sales || []).filter((s) => num(s.creditRemaining, 0) > 0);
  const totalCredit = outstanding.reduce((a, s) => a + num(s.creditRemaining, 0), 0);
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="summary-rows mb-16">
      <div class="s-row"><span class="label">مشتری</span><span>${escapeHtml(c.name || '—')}${c.phone ? ` — <span dir="ltr">${escapeHtml(c.phone)}</span>` : ''}</span></div>
      <div class="s-row"><span class="label">تعداد فاکتورهای باز</span><span>${toFa(outstanding.length)} سند</span></div>
      <div class="s-row neg"><span class="label"><b>مجموع طلب باقی‌مانده</b></span><span class="mono-num"><b>${fmtMoney(totalCredit)} تومان</b></span></div>
    </div>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>فاکتور</th><th>تاریخ</th><th class="num">مبلغ</th><th class="num">باقی‌مانده</th></tr></thead>
        <tbody>
          ${outstanding.length ? outstanding.map((s) => `
            <tr>
              <td dir="ltr">${s.officialNo != null ? String(s.officialNo) : '—'}</td>
              <td>${fmtDate(s.date)}</td>
              <td class="num">${fmtMoney(s.total)}</td>
              <td class="num"><b class="text-danger">${fmtMoney(s.creditRemaining)}</b></td>
            </tr>`).join('') : '<tr><td colspan="4" class="text-muted">بدهی بازی برای این مشتری باقی نمانده است</td></tr>'}
        </tbody>
      </table>
    </div>
    <div class="text-sm text-muted mt-8">ریز اقلام هر فاکتور (نام قلم، تعداد، قیمت واحد، مبلغ) و پرداخت‌های انجام‌شده در برگهٔ چاپ/PDF صورت‌حساب می‌آید.</div>`;

  const modal = openModal({
    title: `صورت‌حساب بدهکاری — ${c.name || c.phone || 'مشتری'}`,
    content, size: 'wide',
    footer: `${outstanding.length ? `<button class="btn btn-primary" data-print-st type="button">${icon('pdf')} چاپ صورت‌حساب</button>
             <button class="btn btn-gold" data-pdf-st type="button">${icon('backup')} دانلود PDF</button>` : ''}
             <button class="btn btn-ghost" data-close-st type="button">بستن</button>`,
  });
  modal.foot.querySelector('[data-close-st]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-print-st]')?.addEventListener('click', async () => {
    try {
      const { printCustomerStatement } = await import('../core/exporters.js');
      await printCustomerStatement(c);
      toast('پنجره چاپ باز شد');
    } catch (e) { toast(e.message || 'خطا در چاپ صورت‌حساب', 'error'); }
  });
  modal.foot.querySelector('[data-pdf-st]')?.addEventListener('click', async () => {
    try {
      toast('در حال ساخت صورت‌حساب…', 'info', 2500);
      const { exportCustomerStatementPdf } = await import('../core/exporters.js');
      await exportCustomerStatementPdf(c);
      toast('PDF صورت‌حساب ساخته شد');
    } catch (e) { toast(e.message || 'خطا در ساخت PDF', 'error'); }
  });
}

/** مودال سوابق خرید مشتری */
function detailModal(c) {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="summary-rows mb-16">
      <div class="s-row"><span class="label">نام</span><span>${escapeHtml(c.name || '—')}</span></div>
      <div class="s-row"><span class="label">تلفن</span><span dir="ltr">${escapeHtml(c.phone || '—')}</span></div>
      <div class="s-row"><span class="label">تعداد خرید</span><span>${toFa(c.salesCount)} سند</span></div>
      <div class="s-row"><span class="label">مجموع خرید</span><span class="mono-num">${fmtMoney(c.total)} تومان</span></div>
      <div class="s-row"><span class="label">تعداد اقلام خریداری‌شده</span><span>${toFa(c.itemCount || 0)} قلم</span></div>
      <div class="s-row ${c.credit > 0 ? 'neg' : 'pos'}"><span class="label">طلب باقی‌مانده</span><span class="mono-num"><b>${fmtMoney(c.credit)} تومان</b></span></div>
    </div>
    <h4 class="mt-16 mb-8">غذاهای خریداری‌شده</h4>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>نام قلم</th><th class="num">تعداد</th><th class="num">مبلغ</th><th class="num">تعداد سفارش</th></tr></thead>
        <tbody>
          ${(c.items || []).length ? c.items.map((it) => `
            <tr>
              <td>${escapeHtml(it.name)}</td>
              <td class="num">${toFa(it.qty)}</td>
              <td class="num">${fmtMoney(it.total)}</td>
              <td class="num">${toFa(it.orders)}</td>
            </tr>`).join('') : '<tr><td colspan="4" class="text-muted">هنوز خریدی ثبت نشده است</td></tr>'}
        </tbody>
      </table>
    </div>

    <h4 class="mt-16 mb-8">سوابق خرید</h4>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>تاریخ</th><th>شماره فاکتور</th><th class="num">مبلغ</th><th class="num">باقی‌مانده</th></tr></thead>
        <tbody>
          ${c.sales.map((s) => `
            <tr>
              <td>${fmtDate(s.date)}</td>
              <td dir="ltr">${s.officialNo != null ? String(s.officialNo) : '—'}</td>
              <td class="num">${fmtMoney(s.total)}</td>
              <td class="num">${num(s.creditRemaining, 0) > 0 ? `<b class="text-danger">${fmtMoney(s.creditRemaining)}</b>` : '—'}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  const modal = openModal({
    title: `سوابق ${c.name || c.phone || 'مشتری'}`,
    content, size: 'wide',
    footer: `${c.credit > 0 ? `<button class="btn btn-gold" data-settle2 type="button">${icon('wallet')} تسویه حساب</button>
             <button class="btn btn-outline" data-statement2 type="button">${icon('pdf')} صورت‌حساب بدهکاری</button>` : ''}
             <button class="btn btn-ghost" data-close type="button">بستن</button>`,
  });
  modal.foot.querySelector('[data-close]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-settle2]')?.addEventListener('click', () => { modal.close(); settleModal(c); });
  modal.foot.querySelector('[data-statement2]')?.addEventListener('click', () => { modal.close(); statementModal(c); });
}
