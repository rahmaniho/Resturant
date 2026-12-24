/* ============================================================
   صفحه پیش‌فاکتور — صدور سند پیشنهادی برای مشتریان (سازمانی/عادی)
   چاپ و PDF برنددار + تبدیل به فروش در POS
   ============================================================ */

import {
  listProformas, createProforma, updateProforma, removeProforma, setProformaStatus,
  PROFORMA_STATUS, statusLabel, computeTotals,
} from '../services/proformaService.js';
import { listRegistry } from '../services/customerService.js';
import { listFoods } from '../services/menuService.js';
import { buildProformaDocument, exportProformaPdf, printProforma } from '../core/proformaDocument.js';
import { getSettings, saveSettings } from '../core/settings.js';
import {
  icon, toast, buildTable, emptyState, openModal, confirmDialog,
  fieldText, fieldNum, fieldSelect, fieldTextarea, fieldDate,
} from '../ui/components.js';
import {
  fmtMoney, fmtDate, toFa, num, escapeHtml, todayJalali, addDaysJalali, roundToman,
} from '../core/utils.js';

export const path = 'proforma';
export const title = 'پیش‌فاکتور';
export const iconKey = 'pdf';

let rows = [];

export async function render(root) {
  rows = await listProformas();
  const totPayable = rows.reduce((a, r) => a + num(r.payable, 0), 0);
  const converted = rows.filter((r) => r.status === 'converted').length;

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>پیش‌فاکتور</h2>
        <div class="spacer"></div>
        <button class="btn btn-outline btn-sm" id="pf-defaults" type="button" title="اعتبار پیش‌فرض، شروط و پانوشت استاندارد پیش‌فاکتورها">${icon('settings')} تنظیمات پیش‌فاکتور</button>
        <button class="btn btn-primary btn-sm" id="pf-new" type="button">${icon('plus')} پیش‌فاکتور جدید</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">${icon('pdf')} تعداد پیش‌فاکتورها</div><div class="kpi-value">${toFa(rows.length)}</div></div>
        <div class="kpi gold"><div class="kpi-label">${icon('wallet')} جمع مبالغ قابل پرداخت</div><div class="kpi-value">${fmtMoney(totPayable)}<span class="unit">تومان</span></div></div>
        <div class="kpi ${converted ? 'good' : ''}"><div class="kpi-label">${icon('check')} تبدیل‌شده به فروش</div><div class="kpi-value">${toFa(converted)}</div></div>
      </div>

      <div class="card" id="proforma-body"></div>
    </div>`;

  root.querySelector('#pf-new').addEventListener('click', () => editorModal(null));
  root.querySelector('#pf-defaults').addEventListener('click', defaultsModal);
  renderTable();
}

function statusBadge(r) {
  const map = { draft: 'gold', sent: 'blue', approved: 'green', converted: 'green' };
  return `<span class="badge ${map[r.status] || 'gold'}">${escapeHtml(statusLabel(r.status))}</span>`;
}

function renderTable() {
  const el = document.getElementById('proforma-body');
  if (!rows.length) {
    el.innerHTML = emptyState({
      title: 'هنوز پیش‌فاکتوری صادر نشده',
      text: 'برای مشتریان سازمانی یا عادی، قبل از فروش سند پیشنهادی بسازید؛ خروجی PDF رسمی و تبدیل به سبد فروش دارد',
      actionHtml: '<button class="btn btn-primary" id="pf-empty-new" type="button">ساخت اولین پیش‌فاکتور</button>',
      iconName: 'pdf',
    });
    el.querySelector('#pf-empty-new')?.addEventListener('click', () => editorModal(null));
    return;
  }

  const table = buildTable({
    columns: [
      { key: 'number', label: 'شماره', cls: 'num', width: '80px', render: (r) => `<b dir="ltr">${String(r.number)}</b>` },
      { key: 'date', label: 'تاریخ صدور', cls: 'num' },
      { key: 'buyerName', label: 'خریدار' },
      { key: 'itemsCount', label: 'اقلام', cls: 'num', render: (r) => toFa((r.lines || []).length) },
      { key: 'payableText', label: 'مبلغ قابل پرداخت', cls: 'num' },
      { key: 'validUntil', label: 'اعتبار تا', cls: 'num' },
      { key: 'statusText', label: 'وضعیت', render: (r) => statusBadge(r) },
    ],
    rows: rows.map((r) => ({
      ...r,
      buyerName: r.buyer?.name || '—',
      payableText: fmtMoney(r.payable),
      statusText: statusLabel(r.status),
    })),
    searchKeys: ['number', 'buyerName', 'date'],
    excel: { filename: 'proformas', sheetName: 'پیش‌فاکتورها' },
    rowActions: (r) => `
      <div class="row-actions">
        <button class="btn btn-ghost btn-sm" data-view="${r.id}" type="button" title="پیش‌نمایش">${icon('eye')}</button>
        <button class="btn btn-outline btn-sm" data-edit="${r.id}" type="button" title="ویرایش">${icon('edit')}</button>
        <button class="btn btn-ghost btn-sm" data-print="${r.id}" type="button" title="چاپ">${icon('pdf')}</button>
        <button class="btn btn-ghost btn-sm" data-pdf="${r.id}" type="button" title="دانلود PDF">${icon('backup')}</button>
        ${r.status !== 'converted' ? `<button class="btn btn-gold btn-sm" data-convert="${r.id}" type="button" title="انتقال اقلام به سبد فروش">${icon('cart')} تبدیل به فروش</button>` : ''}
        ${r.status !== 'converted' ? `<button class="btn btn-ghost btn-sm text-danger" data-del="${r.id}" type="button" title="حذف">${icon('trash')}</button>` : ''}
      </div>`,
    onRender: (wrap) => {
      const find = (id) => rows.find((x) => x.id === id);
      wrap.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
        const pf = find(b.dataset.view);
        if (pf) previewModal(pf);
      }));
      wrap.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
        const pf = find(b.dataset.edit);
        if (pf) editorModal(pf);
      }));
      wrap.querySelectorAll('[data-print]').forEach((b) => b.addEventListener('click', async () => {
        const pf = find(b.dataset.print);
        if (!pf) return;
        try { await printProforma(pf); toast('پنجره چاپ باز شد'); }
        catch (e) { toast(e.message || 'خطا در چاپ', 'error'); }
      }));
      wrap.querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', async () => {
        const pf = find(b.dataset.pdf);
        if (!pf) return;
        try {
          toast('در حال ساخت PDF…', 'info', 2500);
          await exportProformaPdf(pf);
          toast('PDF پیش‌فاکتور ساخته شد');
        } catch (e) { toast(e.message || 'خطا در ساخت PDF', 'error'); }
      }));
      wrap.querySelectorAll('[data-convert]').forEach((b) => b.addEventListener('click', async () => {
        const pf = find(b.dataset.convert);
        if (pf) await convertToSale(pf);
      }));
      wrap.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        const pf = find(b.dataset.del);
        if (!pf) return;
        const ok = await confirmDialog(`پیش‌فاکتور شماره ${String(pf.number)} حذف شود؟`, { danger: true, confirmText: 'حذف' });
        if (!ok) return;
        try { await removeProforma(pf.id); toast('پیش‌فاکتور حذف شد'); await render(document.getElementById('page')); }
        catch (e) { toast(e.message || 'خطا در حذف', 'error'); }
      }));
    },
  });

  el.innerHTML = '';
  el.appendChild(table);
}

/* ---------- پیش‌نمایش ---------- */
function previewModal(pf) {
  const wrap = document.createElement('div');
  wrap.className = 'oi-preview-wrap';
  wrap.appendChild(buildProformaDocument(pf));

  const modal = openModal({
    title: `پیش‌فاکتور شماره ${String(pf.number)}`,
    content: wrap,
    size: 'xwide',
    footer: `<button class="btn btn-primary" data-print type="button">${icon('pdf')} چاپ</button>
             <button class="btn btn-gold" data-pdf type="button">${icon('backup')} دانلود PDF</button>
             ${pf.status !== 'converted' ? `<button class="btn btn-outline" data-convert type="button">${icon('cart')} تبدیل به فروش</button>` : ''}
             <button class="btn btn-ghost" data-close type="button">بستن</button>`,
  });
  modal.foot.querySelector('[data-close]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-print]').addEventListener('click', async () => {
    try { await printProforma(pf); toast('پنجره چاپ باز شد'); } catch (e) { toast(e.message || 'خطا در چاپ', 'error'); }
  });
  modal.foot.querySelector('[data-pdf]').addEventListener('click', async () => {
    try { toast('در حال ساخت PDF…', 'info', 2500); await exportProformaPdf(pf); toast('PDF پیش‌فاکتور ساخته شد'); }
    catch (e) { toast(e.message || 'خطا در ساخت PDF', 'error'); }
  });
  modal.foot.querySelector('[data-convert]')?.addEventListener('click', async () => {
    modal.close();
    await convertToSale(pf);
  });
}

/* ---------- تبدیل به فروش (سبد POS پیش‌پر می‌شود) ---------- */
async function convertToSale(pf) {
  const ok = await confirmDialog(
    `اقلام پیش‌فاکتور شماره ${String(pf.number)} به سبد فروش منتقل شود؟ پس از ثبت فروش، این پیش‌فاکتور «تبدیل‌شده» علامت می‌خورد.`,
    { title: 'تبدیل به فروش', confirmText: 'ادامه' },
  );
  if (!ok) return;
  let hadFraction = false;
  const items = (pf.lines || []).map((l) => {
    const q = num(l.qty, 0);
    const qi = Math.max(1, Math.round(q));
    if (Math.abs(qi - q) > 1e-9) hadFraction = true;
    return { foodId: null, custom: true, name: l.name, price: roundToman(l.unitPrice), qty: qi };
  });
  try {
    sessionStorage.setItem('proforma-prefill', JSON.stringify({
      proformaId: pf.id,
      discount: num(pf.discount, 0),
      customer: { id: null, name: pf.buyer?.name || '', phone: pf.buyer?.phone || '' },
      items,
    }));
    toast(hadFraction
      ? 'تعدادهای اعشاری به عدد صحیح گرد شدند (سبد فروش عدد صحیح می‌پذیرد)'
      : 'پیش‌فاکتور به سبد فروش منتقل شد؛ پرداخت را در «ثبت فروش» کامل کنید', 'info', 4500);
    window.location.hash = '#/sales';
  } catch {
    toast('انتقال به سبد فروش ناموفق بود', 'error');
  }
}

/* ---------- ویرایشگر ---------- */
function editorModal(pf = null) {
  const s = getSettings();
  const isEdit = !!pf;
  const buyer = pf?.buyer || {};
  const items = (pf?.lines || []).map((l) => ({ ...l }));
  const today = todayJalali();

  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({ id: 'pf-pick', label: 'انتخاب از دفترچه مشتریان (اختیاری)', options: [{ value: '', label: '— بدون انتخاب —' }], placeholder: null })}
      ${fieldText({ id: 'pf-title', label: 'عنوان سند', value: pf?.title || 'پیش‌فاکتور', hint: 'مثلاً «پیشنهاد قیمت» یا «پیش‌فاکتور»' })}
    </div>
    <div class="form-grid mt-8">
      ${fieldSelect({ id: 'pf-type', label: 'نوع خریدار', options: [{ value: 'company', label: 'شرکت / سازمان' }, { value: 'person', label: 'شخص' }], value: buyer.type || 'company', placeholder: null })}
      ${fieldText({ id: 'pf-bname', label: 'نام خریدار *', value: buyer.name || '', placeholder: 'مثلاً شرکت نمونه / آقای رضایی' })}
      ${fieldText({ id: 'pf-contact', label: 'شخص رابط', value: buyer.contactName || '', placeholder: 'اختیاری' })}
      ${fieldText({ id: 'pf-phone', label: 'تلفن', value: buyer.phone || '', placeholder: '0912…', cls: 'dir-ltr' })}
      ${fieldText({ id: 'pf-address', label: 'نشانی', value: buyer.address || '', placeholder: 'اختیاری' })}
      ${fieldText({ id: 'pf-national', label: 'کد ملی / شناسه ملی', value: buyer.nationalId || '', placeholder: 'اختیاری' })}
      ${fieldText({ id: 'pf-economic', label: 'کد / شناسه اقتصادی', value: buyer.economicId || '', placeholder: 'اختیاری' })}
    </div>

    <div class="card-title mt-16" style="font-size:14px">${icon('list')} اقلام پیش‌فاکتور
      <div class="spacer"></div>
      <select class="select" id="pf-menu-pick" style="max-width:220px;min-height:36px"><option value="">افزودن از منو…</option></select>
      <button class="btn btn-outline btn-sm" id="pf-add-line" type="button">${icon('plus')} قلم جدید</button>
    </div>
    <div class="table-wrap">
      <table class="data" id="pf-lines">
        <thead><tr><th>شرح کالا / خدمت</th><th class="num">تعداد</th><th>واحد</th><th class="num">قیمت واحد</th><th class="num">مبلغ</th><th></th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="summary-rows mt-8">
      <div class="s-row"><span class="label">جمع اقلام</span><span class="mono-num" id="pf-subtotal">—</span></div>
      <div class="s-row neg"><span class="label">تخفیف (تومان)</span><input class="input num" id="pf-discount" inputmode="numeric" style="max-width:160px" value="${pf ? String(pf.discount || '') : ''}" placeholder="0" /></div>
      <div class="s-row"><span class="label">ارزش افزوده</span><span class="flex" style="gap:10px;align-items:center"><label class="checkbox-row"><input type="checkbox" id="pf-vat-on" ${pf?.vatEnabled === false ? '' : 'checked'} /> مشمول ارزش افزوده</label><input class="input num" id="pf-vat-rate" inputmode="numeric" style="max-width:80px" value="${pf?.vatRate ?? s.vatRate ?? 9}" /><span class="text-muted">٪</span></span></div>
      <div class="s-row sub"><span class="label">مبلغ قابل پرداخت</span><span class="mono-num" id="pf-payable" style="font-weight:800;color:var(--gold)">—</span></div>
    </div>

    <div class="form-grid mt-16">
      ${fieldDate({ id: 'pf-date', label: 'تاریخ صدور', value: pf?.date || today })}
      ${fieldDate({ id: 'pf-valid', label: 'اعتبار تا', value: pf?.validUntil || addDaysJalali(today, num(s.proformaValidityDays, 7)) })}
    </div>
    <div class="mt-8">${fieldText({ id: 'pf-terms-payment', label: 'شرایط پرداخت', value: pf?.paymentTerms || '', placeholder: 'مثلاً ۵۰٪ پیش‌پرداخت، مابقی هنگام تحویل' })}</div>
    <div class="mt-8">${fieldTextarea({ id: 'pf-terms', label: 'شروط و ملاحظات (به دلخواه شما نوشته می‌شود و روی سند چاپ می‌شود)', value: pf?.terms ?? s.proformaTerms ?? '', rows: 4, placeholder: 'مثلاً: قیمت‌ها فقط برای این پیش‌فاکتور معتبر است…' })}</div>
    <div class="mt-8">${fieldTextarea({ id: 'pf-note', label: 'توضیحات', value: pf?.note || '', rows: 2, placeholder: 'اختیاری' })}</div>
    <div class="mt-8">${fieldText({ id: 'pf-footer', label: 'پانوشت سند (اختیاری)', value: pf?.footerNote ?? s.proformaFooterNote ?? '', placeholder: 'اختیاری — متن پانوشت برگهٔ چاپ/PDF' })}</div>
    ${isEdit ? `<div class="mt-8">${fieldSelect({ id: 'pf-status', label: 'وضعیت', options: PROFORMA_STATUS.filter((x) => x.value !== 'converted'), value: pf.status, placeholder: null })}</div>` : ''}`;

  // دفترچه مشتریان برای انتخاب خریدار
  const pick = content.querySelector('#pf-pick');
  listRegistry().then((list) => {
    for (const c of list || []) {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = `${c.name}${c.phone ? ` — ${c.phone}` : ''}`;
      pick.appendChild(o);
    }
  }).catch(() => {});
  pick.addEventListener('change', async () => {
    try {
      const list = await listRegistry();
      const c = (list || []).find((x) => x.id === pick.value);
      if (!c) return;
      content.querySelector('#pf-bname').value = c.name || '';
      content.querySelector('#pf-phone').value = c.phone || '';
      content.querySelector('#pf-address').value = c.address || '';
      content.querySelector('#pf-national').value = c.nationalId || '';
    } catch { /* noop */ }
  });

  // اقلام — افزودن از منو
  const menuPick = content.querySelector('#pf-menu-pick');
  listFoods().then((foods) => {
    for (const f of (foods || []).filter((f) => f.active !== false)) {
      const o = document.createElement('option');
      o.value = f.id;
      o.textContent = `${f.name} — ${fmtMoney(f.price)}`;
      o.dataset.price = String(f.price);
      o.dataset.name = f.name;
      menuPick.appendChild(o);
    }
  }).catch(() => {});
  menuPick.addEventListener('change', () => {
    const o = menuPick.selectedOptions?.[0];
    if (o && o.value) {
      addLineRow({ name: o.dataset.name, qty: 1, unit: 'عدد', unitPrice: num(o.dataset.price, 0) });
      menuPick.value = '';
    }
  });

  const tbody = content.querySelector('#pf-lines tbody');
  const recalc = () => {
    let subtotal = 0;
    tbody.querySelectorAll('tr').forEach((tr) => {
      const qty = num(tr.querySelector('.pf-qty').value, 0);
      const price = num(tr.querySelector('.pf-price').value, 0);
      const tot = roundToman(qty * price);
      tr.querySelector('.pf-total').textContent = fmtMoney(tot);
      subtotal += tot;
    });
    const discount = num(content.querySelector('#pf-discount').value, 0);
    const vatEnabled = content.querySelector('#pf-vat-on').checked;
    const vatRate = num(content.querySelector('#pf-vat-rate').value, 0);
    let payable = subtotal - Math.max(0, discount);
    let vat = 0;
    if (vatEnabled && vatRate > 0 && payable > 0) vat = roundToman((payable * vatRate) / 100);
    payable = roundToman(payable + vat);
    content.querySelector('#pf-subtotal').textContent = `${fmtMoney(subtotal)} تومان`;
    content.querySelector('#pf-payable').textContent = `${fmtMoney(payable)} تومان`;
  };

  const addLineRow = (line = {}) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input class="input pf-name" placeholder="شرح کالا / خدمت" value="${escapeHtml(line.name || '')}" style="min-width:180px" /></td>
      <td class="num"><input class="input num pf-qty" inputmode="decimal" value="${line.qty != null ? String(line.qty) : ''}" placeholder="0" style="width:80px" /></td>
      <td><input class="input pf-unit" list="pf-units-list" value="${escapeHtml(line.unit || 'عدد')}" style="width:90px" /></td>
      <td class="num"><input class="input num pf-price" inputmode="numeric" value="${line.unitPrice != null ? String(line.unitPrice) : ''}" placeholder="0" style="width:110px" /></td>
      <td class="num pf-total">۰</td>
      <td class="actions"><button class="btn btn-ghost btn-sm text-danger pf-del" type="button">${icon('trash')}</button></td>`;
    tbody.appendChild(tr);
    tr.querySelector('.pf-del').addEventListener('click', () => { tr.remove(); recalc(); });
    tr.querySelectorAll('.pf-qty,.pf-price').forEach((i) => i.addEventListener('input', recalc));
    recalc();
  };

  // واحدهای پرتکرار (datalist یک‌بار در سند)
  if (!document.getElementById('pf-units-list')) {
    const dl = document.createElement('datalist');
    dl.id = 'pf-units-list';
    dl.innerHTML = ['عدد', 'پرس', 'کیلوگرم', 'گرم', 'بسته', 'خدمت', 'ساعت', 'روز', 'جعبه', 'سینی'].map((u) => `<option value="${u}"></option>`).join('');
    document.body.appendChild(dl);
  }

  content.querySelector('#pf-add-line').addEventListener('click', () => addLineRow({ unit: 'عدد' }));
  content.querySelector('#pf-discount').addEventListener('input', recalc);
  content.querySelector('#pf-vat-on').addEventListener('change', recalc);
  content.querySelector('#pf-vat-rate').addEventListener('input', recalc);
  ;(items.length ? items : [{ unit: 'عدد' }]).forEach((l) => addLineRow(l));

  const modal = openModal({
    title: isEdit ? `ویرایش پیش‌فاکتور شماره ${String(pf.number)}` : 'پیش‌فاکتور جدید',
    content,
    size: 'xwide',
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ${isEdit ? 'ذخیره تغییرات' : 'ثبت پیش‌فاکتور'}</button>
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    const payload = {
      title: content.querySelector('#pf-title').value,
      date: content.querySelector('#pf-date').value,
      validUntil: content.querySelector('#pf-valid').value,
      buyer: {
        type: content.querySelector('#pf-type').value,
        name: content.querySelector('#pf-bname').value,
        contactName: content.querySelector('#pf-contact').value,
        phone: content.querySelector('#pf-phone').value,
        address: content.querySelector('#pf-address').value,
        nationalId: content.querySelector('#pf-national').value,
        economicId: content.querySelector('#pf-economic').value,
      },
      items: [...tbody.querySelectorAll('tr')].map((tr) => ({
        name: tr.querySelector('.pf-name').value,
        qty: num(tr.querySelector('.pf-qty').value, 0),
        unit: tr.querySelector('.pf-unit').value || 'عدد',
        unitPrice: num(tr.querySelector('.pf-price').value, 0),
      })),
      discount: num(content.querySelector('#pf-discount').value, 0),
      vatEnabled: content.querySelector('#pf-vat-on').checked,
      vatRate: num(content.querySelector('#pf-vat-rate').value, 0),
      paymentTerms: content.querySelector('#pf-terms-payment').value,
      terms: content.querySelector('#pf-terms').value,
      note: content.querySelector('#pf-note').value,
      footerNote: content.querySelector('#pf-footer').value,
      status: content.querySelector('#pf-status')?.value || 'draft',
    };
    try {
      if (isEdit) await updateProforma(pf.id, payload);
      else await createProforma(payload);
      modal.close();
      toast(isEdit ? 'تغییرات ذخیره شد' : 'پیش‌فاکتور ثبت شد', 'success');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message || 'خطا در ثبت', 'error'); }
  });
}

/* ---------- تنظیمات پیش‌فرض پیش‌فاکتورها ---------- */
function defaultsModal() {
  const s = getSettings();
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="text-sm text-muted mb-8">این پیش‌فرض‌ها فقط به‌عنوان متن اولیه در هر پیش‌فاکتور جدید درج می‌شوند و در هر سند قابل تغییرند.</div>
    ${fieldNum({ id: 'pd-days', label: 'اعتبار پیش‌فرض (روز)', value: String(s.proformaValidityDays ?? 7), min: '1' })}
    <div class="mt-8">${fieldTextarea({ id: 'pd-terms', label: 'شروط استاندارد پیش‌فاکتور', value: s.proformaTerms || '', rows: 5, placeholder: 'مثلاً:\nقیمت‌ها فقط برای همین پیش‌فاکتور معتبر است.\nتحویل فقط پس از واریز پیش‌پرداخت.' })}</div>
    <div class="mt-8">${fieldTextarea({ id: 'pd-footer', label: 'پانوشت استاندارد', value: s.proformaFooterNote || '', rows: 2, placeholder: 'مثلاً: از اعتماد شما سپاسگزاریم — صبحانه‌سرای آفتاب' })}</div>
    <div class="text-sm text-muted mt-8">شمارهٔ پیش‌فاکتور بعدی: <b dir="ltr">${String(s.nextProformaNo ?? 1)}</b> (فقط عدد و پشت سرهم)</div>`;

  const modal = openModal({
    title: 'تنظیمات پیش‌فاکتور',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ذخیره</button>
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', () => {
    const days = Math.max(1, Math.round(num(content.querySelector('#pd-days').value, 7)));
    saveSettings({
      proformaValidityDays: days,
      proformaTerms: content.querySelector('#pd-terms').value,
      proformaFooterNote: content.querySelector('#pd-footer').value,
    });
    modal.close();
    toast('تنظیمات پیش‌فاکتور ذخیره شد', 'success');
  });
}
