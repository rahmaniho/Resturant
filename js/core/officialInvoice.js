/* ============================================================
   فاکتور فروش رسمی — ساخت المان A4، چاپ استاندارد و خروجی PDF
   تایپوگرافی: فونت وزیرمتن (Vazirmatn) + شبکه دقیق A4
   ============================================================ */

import { getSettings, saveSettings } from './settings.js';
import * as db from './db.js';
import {
  fmtMoney, fmtDateLong, weekdayOf, toFa, num, escapeHtml, roundToman,
} from './utils.js';
import { findRegistryCustomer } from '../services/customerService.js';

/* ---------- تبدیل عدد به حروف فارسی (مبلغ به تومان) ---------- */
const W_ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const W_TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const W_TENS = ['', 'ده', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const W_HUNDREDS = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const W_SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون'];

function under1000(n) {
  const parts = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h) parts.push(W_HUNDREDS[h]);
  if (r) {
    if (r < 10) parts.push(W_ONES[r]);
    else if (r < 20) parts.push(W_TEENS[r - 10]);
    else {
      const t = Math.floor(r / 10);
      const o = r % 10;
      if (W_TENS[t]) parts.push(W_TENS[t]);
      if (o) parts.push(W_ONES[o]);
    }
  }
  return parts.join(' و ');
}

/** عدد صحیح (تومان) → متن فارسی؛ مثال: ۱۲۳۴ → «یک هزار و دویست و سی و چهار» */
export function numberToPersianWords(value) {
  let n = Math.floor(Math.abs(num(value, 0)));
  if (n === 0) return 'صفر';
  const groups = [];
  let gi = 0;
  while (n > 0 && gi < W_SCALES.length) {
    const g = n % 1000;
    if (g) groups.unshift([g, W_SCALES[gi]]);
    n = Math.floor(n / 1000);
    gi += 1;
  }
  return groups
    .map(([g, name]) => (name ? `${under1000(g)} ${name}` : under1000(g)))
    .join(' و ');
}

/* ---------- شماره‌گذاری رسمی فاکتورها ---------- */
/**
 * اختصاص شماره رسمی پیوسته به سند فروش (یک بار ثبت می‌شود و ثابت می‌ماند).
 * شماره از تنظیمات (nextOfficialNo) خوانده و پس از صدور یکی می‌شود.
 */
export async function ensureOfficialNo(sale) {
  if (sale && sale.officialNo) return sale.officialNo;
  if (!sale || !sale.id) throw new Error('سند فروش معتبر نیست');
  // اگر قبلاً در پایگاه داده ثبت شده همان شماره برمی‌گردد (ایدمپوتنت)
  const persisted = await db.get('sales', sale.id).catch(() => null);
  if (persisted && persisted.officialNo) {
    sale.officialNo = persisted.officialNo;
    return persisted.officialNo;
  }
  const s = getSettings();
  const next = Number.isInteger(s.nextOfficialNo) && s.nextOfficialNo >= 1000
    ? s.nextOfficialNo
    : 1000;
  saveSettings({ nextOfficialNo: next + 1 });
  const updated = { ...sale, officialNo: next };
  await db.put('sales', updated);
  return next;
}

/* ---------- محاسبات فاکتور ---------- */
/**
 * ارزش افزوده بر مبلغ فاکتور «افزوده» می‌شود (نه محتوی در آن):
 * مبلغ خالص = جمع اقلام − تخفیف  →  ارزش افزوده = خالص × نرخ٪  →  قابل پرداخت = خالص + ارزش افزوده
 */
export function vatBreakdown(net, vatRate) {
  const base = roundToman(Math.max(0, num(net, 0)));
  if (!(vatRate > 0) || !(base > 0)) return { vat: 0, rate: 0, base, payable: base };
  const rate = Math.min(100, Math.round(vatRate));
  const vat = roundToman((base * rate) / 100);
  return { vat, rate, base, payable: base + vat };
}

/* ---------- ساخت المان فاکتور رسمی ---------- */
/**
 * @param {object} sale سند فروش
 * @param {{officialNo?:number}} opts
 * @returns {Promise<HTMLElement>} المان detach شده (خودتان append کنید)
 */
export async function buildOfficialInvoice(sale, opts = {}) {
  const s = getSettings();
  const brand = s.restaurantName || 'صبحانه‌سرای آفتاب';
  const logo = s.restaurantLogo || './icons/logo.png';
  const stamp = s.restaurantStamp || '';
  const officialNo = opts.officialNo ?? sale.officialNo ?? null;
  const vatRate = num(s.vatRate, 9);
  // مبلغ خالص اقلام (پس از تخفیف) — ارزش افزوده روی همین محاسبه و اضافه می‌شود
  const net = num(sale.total, 0);
  const { vat, rate, payable } = vatBreakdown(net, vatRate);

  // خریدار: اطلاعات ثبت‌شده مشتری (آدرس/کدملی) در صورت تطابق
  const buyerReg = await findRegistryCustomer({
    id: sale.customer?.id || '',
    phone: sale.customer?.phone || '',
    name: sale.customer?.name || '',
  }).catch(() => null);
  const buyerName = sale.customer?.name || buyerReg?.name || '—';
  const buyerPhone = sale.customer?.phone || buyerReg?.phone || '';
  const buyerAddress = buyerReg?.address || '';
  const buyerNational = buyerReg?.nationalId || '';

  const el = document.createElement('div');
  el.className = 'oi-sheet';
  el.setAttribute('data-official-invoice', sale.id);

  const partyBox = (title, rows) => `
    <div class="oi-party">
      <div class="oi-party-title">${title}</div>
      <dl class="oi-party-rows">${rows}</dl>
    </div>`;

  const row = (label, value, ltr = false) => (value
    ? `<div class="oi-pr"><dt>${label}</dt><dd${ltr ? ' dir="ltr"' : ''}>${value}</dd></div>`
    : '');

  const items = (sale.items || []).map((i, idx) => {
    const qty = num(i.qty, 1) || 1;
    const unitPrice = num(i.unitPrice, 0) || Math.round(num(i.total, 0) / qty);
    return `
      <tr>
        <td class="oi-c-num">${toFa(idx + 1)}</td>
        <td class="oi-c-desc">${escapeHtml(i.foodName || '—')}</td>
        <td class="oi-c-num">${toFa(qty)}</td>
        <td class="oi-c-num">عدد</td>
        <td class="oi-c-num" dir="ltr">${fmtMoney(unitPrice)}</td>
        <td class="oi-c-num" dir="ltr">${fmtMoney(num(i.total, 0))}</td>
      </tr>`;
  }).join('');

  const payLine = (label, v) => (num(v, 0) > 0
    ? `<span class="oi-pay-item">${label}: <b dir="ltr">${fmtMoney(v)}</b> تومان</span>`
    : '');

  el.innerHTML = `
    <div class="oi-pad">
      <header class="oi-head">
        <div class="oi-brand">
          <img class="oi-logo" src="${escapeHtml(logo)}" alt="" />
          <div class="oi-brand-text">
            <div class="oi-brand-name">${escapeHtml(brand)}</div>
            ${s.restaurantAddress ? `<div class="oi-meta">${escapeHtml(s.restaurantAddress)}</div>` : ''}
            ${s.restaurantPhone ? `<div class="oi-meta" dir="ltr">${escapeHtml(s.restaurantPhone)}</div>` : ''}
            ${s.nationalId ? `<div class="oi-meta">شناسه ملی: <span dir="ltr">${escapeHtml(s.nationalId)}</span></div>` : ''}
            ${s.economicCode ? `<div class="oi-meta">کد اقتصادی: <span dir="ltr">${escapeHtml(s.economicCode)}</span></div>` : ''}
          </div>
        </div>
        <div class="oi-title-block">
          <div class="oi-title">فاکتور فروش رسمی</div>
          <div class="oi-no">شماره: <b dir="ltr">${officialNo != null ? String(officialNo) : '—'}</b></div>
          <div class="oi-meta">تاریخ صدور: ${fmtDateLong(sale.date)} (${weekdayOf(sale.date)})</div>
          <div class="oi-meta">ساعت: <span dir="ltr">${toFa(sale.time || '')}</span></div>
        </div>
      </header>

      <section class="oi-parties">
        ${partyBox('فروشنده', [
          row('نام', escapeHtml(brand)),
          row('نشانی', escapeHtml(s.restaurantAddress || '')),
          row('تلفن', escapeHtml(s.restaurantPhone || ''), true),
          row('شناسه ملی', escapeHtml(s.nationalId || ''), true),
          row('کد اقتصادی', escapeHtml(s.economicCode || ''), true),
        ].join(''))}
        ${partyBox('خریدار', [
          row('نام', escapeHtml(buyerName)),
          row('تلفن', escapeHtml(buyerPhone), true),
          row('نشانی', escapeHtml(buyerAddress)),
          row('کد ملی / شناسه', escapeHtml(buyerNational), true),
        ].join(''))}
      </section>

      <table class="oi-table">
        <thead>
          <tr>
            <th class="oi-c-num">ردیف</th>
            <th>شرح کالا / خدمت</th>
            <th class="oi-c-num">تعداد</th>
            <th class="oi-c-num">واحد</th>
            <th class="oi-c-num">قیمت واحد (تومان)</th>
            <th class="oi-c-num">مبلغ کل (تومان)</th>
          </tr>
        </thead>
        <tbody>${items || '<tr><td colspan="6" class="oi-empty">اقلامی ثبت نشده</td></tr>'}</tbody>
      </table>

      <section class="oi-bottom">
        <div class="oi-words">
          <b>مبلغ قابل پرداخت به حروف:</b>
          <span>${numberToPersianWords(payable)} تومان</span>
        </div>
        <div class="oi-totals">
          <div class="oi-t-row"><span>جمع کل اقلام</span><b dir="ltr">${fmtMoney(num(sale.subtotal, net))} تومان</b></div>
          ${num(sale.discount, 0) > 0 ? `<div class="oi-t-row oi-neg"><span>تخفیف</span><b dir="ltr">−${fmtMoney(num(sale.discount, 0))} تومان</b></div>` : ''}
          <div class="oi-t-row"><span>مبلغ خالص</span><b dir="ltr">${fmtMoney(net)} تومان</b></div>
          ${rate > 0 ? `<div class="oi-t-row"><span>ارزش افزوده (${toFa(rate)}٪) — افزوده به مبلغ</span><b dir="ltr">+${fmtMoney(vat)} تومان</b></div>` : ''}
          <div class="oi-t-row oi-grand"><span>مبلغ قابل پرداخت</span><b dir="ltr">${fmtMoney(payable)} تومان</b></div>
        </div>
      </section>

      <section class="oi-pay">
        <b>شیوه پرداخت:</b>
        ${payLine('نقدی', sale.payments?.cash)}
        ${payLine('کارت‌خوان', sale.payments?.card)}
        ${payLine('نسیه', sale.payments?.credit)}
        ${num(sale.creditRemaining, 0) > 0 ? `<span class="oi-pay-item oi-neg">مانده طلب: <b dir="ltr">${fmtMoney(num(sale.creditRemaining, 0))}</b> تومان</span>` : ''}
        <span class="oi-pay-item">تاریخچه سند: <b dir="ltr">${escapeHtml(String(sale.id))}</b></span>
      </section>

      <section class="oi-signs">
        <div class="oi-sign">${stamp ? `<img class="oi-stamp" src="${escapeHtml(stamp)}" alt="مهر و امضا" />` : ''}<div class="oi-sign-line"></div>امضا و مهر فروشنده</div>
        <div class="oi-sign"><div class="oi-sign-line"></div>امضا و مهر خریدار</div>
      </section>

      <footer class="oi-foot">
        این فاکتور مطابق صورتحساب معاملات تجاری صادر شده است — ${escapeHtml(brand)}
        ${officialNo != null ? ` — شماره فاکتور ${String(officialNo)}` : ''}
      </footer>
    </div>`;
  return el;
}

/* ---------- چاپ ---------- */
export async function printOfficialInvoice(sale) {
  const officialNo = await ensureOfficialNo(sale);
  const el = await buildOfficialInvoice(sale, { officialNo });
  el.id = 'print-root';
  document.body.appendChild(el);
  try {
    if (typeof document.fonts?.ready?.then === 'function') {
      await document.fonts.ready.catch(() => {});
    }
    if (typeof window.print === 'function') window.print();
  } finally {
    el.remove();
  }
  return officialNo;
}

/* ---------- PDF ---------- */
export async function exportOfficialPdf(sale) {
  const officialNo = await ensureOfficialNo(sale);
  const el = await buildOfficialInvoice(sale, { officialNo });
  // نگه‌دارنده پنهان: خود ورق در جریان عادی چیدمان می‌ماند (لازمه رندر دقیق PDF)
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:794px;background:#fff;z-index:-1;pointer-events:none';
  host.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'width:794px;min-width:794px;max-width:none;background:#fff';
  el.classList.add('oi-pdf-sheet');
  host.appendChild(el);
  document.body.appendChild(host);
  try {
    const { exportElementPdf } = await import('./exporters.js');
    await exportElementPdf(
      el,
      `official-factor-${sale.date}-${officialNo}.pdf`,
      { title: 'فاکتور فروش رسمی', width: 794, margin: 8 },
    );
  } finally {
    host.remove();
  }
  return officialNo;
}

/** برچسب وضعیت صدور فاکتور رسمی برای جدول فاکتورها */
export function officialNoText(sale) {
  return sale.officialNo != null ? String(sale.officialNo) : '—';
}
