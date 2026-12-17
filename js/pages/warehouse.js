/* ============================================================
   صفحه مدیریت انبار — گردش، ورود/خروج، ضایعات، شمارش، انقضا
   ============================================================ */

import {
  listIngredients, listMovements, manualIn, manualOut,
  recordWaste, recordFoodWaste, deleteFoodWaste, applyCount, expiryList, lowStockList, shortageList, updateIngredient,
  toBaseQty, unitsFor, editMovementFull, deleteMovement,
} from '../services/inventoryService.js';
import { listPartners } from '../services/partnerService.js';
import { recordPersonalWithdrawal } from '../services/withdrawalService.js';
import { listFoods } from '../services/menuService.js';
import { foodCost } from '../services/recipeService.js';
import {
  icon, toast, confirmDialog, buildTable, emptyState, openModal,
  fieldText, fieldNum, fieldTextarea, fieldSelect, fieldDate,
} from '../ui/components.js';
import { fmtMoney, fmtQty, toFa, toEn, escapeHtml, num, todayJalali, fmtDate, fmtDateLong, formatNumInput } from '../core/utils.js';
import { exportTableExcel, exportReportPdf, buildReportDocument, printSheet } from '../core/exporters.js';
import { getSettings } from '../core/settings.js';

export const path = 'warehouse';
export const title = 'مدیریت انبار';
export const iconKey = 'warehouse';

let ctx = null;
let tab = 'movements';
/* وضعیت تب «کسورات و لیست خرید» */
const shortState = { includeAll: false, search: '' };

export async function render(root) {
  ctx = {
    ings: await listIngredients(),
    movs: await listMovements(),
    expiring: await expiryList(7),
    low: await lowStockList(),
    short: await shortageList(),
    foods: await listFoods({ includeInactive: false }),
  };

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>گردش انبار</h2>
        <div class="spacer"></div>
        <button class="btn btn-primary" id="btn-in" type="button">${icon('arrowIn')} ورود کالا</button>
        <button class="btn btn-outline" id="btn-out" type="button">${icon('arrowOut')} خروج کالا</button>
        <button class="btn btn-outline" id="btn-partner-wd" type="button" title="خروج کالا از انبار برای مصرف شخصی شریک — به بهای میانگین از حساب شریک کسر می‌شود">${icon('users')} مصرف شخصی شریک</button>
        <button class="btn btn-danger" id="btn-waste" type="button">${icon('trash')} ثبت ضایعات</button>
        <button class="btn btn-gold" id="btn-count" type="button">${icon('check')} شمارش موجودی</button>
      </div>

      <div class="tabs">
        <button class="tab ${tab === 'movements' ? 'active' : ''}" data-tab="movements" type="button">${icon('refresh')} گردش مواد</button>
        <button class="tab ${tab === 'expiry' ? 'active' : ''}" data-tab="expiry" type="button">${icon('calendar')} انقضا و کمبود ${ctx.expiring.length + ctx.low.length ? `<span class="badge red">${toFa(ctx.expiring.length + ctx.low.length)}</span>` : ''}</button>
        <button class="tab ${tab === 'shortage' ? 'active' : ''}" data-tab="shortage" type="button">${icon('cart')} کسورات و لیست خرید ${ctx.short.length ? `<span class="badge red">${toFa(ctx.short.length)}</span>` : ''}</button>
      </div>

      <div class="card" id="tab-body"></div>
    </div>`;

  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab;
    root.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    renderTab();
  }));

  root.querySelector('#btn-in').addEventListener('click', () => ioModal('in'));
  root.querySelector('#btn-out').addEventListener('click', () => ioModal('out'));
  root.querySelector('#btn-partner-wd').addEventListener('click', () => partnerWithdrawModal());
  root.querySelector('#btn-waste').addEventListener('click', () => wasteModal());
  root.querySelector('#btn-count').addEventListener('click', () => countModal());

  renderTab();
}

function renderTab() {
  const el = document.getElementById('tab-body');
  if (tab === 'expiry') renderExpiry(el);
  else if (tab === 'shortage') renderShortage(el);
  else renderMovements(el);
}

function renderMovements(el) {
  if (!ctx.movs.length) {
    el.innerHTML = emptyState({
      title: 'هنوز گردشی ثبت نشده',
      text: 'ورود از خرید، فروش، ورود/خروج دستی و شمارش اینجا ثبت می‌شوند',
      iconName: 'warehouse',
    });
    return;
  }
  const typeBadge = (t) => {
    const map = { in: ['green', 'ورود'], out: ['blue', 'خروج'], waste: ['red', 'ضایعات'], adjust: ['gold', 'اصلاح'] };
    const [cls, label] = map[t] || ['', t];
    return `<span class="badge ${cls}">${label}</span>`;
  };
  const table = buildTable({
    columns: [
      { key: 'date', label: 'تاریخ', cls: 'num', width: '95px' },
      { key: 'ingredientName', label: 'ماده' },
      { key: 'type', label: 'نوع', render: (r) => typeBadge(r.type) },
      { key: 'qtyText', label: 'مقدار', cls: 'num' },
      { key: 'valueText', label: 'ارزش', cls: 'num' },
      { key: 'note', label: 'شرح' },
      { key: 'stockAfterText', label: 'موجودی بعد', cls: 'num' },
    ],
    rowActions: (r) => {
      if (r.kind === 'food' && r.type === 'waste') {
        return `<button class="btn btn-outline btn-sm" data-del-fw="${r.id}" type="button">${icon('trash')} حذف</button>`;
      }
      const manageable = ['manual', 'waste', 'count'].includes(r.refType) && r.refType !== 'partnerWithdraw';
      return manageable
        ? `<button class="btn btn-outline btn-sm" data-edit="${r.id}" type="button">${icon('edit')} ویرایش</button> <button class="btn btn-ghost btn-sm" data-del-mv="${r.id}" type="button" title="حذف سند و بازگردانی موجودی">${icon('trash')}</button>`
        : '<span class="text-muted text-sm">—</span>';
    },
    rows: ctx.movs.map((m) => ({
      ...m,
      note: [
        m.note || '',
        num(m.clampedQty, 0) > 0 ? `(${fmtQty(m.clampedQty)} بیش از موجودی — روی صفر ماند)` : '',
      ].filter(Boolean).join(' '),
      qtyText: m.kind === 'food'
        ? `${m.qty > 0 ? '+' : '-'}${fmtQty(Math.abs(num(m.qty, 0)))} پرس`
        : `${m.qty > 0 ? '+' : ''}${fmtQty(m.qty)}`,
      valueText: fmtMoney(Math.abs(num(m.value, 0))),
      stockAfterText: m.stockAfter == null
        ? '—'
        : `${fmtQty(m.stockAfter)}`,
    })),
    searchKeys: ['ingredientName', 'note'],
    excel: { filename: `movements-${todayJalali()}`, sheetName: 'گردش انبار' },
    caption: `${toFa(ctx.movs.length)} حرکت`,
    onRender: (wrap) => {
      wrap.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
        const mv = ctx.movs.find((m) => m.id === b.dataset.edit);
        if (mv) openMovementEdit(mv);
      }));
      wrap.querySelectorAll('[data-del-mv]').forEach((b) => b.addEventListener('click', async () => {
        const mv = ctx.movs.find((m) => m.id === b.dataset.delMv);
        if (!mv) return;
        const ok = await confirmDialog(
          `سند «${mv.ingredientName || 'ماده'} — ${mv.note || mv.type}» حذف شود؟ اثر این سند از موجودی برگردانده می‌شود (قابل بازگشت نیست).`,
          { title: 'حذف حرکت انبار', danger: true, confirmText: 'حذف سند' },
        );
        if (!ok) return;
        try {
          await deleteMovement(mv.id);
          toast('سند حذف و موجودی برگردانده شد');
          await render(document.getElementById('page'));
        } catch (e) { toast(e.message, 'error'); }
      }));
      wrap.querySelectorAll('[data-del-fw]').forEach((b) => b.addEventListener('click', async () => {
        const mv = ctx.movs.find((m) => m.id === b.dataset.delFw);
        if (!mv) return;
        const ok = await confirmDialog(
          `سند ضایعات «${mv.foodName || 'غذا'}» حذف شود؟ ارزش آن از سود و زیان خارج می‌شود.`,
          { title: 'حذف ضایعات غذا', danger: true, confirmText: 'حذف' },
        );
        if (!ok) return;
        try {
          await deleteFoodWaste(mv.id);
          toast('سند ضایعات حذف شد');
          await render(document.getElementById('page'));
        } catch (e) { toast(e.message, 'error'); }
      }));
    },
  });
  el.innerHTML = '';
  el.appendChild(table);
}

/* ---------- ویرایش حرکت ---------- */

function openMovementEdit(mv) {
  const isCount = mv.type === 'adjust';
  const absOld = Math.abs(Number(mv.qty));
  const shown = isCount ? Number(mv.stockAfter) : absOld;
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({ id: 'em-ing', label: 'ماده اولیه (گزینهٔ اشتباه را عوض کنید)', options: ctx.ings.map((i) => ({ value: i.id, label: `${i.name} (${fmtQty(i.stock)} ${i.baseUnit})` })), value: mv.ingredientId, placeholder: null })}
      ${fieldSelect({ id: 'em-unit', label: 'واحد', options: [], placeholder: null })}
      ${fieldNum({ id: 'em-qty', label: isCount ? 'مقدار شمارش‌شده جدید' : 'مقدار جدید', value: String(shown) })}
      ${fieldDate({ id: 'em-date', label: 'تاریخ', value: mv.date })}
    </div>
    <div class="mt-8">${fieldText({ id: 'em-note', label: 'شرح', value: mv.note || '' })}</div>
    <div class="alert info mt-8">${icon('info')}<div id="em-hint"></div></div>
    <div class="alert warn mt-8">${icon('alert')}<div>فقط حرکت‌های دستی، ضایعات و شمارش قابل ویرایش‌اند؛ خرید و فروش از بخش خودشان اصلاح می‌شوند. با تغییر ماده، اثر فعلی از مادهٔ قبلی برگردانده و روی مادهٔ جدید اعمال می‌شود (در یک تراکنش).</div></div>`;

  const ingSel = content.querySelector('#em-ing');
  const unitSel = content.querySelector('#em-unit');
  const emQty = content.querySelector('#em-qty');
  const emHint = content.querySelector('#em-hint');
  const syncUnits = () => {
    const cur = ctx.ings.find((i) => i.id === ingSel.value);
    if (!cur) return;
    const umac = mv.unit || cur.baseUnit;
    const same = ingSel.value === mv.ingredientId;
    unitSel.innerHTML = unitsFor(cur).map((u) => `<option value="${escapeHtml(u.name)}">${escapeHtml(u.name)}</option>`).join('');
    // در باز کردن اولیه، واحد اصلی سند انتخاب شود (نه اولین گزینه)
    if (same && [...unitSel.options].some((o) => o.value === umac)) unitSel.value = umac;
    emHint.innerHTML = same
      ? `موجودی فعلی «${escapeHtml(cur.name)}»: <b>${fmtQty(cur.stock)} ${escapeHtml(cur.baseUnit)}</b> — تفاوت مقدار جدید با مقدار قبلی روی آن اعمال می‌شود.`
      : `انتقال سند به «<b>${escapeHtml(cur.name)}</b>»: اثر از مادهٔ قبلی برگردانده و با مقدار/واحد واردشده روی این ماده اعمال می‌شود.`;
  };
  ingSel.addEventListener('change', syncUnits);
  if (isCount) { ingSel.disabled = true; }
  setTimeout(syncUnits, 30);

  const modal = openModal({
    title: 'ویرایش حرکت انبار',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">ذخیره تغییرات</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      await editMovementFull(mv.id, {
        ingredientId: ingSel.value,
        unit: unitSel.value,
        qty: emQty.value,
        date: toEn(content.querySelector('#em-date').value).trim(),
        note: content.querySelector('#em-note').value,
      });
      modal.close();
      toast('حرکت ویرایش شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

function renderExpiry(el) {
  el.innerHTML = `
    <div class="grid-2">
      <div>
        <div class="card-title">${icon('alert')} کمبود موجودی (${toFa(ctx.low.length)})</div>
        ${ctx.low.length ? `
          <div class="table-wrap">
          <table class="data" style="min-width:0">
            <thead><tr><th>ماده</th><th class="num">موجودی</th><th class="num">حداقل</th></tr></thead>
            <tbody>${ctx.low.map((i) => `
              <tr><td>${escapeHtml(i.name)}</td>
              <td class="num text-danger">${fmtQty(i.stock)} ${escapeHtml(i.baseUnit)}</td>
              <td class="num">${fmtQty(i.minStock)}</td></tr>`).join('')}
            </tbody>
          </table></div>` : '<div class="alert success">' + icon('check') + '<div>همه مواد بالای حداقل موجودی هستند</div></div>'}
      </div>
      <div>
        <div class="card-title">${icon('calendar')} انقضای نزدیک (${toFa(ctx.expiring.length)})</div>
        ${ctx.expiring.length ? `
          <div class="table-wrap">
          <table class="data" style="min-width:0">
            <thead><tr><th>ماده</th><th class="num">انقضا</th><th>وضعیت</th></tr></thead>
            <tbody>${ctx.expiring.map((i) => `
              <tr><td>${escapeHtml(i.name)}</td>
              <td class="num">${fmtDate(i.expiryDate)}</td>
              <td>${i.expired ? '<span class="badge red">منقضی</span>' : '<span class="badge warn">نزدیک</span>'}</td></tr>`).join('')}
            </tbody>
          </table></div>` : '<div class="alert success">' + icon('check') + '<div>ماده منقضی یا رو به انقضا نیست</div></div>'}
      </div>
    </div>
    <div class="mt-16">
      <button class="btn btn-outline" id="btn-flow-report" type="button">${icon('excel')} گزارش گردش مواد (اکسل)</button>
    </div>
    <div id="flow-area" class="mt-16"></div>`;

  el.querySelector('#btn-flow-report').addEventListener('click', async () => {
    const movs = await listMovements();
    await exportTableExcel(`material-flow-${todayJalali()}`, 'گردش مواد', [
      { key: 'date', label: 'تاریخ' },
      { key: 'ingredientName', label: 'ماده' },
      { key: 'type', label: 'نوع' },
      { key: 'qty', label: 'مقدار' },
      { key: 'value', label: 'ارزش' },
      { key: 'note', label: 'شرح' },
      { key: 'stockAfter', label: 'موجودی بعد' },
    ], movs);
    toast('گزارش گردش مواد ساخته شد');
  });
}

/* ---------- ورود/خروج دستی ---------- */

function ioModal(kind) {
  if (!ctx.ings.length) { toast('ابتدا ماده اولیه تعریف کنید', 'warn'); return; }
  const isIn = kind === 'in';
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({ id: 'io-ing', label: 'ماده اولیه', options: ctx.ings.map((i) => ({ value: i.id, label: `${i.name} (${fmtQty(i.stock)} ${i.baseUnit})` })), placeholder: null })}
      ${fieldSelect({ id: 'io-unit', label: 'واحد', options: [], placeholder: null })}
      ${fieldNum({ id: 'io-qty', label: 'مقدار', placeholder: '0' })}
      ${isIn ? fieldNum({ id: 'io-cost', label: 'بهای کل خرید (تومان، اختیاری)', placeholder: 'برای به‌روزرسانی میانگین' }) : ''}
      ${fieldDate({ id: 'io-date', label: 'تاریخ', value: todayJalali() })}
    </div>
    <div class="mt-8">${fieldText({ id: 'io-note', label: 'شرح', placeholder: isIn ? 'مثلاً خرید از بازار' : 'مثلاً مصرف آشپزخانه' })}</div>
    <div class="alert info mt-8">${icon('info')}<div id="io-hint">موجودی فعلی نمایش داده می‌شود</div></div>`;

  const ingSel = content.querySelector('#io-ing');
  const unitSel = content.querySelector('#io-unit');
  const syncUnits = () => {
    const ing = ctx.ings.find((i) => i.id === ingSel.value);
    if (!ing) return;
    unitSel.innerHTML = unitsFor(ing).map((u) => `<option value="${escapeHtml(u.name)}">${escapeHtml(u.name)}</option>`).join('');
    content.querySelector('#io-hint').innerHTML = `موجودی فعلی: <b>${fmtQty(ing.stock)} ${escapeHtml(ing.baseUnit)}</b> — بهای میانگین: <b>${fmtMoney(ing.wac)}</b> تومان`;
  };
  ingSel.addEventListener('change', syncUnits);
  setTimeout(syncUnits, 30);

  const modal = openModal({
    title: isIn ? 'ورود کالا به انبار' : 'خروج کالا از انبار',
    content,
    footer: `<button class="btn ${isIn ? 'btn-primary' : 'btn-outline'}" data-save type="button">${isIn ? 'ثبت ورود' : 'ثبت خروج'}</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const payload = {
        ingredientId: ingSel.value,
        qty: content.querySelector('#io-qty').value,
        unit: unitSel.value,
        date: toEn(content.querySelector('#io-date').value).trim() || todayJalali(),
        note: content.querySelector('#io-note').value,
      };
      let r;
      if (isIn) {
        payload.unitCost = content.querySelector('#io-cost').value || null;
        r = await manualIn(payload);
      } else {
        r = await manualOut(payload);
      }
      modal.close();
      toast(isIn ? 'ورود ثبت شد' : 'خروج ثبت شد');
      if (r?.warn) toast(r.warn, 'warn', 5000);
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

/** مودال «مصرف شخصی شریک» — خروج کالا از انبار به بهای میانگین و کسر خودکار از حساب شریک (بدون صندوق) */
async function partnerWithdrawModal() {
  if (!ctx.ings.length) { toast('ابتدا ماده اولیه تعریف کنید', 'warn'); return; }
  const partners = (await listPartners()).filter((p) => p.active !== false);
  if (!partners.length) { toast('ابتدا شریک تعریف کنید', 'warn'); return; }

  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({ id: 'pw-partner', label: 'شریک برداشت‌کننده', options: partners.map((p) => ({ value: p.id, label: p.name })), placeholder: null })}
      ${fieldSelect({ id: 'pw-ing', label: 'ماده اولیه', options: ctx.ings.map((i) => ({ value: i.id, label: `${i.name} (${fmtQty(i.stock)} ${i.baseUnit})` })), placeholder: null })}
      ${fieldSelect({ id: 'pw-unit', label: 'واحد', options: [], placeholder: null })}
      ${fieldNum({ id: 'pw-qty', label: 'مقدار برداشت', placeholder: '0' })}
      ${fieldDate({ id: 'pw-date', label: 'تاریخ', value: todayJalali() })}
    </div>
    <div class="mt-8">${fieldText({ id: 'pw-note', label: 'توضیحات (اختیاری)', placeholder: 'مثلاً برای مهمانی منزل' })}</div>
    <div class="alert info mt-8">${icon('info')}<div id="pw-hint">موجودی و بهای میانگین انتخاب کنید</div></div>`;

  const ingSel = content.querySelector('#pw-ing');
  const partnerSel = content.querySelector('#pw-partner');
  const unitSel = content.querySelector('#pw-unit');
  const qtyInput = content.querySelector('#pw-qty');
  const hint = content.querySelector('#pw-hint');

  const estimate = () => {
    const ing = ctx.ings.find((i) => i.id === ingSel.value);
    if (!ing) { hint.textContent = 'ماده را انتخاب کنید'; return; }
    const unit = unitSel.value || ing.baseUnit;
    const qty = num(toEn(qtyInput.value).replace(/[^\d.]/g, ''), 0);
    const base = toBaseQty(ing, qty || 0, unit);
    const wac = num(ing.wac, 0);
    const wacTxt = wac > 0 ? `بهای میانگین: <b>${fmtMoney(wac)}</b> تومان هر ${escapeHtml(ing.baseUnit)}` : '<b class="text-danger">این ماده بهای ثبت‌شده ندارد — ابتدا بهای خرید آن ثبت شود</b>';
    const sum = wac > 0 && base > 0 ? ` — کسر از حساب شریک: <b>${fmtMoney(Math.round(base * wac))}</b> تومان` : '';
    hint.innerHTML = `موجودی فعلی: <b>${fmtQty(ing.stock)} ${escapeHtml(ing.baseUnit)}</b><br>${wacTxt}${sum}<br><span class="text-sm text-muted">به حساب هیچ صندوقی پولی جابه‌جا نمی‌شود؛ فقط از ماندهٔ حساب شریک و موجودی انبار کسر می‌شود.</span>`;
  };

  const syncUnits = () => {
    const ing = ctx.ings.find((i) => i.id === ingSel.value);
    if (!ing) return;
    unitSel.innerHTML = unitsFor(ing).map((u) => `<option value="${escapeHtml(u.name)}">${escapeHtml(u.name)}</option>`).join('');
    estimate();
  };
  ingSel.addEventListener('change', syncUnits);
  unitSel.addEventListener('change', estimate);
  qtyInput.addEventListener('input', estimate);
  setTimeout(syncUnits, 30);

  const modal = openModal({
    title: 'مصرف شخصی شریک از انبار',
    content,
    footer: `<button class="btn btn-outline" data-save type="button">${icon('users')} ثبت برداشت</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const r = await recordPersonalWithdrawal({
        ingredientId: ingSel.value,
        partnerId: partnerSel.value,
        qty: qtyInput.value,
        unit: unitSel.value,
        date: toEn(content.querySelector('#pw-date').value).trim() || todayJalali(),
        note: content.querySelector('#pw-note').value,
      });
      modal.close();
      toast(`ثبت شد: ${fmtMoney(r.amount)} تومان از حساب «${r.entry.partnerName}» کسر و از انبار کم شد`, 'success', 4500);
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

/* ---------- ضایعات ---------- */

function wasteModal() {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldSelect({ id: 'w-kind', label: 'نوع ضایعات', options: [
        { value: 'ing', label: 'مواد اولیه (خام)' },
        { value: 'food', label: 'غذای پخته‌شده / غیرقابل فروش' },
      ], value: ctx.ings.length ? 'ing' : 'food', placeholder: null })}
      ${fieldDate({ id: 'w-date', label: 'تاریخ', value: todayJalali() })}
    </div>
    <div id="w-body" class="mt-8"></div>`;

  const modal = openModal({
    title: 'ثبت ضایعات',
    content,
    footer: `<button class="btn btn-danger" data-save type="button">ثبت ضایعات</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);

  const kindSel = content.querySelector('#w-kind');
  const body = content.querySelector('#w-body');

  const renderIng = () => {
    if (!ctx.ings.length) {
      body.innerHTML = `<div class="alert warn">${icon('alert')}<div>هیچ ماده اولیه‌ای تعریف نشده است؛ از تب «غذای پخته‌شده» استفاده کنید یا ابتدا ماده اولیه اضافه کنید.</div></div>`;
      return;
    }
    body.innerHTML = `
      <div class="form-grid">
        ${fieldSelect({ id: 'w-ing', label: 'ماده اولیه', options: ctx.ings.map((i) => ({ value: i.id, label: `${i.name} (${fmtQty(i.stock)} ${i.baseUnit})` })), placeholder: null })}
        ${fieldSelect({ id: 'w-unit', label: 'واحد', options: [], placeholder: null })}
        ${fieldNum({ id: 'w-qty', label: 'مقدار ضایعات', placeholder: '0' })}
      </div>
      <div class="mt-8">${fieldText({ id: 'w-reason', label: 'دلیل', placeholder: 'مثلاً فاسد شدن یا سوختن' })}</div>
      <div class="alert warn mt-8">${icon('alert')}<div>ارزش ضایعات با بهای میانگین موزون محاسبه و در گزارش سود و زیان لحاظ می‌شود.</div></div>`;

    const ingSel = body.querySelector('#w-ing');
    const unitSel = body.querySelector('#w-unit');
    const sync = () => {
      const ing = ctx.ings.find((i) => i.id === ingSel.value);
      if (ing) unitSel.innerHTML = unitsFor(ing).map((u) => `<option value="${escapeHtml(u.name)}">${escapeHtml(u.name)}</option>`).join('');
    };
    ingSel.addEventListener('change', sync);
    sync();
  };

  const renderFood = () => {
    if (!ctx.foods.length) {
      body.innerHTML = `<div class="alert warn">${icon('alert')}<div>هیچ غذایی در منو تعریف نشده است.</div></div>`;
      return;
    }
    body.innerHTML = `
      <div class="form-grid">
        ${fieldSelect({ id: 'w-food', label: 'غذای پخته‌شده', options: ctx.foods.map((f) => ({ value: f.id, label: f.name })), placeholder: null })}
        ${fieldNum({ id: 'w-portions', label: 'تعداد پرس', value: '1', placeholder: '1' })}
        ${fieldNum({ id: 'w-price', label: 'بهای هر پرس (تومان)', placeholder: 'خودکار از رسپی' })}
      </div>
      <label class="check-row mt-8" style="display:flex;align-items:center;gap:8px;font-size:.9rem">
        <input type="checkbox" id="w-deduct" />
        <span>مواد اولیه همین تعداد پرس از انبار کسر شود (اگر قبلاً کسر نشده)</span>
      </label>
      <div class="mt-8">${fieldText({ id: 'w-reason', label: 'دلیل', placeholder: 'مثلاً سوختن، برگشت مشتری، ماندن تا فردا' })}</div>
      <div class="alert info mt-8" id="w-hint">${icon('info')}<div>در حال خواندن بهای رسپی…</div></div>`;

    const foodSel = body.querySelector('#w-food');
    const priceEl = body.querySelector('#w-price');
    const portionsEl = body.querySelector('#w-portions');
    const hint = body.querySelector('#w-hint');
    let info = { hasRecipe: false, cost: 0, warnings: [] };

    const paint = () => {
      const q = Math.max(0, num(portionsEl.value, 0));
      const manual = String(priceEl.value || '').trim() !== '';
      const per = manual ? num(priceEl.value, 0) : info.cost;
      const total = Math.round(per * q);
      const bits = [];
      if (!info.hasRecipe) bits.push('برای این غذا رسپی ثبت نشده؛ بهای هر پرس را دستی وارد کنید.');
      else bits.push(`بهای هر پرس از رسپی: ${fmtMoney(info.cost)} تومان`);
      bits.push(`ارزش کل ضایعات ${q ? fmtQty(q) : '۰'} پرس: <b>${fmtMoney(total)}</b> تومان`);
      if (info.warnings && info.warnings.length) bits.push(`<span class="text-muted text-sm">${escapeHtml(info.warnings[0])}</span>`);
      hint.innerHTML = `${icon('info')}<div>${bits.join(' • ')}</div>`;
    };

    const load = async () => {
      try {
        info = await foodCost(foodSel.value);
      } catch { info = { hasRecipe: false, cost: 0, warnings: [] }; }
      priceEl.placeholder = info.hasRecipe ? `خودکار: ${fmtMoney(info.cost)}` : 'بهای هر پرس';
      paint();
    };
    foodSel.addEventListener('change', load);
    priceEl.addEventListener('input', paint);
    portionsEl.addEventListener('input', paint);
    load();
  };

  const paintKind = () => {
    const kind = kindSel.value;
    if (kind === 'food') renderFood(); else renderIng();
    modal.foot.querySelector('[data-save]').textContent = kind === 'food' ? 'ثبت ضایعات غذا' : 'ثبت ضایعات';
  };
  kindSel.addEventListener('change', paintKind);
  paintKind();

  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    const date = toEn(content.querySelector('#w-date').value).trim() || todayJalali();
    try {
      if (kindSel.value === 'food') {
        const foodId = body.querySelector('#w-food').value;
        const qty = body.querySelector('#w-portions').value;
        const price = String(body.querySelector('#w-price').value || '').trim();
        const reason = body.querySelector('#w-reason').value;
        const deduct = body.querySelector('#w-deduct').checked;
        const r = await recordFoodWaste({
          foodId, qty, unitCost: price === '' ? null : price, reason, date, deductIngredients: deduct,
        });
        modal.close();
        toast(`ضایعات غذا ثبت شد — ارزش ${fmtMoney(r.total)} تومان`);
      } else {
        await recordWaste({
          ingredientId: body.querySelector('#w-ing').value,
          qty: body.querySelector('#w-qty').value,
          unit: body.querySelector('#w-unit').value,
          reason: body.querySelector('#w-reason').value,
          date,
        });
        modal.close();
        toast('ضایعات ثبت شد');
      }
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

/* ---------- شمارش موجودی ---------- */

function countModal() {
  if (!ctx.ings.length) { toast('ابتدا ماده اولیه تعریف کنید', 'warn'); return; }
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldDate({ id: 'c-date', label: 'تاریخ شمارش', value: todayJalali() })}
      ${fieldText({ id: 'c-note', label: 'یادداشت', placeholder: 'اختیاری' })}
    </div>
    <div class="table-wrap mt-16" style="max-height:44vh;overflow:auto">
      <table class="data">
        <thead><tr><th>ماده</th><th class="num">سیستمی</th><th class="num">واقعی</th></tr></thead>
        <tbody>
          ${ctx.ings.map((i) => `
            <tr>
              <td>${escapeHtml(i.name)} <span class="text-muted text-sm">${escapeHtml(i.baseUnit)}</span></td>
              <td class="num">${fmtQty(i.stock)}</td>
              <td class="num"><input class="input num" data-count="${i.id}" data-sys="${num(i.stock, 0)}" value="${formatNumInput(num(i.stock, 0))}" style="min-height:34px;width:110px;padding:4px 8px" inputmode="decimal" /></td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
    <div class="alert info mt-8">${icon('info')}<div>فقط اختلافات اعمال می‌شوند؛ سند شمارش و تغییرات در تاریخچه ثبت می‌‌شود.</div></div>`;

  const modal = openModal({
    title: 'شمارش واقعی موجودی',
    content, size: 'wide',
    footer: `<button class="btn btn-gold" data-save type="button">اعمال اختلافات</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    const items = [];
    content.querySelectorAll('[data-count]').forEach((inp) => {
      const sys = num(inp.dataset.sys, 0);
      const val = num(inp.value, sys);
      if (Math.abs(val - sys) > 1e-9) items.push({ ingredientId: inp.dataset.count, countQty: val });
    });
    if (!items.length) { modal.close(); toast('اختلافی وجود نداشت', 'info'); return; }
    try {
      const ok = await confirmDialog(`${toFa(items.length)} مورد اختلاف اعمال شود؟`, { title: 'اعمال شمارش', confirmText: 'اعمال' });
      if (!ok) return;
      await applyCount({
        date: toEn(content.querySelector('#c-date').value).trim() || todayJalali(),
        note: content.querySelector('#c-note').value,
        items,
      });
      modal.close();
      toast(`اختلاف ${toFa(items.length)} ماده اعمال شد`);
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}

/* ---------- کسورات مواد اولیه و لیست خرید ---------- */

/** نمایه اقلام تب کسورات (برای دسترسی به نام/واحد در هنگام خروجی گرفتن) */
let shortIndex = new Map();

async function renderShortage(el) {
  const all = await shortageList({ includeAll: shortState.includeAll });
  const shortCount = all.filter((r) => r.below).length;
  const noMin = (await listIngredients()).filter((i) => num(i.minStock, 0) <= 0).length;
  const q = shortState.search.trim().toLowerCase();
  const rows = q ? all.filter((r) => `${r.name} ${r.notes || ''}`.toLowerCase().includes(q)) : all;
  shortIndex = new Map(rows.map((r) => [r.id, r]));

  const tableHtml = rows.length ? `
    <div class="table-wrap">
      <table class="data" id="sh-table">
        <thead><tr>
          <th style="width:38px"><input type="checkbox" id="sh-head" title="انتخاب همه" /></th>
          <th>ماده اولیه</th>
          <th class="num">موجودی</th>
          <th class="num">حد بحرانی</th>
          <th class="num">کسور</th>
          <th class="num">قیمت واحد</th>
          <th class="num" style="width:110px">مقدار خرید</th>
          <th class="num">مبلغ تقریبی</th>
          <th></th>
        </tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr data-id="${escapeHtml(r.id)}">
              <td><input type="checkbox" class="pick" ${r.below ? 'checked' : ''} /></td>
              <td>
                <b>${escapeHtml(r.name)}</b>
                <span class="text-muted text-sm">${escapeHtml(r.baseUnit)}</span>
                ${r.below ? '' : '<span class="badge">بالای حد</span>'}
              </td>
              <td class="num">${fmtQty(r.stock)}</td>
              <td class="num">${r.minStock > 0 ? fmtQty(r.minStock) : '—'}</td>
              <td class="num ${r.deficit > 0 ? 'text-danger' : ''}">${r.deficit > 0 ? fmtQty(r.deficit) : '—'}</td>
              <td class="num">${fmtMoney(r.wac)}</td>
              <td class="num"><input class="input qty" type="number" min="0" step="any" inputmode="decimal" value="${r.suggested || ''}" placeholder="0" style="min-height:34px;width:100px;padding:4px 8px" /></td>
              <td class="num sum">${fmtMoney(r.suggested * r.wac)}</td>
              <td><button class="btn btn-ghost" data-setmin="${escapeHtml(r.id)}" type="button" style="padding:4px 8px;font-size:12px">${icon('edit')} حد بحرانی</button></td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>` : emptyState({
    title: shortState.includeAll ? 'ماده اولیه‌ای ثبت نشده' : 'کسور مواد اولیه‌ای نداریم',
    text: shortState.includeAll
      ? 'ابتدا از بخش مواد اولیه، اقلام انبار را تعریف کنید'
      : 'همه مواد اولیه بالای حد بحرانی هستند؛ برای دیدن همه اقلام، گزینه «نمایش همه مواد اولیه» را روشن کنید',
    iconName: 'warehouse',
  });

  el.innerHTML = `
    <div class="section-head">
      <div class="card-title">${icon('cart')} کسورات مواد اولیه — تهیه لیست خرید</div>
      <div class="spacer"></div>
      <button class="btn btn-outline" id="sh-pick-all" type="button">انتخاب همه</button>
      <button class="btn btn-outline" id="sh-pick-none" type="button">هیچ‌کدام</button>
    </div>
    <div class="alert info mb-16">${icon('info')}<div>
      اقلامی که موجودی‌شان به <b>حد بحرانی</b> رسیده یا از آن کمتر است اینجا فهرست می‌شوند و «مقدار خرید» پیشنهادی برای رسیدن به حد بحرانی محاسبه می‌شود؛ می‌توانید مقدار را دستی تغییر دهید.
      ${noMin ? ` برای ${toFa(noMin)} ماده هنوز حد بحرانی تعیین نشده — با دکمه «حد بحرانی» در هر ردیف مشخص کنید.` : ''}
    </div></div>
    <div class="table-toolbar">
      <div class="field" style="width:230px"><input class="input" id="sh-search" placeholder="جست‌وجوی ماده اولیه…" value="${escapeHtml(shortState.search)}" /></div>
      <label style="display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer">
        <input type="checkbox" id="sh-all" ${shortState.includeAll ? 'checked' : ''} /> نمایش همه مواد اولیه (خرید آزاد)
      </label>
      <div class="spacer"></div>
      <span class="badge ${shortCount ? 'red' : 'green'}">${toFa(shortCount)} قلم زیر حد بحرانی</span>
    </div>
    ${tableHtml}
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px dashed var(--border,#c9c4b6)">
      <div style="font-size:13px">
        <b>اقلام انتخاب‌شده:</b> <span id="sh-count">${toFa(0)}</span> قلم —
        <b>مبلغ تقریبی:</b> <span id="sh-total">${fmtMoney(0)}</span> تومان
      </div>
      <div class="spacer" style="flex:1"></div>
      <button class="btn btn-primary" id="sh-pdf" type="button">${icon('pdf')} لیست خرید (PDF)</button>
      <button class="btn btn-outline" id="sh-print" type="button">${icon('pdf')} چاپ</button>
      <button class="btn btn-outline" id="sh-excel" type="button">${icon('excel')} اکسل</button>
      <button class="btn btn-ghost" id="sh-copy" type="button">کپی متن</button>
    </div>`;

  const table = el.querySelector('#sh-table');
  const refresh = () => {
    const picked = collectShortRows().filter((r) => r.picked && r.qty > 0);
    el.querySelector('#sh-count').textContent = toFa(picked.length);
    el.querySelector('#sh-total').textContent = fmtMoney(picked.reduce((a, r) => a + r.qty * r.wac, 0));
  };

  if (table) {
    table.addEventListener('input', (ev) => {
      const tr = ev.target.closest('tr[data-id]');
      if (!tr) return;
      const qty = num(tr.querySelector('.qty').value, 0);
      const wac = num(shortIndex.get(tr.dataset.id)?.wac, 0);
      tr.querySelector('.sum').textContent = fmtMoney(qty * wac);
      refresh();
    });
    table.addEventListener('change', (ev) => {
      if (ev.target.id === 'sh-head') {
        table.querySelectorAll('.pick').forEach((c) => { c.checked = ev.target.checked; });
      }
      refresh();
      if (ev.target.dataset.setmin) openMinStockModal(ev.target.dataset.setmin);
    });
    table.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-setmin]');
      if (btn) openMinStockModal(btn.dataset.setmin);
    });
  }

  el.querySelector('#sh-pick-all').addEventListener('click', () => {
    el.querySelectorAll('.pick').forEach((c) => { c.checked = true; });
    refresh();
  });
  el.querySelector('#sh-pick-none').addEventListener('click', () => {
    el.querySelectorAll('.pick').forEach((c) => { c.checked = false; });
    refresh();
  });
  el.querySelector('#sh-search').addEventListener('input', (ev) => {
    shortState.search = ev.target.value;
    const term = shortState.search.trim().toLowerCase();
    el.querySelectorAll('#sh-table tbody tr[data-id]').forEach((tr) => {
      const r = shortIndex.get(tr.dataset.id);
      const hay = `${r?.name || ''} ${r?.notes || ''}`.toLowerCase();
      tr.style.display = !term || hay.includes(term) ? '' : 'none';
    });
  });
  el.querySelector('#sh-all').addEventListener('change', (ev) => {
    shortState.includeAll = ev.target.checked;
    renderTab();
  });

  const pickedRows = () => collectShortRows().filter((r) => r.picked && r.qty > 0);

  el.querySelector('#sh-pdf').addEventListener('click', async () => {
    const list = pickedRows();
    if (!list.length) { toast('حداقل یک قلم با مقدار خرید انتخاب کنید', 'warn'); return; }
    try {
      toast('در حال ساخت PDF…', 'info', 2500);
      await exportReportPdf(purchaseDocCfg(list), `purchase-list-${todayJalali()}.pdf`);
      toast('لیست خرید آماده شد');
    } catch (e) { toast(e.message, 'error'); }
  });

  el.querySelector('#sh-print').addEventListener('click', async () => {
    const list = pickedRows();
    if (!list.length) { toast('حداقل یک قلم با مقدار خرید انتخاب کنید', 'warn'); return; }
    let doc = null;
    try {
      doc = buildReportDocument(purchaseDocCfg(list));
      doc.style.position = 'fixed';
      doc.style.right = '-20000px';
      doc.style.top = '0';
      document.body.appendChild(doc);
      await printSheet(doc, { width: 794 });
      toast('نسخه چاپی لیست خرید آماده شد');
    } catch (e) { toast(e.message, 'error'); }
    finally { doc?.remove(); }
  });

  el.querySelector('#sh-excel').addEventListener('click', async () => {
    const list = pickedRows();
    if (!list.length) { toast('حداقل یک قلم با مقدار خرید انتخاب کنید', 'warn'); return; }
    try {
      await exportTableExcel(`purchase-list-${todayJalali()}`, 'لیست خرید',
        [
          { key: 'idx', label: 'ردیف' },
          { key: 'name', label: 'ماده اولیه' },
          { key: 'qty', label: 'مقدار' },
          { key: 'unit', label: 'واحد' },
          { key: 'wac', label: 'قیمت واحد (تومان)' },
          { key: 'sum', label: 'مبلغ تقریبی (تومان)' },
        ],
        list.map((r, i) => ({ idx: i + 1, name: r.name, qty: r.qty, unit: r.unit, wac: r.wac, sum: r.qty * r.wac })));
      toast('اکسل لیست خرید ساخته شد');
    } catch (e) { toast(e.message, 'error'); }
  });

  el.querySelector('#sh-copy').addEventListener('click', async () => {
    const list = pickedRows();
    if (!list.length) { toast('حداقل یک قلم با مقدار خرید انتخاب کنید', 'warn'); return; }
    const header = `لیست خرید مواد اولیه — ${fmtDateLong(todayJalali())}`;
    const lines = list.map((r, i) => `${toFa(i + 1)}. ${r.name} — ${fmtQty(r.qty)} ${r.unit}`);
    const text = [header, ...lines].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('لیست خرید کپی شد');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('لیست خرید کپی شد'); }
      catch { toast('کپی نشد؛ متن را دستی انتخاب کنید', 'warn'); }
      ta.remove();
    }
  });

  refresh();
}

/** ردیف‌های جدول کسورات به‌همراه مقدار خرید و وضعیت انتخاب */
function collectShortRows() {
  const out = [];
  document.querySelectorAll('#sh-table tbody tr[data-id]').forEach((tr) => {
    const r = shortIndex.get(tr.dataset.id);
    if (!r) return;
    out.push({
      id: r.id,
      name: r.name,
      unit: r.baseUnit,
      wac: num(r.wac, 0),
      qty: num(tr.querySelector('.qty')?.value, 0),
      picked: !!tr.querySelector('.pick')?.checked,
    });
  });
  return out;
}

/** پیکربندی سند یکسان (PDF/چاپ) برای لیست خرید */
export function purchaseDocCfg(list) {
  const s = getSettings();
  const today = todayJalali();
  const total = list.reduce((a, r) => a + r.qty * r.wac, 0);
  return {
    title: 'لیست خرید مواد اولیه',
    subtitle: 'کسورات انبار — درخواست خرید',
    range: fmtDateLong(today),
    brand: s.restaurantName || 'صبحانه‌سرای آفتاب',
    logo: s.restaurantLogo || './icons/logo.png',
    blocks: [
      { type: 'kpis', items: [
        { label: 'اقلام لیست', value: `${toFa(list.length)} قلم` },
        { label: 'مبلغ تقریبی خرید', value: `${fmtMoney(total)} تومان` },
        { label: 'تاریخ تهیه', value: fmtDateLong(today) },
      ] },
      { type: 'table', title: 'اقلام مورد نیاز', columns: [
        { label: 'ردیف' }, { label: 'ماده اولیه' }, { label: 'مقدار' }, { label: 'واحد' },
        { label: 'قیمت واحد (تومان)', align: 'num' }, { label: 'مبلغ تقریبی (تومان)', align: 'num' },
      ],
        rows: list.map((r, i) => [toFa(i + 1), r.name, fmtQty(r.qty), r.unit, fmtMoney(r.wac), fmtMoney(r.qty * r.wac)]),
        totals: ['جمع', '', '', '', '', fmtMoney(total)] },
      { type: 'note', text: `این لیست بر اساس کسورات انبار تهیه شده است — ${fmtDateLong(today)} | تحویل به: کارپرداز / مسئول خرید` },
      { type: 'text', text: 'امضای تهیه‌کننده: ______________          امضای تحویل‌گیرنده: ______________' },
    ],
  };
}

/** تعیین سریع حد بحرانی یک ماده از داخل تب کسورات */
async function openMinStockModal(id) {
  const ing = (await listIngredients()).find((i) => i.id === id);
  if (!ing) { toast('ماده اولیه یافت نشد', 'error'); return; }
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldNum({ id: 'sm-min', label: `حد بحرانی (${ing.baseUnit})`, value: num(ing.minStock, 0), hint: 'وقتی موجودی به این عدد برسد، ماده در فهرست کسورات و لیست خرید می‌آید' })}
    </div>
    <div class="alert info mt-8">${icon('info')}<div>موجودی فعلی «${escapeHtml(ing.name)}»: <b>${fmtQty(ing.stock)} ${escapeHtml(ing.baseUnit)}</b></div></div>`;

  const modal = openModal({
    title: `حد بحرانی — ${ing.name}`,
    content,
    footer: `<button class="btn btn-primary" data-save type="button">ذخیره</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      await updateIngredient(id, { minStock: num(content.querySelector('#sm-min').value, 0) });
      modal.close();
      toast('حد بحرانی ذخیره شد');
      await render(document.getElementById('page'));
    } catch (e) { toast(e.message, 'error'); }
  });
}
