/* ============================================================
   سرویس پیش‌فاکتور — صدور سند پیشنهادی برای مشتریان (سازمانی/عادی)
   سری شمارهٔ مستقل (فقط عدد، پشت سرهم از ۱) + ذخیره و تبدیل به فروش
   ============================================================ */

import * as db from '../core/db.js';
import { uid, num, todayJalali, addDaysJalali, nowTime, roundToman } from '../core/utils.js';
import { getSettings, saveSettings } from '../core/settings.js';

/** وضعیت‌های پیش‌فاکتور */
export const PROFORMA_STATUS = [
  { value: 'draft', label: 'پیش‌نویس' },
  { value: 'sent', label: 'ارسال‌شده' },
  { value: 'approved', label: 'تأییدشده' },
  { value: 'converted', label: 'تبدیل به فروش' },
];

export function statusLabel(status) {
  return PROFORMA_STATUS.find((s) => s.value === status)?.label || 'پیش‌نویس';
}

/** محاسبه محتوای مالی پیش‌فاکتور (جمع اقلام − تخفیف + ارزش افزوده افزوده) */
export function computeTotals({ items = [], discount = 0, vatEnabled = false, vatRate = 9 }) {
  const lines = (items || []).map((it) => {
    const qty = num(it.qty, 0);
    const unitPrice = roundToman(num(it.unitPrice, 0));
    return { ...it, qty, unitPrice, total: roundToman(qty * unitPrice) };
  });
  const subtotal = roundToman(lines.reduce((a, l) => a + l.total, 0));
  const disc = roundToman(Math.max(0, num(discount, 0)));
  if (disc > subtotal) throw new Error('تخفیف از جمع کل اقلام بیشتر است');
  const net = subtotal - disc;
  const rate = vatEnabled ? Math.min(100, Math.max(0, Math.round(num(vatRate, 0)))) : 0;
  const vat = rate > 0 && net > 0 ? roundToman((net * rate) / 100) : 0;
  return { lines, subtotal, discount: disc, net, vat, rate, payable: net + vat };
}

/** اعتبارسنجی ورودی پیش‌فاکتور و ساخت سند نرمال‌شده (بدون ذخیره) */
export function normalizeProformaInput(input = {}) {
  const buyerRaw = input.buyer || {};
  const name = String(buyerRaw.name || '').trim();
  if (!name) throw new Error('نام خریدار (شرکت یا شخص) را وارد کنید');
  const items = (input.items || [])
    .map((it) => ({
      name: String(it.name || '').trim(),
      qty: num(it.qty, 0),
      unit: String(it.unit || 'عدد').trim() || 'عدد',
      unitPrice: roundToman(num(it.unitPrice, 0)),
      lineNote: String(it.lineNote || '').trim(),
    }))
    .filter((it) => it.name || it.qty || it.unitPrice);
  if (!items.length) throw new Error('حداقل یک قلم در پیش‌فاکتور وارد کنید');
  for (const it of items) {
    if (!it.name) throw new Error('نام قلم را کامل کنید');
    if (!(it.qty > 0)) throw new Error(`تعداد/مقدار «${it.name}» باید بزرگ‌تر از صفر باشد`);
    if (it.unitPrice < 0) throw new Error(`قیمت واحد «${it.name}» نمی‌تواند منفی باشد`);
  }
  const date = String(input.date || todayJalali()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('تاریخ صدور نامعتبر است (مثال: 1405-09-21)');
  const validityDays = Math.max(1, Math.round(num(input.validityDays, getSettings().proformaValidityDays || 7)));
  const validUntil = String(input.validUntil || '').trim() || addDaysJalali(date, validityDays);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) throw new Error('تاریخ اعتبار نامعتبر است (مثال: 1405-09-28)');
  if (validUntil < date) throw new Error('مهلت اعتبار نمی‌تواند قبل از تاریخ صدور باشد');

  const vatEnabled = input.vatEnabled !== false ? true : false; // پیش‌فرض روشن (قابل خاموش‌شدن)
  const vatRate = num(input.vatRate, getSettings().vatRate ?? 9);
  const discount = num(input.discount, 0);
  const totals = computeTotals({ items, discount, vatEnabled, vatRate });

  const status = PROFORMA_STATUS.some((s) => s.value === input.status) && input.status !== 'converted'
    ? input.status
    : 'draft';

  return {
    title: String(input.title || 'پیش‌فاکتور').trim() || 'پیش‌فاکتور',
    date,
    validityDays,
    validUntil,
    buyer: {
      type: buyerRaw.type === 'person' ? 'person' : 'company',
      name,
      phone: String(buyerRaw.phone || '').trim(),
      address: String(buyerRaw.address || '').trim(),
      nationalId: String(buyerRaw.nationalId || '').trim(),
      economicId: String(buyerRaw.economicId || '').trim(),
      contactName: String(buyerRaw.contactName || '').trim(),
    },
    lines: totals.lines,
    subtotal: totals.subtotal,
    discount: totals.discount,
    net: totals.net,
    vatEnabled,
    vatRate: totals.rate,
    vat: totals.vat,
    payable: totals.payable,
    paymentTerms: String(input.paymentTerms || '').trim(),
    note: String(input.note || '').trim(),
    terms: String(input.terms ?? getSettings().proformaTerms ?? '').trim(),
    footerNote: String(input.footerNote ?? getSettings().proformaFooterNote ?? '').trim(),
    status,
  };
}

/** فهرست پیش‌فاکتورها — جدیدترین شماره اول */
export async function listProformas() {
  const rows = await db.getAll('proformas');
  return rows.sort((a, b) => num(b.number, 0) - num(a.number, 0));
}

export async function getProforma(id) {
  const pf = await db.get('proformas', id);
  if (!pf) throw new Error('پیش‌فاکتور یافت نشد');
  return pf;
}

/** ثبت پیش‌فاکتور جدید — شماره از سری مستقل (فقط عدد، پشت سرهم) اختصاص می‌یابد */
export async function createProforma(input) {
  const norm = normalizeProformaInput(input);
  const s = getSettings();
  const number = Number.isInteger(s.nextProformaNo) && s.nextProformaNo >= 1 ? s.nextProformaNo : 1;
  saveSettings({ nextProformaNo: number + 1 });
  const pf = {
    id: uid('pf'),
    number,
    ...norm,
    convertedSaleId: null,
    convertedAt: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await db.put('proformas', pf);
  await db.logHistory({ entity: 'proformas', entityId: pf.id, action: 'create', after: pf });
  return pf;
}

/** ویرایش پیش‌فاکتور — شماره سند ثابت می‌ماند؛ «تبدیل‌شده» قابل ویرایش نیست */
export async function updateProforma(id, input) {
  const before = await getProforma(id);
  if (before.status === 'converted') throw new Error('پیش‌فاکتوری که به فروش تبدیل شده قابل ویرایش نیست');
  const norm = normalizeProformaInput(input);
  const after = { ...before, ...norm, number: before.number, id: before.id, updatedAt: Date.now() };
  await db.put('proformas', after);
  await db.logHistory({ entity: 'proformas', entityId: id, action: 'update', before, after });
  return after;
}

/** حذف پیش‌فاکتور — «تبدیل‌شده» حذف نمی‌شود (مرجع سند فروش است) */
export async function removeProforma(id) {
  const before = await getProforma(id);
  if (before.status === 'converted') throw new Error('این پیش‌فاکتور به فروش تبدیل شده و حذف نمی‌شود');
  await db.del('proformas', id);
  await db.logHistory({ entity: 'proformas', entityId: id, action: 'delete', before });
  return true;
}

/** تغییر وضعیت دستی (پیش‌نویس/ارسال‌شده/تأییدشده) */
export async function setProformaStatus(id, status) {
  if (!PROFORMA_STATUS.some((s) => s.value === status)) throw new Error('وضعیت نامعتبر است');
  if (status === 'converted') return markConverted(id, null);
  const before = await getProforma(id);
  if (before.status === 'converted') throw new Error('پیش‌فاکتور تبدیل‌شده تغییر وضعیت نمی‌دهد');
  const after = { ...before, status, updatedAt: Date.now() };
  await db.put('proformas', after);
  return after;
}

/** علامت‌زدن به «تبدیل به فروش» (پس از ثبت فروش از روی پیش‌فاکتور) */
export async function markConverted(id, saleId = null) {
  const before = await getProforma(id);
  if (before.status === 'converted') return before;
  const after = { ...before, status: 'converted', convertedSaleId: saleId || null, convertedAt: Date.now(), updatedAt: Date.now() };
  await db.put('proformas', after);
  await db.logHistory({ entity: 'proformas', entityId: id, action: 'update', before, after, note: 'تبدیل به فروش' });
  return after;
}
