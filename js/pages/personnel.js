/* ============================================================
   صفحه مدیریت پرسنل
   ============================================================ */

import {
  listStaff, addStaff, updateStaff, deleteStaff, paySalary, staffPayments, deleteSalaryPayment,
  computeSalary,
} from '../services/personnelService.js';
import {
  icon, toast, confirmDialog, buildTable, emptyState, openModal,
  fieldText, fieldNum, fieldTextarea, fieldDate, fieldSelect,
} from '../ui/components.js';
import { fmtMoney, toFa, toEn, escapeHtml, num, todayJalali, monthKey, lastMonths } from '../core/utils.js';

export const path = 'personnel';
export const title = 'مدیریت پرسنل';
export const iconKey = 'users';

let ctx = null;

export async function render(root) {
  ctx = { staff: await listStaff() };
  const totalSalary = ctx.staff.reduce((s, x) => s + num(x.salary, 0), 0);

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>پرسنل</h2>
        <div class="spacer"></div>
        <button class="btn btn-gold" id="btn-new" type="button">${icon('plus')} افزودن پرسنل</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">${icon('users')} تعداد پرسنل</div><div class="kpi-value">${toFa(ctx.staff.length)}</div></div>
        <div class="kpi gold"><div class="kpi-label">${icon('wallet')} جمع حقوق ماهانه</div><div class="kpi-value">${fmtMoney(totalSalary)}<span class="unit">تومان</span></div></div>
      </div>

      <div class="card" id="list"></div>
    </div>`;

  root.querySelector('#btn-new').addEventListener('click', () => modal());
  renderList();
}

function renderList() {
  const el = document.getElementById('list');
  if (!ctx.staff.length) {
    el.innerHTML = emptyState({
      title: 'پرسنلی ثبت نشده',
      text: 'اطلاعات پرسنل و حقوق ماهانه را ثبت کنید',
      actionHtml: '<button class="btn btn-primary" id="empty-new" type="button">افزودن پرسنل</button>',
      iconName: 'users',
    });
    el.querySelector('#empty-new')?.addEventListener('click', () => modal());
    return;
  }

  const table = buildTable({
    columns: [
      { key: 'name', label: 'نام' },
      { key: 'role', label: 'سمت' },
      { key: 'phone', label: 'تلفن', cls: 'num' },
      { key: 'salaryText', label: 'حقوق ماهانه', cls: 'num' },
      { key: 'status', label: 'وضعیت', render: (r) => (r.active === false ? '<span class="badge red">غیرفعال</span>' : '<span class="badge green">فعال</span>') },
    ],
    rows: ctx.staff.map((s) => ({ ...s, salaryText: fmtMoney(s.salary) })),
    searchKeys: ['name', 'role', 'phone'],
    excel: { filename: 'staff', sheetName: 'پرسنل' },
    rowActions: (r) => `
      <div class="row-actions">
        <button class="btn btn-ghost btn-sm text-success" data-pay="${r.id}" type="button">پرداخت حقوق</button>
        <button class="btn btn-ghost btn-sm" data-hist="${r.id}" type="button">${icon('eye')}</button>
        <button class="btn btn-ghost btn-sm" data-edit="${r.id}" type="button">${icon('edit')}</button>
        <button class="btn btn-ghost btn-sm text-danger" data-del="${r.id}" type="button">${icon('trash')}</button>
      </div>`,
    onRender: (wrap) => {
      wrap.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => payModal(ctx.staff.find((s) => s.id === b.dataset.pay))));
      wrap.querySelectorAll('[data-hist]').forEach((b) => b.addEventListener('click', async () => {
    const st = ctx.staff.find((s) => s.id === b.dataset.hist);
    const pays = await staffPayments(st.id);
    const content = document.createElement('div');
    const cell = (v) => (num(v, 0) ? fmtMoney(v) : '<span class="text-muted">—</span>');
    content.innerHTML = pays.length ? `
      <div class="table-wrap">
      <table class="data" style="min-width:0">
        <thead><tr>
          <th>تاریخ</th><th>ماه</th>
          <th class="num">حقوق پایه</th><th class="num">پاداش</th><th class="num">کارانه</th><th class="num">عیدی</th>
          <th class="num">کسورات</th><th class="num">خالص پرداختی</th><th></th>
        </tr></thead>
        <tbody>${pays.map((p) => {
          const sp = p.salaryParts || {};
          const ded = num(p.deductions, 0) || (num(sp.insurance, 0) + num(sp.advance, 0) + num(sp.otherDeduction, 0));
          return `
          <tr>
            <td>${escapeHtml(p.date)}</td>
            <td>${escapeHtml(p.month || '—')}</td>
            <td class="num">${cell(sp.base != null ? sp.base : p.amount)}</td>
            <td class="num">${cell(sp.bonus)}</td>
            <td class="num">${cell(sp.commission)}</td>
            <td class="num">${cell(sp.eidi)}</td>
            <td class="num text-danger">${ded ? `−${fmtMoney(ded)}` : '<span class="text-muted">—</span>'}</td>
            <td class="num"><b>${fmtMoney(p.amount)}</b></td>
            <td class="actions"><button class="btn btn-ghost btn-sm text-danger" data-del-pay="${p.id}" type="button">${icon('trash')}</button></td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>` : '<div class="text-muted">پرداختی ثبت نشده</div>';
    const modal = openModal({ title: `پرداخت‌های ${st.name}`, content, size: 'wide' });
    content.querySelectorAll('[data-del-pay]').forEach((btn) => btn.addEventListener('click', async () => {
      const ok = await confirmDialog('سند پرداخت حذف و مبلغ از صندوق برداشته شود؟', { danger: true, confirmText: 'حذف' });
      if (!ok) return;
      try { await deleteSalaryPayment(btn.dataset.delPay); modal.close(); toast('پرداخت حذف شد'); await render(document.getElementById('page')); }
      catch (e) { toast(e.message, 'error'); }
    }));
      }));
      wrap.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => modal(ctx.staff.find((s) => s.id === b.dataset.edit))));
      wrap.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await confirmDialog('این پرسنل حذف شود؟', { danger: true, confirmText: 'حذف' });
        if (!ok) return;
        try { await deleteStaff(b.dataset.del); toast('حذف شد'); await render(document.getElementById('page')); }
        catch (e) { toast(e.message, 'error'); }
      }));
    },
  });

  el.innerHTML = '';
  el.appendChild(table);
}

function modal(st = null) {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldText({ id: 'st-name', label: 'نام و نام خانوادگی', value: st?.name || '' })}
      ${fieldText({ id: 'st-role', label: 'سمت', value: st?.role || '', placeholder: 'مثلاً آشپز' })}
      ${fieldText({ id: 'st-phone', label: 'تلفن', value: st?.phone || '' })}
      ${fieldNum({ id: 'st-salary', label: 'حقوق ماهانه (تومان)', value: st ? String(st.salary) : '', placeholder: '0' })}
    </div>
    <div class="mt-8">${fieldTextarea({ id: 'st-notes', label: 'یادداشت', value: st?.notes || '' })}</div>
    ${st ? `<label class="checkbox-row mt-16"><input type="checkbox" id="st-active" ${st.active !== false ? 'checked' : ''} /> فعال</label>` : ''}`;

  const modalApi = openModal({
    title: st ? 'ویرایش پرسنل' : 'پرسنل جدید',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">ذخیره</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modalApi.foot.querySelector('[data-cancel]').addEventListener('click', modalApi.close);
  modalApi.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const payload = {
        name: content.querySelector('#st-name').value,
        role: content.querySelector('#st-role').value,
        phone: content.querySelector('#st-phone').value,
        salary: content.querySelector('#st-salary').value,
        notes: content.querySelector('#st-notes').value,
      };
      if (st) { payload.active = content.querySelector('#st-active').checked; await updateStaff(st.id, payload); }
      else await addStaff(payload);
      modalApi.close();
      toast('ذخیره شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

function payModal(st) {
  const mk = monthKey(todayJalali());
  const monthOptions = lastMonths(6).reverse().map((m) => ({ value: m.key, label: `${m.label} ${toFa(m.key.slice(0, 4))}` }));
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="alert info mb-16">${icon('info')}<div>
      فیش حقوق <b>${escapeHtml(st.name)}</b> — مبلغ نهایی به‌صورت خودکار محاسبه می‌شود:
      <b>حقوق پایه + پاداش + کارانه + عیدی − کسورات (بیمه، مساعده، سایر)</b>.
      همین مبلغ خالص از صندوق کسر و در هزینه‌ها ثبت می‌شود. هر ماه فقط یک‌بار قابل پرداخت است.
    </div></div>
    <div class="form-grid">
      ${fieldSelect({ id: 'sp-month', label: 'ماه حقوق', options: monthOptions, value: mk, placeholder: null })}
      ${fieldDate({ id: 'sp-date', label: 'تاریخ پرداخت', value: todayJalali() })}
      ${fieldNum({ id: 'sp-base', label: 'حقوق پایه (تومان)', value: String(st.salary || 0) })}
      ${fieldNum({ id: 'sp-bonus', label: 'پاداش (تومان)', placeholder: '0' })}
      ${fieldNum({ id: 'sp-commission', label: 'کارانه (تومان)', placeholder: '0' })}
      ${fieldNum({ id: 'sp-eidi', label: 'عیدی (تومان)', placeholder: '0' })}
      ${fieldNum({ id: 'sp-insurance', label: 'بیمه — کسورات (تومان)', placeholder: '0' })}
      ${fieldNum({ id: 'sp-advance', label: 'مساعده — کسورات (تومان)', placeholder: '0' })}
      ${fieldNum({ id: 'sp-other', label: 'سایر کسورات (تومان)', placeholder: '0' })}
    </div>
    <div class="mt-8">${fieldText({ id: 'sp-note', label: 'یادداشت', placeholder: 'اختیاری — مثلاً شماره فیش یا توضیح پاداش' })}</div>
    <div class="card mt-16" id="sp-summary" style="padding:12px 14px">
      <div class="summary-rows" style="margin:0">
        <div class="s-row"><span class="label">جمع حقوق و مزایا</span><span class="mono-num" id="sp-gross">—</span></div>
        <div class="s-row"><span class="label">جمع کسورات</span><span class="mono-num text-danger" id="sp-ded">—</span></div>
        <div class="s-row total"><span class="label">مبلغ خالص قابل پرداخت</span><span class="mono-num" id="sp-net">—</span></div>
      </div>
    </div>`;

  const val = (id) => content.querySelector(`#${id}`).value;
  const readParts = () => ({
    base: num(val('sp-base'), 0),
    bonus: num(val('sp-bonus'), 0),
    commission: num(val('sp-commission'), 0),
    eidi: num(val('sp-eidi'), 0),
    insurance: num(val('sp-insurance'), 0),
    advance: num(val('sp-advance'), 0),
    otherDeduction: num(val('sp-other'), 0),
  });

  let current = computeSalary(readParts());
  const paint = () => {
    try { current = computeSalary(readParts()); } catch { current = { gross: 0, deductions: 0, net: 0 }; }
    content.querySelector('#sp-gross').textContent = `${fmtMoney(current.gross)} تومان`;
    content.querySelector('#sp-ded').textContent = current.deductions ? `−${fmtMoney(current.deductions)} تومان` : '۰ تومان';
    const netEl = content.querySelector('#sp-net');
    netEl.textContent = `${fmtMoney(current.net)} تومان`;
    netEl.style.color = current.net > 0 ? 'var(--success, #16a34a)' : 'var(--danger)';
  };
  ['sp-base', 'sp-bonus', 'sp-commission', 'sp-eidi', 'sp-insurance', 'sp-advance', 'sp-other']
    .forEach((id) => content.querySelector(`#${id}`).addEventListener('input', paint));
  paint();

  const modalApi = openModal({
    title: 'ثبت پرداخت حقوق',
    content, size: 'wide',
    footer: `<button class="btn btn-gold" data-save type="button">ثبت پرداخت خالص</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modalApi.foot.querySelector('[data-cancel]').addEventListener('click', modalApi.close);
  modalApi.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const p = readParts();
      if (current.net <= 0) { toast('مبلغ خالص پرداختی باید بزرگ‌تر از صفر باشد', 'warn'); return; }
      await paySalary({
        staffId: st.id,
        month: val('sp-month') || mk,
        date: toEn(val('sp-date')).trim() || todayJalali(),
        base: p.base,
        bonus: p.bonus,
        commission: p.commission,
        eidi: p.eidi,
        insurance: p.insurance,
        advance: p.advance,
        otherDeduction: p.otherDeduction,
        note: val('sp-note'),
      });
      modalApi.close();
      toast(`حقوق پرداخت شد — خالص ${fmtMoney(current.net)} تومان از صندوق کسر گردید`);
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}
