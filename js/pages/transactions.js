/* ============================================================
   صفحه گزارش تراکنش‌ها — همهٔ جریان‌های مالی در یک جدول
   فروش (نقدی/کارت‌خوان/نسیه)، هزینه، خرید، دریافت از مشتری،
   پرداخت‌ها (بدهی/حقوق)، ثبت‌های دستی و حرکات شریک
   + تغییر «به کدام حساب رفته» هر تراکنش
   ============================================================ */

import {
  listTransactions, changeAccount, editableAccountOptions, accountOptions,
  ACCOUNT_CASH, ACCOUNT_BANK, ACCOUNT_CREDIT, TERM_PREFIX,
} from '../services/accountService.js';
import { listPartners } from '../services/partnerService.js';
import {
  icon, toast, buildTable, openModal, fieldSelect,
} from '../ui/components.js';
import { fmtMoney, toFa, escapeHtml, todayJalali, toEn } from '../core/utils.js';

export const path = 'transactions';
export const title = 'گزارش تراکنش‌ها';
export const iconKey = 'menuBook';

let filters = { from: '', to: '', type: '', account: '', search: '' };
let lastData = null;

const TYPE_CHIPS = [
  { value: '', label: 'همه' },
  { value: 'sale', label: 'فروش' },
  { value: 'expense', label: 'هزینه' },
  { value: 'purchase', label: 'خرید' },
  { value: 'receipt', label: 'دریافت‌ها' },
  { value: 'payment', label: 'پرداخت‌ها' },
  { value: 'manual', label: 'دستی' },
  { value: 'partner', label: 'شریک' },
  { value: 'other', label: 'سایر' },
];

export async function render(root) {
  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>گزارش تراکنش‌ها</h2>
        <div class="spacer"></div>
        <span class="text-sm text-muted">همهٔ فروش‌ها، هزینه‌ها و خریدها — قابل تفکیک و با حساب مقصد</span>
      </div>

      <div class="kpi-grid kpi-4" id="tx-kpis">
        <div class="kpi good"><div class="kpi-label">${icon('arrowIn')} جمع ورود</div><div class="kpi-value" id="tx-in">—</div></div>
        <div class="kpi bad"><div class="kpi-label">${icon('arrowOut')} جمع خروج</div><div class="kpi-value" id="tx-out">—</div></div>
        <div class="kpi"><div class="kpi-label">${icon('chart')} خالص</div><div class="kpi-value" id="tx-net">—</div></div>
        <div class="kpi gold"><div class="kpi-label">${icon('menuBook')} تعداد ردیف</div><div class="kpi-value" id="tx-count">—</div></div>
      </div>

      <div class="card mb-16">
        <div class="table-toolbar">
          <div class="field" style="width:150px"><label>از تاریخ</label><input class="input" id="tx-from" dir="ltr" placeholder="1405-01-01" value="${escapeHtml(filters.from)}" /></div>
          <div class="field" style="width:150px"><label>تا تاریخ</label><input class="input" id="tx-to" dir="ltr" placeholder="1405-12-29" value="${escapeHtml(filters.to)}" /></div>
          <div class="field" style="width:190px"><label>حساب</label>
            <select class="select" id="tx-account">
              ${accountOptions().map((o) => `<option value="${escapeHtml(o.value)}" ${o.value === filters.account ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="flex:1;min-width:180px"><label>جست‌وجو</label><input class="input" id="tx-search" placeholder="شرح، حساب، طرف حساب…" value="${escapeHtml(filters.search)}" /></div>
          <button class="btn btn-outline btn-sm" id="tx-apply" type="button" style="align-self:flex-end">اعمال</button>
          <button class="btn btn-ghost btn-sm" id="tx-clear" type="button" style="align-self:flex-end">پاک‌سازی</button>
        </div>
        <div class="flex flex-wrap mt-8" style="gap:6px" id="tx-type-chips">
          ${TYPE_CHIPS.map((c) => `<button class="chip${(c.value || '') === filters.type ? ' active' : ''}" data-type="${c.value}" type="button">${c.label}</button>`).join('')}
        </div>
        <div class="hint mt-8">ردیف‌های «تعهدی» (فروش نسیه و مانده بدهی خرید) در جمع‌های ورودی/خروجی شمرده نمی‌شوند. دکمهٔ «تغییر حساب» اثر مالی را هم‌تراز اصلاح می‌کند.</div>
      </div>

      <div class="card"><div id="tx-list"></div></div>
    </div>`;

  root.querySelector('#tx-apply').addEventListener('click', async () => {
    filters = {
      ...filters,
      from: toEn(root.querySelector('#tx-from').value).trim(),
      to: toEn(root.querySelector('#tx-to').value).trim(),
      account: root.querySelector('#tx-account').value,
      search: root.querySelector('#tx-search').value.trim(),
    };
    await renderList(root);
  });
  root.querySelector('#tx-clear').addEventListener('click', async () => {
    filters = { from: '', to: '', type: '', account: '', search: '' };
    await render(root);
  });
  root.querySelector('#tx-search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') root.querySelector('#tx-apply').click();
  });
  root.querySelectorAll('#tx-type-chips .chip').forEach((b) => {
    b.addEventListener('click', async () => {
      filters = { ...filters, type: b.dataset.type || '' };
      root.querySelectorAll('#tx-type-chips .chip').forEach((c) => c.classList.toggle('active', c === b));
      await renderList(root);
    });
  });
  await renderList(root);
}

const accountBadge = (r) => {
  if (r.accountId === ACCOUNT_CASH) return '<span class="badge green">صندوق (نقدی)</span>';
  if (r.accountId === ACCOUNT_BANK) return '<span class="badge gold">حساب بانکی</span>';
  if (r.accountId === ACCOUNT_CREDIT) return '<span class="badge red">نسیه</span>';
  if (String(r.accountId).startsWith(TERM_PREFIX)) return `<span class="badge gold">${escapeHtml(r.accountLabel)}</span>`;
  return `<span class="badge">${escapeHtml(r.accountLabel)}</span>`;
};

async function renderList(root) {
  const el = root.querySelector('#tx-list');
  const data = await listTransactions(filters);
  lastData = data;
  root.querySelector('#tx-in').textContent = `${fmtMoney(data.totals.totalIn)} ت`;
  root.querySelector('#tx-out').textContent = `${fmtMoney(data.totals.totalOut)} ت`;
  const netEl = root.querySelector('#tx-net');
  netEl.textContent = `${data.totals.net >= 0 ? '+' : '−'}${fmtMoney(Math.abs(data.totals.net))} ت`;
  netEl.className = `kpi-value ${data.totals.net >= 0 ? 'text-success' : 'text-danger'}`;
  root.querySelector('#tx-count').textContent = toFa(data.totals.count);

  if (!data.rows.length) {
    el.innerHTML = '<div class="empty-state"><p>در این بازه/فیلتر تراکنشی نیست</p></div>';
    return;
  }

  const table = buildTable({
    columns: [
      { key: 'date', label: 'تاریخ', cls: 'num', width: '95px', render: (r) => `${escapeHtml(r.date)}<div class="text-muted text-sm">${escapeHtml(r.time || '')}</div>`, exportValue: (r) => r.date },
      { key: 'title', label: 'نوع', render: (r) => `<b>${escapeHtml(r.title)}</b>${r.badge ? ` <span class="badge red">${escapeHtml(r.badge)}</span>` : ''}`, exportValue: (r) => r.title },
      { key: 'description', label: 'شرح', exportValue: (r) => r.description || '' },
      { key: 'accountLabel', label: 'حساب', render: accountBadge, exportValue: (r) => r.accountLabel },
      {
        key: 'signedAmount', label: 'مبلغ (با علامت)', cls: 'num',
        render: (r) => `<b class="${r.direction === 'in' ? 'text-success' : 'text-danger'}">${r.direction === 'in' ? '+' : '−'}${fmtMoney(Math.abs(r.amount))}</b>`,
        exportValue: (r) => (r.direction === 'in' ? 1 : -1) * r.amount,
      },
    ],
    rows: data.rows,
    searchKeys: ['title', 'description', 'accountLabel', 'counterparty'],
    excel: { filename: `transactions-${todayJalali()}`, sheetName: 'تراکنش‌ها' },
    rowActions: (r) => (r.editable
      ? `<button class="btn btn-outline btn-sm" data-editacc="${escapeHtml(r.id)}" type="button" title="تغییر حساب">${icon('edit')} تغییر حساب</button>`
      : '<span class="text-muted text-sm" title="سند مالی — تغییر از صفحهٔ مبدأ">—</span>'),
    onRender: (wrap) => {
      wrap.querySelectorAll('[data-editacc]').forEach((b) => {
        b.addEventListener('click', () => {
          const row = (lastData?.rows || []).find((r) => r.id === b.dataset.editacc);
          if (row) editAccountModal(row, root);
        });
      });
    },
  });
  el.innerHTML = '';
  el.appendChild(table);
}

/** مودال تغییر «به کدام حساب رفته» */
function editAccountModal(row, root) {
  const options = editableAccountOptions(row);
  if (!options.length) { toast('این ردیف قابل ویرایش نیست', 'info'); return; }
  const isPurchase = row.sourceKind === 'purchase';
  const content = document.createElement('div');

  const partnerField = isPurchase
    ? `<div class="mt-8" id="epa-partner-wrap">${fieldSelect({ id: 'epa-partner', label: 'شریکی که مبلغ به حساب او می‌رود', options: [{ value: '', label: '— انتخاب کنید —' }], placeholder: null })}</div>`
    : '';

  content.innerHTML = `
    <div class="summary-rows mb-16">
      <div class="s-row"><span class="label">تراکنش</span><span>${escapeHtml(row.title)} — ${escapeHtml(row.description || '')}</span></div>
      <div class="s-row"><span class="label">مبلغ</span><span class="mono-num">${fmtMoney(row.amount)} تومان</span></div>
      <div class="s-row"><span class="label">حساب فعلی</span><span>${escapeHtml(row.accountLabel)}</span></div>
    </div>
    ${fieldSelect({ id: 'epa-account', label: 'به کدام حساب رفته / از کدام حساب پرداخت شده؟', options, placeholder: null })}
    ${partnerField}
    ${isPurchase ? '<div class="hint text-muted text-sm mt-8">با تغییر به «حساب بانکی»، سند دخل مرتبط (در صورت وجود) از گردش دخل خارج می‌شود. با تغییر به «شریک»، مبلغِ پرداخت‌شده به حساب شریک منتقل می‌شود (سرمایه یا وام). در هر دو حالت بدهی باقی‌مانده به تأمین‌کننده سر جای خود می‌ماند.</div>' : ''}
    ${row.sourceKind === 'creditPayment' ? '<div class="hint text-muted text-sm mt-8">روش دریافت روی سند صندوق و رسید مشتری اصلاح می‌شود. «نقدی» یعنی پول نقد وارد دخل شده؛ «کارت‌خوان» و «انتقال به حساب» از طریق دستگاه/حساب وصول می‌شود و در گردش صندوق ثبت می‌شود.</div>' : ''}
    ${row.sourceKind === 'expense' ? '<div class="hint text-muted text-sm mt-8">«حساب بانکی» یعنی هزینه از کارت/حساب بانک پرداخت شده (مثل ستون «منبع پرداخت» در صفحه هزینه‌ها).</div>' : ''}`;

  const modal = openModal({
    title: 'تغییر حساب تراکنش',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ذخیره</button>
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);

  const accSel = content.querySelector('#epa-account');
  const partnerWrap = content.querySelector('#epa-partner-wrap');
  const syncPartner = () => {
    if (!partnerWrap) return;
    partnerWrap.style.display = accSel.value.startsWith('partner:') ? '' : 'none';
  };
  accSel.addEventListener('change', syncPartner);

  // پیش‌انتخاب حساب فعلی
  const pre = row.sourceKind === 'creditPayment' ? (row.method || 'cash') : (row.accountId === 'bank' ? 'bank' : row.accountId);
  if ([...accSel.options].some((o) => o.value === pre)) accSel.value = pre;
  syncPartner();

  // پر کردن فهرست شریک‌ها
  if (isPurchase) {
    listPartners().then((partners) => {
      const sel = content.querySelector('#epa-partner');
      if (!sel) return;
      sel.innerHTML = '<option value="">— انتخاب کنید —</option>' + partners.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('');
    }).catch(() => {});
  }

  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    const choice = accSel.value;
    const extra = isPurchase ? { partnerId: content.querySelector('#epa-partner')?.value || '' } : {};
    try {
      await changeAccount(row, choice, extra);
      modal.close();
      toast('حساب تراکنش به‌روزرسانی شد', 'success');
      await render(root);
    } catch (e) { toast(e.message || 'خطا در تغییر حساب', 'error'); }
  });
}
