/* ============================================================
   گزارش تراکنش‌ها — ردیف‌های یکپارچهٔ همه تراکنش‌ها
   + تغییر «به کدام حساب رفته» برای تراکنش‌های قابل ویرایش
   ============================================================
   حساب‌ها:
     cash                صندوق (نقدی)
     bank                حساب بانکی (واریز کارت‌خوان/انتقال)
     credit              نسیه (طلب از مشتری) — تعهدی
     supplier-debt        بدهی به تأمین‌کننده — تعهدی
     partner:capital     شریک — آوردهٔ سرمایه
     partner:loan        شریک — قرض شریک
     term:<id>           کارت‌خوان مشخص (از تنظیمات «کارت‌خوان‌ها»)
   فروش و تعهدی‌ها تغییرپذیر نیستند (اسناد مالی‌اند)؛ بقیه با حفظ
   هم‌ترازی ماندهٔ دخل/حساب شریک قابل ویرایش‌اند.
   ============================================================ */

import * as db from '../core/db.js';
import { getSettings } from '../core/settings.js';
import { num, roundToman, nowTime, uid } from '../core/utils.js';
import { receiptMethodLabel, CREDIT_RECEIPT_METHODS } from './salesService.js';
import { ENTRY_TYPES } from './partnerService.js';

export const ACCOUNT_CASH = 'cash';
export const ACCOUNT_BANK = 'bank';
export const ACCOUNT_CREDIT = 'credit';
export const ACCOUNT_SUPPLIER_DEBT = 'supplier-debt';
export const TERM_PREFIX = 'term:';
export const termAccountId = (id) => `${TERM_PREFIX}${id}`;
export const partnerAccountId = (type) => (type === 'loan' ? 'partner:loan' : 'partner:capital');

/** برچسب حساب از شناسه (با توجه به کارت‌خوان‌های تعریف‌شده در تنظیمات) */
export function accountLabel(id, terminals = null) {
  const terms = terminals || getSettings().cardTerminals || [];
  switch (id) {
    case ACCOUNT_CASH: return 'صندوق (نقدی)';
    case ACCOUNT_BANK: return 'حساب بانکی';
    case ACCOUNT_CREDIT: return 'نسیه (طلب از مشتری)';
    case ACCOUNT_SUPPLIER_DEBT: return 'بدهی به تأمین‌کننده';
    case 'partner:capital': return 'شریک — آوردهٔ سرمایه';
    case 'partner:loan': return 'شریک — قرض شریک';
    default:
      if (String(id).startsWith(TERM_PREFIX)) {
        const t = terms.find((x) => termAccountId(x.id) === id);
        return t ? t.name : 'کارت‌خوان';
      }
      return '—';
  }
}

const numOr = num;

/**
 * ساخت ردیف‌های یکپارچهٔ تراکنش‌ها از همهٔ منابع داده.
 * @param {{from?:string,to?:string,type?:string,account?:string,search?:string}} filters
 */
export async function listTransactions(filters = {}) {
  const { from = '', to = '', type = '', account = '', search = '' } = filters;
  const terminals = getSettings().cardTerminals || [];
  const label = (id) => accountLabel(id, terminals);
  const [sales, expenses, purchases, cashEntries, partnerEntries] = await Promise.all([
    db.getAll('sales'), db.getAll('expenses'), db.getAll('purchases'),
    db.getAll('cashEntries'), db.getAll('partnerEntries'),
  ]);

  const rows = [];
  const inRange = (d) => (!from || d >= from) && (!to || d <= to);

  // ---------- فروش‌ها: هر سهم پرداخت یک ردیف ----------
  for (const s of sales) {
    if (!inRange(s.date)) continue;
    const base = {
      date: s.date, time: s.time || '', ts: s.ts || 0,
      typeGroup: 'sale', kind: 'sale',
      counterparty: s.customer?.name || '',
      description: `${(s.items || []).length} قلم — فاکتور ${s.officialNo != null ? s.officialNo : '—'}`,
      refId: s.id, editable: false, money: true,
    };
    const cashAmt = numOr(s.payments?.cash, 0);
    const cardAmt = numOr(s.payments?.card, 0);
    const creditAmt = numOr(s.payments?.credit, 0);
    if (cashAmt > 0) rows.push({ ...base, id: `sale:${s.id}:cash`, part: 'cash', title: 'فروش — نقدی', amount: cashAmt, direction: 'in', accountId: ACCOUNT_CASH, accountLabel: label(ACCOUNT_CASH) });
    if (cardAmt > 0) {
      const splits = (s.cardSplits && s.cardSplits.length)
        ? s.cardSplits
        : [{ id: s.cardTerminal?.id || '', name: s.cardTerminal?.name || '', amount: cardAmt }];
      for (const sp of splits) {
        const hasTerm = sp.id && sp.id !== '';
        const acc = hasTerm ? termAccountId(sp.id) : ACCOUNT_BANK;
        rows.push({
          ...base, id: `sale:${s.id}:card:${sp.id || 'bank'}`, part: 'card',
          title: 'فروش — کارت‌خوان',
          description: `کارت‌خوان ${sp.name || '(بدون دستگاه ثبت‌شده)'} — ${(s.items || []).length} قلم`,
          amount: numOr(sp.amount, 0), direction: 'in',
          accountId: acc, accountLabel: hasTerm ? label(acc) : 'کارت‌خوان (دستگاه نامشخص)',
        });
      }
    }
    if (creditAmt > 0) rows.push({ ...base, id: `sale:${s.id}:credit`, part: 'credit', title: 'فروش — نسیه', amount: creditAmt, direction: 'in', accountId: ACCOUNT_CREDIT, accountLabel: label(ACCOUNT_CREDIT), money: false, badge: 'تعهدی' });
  }

  // ---------- هزینه‌ها (اسناد دارای منبع پرداخت) ----------
  for (const e of expenses) {
    if (!inRange(e.date)) continue;
    const viaBank = e.source === 'card';
    rows.push({
      id: `expense:${e.id}`, refId: e.id, date: e.date, time: e.time || '', ts: e.ts || 0,
      typeGroup: 'expense', kind: 'expense', title: 'هزینه',
      description: `${e.category}${e.description ? ` — ${e.description}` : ''}`,
      counterparty: '', amount: numOr(e.amount, 0), direction: 'out',
      accountId: viaBank ? ACCOUNT_BANK : ACCOUNT_CASH,
      accountLabel: label(viaBank ? ACCOUNT_BANK : ACCOUNT_CASH),
      editable: true, sourceKind: 'expense', money: true,
    });
  }

  // ---------- خریدها (منبع تأمین مالی ثبت‌شده) ----------
  const PUR_ACC = { cash: ACCOUNT_CASH, bank: ACCOUNT_BANK, 'personal-capital': 'partner:capital', 'personal-loan': 'partner:loan' };
  for (const p of purchases) {
    if (!inRange(p.date)) continue;
    const acc = PUR_ACC[p.paymentSource] || ACCOUNT_CASH;
    const paidAmount = numOr(p.paid, 0);
    if (paidAmount > 0) {
      rows.push({
        id: `purchase:${p.id}`, refId: p.id, date: p.date, time: p.time || '', ts: p.ts || 0,
        typeGroup: 'purchase', kind: 'purchase', title: 'خرید کالا',
        description: `از ${p.supplierName || '—'} — ${(p.lines || []).length} قلم${p.paymentSource === 'bank' ? ' (تأمین از حساب بانکی)' : p.paymentSource && p.paymentSource !== 'cash' ? ' (تأمین از حساب شریک)' : ''}`,
        counterparty: p.supplierName || '',
        amount: paidAmount,
        direction: 'out',
        accountId: acc, accountLabel: label(acc),
        editable: true, sourceKind: 'purchase', money: true,
      });
    }
    if (numOr(p.remaining, 0) > 0) {
      rows.push({
        id: `purchase:${p.id}:debt`, refId: p.id, date: p.date, time: p.time || '', ts: (p.ts || 0) + 1,
        typeGroup: 'purchase', kind: 'purchaseDebt', title: 'مانده بدهی خرید',
        description: `به ${p.supplierName || '—'} (نسیه)`,
        counterparty: p.supplierName || '',
        amount: numOr(p.remaining, 0), direction: 'out',
        accountId: ACCOUNT_SUPPLIER_DEBT, accountLabel: label(ACCOUNT_SUPPLIER_DEBT),
        editable: false, money: false, badge: 'تعهدی',
      });
    }
  }

  // ---------- اسناد صندوق (همه انواع) ----------
  // اسناد متصل به فروش/هزینه/خرید از خودِ سند اصلی ساخته شده‌اند
  for (const e of cashEntries) {
    if (!inRange(e.date)) continue;
    if (e.refType === 'sale' || e.refType === 'saleCard') continue; // از روی سند فروش ساخته شد
    if (e.refType === 'expense' || e.refType === 'purchase') continue; // از روی سند اصلی ساخته شد
    if (e.refType === 'partner') continue; // از روی حرکت شریک ساخته می‌شود
    if (e.expenseId) continue; // پیوند قدیمی به سند هزینه
    const direction = e.type === 'in' ? 'in' : 'out';
    const base = {
      id: `cash:${e.id}`, refId: e.id, date: e.date, time: e.time || '', ts: e.ts || 0,
      direction, amount: numOr(e.amount, 0), money: true, editable: true, sourceKind: 'simpleFlag',
      description: e.description || e.category || '', counterparty: '',
    };
    const excluded = !!e.excludeFromCashbox;
    if (e.refType === 'creditPayment') {
      const method = CREDIT_RECEIPT_METHODS.some((m) => m.value === e.method) ? e.method : 'cash';
      const acc = method === 'cash' ? ACCOUNT_CASH : ACCOUNT_BANK;
      rows.push({
        ...base, kind: 'creditPayment', typeGroup: 'receipt', title: 'دریافت از مشتری',
        description: e.description || 'وصول طلب نسیه',
        accountId: acc, accountLabel: method === 'cash' ? label(ACCOUNT_CASH) : method === 'card' ? 'کارت‌خوان (واریز به دستگاه)' : 'انتقال به حساب بانکی',
        sourceKind: 'creditPayment', method,
      });
    } else if (e.refType === 'supplierPayment') {
      rows.push({ ...base, kind: 'supplierPayment', typeGroup: 'payment', title: 'پرداخت به تأمین‌کننده', accountId: excluded ? ACCOUNT_BANK : ACCOUNT_CASH, accountLabel: label(excluded ? ACCOUNT_BANK : ACCOUNT_CASH) });
    } else if (e.refType === 'staffPayment') {
      rows.push({ ...base, kind: 'staffPayment', typeGroup: 'payment', title: 'حقوق و دستمزد', accountId: excluded ? ACCOUNT_BANK : ACCOUNT_CASH, accountLabel: label(excluded ? ACCOUNT_BANK : ACCOUNT_CASH) });
    } else if (e.refType === 'initial') {
      rows.push({ ...base, kind: 'initial', typeGroup: 'initial', title: 'سرمایهٔ اولیهٔ صندوق', accountId: ACCOUNT_CASH, accountLabel: label(ACCOUNT_CASH), editable: false });
    } else if (e.refType === 'manual') {
      rows.push({ ...base, kind: 'manual', typeGroup: 'manual', title: 'ثبت دستی صندوق', description: `${e.category || 'دستی'} — ${e.description || ''}`.trim(), accountId: excluded ? ACCOUNT_BANK : ACCOUNT_CASH, accountLabel: label(excluded ? ACCOUNT_BANK : ACCOUNT_CASH) });
    } else {
      rows.push({ ...base, kind: e.refType || 'other', typeGroup: 'other', title: e.category || 'سایر', accountId: excluded ? ACCOUNT_BANK : ACCOUNT_CASH, accountLabel: label(excluded ? ACCOUNT_BANK : ACCOUNT_CASH) });
    }
  }

  // ---------- حرکات شریک (غیر خرید) ----------
  for (const pe of partnerEntries) {
    if (pe.refType === 'purchase') continue; // از منظر خرید نمایش داده می‌شود
    if (!inRange(pe.date)) continue;
    const def = ENTRY_TYPES[pe.type] || {};
    const cashDir = def.cash === 'out' ? 'out' : 'in';
    rows.push({
      id: `partner:${pe.id}`, refId: pe.id, date: pe.date || '', time: pe.time || '', ts: pe.ts || 0,
      typeGroup: 'partner', kind: 'partner', title: `شریک: ${pe.label || pe.type}`,
      description: `${pe.partnerName || ''}${pe.note ? ` — ${pe.note}` : ''}`,
      counterparty: pe.partnerName || '',
      amount: numOr(pe.amount, 0), direction: cashDir,
      accountId: partnerAccountId(pe.type), accountLabel: label(partnerAccountId(pe.type)),
      editable: false, money: !!def.cash, badge: def.cash ? '' : 'سهم/غیرعملیاتی',
    });
  }

  // ---------- فیلترها ----------
  let out = rows;
  if (type) out = out.filter((r) => r.typeGroup === type);
  if (account) out = out.filter((r) => r.accountId === account);
  if (search) {
    const q = String(search).trim().toLowerCase();
    out = out.filter((r) => [r.title, r.description, r.accountLabel, r.counterparty, r.kind]
      .some((v) => String(v || '').toLowerCase().includes(q)));
  }
  out.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.ts || 0) - (a.ts || 0));

  const summable = out.filter((r) => r.money !== false);
  const totalIn = roundToman(summable.filter((r) => r.direction === 'in').reduce((a, r) => a + r.amount, 0));
  const totalOut = roundToman(summable.filter((r) => r.direction === 'out').reduce((a, r) => a + r.amount, 0));

  return {
    rows: out,
    totals: { totalIn, totalOut, net: roundToman(totalIn - totalOut), count: out.length },
  };
}

/** گزینه‌های حساب برای فیلتر و مودال ویرایش */
export function accountOptions({ forEdit = false } = {}) {
  const terminals = getSettings().cardTerminals || [];
  const opts = [
    { value: '', label: 'همه حساب‌ها' },
    { value: ACCOUNT_CASH, label: 'صندوق (نقدی)' },
    { value: ACCOUNT_BANK, label: 'حساب بانکی' },
    ...terminals.map((t) => ({ value: termAccountId(t.id), label: t.name })),
    { value: ACCOUNT_CREDIT, label: 'نسیه (طلب از مشتری)' },
    { value: ACCOUNT_SUPPLIER_DEBT, label: 'بدهی به تأمین‌کننده' },
    { value: 'partner:capital', label: 'شریک — آوردهٔ سرمایه' },
    { value: 'partner:loan', label: 'شریک — قرض شریک' },
  ];
  return forEdit ? opts.filter((o) => o.value !== '') : opts;
}

/** گزینه‌های حساب قابل‌انتخاب هنگام ویرایش هر منبع */
export function editableAccountOptions(row) {
  if (!row?.editable) return [];
  switch (row.sourceKind) {
    case 'expense':
      return [{ value: 'cash', label: 'صندوق (نقدی)' }, { value: 'bank', label: 'حساب بانکی' }];
    case 'purchase':
      return [
        { value: 'cash', label: 'صندوق (نقدی)' },
        { value: 'bank', label: 'حساب بانکی/کارت' },
        { value: 'partner:capital', label: 'شریک — آوردهٔ سرمایه' },
        { value: 'partner:loan', label: 'شریک — قرض شریک' },
      ];
    case 'creditPayment':
      return CREDIT_RECEIPT_METHODS.map((m) => ({ value: m.value, label: m.label }));
    default: // simpleFlag و سایر اسناد نقدی صندوق
      return [{ value: 'cash', label: 'صندوق (نقدی)' }, { value: 'bank', label: 'حساب بانکی' }];
  }
}

/**
 * تغییر «به کدام حساب رفته» برای یک ردیف.
 * @param {object} row ردیف ساخته‌شده توسط listTransactions
 * @param {string} choice برچسب حساب هدف (بر اساس sourceKind)
 * @param {{partnerId?:string}} extra برای خریدهای شریکی الزامی است
 */
export async function changeAccount(row, choice, extra = {}) {
  if (!row) throw new Error('ردیف نامعتبر است');
  if (!row.editable) throw new Error('این تراکنش سند مالی است و حسابش قابل تغییر نیست');
  const now = Date.now();

  switch (row.sourceKind) {
    case 'expense': {
      const toBank = choice === 'bank';
      const exp = await db.get('expenses', row.refId);
      if (!exp) throw new Error('سند هزینه یافت نشد');
      const ops = [{ store: 'expenses', value: { ...exp, source: toBank ? 'card' : 'cash', updatedAt: now } }];
      await db.writeBatch(ops);
      await db.logHistory({ entity: 'expenses', entityId: exp.id, action: 'update', before: exp, after: { ...exp, source: toBank ? 'card' : 'cash' }, note: toBank ? 'هزینه به حساب بانکی منتقل شد' : 'هزینه به صندوق منتقل شد' });
      return { ok: true };
    }

    case 'purchase': {
      const p = await db.get('purchases', row.refId);
      if (!p) throw new Error('سند خرید یافت نشد');
      const wasPartner = p.paymentSource === 'personal-capital' || p.paymentSource === 'personal-loan';
      const total = numOr(p.total, 0);
      const paid = numOr(p.paid, 0);
      const cash = await db.getAll('cashEntries');
      const linked = cash.find((c) => c.refType === 'purchase' && c.refId === p.id);
      const allPE = await db.getAll('partnerEntries');
      const linkedPE = allPE.find((x) => x.uniqueKey === `purchase:${p.id}` || (x.refType === 'purchase' && x.refId === p.id));

      const ops = [];
      let patch = {};

      if (choice === 'cash') {
        // انتقال به صندوق: حرکت شریک مرتبط بازگردانده و پول از دخل ثبت می‌شود
        patch = { paymentSource: 'cash', partnerId: null, partnerName: null };
        if (linkedPE) ops.push({ store: 'partnerEntries', delete: linkedPE.id });
        if (linked) ops.push({ store: 'cashEntries', value: { ...linked, excludeFromCashbox: false, amount: paid || total } });
        else if (paid > 0) {
          ops.push({ store: 'cashEntries', value: { id: uid('cash'), date: p.date, time: p.time || nowTime(), ts: now, type: 'out', amount: paid, category: 'خرید کالا', description: `پرداخت به ${p.supplierName || '—'}`, refType: 'purchase', refId: p.id } });
        }
      } else if (choice === 'bank') {
        // انتقال به حساب بانکی: مبلغ را بانک می‌پردازد؛ سند دخل (در صورت وجود) از دخل خارج می‌شود
        patch = { paymentSource: 'bank', partnerId: null, partnerName: null };
        if (linkedPE) ops.push({ store: 'partnerEntries', delete: linkedPE.id });
        if (linked) ops.push({ store: 'cashEntries', value: { ...linked, excludeFromCashbox: true } });
      } else if (choice === 'partner:capital' || choice === 'partner:loan') {
        const partnerId = String(extra.partnerId || '').trim();
        if (!partnerId) throw new Error('شریکی که مبلغ به حساب او می‌رود را انتخاب کنید');
        const partner = await db.get('partners', partnerId);
        if (!partner) throw new Error('شریک یافت نشد');
        const isLoan = choice === 'partner:loan';
        const type = isLoan ? 'loan' : 'capital';
        patch = { paymentSource: isLoan ? 'personal-loan' : 'personal-capital', partnerId: partner.id, partnerName: partner.name };
        if (wasPartner) {
          // شریک ↔ شریک (یا تغییر نوع سرمایه/وام): فقط ردیف شریک اصلاح می‌شود
          const amount = numOr(linkedPE?.amount, paid || total);
          ops.push({
            store: 'partnerEntries',
            value: {
              id: linkedPE?.id || uid('pe'),
              partnerId: partner.id, partnerName: partner.name,
              type, label: isLoan ? 'وام شریک به کسب‌وکار' : 'آورده (سرمایه)',
              amount, date: p.date, time: p.time || nowTime(), ts: linkedPE?.ts || now,
              note: linkedPE?.note || `خرید انبار${p.supplierName ? ` از ${p.supplierName}` : ''} — ${p.id}`,
              refType: 'purchase', refId: p.id, uniqueKey: `purchase:${p.id}`,
              createdAt: linkedPE?.createdAt || now,
            },
          });
        } else {
          // انتقال بخشِ پرداخت‌شده از دخل/بانک به حساب شریک
          const amount = paid;
          if (amount > 0) {
            ops.push({
              store: 'partnerEntries',
              value: {
                id: linkedPE?.id || uid('pe'),
                partnerId: partner.id, partnerName: partner.name,
                type, label: isLoan ? 'وام شریک به کسب‌وکار' : 'آورده (سرمایه)',
                amount, date: p.date, time: p.time || nowTime(), ts: linkedPE?.ts || now,
                note: `خرید انبار${p.supplierName ? ` از ${p.supplierName}` : ''} — ${p.id}`,
                refType: 'purchase', refId: p.id, uniqueKey: `purchase:${p.id}`,
                createdAt: linkedPE?.createdAt || now,
              },
            });
            // پولی از دخل خارج نمی‌شود چون شریک پرداخته است
            if (linked) ops.push({ store: 'cashEntries', value: { ...linked, excludeFromCashbox: true } });
          } else {
            // خرید کاملاً نسیه بوده؛ انتقال منبع پرداخت فقط روی سند خرید ثبت می‌شود و بدهی تأمین‌کننده سر جایش می‌ماند
            await db.logHistory({ entity: 'purchases', entityId: p.id, action: 'update', before: p, after: { ...p, ...patch }, note: 'تغییر منبع تأمین به شریک (بدون پرداخت نقدی ثبت‌شده)' });
          }
        }
      } else {
        throw new Error('حساب انتخاب‌شده برای خرید معتبر نیست');
      }

      ops.push({ store: 'purchases', value: { ...p, ...patch, updatedAt: now } });
      await db.writeBatch(ops);
      await db.logHistory({ entity: 'purchases', entityId: p.id, action: 'update', before: p, after: { ...p, ...patch }, note: 'تغییر حساب پرداخت خرید' });
      return { ok: true };
    }

    case 'creditPayment': {
      const method = CREDIT_RECEIPT_METHODS.some((m) => m.value === choice) ? choice : 'cash';
      const e = await db.get('cashEntries', row.refId);
      if (!e) throw new Error('سند دریافت یافت نشد');
      const ops = [{
        store: 'cashEntries',
        value: { ...e, method, methodLabel: receiptMethodLabel(method), ts: e.ts },
      }];
      const sale = await db.get('sales', e.refId);
      if (sale?.creditReceipts?.length) {
        const creditReceipts = sale.creditReceipts.map((r) => (r.cashEntryId === e.id ? { ...r, method, methodLabel: receiptMethodLabel(method) } : r));
        ops.push({ store: 'sales', value: { ...sale, creditReceipts, updatedAt: now } });
      }
      await db.writeBatch(ops);
      await db.logHistory({ entity: 'cashEntries', entityId: e.id, action: 'update', before: e, after: { ...e, method }, note: 'تغییر روش دریافت طلب' });
      return { ok: true };
    }

    default: { // simpleFlag — سند نقدی صندوق بین دخل و بانک جابه‌جا می‌شود
      const toBank = choice === 'bank';
      const e = await db.get('cashEntries', row.refId);
      if (!e) throw new Error('سند یافت نشد');
      await db.put('cashEntries', { ...e, excludeFromCashbox: toBank });
      await db.logHistory({ entity: 'cashEntries', entityId: e.id, action: 'update', before: e, after: { ...e, excludeFromCashbox: toBank }, note: toBank ? 'از گردش دخل خارج شد (حساب بانکی)' : 'به گردش دخل برگشت' });
      return { ok: true };
    }
  }
}
