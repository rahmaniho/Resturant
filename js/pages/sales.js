/* ============================================================
   صفحه ثبت فروش — کارتخوان سریع + سوابق فروش
   ============================================================ */

import { listCategories, listFoods } from '../services/menuService.js';
import { createSale, listSales, deleteSale, receiveCredit, outstandingCredits, CREDIT_RECEIPT_METHODS, editSalePayments } from '../services/salesService.js';
import { listMergedCustomers, addCustomer, normalizePhone } from '../services/customerService.js';
import { ICONS, icon, toast, confirmDialog, buildTable, emptyState, openModal, datePickerHTML, fieldText, fieldNum, fieldSelect } from '../ui/components.js';
import { getSettings } from '../core/settings.js';
import { exportReceipt, printReceipt } from '../core/receipt.js';
import { fmtMoney, fmtDate, fmtDateLong, toFa, toEn, num, normalize, todayJalali, escapeHtml, roundToman, formatNumInput } from '../core/utils.js';

export const path = 'sales';
export const title = 'ثبت فروش';
export const iconKey = 'cart';

let state = null;

/* ---------- پیش‌نویس سبد (localStorage) ---------- */
const DRAFT_KEY = 'aftab.cart.draft';

function saveDraft() {
  try {
    if (!state || !state.cart.length) { localStorage.removeItem(DRAFT_KEY); return; }
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      items: state.cart,
      discount: state.discount,
      payments: state.payments,
      customer: state.customer,
      terminalId: state.terminalId || null,
      cardSplits: state.cardSplits || {},
      savedAt: Date.now(),
    }));
  } catch { /* noop */ }
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.items) || !d.items.length) return null;
    return d;
  } catch { return null; }
}

export async function render(root) {
  const [cats, foods, outstanding, customers] = await Promise.all([
    listCategories(), listFoods(), outstandingCredits(), listMergedCustomers().catch(() => []),
  ]);

  // بازیابی پیش‌نویس سبد (فقط اقلامی که هنوز در منو هستند)
  let proformaPrefill = null;
  try {
    const raw = sessionStorage.getItem('proforma-prefill');
    if (raw) {
      proformaPrefill = JSON.parse(raw);
      sessionStorage.removeItem('proforma-prefill');
    }
  } catch { proformaPrefill = null; }
  const draft = proformaPrefill ? null : loadDraft();
  const draftItems = draft ? draft.items.filter((i) => i.custom || foods.some((f) => f.id === i.foodId)) : [];

  state = {
    cats, foods,
    activeCat: 'all',
    search: '',
    cart: proformaPrefill
      ? (proformaPrefill.items || []).map((i) => ({ custom: true, foodId: null, name: String(i.name || 'قلم'), price: roundToman(num(i.price, 0)), qty: Math.max(1, Math.round(num(i.qty, 1))) }))
      : draftItems,
    discount: proformaPrefill ? num(proformaPrefill.discount, 0) : draft ? num(draft.discount, 0) : 0,
    payments: draft
      ? { cash: num(draft.payments?.cash, 0), card: num(draft.payments?.card, 0), credit: num(draft.payments?.credit, 0) }
      : { cash: 0, card: 0, credit: 0 },
    customer: proformaPrefill && proformaPrefill.customer
      ? { id: null, name: String(proformaPrefill.customer.name || ''), phone: String(proformaPrefill.customer.phone || '') }
      : draft && draft.customer
        ? { id: draft.customer.id || null, name: draft.customer.name || '', phone: draft.customer.phone || '' }
        : { id: null, name: '', phone: '' },
    proformaId: proformaPrefill?.proformaId || null,
    customers,
    terminalId: draft?.terminalId || null,
    cardSplits: draft?.cardSplits && typeof draft.cardSplits === 'object' ? draft.cardSplits : {},
    listDate: todayJalali(),
    sales: await listSales({ date: todayJalali() }),
    outstanding,
  };
  if (draftItems.length) {
    setTimeout(() => toast('پیش‌نویس سبد قبلی بازیابی شد', 'info', 3000), 400);
  }
  if (proformaPrefill) {
    setTimeout(() => toast('اقلام پیش‌فاکتور به سبد منتقل شد — پرداخت را کامل کنید', 'info', 4000), 400);
  }

  root.innerHTML = `
    <div class="page-enter">
      <div class="pos-layout">
        <div>
          <div class="card">
            <div class="card-title">
              ${icon('menuBook')} انتخاب غذا
              <div class="spacer"></div>
              <div class="search-box" style="position:relative;min-width:0;flex:1 1 150px">
                ${icon('search')}
                <input class="input" id="food-search" placeholder="جست‌وجوی غذا…" style="padding-right:36px" />
              </div>
              <button class="btn btn-outline btn-sm" id="btn-quick-sale" type="button" title="فروش با مبلغ دلخواه خارج از منو">${icon('plus')} فروش دلخواه</button>
            </div>
            <div class="cat-chips" id="cat-chips"></div>
            <div class="food-grid" id="food-grid"></div>
          </div>

          <div class="card mt-16">
            <div class="card-title">
              ${icon('cart')} سوابق فروش
              <div class="spacer"></div>
              <input class="input" id="list-date" dir="ltr" style="width:140px;min-height:36px;padding:5px 10px" value="${toFa(state.listDate)}" placeholder="1405-08-03" title="تاریخ سوابق فروش" />
              <button class="btn btn-outline btn-sm" id="btn-excel" type="button">${icon('excel')} اکسل</button>
            </div>
            <div id="credit-bar" class="mb-8"></div>
            <div id="sales-list"></div>
          </div>
        </div>

        <div class="card cart-panel" id="cart-panel">
          <!-- سبد خرید -->
        </div>
      </div>
    </div>

    <div id="cart-fab" role="status" aria-label="سبد خرید">
      <span class="fab-count" id="fab-count">۰</span>
      <span class="fab-total" id="fab-total">۰ تومان</span>
      <button class="btn btn-gold" id="fab-go" type="button">دیدن سبد و پرداخت</button>
    </div>`;

  renderChips();
  renderFoods();
  renderCart();

  root.querySelector('#food-search').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderFoods();
  });

  const dateInput = root.querySelector('#list-date');
  dateInput?.addEventListener('change', async () => {
    const v = toEn(dateInput.value).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('تاریخ را با قالب 1405-08-03 وارد کنید', 'warn'); return; }
    state.listDate = v;
    state.sales = await listSales({ date: v });
    renderSalesList();
  });

  root.querySelector('#btn-excel').addEventListener('click', () => {
    import('../core/exporters.js').then(async ({ exportTableExcel: ex }) => { try {
      await ex(`frosh-${state.listDate}`, 'فروش', [
        { key: 'time', label: 'ساعت' },
        { key: 'itemsText', label: 'اقلام' },
        { key: 'subtotal', label: 'جمع' },
        { key: 'discount', label: 'تخفیف' },
        { key: 'total', label: 'مبلغ کل' },
        { key: 'cash', label: 'نقدی' },
        { key: 'card', label: 'کارت' },
        { key: 'credit', label: 'نسیه' },
        { key: 'cogs', label: 'بهای تمام‌شده' },
        { key: 'customerName', label: 'مشتری' },
      ], state.sales.map((s) => ({
        time: s.time,
        itemsText: s.items.map((i) => `${i.foodName}×${i.qty}`).join('، '),
        subtotal: s.subtotal, discount: s.discount, total: s.total,
        cash: s.payments.cash, card: s.payments.card, credit: s.payments.credit,
        cogs: s.cogs, customerName: s.customer?.name || '',
      })));
      toast('فایل اکسل ساخته شد');
    } catch (e) { toast(e.message || 'خطا در ساخت اکسل', 'error'); } });
  });

  document.getElementById('btn-quick-sale')?.addEventListener('click', quickSaleModal);
  document.getElementById('fab-go')?.addEventListener('click', () => {
    document.getElementById('cart-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  renderCreditBar();
  renderSalesList();
}

/** نوار طلب باقی‌مانده نسیه‌ها */
function renderCreditBar() {
  const el = document.getElementById('credit-bar');
  if (!el) return;
  const o = state.outstanding;
  if (!o || !o.total) {
    el.innerHTML = `<div class="alert success" style="padding:8px 13px;font-size:12.5px">${icon('check')}<div>طلب باقی‌مانده‌ای از مشتریان نیست</div></div>`;
    return;
  }
  el.innerHTML = `
    <div class="alert warn" style="padding:9px 13px;font-size:13px;align-items:center">
      ${icon('cart')}
      <div style="flex:1">طلب نسیه باقی‌مانده: <b>${fmtMoney(o.total)} تومان</b> از ${toFa(o.sales.length)} فروش</div>
      <button class="btn btn-gold btn-sm" id="btn-show-credit" type="button">مشاهده و دریافت</button>
    </div>`;
  el.querySelector('#btn-show-credit')?.addEventListener('click', () => showCreditList());
}

/** فهرست فروش‌های دارای طلب باقی‌مانده */
function showCreditList() {
  const rows = state.outstanding.sales;
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="alert info mb-16">${icon('info')}<div>جمع طلب باقی‌مانده: <b>${fmtMoney(state.outstanding.total)} تومان</b> — دریافت‌ها مستقیماً وارد صندوق می‌شود.</div></div>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>تاریخ</th><th>مشتری</th><th>اقلام</th><th class="num">کل فروش</th><th class="num">طلب باقی</th><th></th></tr></thead>
        <tbody>
          ${rows.map((s) => `
            <tr>
              <td>${fmtDate(s.date)}</td>
              <td>${escapeHtml(s.customer?.name || '—')}</td>
              <td class="truncate mw-200">${escapeHtml(s.items.map((i) => i.foodName).join('، '))}</td>
              <td class="num">${fmtMoney(s.total)}</td>
              <td class="num"><b class="text-danger">${fmtMoney(s.creditRemaining)}</b></td>
              <td class="actions"><button class="btn btn-gold btn-sm" data-receive="${s.id}" type="button">دریافت</button></td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
  const modal = openModal({ title: 'طلبات نسیه', content, size: 'wide' });
  content.querySelectorAll('[data-receive]').forEach((b) => b.addEventListener('click', () => {
    modal.close();
    receiveModal(state.outstanding.sales.find((s) => s.id === b.dataset.receive));
  }));
}

/** مودال دریافت طلب از مشتری */
function receiveModal(sale) {
  if (!sale) return;
  const remaining = num(sale.creditRemaining, 0);
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="alert warn mb-16">${icon('alert')}<div>
      فروش ${fmtDate(sale.date)}${sale.customer?.name ? ` — ${escapeHtml(sale.customer.name)}` : ''}<br/>
      طلب باقی‌مانده: <b>${fmtMoney(remaining)} تومان</b>
    </div></div>
    <div class="form-grid">
      <div class="field">
        <label for="rc-amount">مبلغ دریافتی (تومان)</label>
        <input class="input num" id="rc-amount" dir="ltr" inputmode="decimal" value="${formatNumInput(remaining)}" />
      </div>
      <div class="field">
        <label for="rc-date-day">تاریخ دریافت</label>
        ${datePickerHTML('rc-date', todayJalali())}
      </div>
      ${fieldSelect({ id: 'rc-method', label: 'روش دریافت', options: CREDIT_RECEIPT_METHODS, placeholder: null })}
    </div>
    <div class="mt-8"><input class="input" id="rc-note" placeholder="یادداشت (اختیاری) — مثلاً شماره پیگیری واریز" /></div>
    <div class="alert info mt-8">${icon('info')}<div>روش دریافت (نقدی، کارتخوان یا انتقال به حساب) روی سند صندوق ثبت می‌شود.</div></div>`;

  const modal = openModal({
    title: 'دریافت طلب نسیه',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ثبت دریافت</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const method = content.querySelector('#rc-method').value;
      const { sale: updated, receipt } = await receiveCredit({
        saleId: sale.id,
        amount: content.querySelector('#rc-amount').value,
        date: toEn(content.querySelector('#rc-date').value).trim() || todayJalali(),
        note: content.querySelector('#rc-note').value,
        method,
      });
      modal.close();
      toast(updated.creditRemaining > 0
        ? `${fmtMoney(receipt.amount)} تومان (${receipt.methodLabel}) دریافت شد؛ باقی‌مانده: ${fmtMoney(updated.creditRemaining)} تومان`
        : `طلب کاملاً تسویه شد — ${fmtMoney(receipt.amount)} تومان (${receipt.methodLabel})`, 'success');
      await refreshAfterChange();
    } catch (e) { toast(e.message, 'error'); }
  });
}

/** به‌روزرسانی فهرست فروش و طلب‌ها پس از تغییر */
async function refreshAfterChange() {
  state.sales = await listSales({ date: state.listDate });
  state.outstanding = await outstandingCredits();
  renderCreditBar();
  renderSalesList();
}

/** به‌روزرسانی نوار سبد شناور (موبایل) */
function updateFab() {
  const fab = document.getElementById('cart-fab');
  if (!fab) return;
  const count = state.cart.reduce((s, l) => s + l.qty, 0);
  document.getElementById('fab-count').textContent = toFa(count);
  document.getElementById('fab-total').textContent = `${fmtMoney(cartTotals().total)} تومان`;
  const show = state.cart.length > 0;
  fab.classList.toggle('visible', show);
  document.getElementById('page')?.classList.toggle('has-cart-fab', show);
}

function renderChips() {
  const el = document.getElementById('cat-chips');
  const chips = [{ id: 'all', name: 'همه' }, ...state.cats];
  el.innerHTML = chips.map((c) =>
    `<button class="chip ${state.activeCat === c.id ? 'active' : ''}" data-cat="${c.id}" type="button">${escapeHtml(c.name)}</button>`
  ).join('');
  el.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
    state.activeCat = b.dataset.cat;
    renderChips();
    renderFoods();
  }));
}

function renderFoods() {
  const el = document.getElementById('food-grid');
  let foods = state.foods.filter((f) => f.active !== false);
  if (state.activeCat !== 'all') foods = foods.filter((f) => f.categoryId === state.activeCat);
  if (state.search) {
    const q = normalize(state.search);
    foods = foods.filter((f) => normalize(f.name).includes(q));
  }
  const catMap = new Map(state.cats.map((c) => [c.id, c.name]));

  if (!state.cats.length) {
    el.innerHTML = emptyState({
      title: 'منو تعریف نشده',
      text: 'ابتدا از بخش «مدیریت منو» دسته‌بندی و غذا بسازید',
      actionHtml: '<button class="btn btn-primary" id="go-menu" type="button">رفتن به مدیریت منو</button>',
      iconName: 'menuBook',
    });
    document.getElementById('go-menu')?.addEventListener('click', () => { window.location.hash = '#/menu'; });
    return;
  }
  if (!foods.length) {
    el.innerHTML = emptyState({ title: 'غذایی یافت نشد', text: 'دسته یا جست‌وجو را تغییر دهید' });
    return;
  }
  el.innerHTML = foods.map((f) => `
    <button class="food-card" data-food="${f.id}" type="button">
      ${f.image ? `<img src="${escapeHtml(f.image)}" alt="" loading="lazy" decoding="async" onerror="this.remove()" />` : ''}
      <span class="fc-name">${escapeHtml(f.name)}</span>
      <span class="fc-cat">${escapeHtml(catMap.get(f.categoryId) || '')}</span>
      <span class="fc-price">${fmtMoney(f.price)} تومان</span>
    </button>`).join('');

  el.querySelectorAll('[data-food]').forEach((b) => b.addEventListener('click', () => addToCart(b.dataset.food)));
}

/** فروش دلخواه — قلم خارج از لیست منو با مبلغ و متن آزاد */
function quickSaleModal() {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldText({ id: 'qs-name', label: 'نام دلخواه (اختیاری)', placeholder: 'مثلاً خدمات اضافه، بسته‌بندی…' })}
      ${fieldNum({ id: 'qs-amount', label: 'مبلغ (تومان)', placeholder: '0' })}
      ${fieldNum({ id: 'qs-qty', label: 'تعداد', value: '1', placeholder: '1' })}
    </div>
    <div class="text-sm text-muted mt-8">این قلم خارج از لیست منو ثبت می‌شود، روی انبار اثری ندارد و بهای تمام‌شده آن صفر است.</div>`;
  const modal = openModal({
    title: 'فروش دلخواه (خارج از منو)',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">افزودن به سبد</button><button class="btn btn-outline" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', () => {
    const name = content.querySelector('#qs-name').value.trim() || 'قلم دلخواه';
    const amount = num(content.querySelector('#qs-amount').value, 0);
    const qty = Math.max(1, Math.round(num(content.querySelector('#qs-qty').value, 1)));
    if (amount <= 0) { toast('مبلغ را وارد کنید', 'warn'); return; }
    state.cart.push({ custom: true, foodId: null, name, price: roundToman(amount), qty });
    modal.close();
    renderCart();
    toast(`«${name}» به سبد اضافه شد`, 'success');
  });
}

/* ---------- مشتری روی فاکتور ---------- */

/** مشتری فعلی از فهرست (برای نمایش آمار خرید روی چیپ) */
function currentCustomerRecord() {
  const c = state.customer;
  if (!c || (!c.id && !c.name && !c.phone)) return null;
  const list = state.customers || [];
  return list.find((x) => c.id && (x.registryId === c.id || x.customerId === c.id))
    || list.find((x) => c.phone && x.phone && normalizePhone(x.phone) === normalizePhone(c.phone))
    || list.find((x) => c.name && x.name && normalize(x.name) === normalize(c.name))
    || null;
}

/** چیپ مشتری انتخاب‌شده در سبد */
function custChipHTML() {
  const c = state.customer;
  if (!c || (!c.id && !c.name && !c.phone)) return '';
  const rec = currentCustomerRecord();
  const stats = rec
    ? `<small class="cust-stats">${toFa(rec.salesCount)} خرید · ${fmtMoney(rec.total)} تومان${rec.itemCount ? ` · ${toFa(rec.itemCount)} قلم` : ''}</small>`
    : '<small class="cust-stats">مشتری جدید — با ثبت فروش در دفتر مشتریان ذخیره می‌شود</small>';
  return `
    <div class="cust-chip" data-customer-chip>
      <div class="cc-info">
        <b>${escapeHtml(c.name || c.phone || 'مشتری')}</b>
        ${c.phone ? `<small dir="ltr">${escapeHtml(c.phone)}</small>` : ''}
        ${stats}
      </div>
      <div class="cc-actions">
        <button class="btn btn-ghost btn-sm" id="cust-change" type="button">تغییر</button>
        <button class="btn btn-ghost btn-sm" id="cust-clear" type="button" title="حذف مشتری">${icon('x')}</button>
      </div>
    </div>`;
}

/** انتخاب مشتری از فهرست مشتریان (جست‌وجو + آمار) */
async function pickCustomerModal() {
  // تازه‌سازی فهرست تا آمار و مشتریان تازه ثبت‌شده دیده شوند
  state.customers = await listMergedCustomers().catch(() => state.customers || []);

  const content = document.createElement('div');
  content.innerHTML = `
    <div class="field">
      <label for="cust-search">جست‌وجوی مشتری</label>
      <input class="input" id="cust-search" placeholder="نام یا تلفن…" autocomplete="off" />
    </div>
    <div class="cust-list" id="cust-list"></div>
    <div class="hint text-muted text-sm mt-8">${toFa((state.customers || []).length)} مشتری در فهرست — با «مشتری جدید» همان‌جا مشتری تازه بسازید.</div>`;

  const modal = openModal({
    title: 'انتخاب مشتری برای فاکتور',
    content,
    footer: `<button class="btn btn-primary" data-new type="button">${icon('plus')} مشتری جدید</button>
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });

  const listEl = content.querySelector('#cust-list');
  const draw = (q = '') => {
    const term = normalize(q);
    const rows = (state.customers || []).filter((c) => !term
      || normalize(c.name).includes(term)
      || normalize(c.phone).includes(term));
    if (!rows.length) {
      listEl.innerHTML = `<div class="cust-empty">${q ? 'مشتری‌ای با این مشخصات پیدا نشد' : 'هنوز مشتری‌ای ثبت نشده — با «مشتری جدید» بسازید'}</div>`;
      return;
    }
    listEl.innerHTML = rows.map((c, i) => `
      <button class="cust-row" type="button" data-pick="${i}">
        <span class="cr-name">${escapeHtml(c.name || '—')}${c.phone ? ` <small dir="ltr">${escapeHtml(c.phone)}</small>` : ''}</span>
        <span class="cr-stats">
          <span class="badge">${toFa(c.salesCount)} خرید</span>
          ${c.total ? `<span class="badge">${fmtMoney(c.total)} تومان</span>` : ''}
          ${c.itemCount ? `<span class="badge">${toFa(c.itemCount)} قلم</span>` : ''}
          ${c.subStatus && c.subStatus !== 'none' ? `<span class="badge green">${escapeHtml(c.sub?.plan || 'اشتراک')}</span>` : ''}
        </span>
      </button>`).join('');
    listEl.querySelectorAll('[data-pick]').forEach((b) => {
      b.addEventListener('click', () => selectCustomer(rows[Number(b.dataset.pick)]));
    });
  };
  const selectCustomer = (c) => {
    state.customer = {
      id: c.registryId || c.customerId || null,
      name: c.name || '',
      phone: c.phone || '',
    };
    saveDraft();
    modal.close();
    renderCart();
    toast(`مشتری «${c.name || c.phone}» به فاکتور اضافه شد`, 'success', 2500);
  };

  content.querySelector('#cust-search').addEventListener('input', (e) => draw(e.target.value));
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-new]').addEventListener('click', () => { modal.close(); quickCustomerModal(); });
  draw('');
  content.querySelector('#cust-search').focus();
}

/** ثبت سریع مشتری جدید همان‌جا در صفحه فروش */
function quickCustomerModal() {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="form-grid">
      ${fieldText({ id: 'qc-name', label: 'نام مشتری *', placeholder: 'مثلاً سارا کریمی' })}
      ${fieldText({ id: 'qc-phone', label: 'تلفن', placeholder: '0912…', type: 'tel', cls: 'dir-ltr' })}
    </div>
    <div class="mt-8">${fieldText({ id: 'qc-address', label: 'نشانی', placeholder: 'اختیاری — برای فاکتور رسمی' })}</div>
    <div class="hint text-muted text-sm mt-8">مشتری در دفتر مشتریان ذخیره می‌شود و در فاکتورهای بعدی قابل انتخاب است.</div>`;

  const modal = openModal({
    title: 'مشتری جدید',
    content,
    footer: `<button class="btn btn-primary" data-save type="button">${icon('check')} ثبت و انتخاب</button>
             <button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
  });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
  modal.foot.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const rec = await addCustomer({
        name: content.querySelector('#qc-name').value,
        phone: content.querySelector('#qc-phone').value,
        address: content.querySelector('#qc-address').value,
      });
      state.customer = { id: rec.id, name: rec.name, phone: rec.phone };
      state.customers = await listMergedCustomers().catch(() => state.customers || []);
      saveDraft();
      modal.close();
      renderCart();
      toast(`مشتری «${rec.name}» ثبت و به فاکتور اضافه شد`, 'success');
    } catch (e) { toast(e.message, 'error'); }
  });
  content.querySelector('#qc-name').focus();
}

function addToCart(foodId) {
  const food = state.foods.find((f) => f.id === foodId);
  if (!food) return;
  const line = state.cart.find((c) => c.foodId === foodId);
  if (line) line.qty += 1;
  else state.cart.push({ foodId, name: food.name, price: num(food.price, 0), qty: 1 });
  renderCart();
}

function cartTotals() {
  const subtotal = roundToman(state.cart.reduce((s, l) => s + l.price * l.qty, 0));
  const discount = Math.min(roundToman(state.discount || 0), subtotal);
  const total = subtotal - discount;
  return { subtotal, discount, total };
}

/** جمع مبالغ تفکیک‌شده کارت‌خوان در سبد فعلی */
function cardSplitsSum() {
  return roundToman(Object.values(state?.cardSplits || {}).reduce((sum, v) => sum + num(v, 0), 0));
}

/** متن راهنمای تفکیک کارت‌خوان‌ها: جمع و باقیمانده */
function termHintHTML(cardAmt) {
  const card = num(cardAmt, 0);
  if (card <= 0) return 'مبلغ کارت‌خوان را وارد کنید تا بین دستگاه‌ها تقسیم شود';
  const sum = cardSplitsSum();
  const rest = roundToman(card - sum);
  if (Math.abs(rest) < 0.5) return `<span class="text-success">جمع تفکیک: ${fmtMoney(sum)} — کامل</span>`;
  if (rest > 0) return `جمع تفکیک: ${fmtMoney(sum)} از ${fmtMoney(card)} — باقیمانده: <b class="text-danger">${fmtMoney(rest)}</b>`;
  return `جمع تفکیک: ${fmtMoney(sum)} از ${fmtMoney(card)} — <b class="text-danger">${fmtMoney(-rest)} بیشتر از مبلغ کارت‌خوان</b>`;
}

/** به‌روزرسانی متن راهنما بدون رندر مجدد سبد (حفظ فوکوس) */
function updateTermHint() {
  const el = document.getElementById('term-hint');
  if (el) el.innerHTML = termHintHTML(num(state?.payments.card, 0));
}

/** نام دستگاه‌های کارت‌خوان یک فروش برای نمایش کوتاه در فهرست */
function cardDeviceText(sale) {
  const splits = (sale.cardSplits || []).filter((x) => num(x.amount, 0) > 0);
  if (splits.length) return splits.map((x) => x.name).join(' + ');
  return sale.cardTerminal?.name || '';
}

/** ردیف‌های تفکیک کارت‌خوان در جزئیات فروش */
function splitRowsHTML(sale) {
  if (!num(sale.payments?.card, 0)) return '';
  const splits = (sale.cardSplits || []).filter((x) => num(x.amount, 0) > 0);
  if (splits.length) {
    return splits
      .map((sp) => `<div class="s-row"><span class="label">کارت‌خوان — ${escapeHtml(sp.name)}</span><span class="mono-num">${fmtMoney(sp.amount)}</span></div>`)
      .join('');
  }
  return sale.cardTerminal?.name
    ? `<div class="s-row"><span class="label">دستگاه</span><span>${escapeHtml(sale.cardTerminal.name)}</span></div>`
    : '';
}

function renderCart() {
  const el = document.getElementById('cart-panel');
  if (!el) return;
  const { subtotal, discount, total } = cartTotals();
  const p = state.payments;
  const paySum = roundToman(num(p.cash, 0) + num(p.card, 0) + num(p.credit, 0));

  updateFab();
  saveDraft();

  el.innerHTML = `
    <div class="card-title">${icon('cart')} سبد فروش</div>
    ${state.cart.length ? `
      <div class="cart-lines">
        ${state.cart.map((l, i) => `
          <div class="cart-line" data-i="${i}">
            <div class="cl-name">${l.custom ? `<span class="badge gold" style="margin-left:4px">دلخواه</span>` : ''}${escapeHtml(l.name)}<small>${fmtMoney(l.price)} × ${toFa(l.qty)}</small></div>
            <div class="qty-box">
              <button data-dec type="button">−</button>
              <span>${toFa(l.qty)}</span>
              <button data-inc type="button">+</button>
            </div>
            <button class="btn btn-ghost btn-sm" data-del type="button" title="حذف">${icon('trash')}</button>
          </div>`).join('')}
      </div>
      <div class="cart-totals">
        <div class="row"><span>جمع کالاها</span><span class="mono-num">${fmtMoney(subtotal)}</span></div>
        <div class="row">
          <span>تخفیف</span>
          <span><input class="input num" id="discount-input" style="width:110px;min-height:32px;padding:3px 8px;text-align:left" inputmode="decimal" value="${state.discount ? formatNumInput(state.discount) : ''}" placeholder="0" /></span>
        </div>
        <div class="row grand"><span>مبلغ قابل پرداخت</span><span class="mono-num">${fmtMoney(total)}</span></div>
      </div>

      <div class="pay-grid">
        <div class="field"><label>نقدی</label><input class="input num" id="pay-cash" inputmode="decimal" value="${p.cash ? formatNumInput(p.cash) : ''}" placeholder="0" /></div>
        <div class="field"><label>کارت‌خوان</label><input class="input num" id="pay-card" inputmode="decimal" value="${p.card ? formatNumInput(p.card) : ''}" placeholder="0" /></div>
        <div class="field"><label>نسیه</label><input class="input num" id="pay-credit" inputmode="decimal" value="${p.credit ? formatNumInput(p.credit) : ''}" placeholder="0" /></div>
      </div>
      ${(getSettings().cardTerminals || []).length ? `
        <div class="term-quick mt-8" id="term-quick">
          <span class="term-quick-label">${icon('wallet')} تسویه سریع با:</span>
          ${(getSettings().cardTerminals || []).map((tm) => `<button class="btn btn-outline btn-sm term-quick-btn" data-quick-term="${escapeHtml(tm.id)}" type="button" title="باقیماندهٔ قابل پرداخت را کامل روی «${escapeHtml(tm.name)}» بگذار و به کارتخوان ارسال کن">${icon('arrowIn')}${escapeHtml(tm.name)}</button>`).join('')}
        </div>` : ''}
      ${(getSettings().cardTerminals || []).length && num(p.card, 0) > 0 ? `
        <div class="term-split mt-8" id="term-split">
          <div class="term-split-head">
            <span class="term-split-title">${icon('wallet')} تفکیک مبلغ کارت‌خوان بین دستگاه‌ها</span>
            <div class="spacer"></div>
            <button class="btn btn-ghost btn-sm" id="term-auto" type="button">همه در «${escapeHtml((getSettings().cardTerminals || [])[0]?.name || '')}»</button>
          </div>
          ${(getSettings().cardTerminals || []).map((tm) => `
            <div class="term-row" data-term="${escapeHtml(tm.id)}">
              <span class="term-name">${escapeHtml(tm.name)}</span>
              <input class="input num term-amt" data-amt="${escapeHtml(tm.id)}" inputmode="decimal" placeholder="0" value="${num(state.cardSplits[tm.id], 0) ? formatNumInput(num(state.cardSplits[tm.id], 0)) : ''}" />
              <button class="btn btn-ghost btn-sm" data-rest="${escapeHtml(tm.id)}" type="button" title="باقیمانده مبلغ کارت‌خوان را در این دستگاه بگذار">باقیمانده</button>
            </div>`).join('')}
          <div class="hint" id="term-hint">${termHintHTML(num(p.card, 0))}</div>
        </div>` : ''}
      <div class="flex mt-8" style="justify-content:space-between">
        <span class="text-sm ${paySum === total ? 'text-success' : 'text-danger'}">جمع پرداخت: ${fmtMoney(paySum)}</span>
        <button class="btn btn-ghost btn-sm" id="pay-full" type="button">پرداخت کامل نقدی</button>
      </div>

      <div id="credit-fields" class="cust-block mt-8">
        <div class="cust-head">
          <span class="cust-title">${icon('users')} مشتری این فاکتور <small class="text-muted">(اختیاری)</small></span>
          <div class="spacer"></div>
          <button class="btn btn-outline btn-sm" id="pick-customer" type="button">${icon('search')} انتخاب از فهرست</button>
          <button class="btn btn-ghost btn-sm" id="new-customer" type="button">${icon('plus')} مشتری جدید</button>
        </div>
        ${custChipHTML()}
        <div class="form-grid mt-8">
          <div class="field"><label for="cust-name">نام مشتری</label><input class="input" id="cust-name" value="${escapeHtml(state.customer.name)}" placeholder="اختیاری — برای فاکتور و آمار مشتری" /></div>
          <div class="field"><label for="cust-phone">تلفن</label><input class="input" id="cust-phone" value="${escapeHtml(state.customer.phone)}" placeholder="0912…" dir="ltr" /></div>
        </div>
        ${num(p.credit, 0) > 0 && !state.customer.name && !state.customer.phone
          ? '<div class="hint text-danger">برای فروش نسیه، مشتری را انتخاب یا نام/تلفن را وارد کنید.</div>' : ''}
      </div>

      <button class="btn btn-gold btn-lg btn-block mt-16" id="btn-submit-sale" type="button">${icon('check')} ثبت فروش — ${fmtMoney(total)} تومان</button>
      <button class="btn btn-ghost btn-block mt-8" id="btn-clear-cart" type="button">خالی کردن سبد</button>
    ` : emptyState({ title: 'سبد خالی است', text: 'از لیست غذاها انتخاب کنید', iconName: 'cart' })}
  `;

  if (!state.cart.length) return;

  el.querySelectorAll('.cart-line').forEach((row) => {
    const i = Number(row.dataset.i);
    row.querySelector('[data-inc]')?.addEventListener('click', () => { state.cart[i].qty += 1; renderCart(); });
    row.querySelector('[data-dec]')?.addEventListener('click', () => {
      state.cart[i].qty -= 1;
      if (state.cart[i].qty <= 0) state.cart.splice(i, 1);
      renderCart();
    });
    row.querySelector('[data-del]')?.addEventListener('click', () => { state.cart.splice(i, 1); renderCart(); });
  });

  const bindNum = (id, fn) => {
    el.querySelector(id)?.addEventListener('input', (e) => {
      fn(num(e.target.value, 0));
      const pos = e.target.selectionStart;
      renderCart();
      const next = document.querySelector(id);
      next?.focus();
      try { next?.setSelectionRange(pos, pos); } catch { /* noop */ }
    });
  };
  // تفکیک کارت‌خوان‌ها: مقدار هر دستگاه بدون رندر مجدد ذخیره می‌شود تا فوکوس نپرد
  el.querySelectorAll('.term-amt').forEach((inp) => {
    inp.addEventListener('input', () => {
      state.cardSplits[inp.dataset.amt] = num(inp.value, 0);
      updateTermHint();
      saveDraft();
    });
  });
  el.querySelectorAll('[data-rest]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.rest;
    const card = num(state.payments.card, 0);
    const others = Object.keys(state.cardSplits)
      .filter((k) => k !== id)
      .reduce((sum, k) => sum + num(state.cardSplits[k], 0), 0);
    const rest = Math.max(0, roundToman(card - others));
    state.cardSplits[id] = rest;
    const inp = el.querySelector(`.term-amt[data-amt="${id}"]`);
    if (inp) inp.value = rest ? formatNumInput(rest) : '';
    updateTermHint();
    saveDraft();
  }));
  el.querySelector('#term-auto')?.addEventListener('click', () => {
    const first = (getSettings().cardTerminals || [])[0];
    state.cardSplits = first ? { [first.id]: num(state.payments.card, 0) } : {};
    renderCart();
  });
  // تسویه سریع: یک دکمه برای هر دستگاه — باقیماندهٔ قابل پرداخت کامل روی همان دستگاه
  el.querySelectorAll('[data-quick-term]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.quickTerm;
    const { total } = cartTotals();
    const already = num(state.payments.cash, 0) + num(state.payments.credit, 0);
    const card = Math.max(0, roundToman(total - already));
    state.payments.card = card;
    state.terminalId = id;
    state.cardSplits = card > 0 ? { [id]: card } : {};
    renderCart();
  }));

  bindNum('#discount-input', (v) => { state.discount = v; });
  bindNum('#pay-cash', (v) => { state.payments.cash = v; });
  bindNum('#pay-card', (v) => {
    state.payments.card = v;
    // تا وقتی تفکیک واقعی انجام نشده، کل مبلغ روی دستگاه اول می‌ماند (رفتار قبلی)
    const terms = getSettings().cardTerminals || [];
    if (terms.length) {
      const used = Object.keys(state.cardSplits).filter((k) => num(state.cardSplits[k], 0) > 0);
      if (used.length <= 1) state.cardSplits = v > 0 ? { [terms[0].id]: v } : {};
    }
  });
  bindNum('#pay-credit', (v) => {
    state.payments.credit = v;
  });

  // همگام‌سازی اطلاعات مشتری با پیش‌نویس (بدون رندر مجدد تا فوکوس از بین نرود)
  el.querySelector('#cust-name')?.addEventListener('input', (e) => {
    state.customer.name = e.target.value;
    if (state.customer.id) state.customer.id = null; // نام دستی تغییر کرد → اتصال فهرست برداشته می‌شود
    saveDraft();
  });
  el.querySelector('#cust-phone')?.addEventListener('input', (e) => {
    state.customer.phone = e.target.value;
    if (state.customer.id) state.customer.id = null;
    saveDraft();
  });

  // انتخاب مشتری از فهرست / ثبت سریع مشتری جدید
  el.querySelector('#pick-customer')?.addEventListener('click', pickCustomerModal);
  el.querySelector('#new-customer')?.addEventListener('click', quickCustomerModal);
  el.querySelector('#cust-clear')?.addEventListener('click', () => {
    state.customer = { id: null, name: '', phone: '' };
    renderCart();
    toast('مشتری از فاکتور حذف شد', 'info', 2500);
  });
  el.querySelector('#cust-change')?.addEventListener('click', pickCustomerModal);

  el.querySelector('#pay-full')?.addEventListener('click', () => {
    state.payments = { cash: cartTotals().total, card: 0, credit: 0 };
    renderCart();
  });

  el.querySelector('#btn-clear-cart')?.addEventListener('click', () => {
    state.proformaId = null;
    state.cart = [];
    state.discount = 0;
    state.payments = { cash: 0, card: 0, credit: 0 };
    state.customer = { id: null, name: '', phone: '' };
    state.terminalId = null;
    state.cardSplits = {};
    renderCart();
  });

  el.querySelector('#btn-submit-sale')?.addEventListener('click', submitSale);
}

async function submitSale() {
  const { total } = cartTotals();
  if (!state.cart.length) return;

  try {
    const terminals = getSettings().cardTerminals || [];
    const cardAmt = num(state.payments.card, 0);
    let term = terminals.find((tm) => tm.id === state.terminalId) || null;
    if (cardAmt > 0 && !term && terminals.length) term = terminals[0];

    // تفکیک مبلغ کارت‌خوان بین دستگاه‌ها
    let cardSplits = [];
    if (cardAmt > 0 && terminals.length) {
      cardSplits = terminals
        .map((tm) => ({ id: tm.id, name: tm.name, amount: roundToman(num(state.cardSplits[tm.id], 0)) }))
        .filter((sp) => sp.amount > 0);
      if (!cardSplits.length) {
        cardSplits = [{ id: terminals[0].id, name: terminals[0].name, amount: roundToman(cardAmt) }];
      }
      const sum = cardSplits.reduce((a, b) => a + b.amount, 0);
      if (Math.abs(sum - cardAmt) > 0.5) {
        throw new Error(`جمع مبالغ کارت‌خوان‌ها (${fmtMoney(sum)}) با مبلغ پرداخت کارت‌خوان (${fmtMoney(cardAmt)}) برابر نیست؛ باقیمانده: ${fmtMoney(Math.max(0, cardAmt - sum))}`);
      }
      if (cardSplits.length === 1) term = { id: cardSplits[0].id, name: cardSplits[0].name };
    }
    // مشتری تایپ‌شده (غیر از فهرست) هم در دفتر مشتریان ثبت می‌شود تا بعداً آمار/اشتراک داشته باشد
    if (!state.customer.id && (state.customer.name.trim() || state.customer.phone.trim())) {
      try {
        const rec = await addCustomer({ name: state.customer.name.trim() || state.customer.phone.trim(), phone: state.customer.phone });
        state.customer.id = rec.id;
      } catch { /* تکراری یا نامعتبر — از ثبت فروش جلوگیری نمی‌کند */ }
    }
    const { sale, warnings } = await createSale({
      items: state.cart.map((c) => ({
        foodId: c.foodId, qty: c.qty, unitPrice: c.price,
        custom: !!c.custom, customName: c.name,
      })),
      discount: state.discount,
      payments: state.payments,
      customer: { id: state.customer.id || null, name: state.customer.name, phone: state.customer.phone },
      cardTerminal: cardAmt > 0 && term ? { id: term.id, name: term.name } : null,
      cardSplits,
    });
    if (state.proformaId) {
      try {
        const { markConverted } = await import('../services/proformaService.js');
        await markConverted(state.proformaId, sale.id);
      } catch (e) { console.warn('علامت تبدیل پیش‌فاکتور', e); }
      state.proformaId = null;
    }
    state.cart = [];
    state.discount = 0;
    state.payments = { cash: 0, card: 0, credit: 0 };
    state.customer = { id: null, name: '', phone: '' };
    state.terminalId = null;
    state.cardSplits = {};
    await refreshAfterChange();
    renderCart();
    toast(`فروش ${fmtMoney(sale.total)} تومان ثبت شد`, 'success');
    (warnings || []).forEach((w) => toast(w, 'warn', 5000));
  } catch (e) {
    toast(e.message || 'خطا در ثبت فروش', 'error', 5000);
  }
}

function renderSalesList() {
  const el = document.getElementById('sales-list');
  if (!el) return;
  if (!state.sales.length) {
    el.innerHTML = emptyState({ title: 'فروشی در این تاریخ نیست', text: 'اسناد فروش اینجا نمایش داده می‌شوند' });
    return;
  }
  const table = buildTable({
    columns: [
      { key: 'time', label: 'ساعت', cls: 'num', width: '70px' },
      { key: 'itemsText', label: 'اقلام' },
      { key: 'totalText', label: 'مبلغ', cls: 'num' },
      {
        key: 'payText', label: 'پرداخت',
        render: (r) => `<span class="badge">${escapeHtml(r.payText)}</span>`,
      },
      { key: 'cogsText', label: 'بهای تمام‌شده', cls: 'num' },
      {
        key: 'profitText', label: 'سود', cls: 'num',
        render: (r) => `<b class="${r.profit >= 0 ? 'text-success' : 'text-danger'}">${fmtMoney(r.profit)}</b>`,
      },
    ],
    rows: state.sales.map((s) => ({
      ...s,
      itemsText: s.items.map((i) => `${i.foodName} ×${i.qty}`).join('، '),
      totalText: fmtMoney(s.total),
      payText: [
        s.payments.cash ? `نقد ${fmtMoney(s.payments.cash)}` : '',
        s.payments.card ? `کارت ${fmtMoney(s.payments.card)}${cardDeviceText(s) ? ` (${cardDeviceText(s)})` : ''}` : '',
        s.payments.credit ? `نسیه ${fmtMoney(s.payments.credit)}` : '',
      ].filter(Boolean).join(' + '),
      cogsText: fmtMoney(s.cogs),
      profit: s.total - s.cogs,
      profitText: fmtMoney(s.total - s.cogs),
    })),
    searchKeys: ['itemsText', 'customer'],
    excel: { filename: `sales-${state.listDate}`, sheetName: 'فروش' },
    rowActions: (r) => `
      <div class="row-actions">
        ${num(r.creditRemaining, 0) > 0 ? `<button class="btn btn-gold btn-sm" data-receive="${r.id}" type="button">دریافت ${fmtMoney(r.creditRemaining)}</button>` : ''}
        <button class="btn btn-ghost btn-sm" data-view="${r.id}" type="button" title="جزئیات">${icon('eye')}</button>
        <button class="btn btn-ghost btn-sm text-danger" data-del="${r.id}" type="button" title="حذف">${icon('trash')}</button>
      </div>`,
    caption: fmtDate(state.listDate),
    onRender: (wrap) => {
      wrap.querySelectorAll('[data-receive]').forEach((b) => b.addEventListener('click', () => {
        const s = state.sales.find((x) => x.id === b.dataset.receive);
        if (s) receiveModal(s);
      }));

      wrap.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await confirmDialog('سند فروش حذف و مواد اولیه مصرف‌شده به انبار بازگردانده می‌شود. ادامه می‌دهید؟', { danger: true, confirmText: 'حذف فروش' });
        if (!ok) return;
        try {
          await deleteSale(b.dataset.del);
          await refreshAfterChange();
          toast('فروش حذف و انبار بازگردانی شد');
        } catch (e) { toast(e.message, 'error'); }
      }));

      wrap.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
        const s = state.sales.find((x) => x.id === b.dataset.view);
        if (s) showSaleDetail(s);
      }));
    },
  });

  el.innerHTML = '';
  el.appendChild(table);
}

/**
 * مودال اصلاح تفکیک پرداخت فاکتور ثبت‌شده: جابه‌جایی بین «نقدی» و «کارت‌خوان».
 * مبلغ نسیه و مبلغ کل فاکتور تغییر نمی‌کند؛ جمع نقدی+کارت‌خوان باید دقیقاً ثابت بماند.
 */
export function paymentEditModal(s, onSaved) {
  const cashNow = num(s.payments?.cash, 0);
  const cardNow = num(s.payments?.card, 0);
  const creditNow = num(s.payments?.credit, 0);
  const fixedSum = roundToman(cashNow + cardNow);
  const terminals = (getSettings().cardTerminals || []);
  const curTermId = s.cardTerminal?.id || '';

  const content = document.createElement('div');
  content.innerHTML = `
    <div class="alert info mb-16">${icon('info')}<div>
      برای وقتی که مبلغ «اشتباهاً نقدی» ثبت شده و باید به <b>حساب بانکی / کارت‌خوان</b> منتقل شود.<br/>
      مبلغ نسیه و مبلغ کل فاکتور تغییر نمی‌کنند؛ فقط بین نقدی و کارت‌خوان جابه‌جا می‌کنید.
    </div></div>
    ${fieldNum({ id: 'pe-cash', label: 'مبلغ نقدی (تومان)', value: cashNow })}
    ${fieldNum({ id: 'pe-card', label: 'مبلغ کارت‌خوان / بانک (تومان)', value: cardNow })}
    ${terminals.length ? fieldSelect({ id: 'pe-term', label: 'دستگاه کارت‌خوان', options: terminals.map((t) => ({ value: t.id, label: t.name })), value: curTermId, placeholder: 'نامشخص' }) : ''}
    <div class="summary-rows mt-16">
      <div class="s-row"><span class="label">مجموع نقدی + کارت‌خوان (ثابت)</span><span class="mono-num" id="pe-sum-total">${fmtMoney(fixedSum)}</span></div>
      <div class="s-row"><span class="label">نسیه (بدون تغییر)</span><span class="mono-num">${fmtMoney(creditNow)}</span></div>
    </div>
    <div class="hint mt-8" id="pe-sum-hint" style="min-height:1.4em"></div>`;

  const footer = `<button class="btn btn-outline" data-cancel type="button">انصراف</button>
                  <button class="btn btn-primary" id="pe-save" type="button">${icon('check')} ذخیره اصلاح</button>`;
  const modal = openModal({ title: 'اصلاح تفکیک پرداخت فاکتور', content, footer, size: '' });
  modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);

  const hint = modal.body.querySelector('#pe-sum-hint');
  const saveBtn = modal.foot.querySelector('#pe-save');
  const cashEl = modal.body.querySelector('#pe-cash');
  const cardEl = modal.body.querySelector('#pe-card');

  const recheck = () => {
    const c = num(cashEl.value, 0);
    const cd = num(cardEl.value, 0);
    const sum = roundToman(c + cd);
    const ok = Math.abs(sum - fixedSum) <= 0.5 && c >= 0 && cd >= 0;
    hint.textContent = ok
      ? `مجموع درست است (${fmtMoney(sum)}) — می‌توانید ذخیره کنید`
      : `مجموع نقدی + کارت‌خوان باید ${fmtMoney(fixedSum)} بماند؛ الان ${fmtMoney(sum)} است`;
    hint.classList.toggle('text-danger', !ok);
    hint.classList.toggle('text-success', ok);
    saveBtn.disabled = !ok;
    return ok;
  };
  cashEl.addEventListener('input', recheck);
  cardEl.addEventListener('input', recheck);
  recheck();

  saveBtn.addEventListener('click', async () => {
    if (!recheck()) return;
    const termEl = modal.body.querySelector('#pe-term');
    const payload = { cash: num(cashEl.value, 0), card: num(cardEl.value, 0) };
    if (termEl) payload.cardTerminalId = termEl.value || '';
    saveBtn.disabled = true;
    try {
      const { sale: after } = await editSalePayments(s.id, payload);
      Object.assign(s, after);
      toast('تفکیک پرداخت فاکتور اصلاح شد');
      modal.close();
      if (typeof onSaved === 'function') onSaved();
    } catch (e) {
      toast(e.message || 'خطا در اصلاح پرداخت', 'error');
      saveBtn.disabled = false;
    }
  });
}

export function showSaleDetail(s) {
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="summary-rows mb-16">
      <div class="s-row"><span class="label">تاریخ</span><span>${fmtDateLong(s.date)} — ${toFa(s.time)}</span></div>
      ${s.customer?.name ? `<div class="s-row"><span class="label">مشتری</span><span>${escapeHtml(s.customer.name)}</span></div>` : ''}
      ${s.note ? `<div class="s-row"><span class="label">یادداشت</span><span>${escapeHtml(s.note)}</span></div>` : ''}
    </div>
    <div class="table-wrap">
    <table class="data" style="min-width:0">
      <thead><tr><th>غذا</th><th class="num">تعداد</th><th class="num">قیمت</th><th class="num">جمع</th><th class="num">بهای تمام‌شده</th></tr></thead>
      <tbody>
        ${s.items.map((i) => `
          <tr>
            <td>${escapeHtml(i.foodName)}</td>
            <td class="num">${toFa(i.qty)}</td>
            <td class="num">${fmtMoney(i.unitPrice)}</td>
            <td class="num">${fmtMoney(i.total)}</td>
            <td class="num">${fmtMoney(i.cost)}</td>
          </tr>`).join('')}
      </tbody>
    </table>
    </div>
    <div class="summary-rows mt-16">
      <div class="s-row"><span class="label">جمع</span><span class="mono-num">${fmtMoney(s.subtotal)}</span></div>
      ${s.discount ? `<div class="s-row"><span class="label">تخفیف</span><span class="mono-num text-danger">−${fmtMoney(s.discount)}</span></div>` : ''}
      <div class="s-row sub"><span class="label">مبلغ کل</span><span class="mono-num">${fmtMoney(s.total)}</span></div>
      <div class="s-row"><span class="label">نقدی</span><span class="mono-num">${fmtMoney(s.payments.cash)}</span></div>
      <div class="s-row"><span class="label">کارت‌خوان</span><span class="mono-num">${fmtMoney(s.payments.card)}</span></div>
      ${splitRowsHTML(s)}
      <div class="s-row"><span class="label">نسیه</span><span class="mono-num">${fmtMoney(s.payments.credit)}</span></div>
      <div class="s-row"><span class="label">بهای تمام‌شده</span><span class="mono-num text-danger">−${fmtMoney(s.cogs)}</span></div>
      <div class="s-row total"><span class="label">سود ناخالص</span><span class="mono-num">${fmtMoney(s.total - s.cogs)}</span></div>
      ${num(s.creditRemaining, 0) > 0 ? `
        <div class="s-row neg"><span class="label">طلب باقی‌مانده از مشتری</span><span class="mono-num"><b>${fmtMoney(s.creditRemaining)}</b></span></div>` : ''}
      ${(s.creditReceipts || []).map((r) => `
        <div class="s-row"><span class="label">دریافت ${fmtDate(r.date)} — ${escapeHtml(r.methodLabel || 'نقدی')}${r.note ? ` (${escapeHtml(r.note)})` : ''}</span><span class="mono-num text-success">+${fmtMoney(r.amount)}</span></div>`).join('')}
    </div>
    <div class="flex mt-16 flex-wrap">
      ${num(s.creditRemaining, 0) > 0 ? `<button class="btn btn-gold" id="detail-receive" type="button">${icon('wallet')} دریافت طلب نسیه</button>` : ''}
      <button class="btn btn-outline" id="detail-edit-pay" type="button" title="جابه‌جایی بین نقدی و کارت‌خوان">${icon('edit')} اصلاح نقدی/کارت‌خوان</button>
      <button class="btn btn-outline" id="detail-print" type="button">${icon('pdf')} چاپ فاکتور</button>
      <button class="btn btn-outline" id="detail-pdf" type="button">${icon('pdf')} خروجی PDF فاکتور</button>
    </div>`;

  const modal = openModal({ title: `جزئیات فروش ${toFa(s.id.slice(-6))}`, content, size: 'wide' });
  modal.body.querySelector('#detail-receive')?.addEventListener('click', () => {
    modal.close();
    receiveModal((state?.sales || []).find((x) => x.id === s.id) || s);
  });
  modal.body.querySelector('#detail-edit-pay')?.addEventListener('click', () => {
    paymentEditModal((state?.sales || []).find((x) => x.id === s.id) || s, () => {
      modal.close();
      showSaleDetail((state?.sales || []).find((x) => x.id === s.id) || s);
    });
  });
  modal.body.querySelector('#detail-print')?.addEventListener('click', () => {
    try {
      printReceipt((state?.sales || []).find((x) => x.id === s.id) || s);
      toast('پنجره چاپ باز شد');
    } catch (e) { toast(e.message || 'خطا در چاپ فاکتور', 'error'); }
  });
  modal.body.querySelector('#detail-pdf')?.addEventListener('click', async () => {
    try {
      toast('در حال ساخت فاکتور…', 'info', 2500);
      await exportReceipt((state?.sales || []).find((x) => x.id === s.id) || s);
      toast('فاکتور PDF ساخته شد');
    } catch (e) { toast(e.message || 'خطا در ساخت فاکتور', 'error'); }
  });
}
