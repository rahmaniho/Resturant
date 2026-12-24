/* ============================================================
   برگهٔ پیش‌فاکتور — A4 برنددار، کاملاً شخصی‌سازی‌شده
   (فروشنده از تنظیمات + خریدار دلخواه + اقلام آزاد + شروط سفارشی)
   ============================================================ */

import { getSettings } from './settings.js';
import {
  fmtMoney, fmtDateLong, weekdayOf, fmtDate, toFa, num, escapeHtml, todayJalali,
} from './utils.js';
import { numberToPersianWords } from './officialInvoice.js';
import { statusLabel } from '../services/proformaService.js';

const STATUS_BADGE = { draft: 'پیش‌نویس', sent: 'ارسال‌شده', approved: 'تأییدشده', converted: 'تبدیل به فروش' };

/**
 * @param {object} pf سند پیش‌فاکتور (از proformaService)
 * @returns {HTMLElement} المان detach‌شده .oi-sheet
 */
export function buildProformaDocument(pf) {
  const s = getSettings();
  const brand = s.restaurantName || 'صبحانه‌سرای آفتاب';
  const logo = s.restaurantLogo || './icons/logo.png';
  const stamp = s.restaurantStamp || '';
  const buyer = pf.buyer || {};
  const isCompany = buyer.type !== 'person';
  const items = pf.lines || [];

  const el = document.createElement('div');
  el.className = 'oi-sheet';
  el.setAttribute('data-proforma', String(pf.number || ''));

  const partyBox = (title, rows) => `
    <div class="oi-party">
      <div class="oi-party-title">${title}</div>
      <dl class="oi-party-rows">${rows}</dl>
    </div>`;
  const row = (label, value, ltr = false) => (value
    ? `<div class="oi-pr"><dt>${label}</dt><dd${ltr ? ' dir="ltr"' : ''}>${value}</dd></div>`
    : '');

  const itemRows = items.map((i, idx) => `
      <tr>
        <td class="oi-c-num">${toFa(idx + 1)}</td>
        <td class="oi-c-desc">${escapeHtml(i.name || '—')}${i.lineNote ? `<div class="oi-line-note">${escapeHtml(i.lineNote)}</div>` : ''}</td>
        <td class="oi-c-num">${toFa(num(i.qty, 0))}</td>
        <td class="oi-c-num">${escapeHtml(i.unit || 'عدد')}</td>
        <td class="oi-c-num" dir="ltr">${fmtMoney(i.unitPrice)}</td>
        <td class="oi-c-num" dir="ltr">${fmtMoney(i.total)}</td>
      </tr>`).join('');

  const docTitle = escapeHtml(pf.title || 'پیش‌فاکتور');
  const payable = num(pf.payable, 0);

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
          <div class="oi-title">${docTitle}</div>
          <div class="oi-no">شماره: <b dir="ltr">${String(pf.number ?? '—')}</b></div>
          <div class="oi-meta">تاریخ صدور: ${fmtDateLong(pf.date || todayJalali())} (${weekdayOf(pf.date || todayJalali())})</div>
          <div class="oi-meta">اعتبار تا: ${escapeHtml(fmtDateLong(pf.validUntil || pf.date))} (${escapeHtml(weekdayOf(pf.validUntil || pf.date))})</div>
          <div class="oi-meta">وضعیت: ${escapeHtml(STATUS_BADGE[pf.status] || statusLabel(pf.status))}</div>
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
        ${partyBox(isCompany ? 'خریدار (سازمانی / شرکت)' : 'خریدار (شخص)', [
          row(isCompany ? 'نام شرکت / سازمان' : 'نام و نام خانوادگی', escapeHtml(buyer.name || '—')),
          row('شخص رابط', escapeHtml(buyer.contactName || '')),
          row('تلفن', escapeHtml(buyer.phone || ''), true),
          row('نشانی', escapeHtml(buyer.address || '')),
          row('کد ملی / شناسه ملی', escapeHtml(buyer.nationalId || ''), true),
          row('کد / شناسه اقتصادی', escapeHtml(buyer.economicId || ''), true),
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
        <tbody>${itemRows || '<tr><td colspan="6" class="oi-empty">اقلامی ثبت نشده</td></tr>'}</tbody>
      </table>

      <section class="oi-bottom">
        <div class="oi-words">
          <b>مبلغ قابل پرداخت به حروف:</b>
          <span>${numberToPersianWords(payable)} تومان</span>
        </div>
        <div class="oi-totals">
          <div class="oi-t-row"><span>جمع کل اقلام</span><b dir="ltr">${fmtMoney(pf.subtotal)} تومان</b></div>
          ${num(pf.discount, 0) > 0 ? `<div class="oi-t-row oi-neg"><span>تخفیف</span><b dir="ltr">−${fmtMoney(num(pf.discount, 0))} تومان</b></div>` : ''}
          <div class="oi-t-row"><span>مبلغ خالص</span><b dir="ltr">${fmtMoney(pf.net)} تومان</b></div>
          ${pf.vatEnabled && num(pf.vatRate, 0) > 0 ? `<div class="oi-t-row"><span>ارزش افزوده (${toFa(pf.vatRate)}٪) — افزوده به مبلغ</span><b dir="ltr">+${fmtMoney(pf.vat)} تومان</b></div>` : ''}
          <div class="oi-t-row oi-grand"><span>مبلغ قابل پرداخت</span><b dir="ltr">${fmtMoney(payable)} تومان</b></div>
        </div>
      </section>

      ${pf.paymentTerms ? `<section class="oi-pay"><b>شرایط پرداخت:</b>
        <div class="oi-line-block">${escapeHtml(pf.paymentTerms)}</div>
      </section>` : ''}
      ${pf.terms ? `<section class="oi-pay"><b>شروط و ملاحظات:</b>
        <div class="oi-line-block" style="white-space:pre-line">${escapeHtml(pf.terms)}</div>
      </section>` : ''}
      ${pf.note ? `<section class="oi-pay"><b>توضیحات:</b>
        <div class="oi-line-block">${escapeHtml(pf.note)}</div>
      </section>` : ''}

      <section class="oi-signs">
        <div class="oi-sign">${stamp ? `<img class="oi-stamp" src="${escapeHtml(stamp)}" alt="مهر و امضا" />` : ''}<div class="oi-sign-line"></div>امضا و مهر فروشنده</div>
        <div class="oi-sign"><div class="oi-sign-line"></div>امضا و مهر خریدار</div>
      </section>

      <footer class="oi-foot">
        ${escapeHtml(pf.footerNote || `این پیش‌فاکتور تا تاریخ ${fmtDate(pf.validUntil || pf.date)} اعتبار دارد و پس از آن اطلاعات قیمت و موجودی ممکن است تغییر کند.`)}
        — ${escapeHtml(brand)}${pf.number != null ? ` — پیش‌فاکتور شماره ${String(pf.number)}` : ''}
      </footer>
    </div>`;
  return el;
}

/** چاپ پیش‌فاکتور (یک برگه A4) */
export async function printProforma(pf) {
  const el = buildProformaDocument(pf);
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
  return pf.number;
}

/** دانلود PDF پیش‌فاکتور */
export async function exportProformaPdf(pf) {
  const el = buildProformaDocument(pf);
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
      `proforma-${pf.number}-${pf.date || todayJalali()}.pdf`,
      { title: pf.title || 'پیش‌فاکتور', width: 794, margin: 8 },
    );
  } finally {
    host.remove();
  }
  return pf.number;
}
