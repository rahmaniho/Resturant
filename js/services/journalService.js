/* ============================================================
   دفتر روزنامه — همه رویدادهای مالی در یک جدول زمانی واحد
   رویدادهای نقدی از «سندهای صندوق» ساخته می‌شوند (جمع آن‌ها همیشه
   با «دخل و صندوق» برابر است)؛ رویدادهای بدون جابه‌جایی پول
   (تعهدات شرکا، طلب نسیه، تقسیم سود) با پرچم «تعهدی» اضافه می‌شوند.
   ============================================================ */

import * as db from '../core/db.js';
import { num, roundToman } from '../core/utils.js';

/** نوع رویداد نقدی از روی دسته/مرجع سند صندوق */
function kindOf(e) {
  const rt = e.refType || '';
  const cat = e.category || '';
  if (rt === 'sale') return 'فروش نقدی';
  if (rt === 'saleCard') return 'فروش کارت‌خوان';
  if (rt === 'creditPayment' || cat.includes('دریافت نسیه')) return 'دریافت نسیه';
  if (rt === 'purchase') return 'خرید کالا';
  if (rt === 'supplierPayment') return 'پرداخت تأمین‌کننده';
  if (rt === 'staffPayment' || cat === 'حقوق') return 'حقوق پرسنل';
  if (rt === 'initial') return 'سرمایه اولیه صندوق';
  if (rt === 'partner') {
    if (cat.includes('آورده') || cat.includes('سرمایه')) return 'آورده شریک';
    if (cat.includes('وام')) return e.type === 'in' ? 'وام شریک' : 'بازپرداخت وام شریک';
    if (cat.includes('برداشت')) return 'برداشت شریک';
    return e.type === 'in' ? 'واریزی شریک' : 'برداشت شریک';
  }
  if (cat.includes('ضایعات')) return 'ضایعات';
  return e.type === 'out' ? 'هزینه' : 'سایر ورودی‌ها';
}

/**
 * ساخت دفتر روزنامه یک بازه (یا کل تاریخ).
 * @param {{from?:string, to?:string}} range 'YYYY-MM-DD' شمسی (شامل هر دو سر؛ null = از ابتدا)
 */
export async function buildJournal({ from = null, to = null } = {}) {
  const [cashEntries, partnerEntries, sales, distributions] = await Promise.all([
    db.getAll('cashEntries'),
    db.getAll('partnerEntries'),
    db.getAll('sales'),
    db.getAll('distributions').catch(() => []),
  ]);

  const inRange = (d) => (!from || d >= from) && (!to || d <= to);
  const byDateTs = (a, b) => String(a.date).localeCompare(String(b.date))
    || (a.ts || 0) - (b.ts || 0)
    || String(a.time || '').localeCompare(String(b.time || ''));

  const rows = [];

  // ۱) اسناد صندوق — اثر نقدی/بانکی واقعی
  for (const e of cashEntries) {
    if (!inRange(e.date)) continue;
    rows.push({
      date: e.date,
      time: e.time || '',
      ts: e.ts || 0,
      kind: kindOf(e),
      description: e.description || e.category || '',
      refType: e.refType || '',
      cashIn: e.type === 'in' ? roundToman(num(e.amount, 0)) : 0,
      cashOut: e.type === 'out' ? roundToman(num(e.amount, 0)) : 0,
      accrual: false,
    });
  }

  // ۲) تعهدات شرکا بدون جابه‌جایی پول (سهم سود/زیان/اصلاح)
  const accrualPartnerTypes = new Set(['profit', 'loss', 'adjust']);
  for (const e of partnerEntries) {
    if (!inRange(e.date)) continue;
    if (!accrualPartnerTypes.has(e.type)) continue; // آورده/وام/برداشت از مسیر صندوق آمده‌اند
    const kind = e.type === 'profit' ? 'تعهد: سهم سود' : e.type === 'loss' ? 'تعهد: سهم زیان' : 'تعهد: اصلاح حساب';
    rows.push({
      date: e.date,
      time: e.time || '',
      ts: e.ts || 0,
      kind,
      description: `${e.partnerName || ''} — ${e.label || kind}${e.note ? ` — ${e.note}` : ''}`,
      refType: 'partner',
      cashIn: 0,
      cashOut: 0,
      accrual: true,
    });
  }

  // ۳) جزء نسیهٔ فروش‌ها (تعهد طلب از مشتری)
  for (const s of sales) {
    if (!inRange(s.date)) continue;
    const credit = num(s.payments?.credit, 0);
    if (credit <= 0) continue;
    rows.push({
      date: s.date,
      time: s.time || '',
      ts: s.ts || 0,
      kind: 'تعهد: طلب نسیه',
      description: `فروش نسیه${s.customer?.name ? ` — ${s.customer.name}` : ''} — مبلغ نسیه ${roundToman(credit)} تومان`,
      refType: 'sale',
      cashIn: 0,
      cashOut: 0,
      accrual: true,
    });
  }

  // ۴) تقسیم سود رسمی + مالیات/اندوختهٔ کسرشده (اسناد مجموعه «distributions»)
  for (const d of distributions) {
    if (!inRange(d.date)) continue;
    for (const r of d.rows || []) {
      rows.push({
        date: d.date,
        time: '',
        ts: d.createdAt || 0,
        kind: d.isLoss ? 'تعهد: سهم زیان تقسیم‌شده' : 'تعهد: سهم سود تقسیم‌شده',
        description: `${r.name} — دوره ${d.from} تا ${d.to} (${d.basis === 'capital' ? 'نسبت سرمایه' : 'درصد سهم'})`,
        refType: 'distribution',
        cashIn: 0,
        cashOut: 0,
        accrual: true,
      });
    }
    if (num(d.tax, 0) > 0 || num(d.reserve, 0) > 0) {
      rows.push({
        date: d.date,
        time: '',
        ts: (d.createdAt || 0) + 1,
        kind: 'تعهد: مالیات و اندوخته',
        description: `دوره ${d.from} تا ${d.to} — مالیات ${roundToman(num(d.tax, 0))} تومان، اندوخته ${roundToman(num(d.reserve, 0))} تومان`,
        refType: 'distribution',
        cashIn: 0,
        cashOut: 0,
        accrual: true,
      });
    }
  }

  rows.sort(byDateTs);
  rows.forEach((r, i) => { r.idx = i + 1; });

  const totalIn = roundToman(rows.reduce((sum, r) => sum + r.cashIn, 0));
  const totalOut = roundToman(rows.reduce((sum, r) => sum + r.cashOut, 0));
  return {
    from: from || (rows[0]?.date ?? ''),
    to: to || (rows[rows.length - 1]?.date ?? ''),
    rows,
    totals: {
      count: rows.length,
      cashCount: rows.filter((r) => !r.accrual).length,
      accrualCount: rows.filter((r) => r.accrual).length,
      in: totalIn,
      out: totalOut,
      net: roundToman(totalIn - totalOut),
    },
  };
}
