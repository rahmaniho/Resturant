/* ============================================================
   سرویس فروش — ثبت فروش، بهای تمام‌شده، کسر خودکار انبار
   ============================================================ */

import * as db from '../core/db.js';
import { getRecipe } from './recipeService.js';
import { toBaseQty } from './inventoryService.js';
import { validatePayments } from '../core/money.js';
import { uid, nextTs, num, todayJalali, nowTime, roundToman, normalize } from '../core/utils.js';
import { getSettings, saveSettings } from '../core/settings.js';

/**
 * اختصاص شمارهٔ رسمی فروش (فقط عدد، پشت سرهم).
 * شمارندهٔ بعدی در تنظیمات نگه داشته می‌شود؛ حداقل ۱.
 */
export function takeOfficialNo() {
  const s = getSettings();
  const cur = Number.isInteger(s.nextOfficialNo) && s.nextOfficialNo >= 1 ? s.nextOfficialNo : 1000;
  saveSettings({ nextOfficialNo: cur + 1 });
  return cur;
}

/**
 * مهاجرت یک‌باره: به فروش‌های قدیمی که officialNo ندارند، به ترتیب تاریخ/زمان ثبت
 * شماره اختصاص می‌دهد (بعد از بزرگ‌ترین شمارهٔ موجود / شمارندهٔ تنظیمات).
 * شماره‌های از قبل ثبت‌شده تغییر نمی‌کنند. ایدمپوتنت است (flag در تنظیمات).
 */
export async function backfillOfficialNos() {
  const s = getSettings();
  if (s.officialNoBackfillDone) return { done: true, assigned: 0 };
  const all = await db.getAll('sales');
  const used = all.map((x) => x.officialNo).filter((n) => Number.isInteger(n) && n >= 1);
  let next = Math.max(999, ...used, (Number.isInteger(s.nextOfficialNo) ? s.nextOfficialNo - 1 : 999)) + 1;
  const pending = all
    .filter((x) => !Number.isInteger(x.officialNo) || x.officialNo < 1)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (num(a.ts, 0) - num(b.ts, 0)));
  const ops = [];
  for (const sale of pending) {
    ops.push({ store: 'sales', value: { ...sale, officialNo: next, updatedAt: Date.now() } });
    next += 1;
  }
  if (ops.length) await db.writeBatch(ops);
  saveSettings({ officialNoBackfillDone: true, nextOfficialNo: next });
  return { done: false, assigned: ops.length };
}

/**
 * پاک‌سازی و اعتبارسنجی تفکیک مبلغ کارت‌خوان بین دستگاه‌ها.
 * جمع مبالغ دستگاه‌ها باید دقیقاً برابر مبلغ پرداختی کارت‌خوان باشد.
 * @returns {Array<{id:string, name:string, amount:number}>}
 */
export function normalizeCardSplits(rawSplits, cardAmount) {
  const card = roundToman(num(cardAmount, 0));
  if (card <= 0 || !Array.isArray(rawSplits)) return [];
  const byKey = new Map();
  for (const raw of rawSplits) {
    const name = String(raw?.name || '').trim();
    const amount = roundToman(num(raw?.amount, 0));
    if (amount <= 0) continue;
    const id = String(raw?.id || '');
    const key = id || `name:${name}`;
    const cur = byKey.get(key) || { id, name: name || 'نامشخص', amount: 0 };
    cur.amount += amount;
    if (name) cur.name = name;
    byKey.set(key, cur);
  }
  const splits = [...byKey.values()];
  if (!splits.length) return [];
  const sum = splits.reduce((a, b) => a + b.amount, 0);
  if (Math.abs(sum - card) > 0.5) {
    throw new Error(`جمع مبالغ کارت‌خوان‌ها (${fmtMoneyLocal(sum)}) با مبلغ پرداخت کارت‌خوان (${fmtMoneyLocal(card)}) برابر نیست`);
  }
  return splits;
}

/**
 * ثبت فروش
 * @param {{
 *   date?: string,
 *   items: Array<{foodId:string, qty:number, unitPrice?:number}>,
 *   discount?: number,
 *   payments: {cash?:number, card?:number, credit?:number},
 *   customer?: {name?:string, phone?:string},
 *   cardSplits?: Array<{id?:string, name?:string, amount:number}>,
 *   note?: string
 * }} input
 * @returns {Promise<object>} سند فروش
 */
export async function createSale(input) {
  const date = input.date || todayJalali();
  const rawItems = input.items || [];
  if (!rawItems.length) throw new Error('حداقل یک قلم غذا انتخاب کنید');

  const foods = await db.getAll('foods');
  const foodMap = new Map(foods.map((f) => [f.id, f]));

  // ساخت اقلام با قیمت و بهای تمام‌شده لحظه‌ای
  const items = [];
  const stockOps = [];
  const warnings = [];

  for (const raw of rawItems) {
    // قلم دلخواه خارج از منو — بدون اثر روی انبار و بهای تمام‌شده صفر
    if (raw.custom === true || raw.foodId == null) {
      const cname = String(raw.customName || raw.name || '').trim() || 'قلم دلخواه';
      const cqty = num(raw.qty, 0);
      if (!Number.isInteger(cqty) || cqty <= 0) throw new Error('تعداد باید عدد صحیح مثبت باشد');
      const cprice = roundToman(num(raw.unitPrice, 0));
      if (cprice < 0) throw new Error('قیمت نمی‌تواند منفی باشد');
      items.push({
        foodId: null, foodName: cname, categoryId: null, custom: true,
        qty: cqty, unitPrice: cprice, total: roundToman(cprice * cqty),
        costPerServing: 0, cost: 0,
      });
      continue;
    }
    const food = foodMap.get(raw.foodId);
    if (!food) throw new Error('غذایی در منو یافت نشد؛ منو را بررسی کنید');
    if (food.active === false) throw new Error(`«${food.name}» غیرفعال است`);
    const qty = num(raw.qty, 0);
    if (!Number.isInteger(qty) || qty <= 0) throw new Error('تعداد باید عدد صحیح مثبت باشد');
    const unitPrice = raw.unitPrice != null ? roundToman(raw.unitPrice) : roundToman(food.price);
    if (unitPrice < 0) throw new Error('قیمت نمی‌تواند منفی باشد');

    // بهای تمام‌شده از رسپی
    let costPerServing = 0;
    const recipe = await getRecipe(food.id);
    if (recipe && recipe.items.length) {
      let cost = 0;
      for (const ri of recipe.items) {
        const ing = await db.get('ingredients', ri.ingredientId);
        if (!ing) { warnings.push(`ماده اولیه رسپی «${food.name}» یافت نشد`); continue; }
        const baseQty = toBaseQty(ing, ri.qty, ri.unit);
        cost += baseQty * num(ing.wac, 0);
        // کسر خودکار انبار (مقدار کل = بهای هر پرس × تعداد)
        stockOps.push({
          ing, baseQty, qtySold: qty,
          movement: {
            id: uid('mv'), ingredientId: ing.id, type: 'out',
            qty: -(baseQty * qty), date, time: nowTime(), ts: Date.now(),
            refType: 'sale', refId: null, // refId پس از ساخت sale
            note: `فروش ${food.name} ×${qty}`,
            value: Math.round(baseQty * num(ing.wac, 0) * qty),
          },
        });
      }
      costPerServing = roundToman(cost);
    } else {
      warnings.push(`«${food.name}» رسپی ندارد؛ بهای تمام‌شده صفر ثبت شد`);
    }

    items.push({
      foodId: food.id, foodName: food.name, categoryId: food.categoryId,
      qty, unitPrice, total: roundToman(unitPrice * qty),
      costPerServing, cost: roundToman(costPerServing * qty),
    });
  }

  const subtotal = roundToman(items.reduce((s, i) => s + i.total, 0));
  const discount = roundToman(num(input.discount, 0));
  if (discount < 0) throw new Error('تخفیف نمی‌تواند منفی باشد');
  if (discount > subtotal) throw new Error('تخفیف از مبلغ کل بیشتر است');
  const total = subtotal - discount;

  const pay = validatePayments(total, input.payments || {});
  if (!pay.ok) throw new Error(pay.msg);

  // تفکیک مبلغ کارت‌خوان بین چند دستگاه
  const cardSplits = normalizeCardSplits(input.cardSplits, pay.card);
  const termName = String(input.cardTerminal?.name || '').trim();
  let cardTerminal = null;
  if (pay.card > 0) {
    if (cardSplits.length === 1) cardTerminal = { id: cardSplits[0].id, name: cardSplits[0].name };
    else if (cardSplits.length > 1) cardTerminal = { id: '', name: 'چند کارتخوان' };
    else if (termName) cardTerminal = { id: String(input.cardTerminal.id || ''), name: termName };
  }
  const sale = {
    id: uid('sale'),
    officialNo: takeOfficialNo(),
    date, time: nowTime(), ts: Date.now(),
    cardTerminal,
    cardSplits,
    items, subtotal, discount, total,
    payments: { cash: pay.cash, card: pay.card, credit: pay.credit },
    cogs: roundToman(items.reduce((s, i) => s + i.cost, 0)),
    customer: {
      id: input.customer?.id || null, // شناسه مشتری ثبت‌شده (اگر از فهرست انتخاب شده باشد)
      name: String(input.customer?.name || '').trim(),
      phone: String(input.customer?.phone || '').trim(),
    },
    received: pay.cash + pay.card,
    creditRemaining: pay.credit,
    note: String(input.note || '').trim(),
    warnings,
    createdAt: Date.now(),
  };

  // اعمال کسر انبار در یک تراکنش + اسناد فروش و صندوق
  const ops = [{ store: 'sales', value: sale }];
  const seen = new Map(); // جمع‌بندی کسر هر ماده در همین فروش
  for (const op of stockOps) {
    const totalBase = op.baseQty * op.qtySold;
    const cur = seen.get(op.ing.id) || { ing: op.ing, qty: 0 };
    cur.qty += totalBase;
    seen.set(op.ing.id, cur);
  }
  for (const { ing, qty } of seen.values()) {
    // موجودی هرگز منفی نمی‌شود؛ اگر تمام شود صفر می‌ماند
    const stockBefore = Math.max(0, num(ing.stock, 0));
    const newStock = Math.max(0, Number((stockBefore - qty).toFixed(4)));
    const newWac = num(ing.wac, 0); // خروج، میانگین را تغییر نمی‌دهد
    const value = Math.round(qty * newWac);
    const updated = { ...ing, stock: newStock, wac: newWac, updatedAt: Date.now() };
    delete updated.deficit;
    ops.push({ store: 'ingredients', value: updated });
    ops.push({
      store: 'movements',
      value: {
        id: uid('mv'), ingredientId: ing.id, type: 'out',
        qty: -qty, date, time: sale.time, ts: nextTs(),
        refType: 'sale', refId: sale.id,
        note: `فروش ${sale.items.map((i) => i.foodName).join('، ').slice(0, 60)}`,
        value, stockAfter: newStock, wacAfter: Number(newWac.toFixed(4)),
        clampedQty: Math.max(0, Number((qty - stockBefore).toFixed(4))),
      },
    });
    if (qty > stockBefore + 1e-9) {
      warnings.push(`موجودی «${ing.name}» کافی نبود؛ موجودی روی صفر ماند`);
    }
  }

  // ورود فروش به صندوق: نقدی و کارت‌خوان هر دو به مانده صندوق اضافه می‌شوند
  // (فروش نسیه فقط زمانی وارد صندوق می‌شود که طلب از مشتری دریافت شود)
  if (pay.cash > 0) {
    ops.push({
      store: 'cashEntries',
      value: {
        id: uid('cash'), date, time: sale.time, ts: Date.now(),
        type: 'in', amount: pay.cash, category: 'فروش نقدی',
        description: `فروش ${sale.items.reduce((s, i) => s + i.qty, 0)} قلم غذا`,
        account: 'cash', refType: 'sale', refId: sale.id,
      },
    });
  }
  if (pay.card > 0) {
    ops.push({
      store: 'cashEntries',
      value: {
        id: uid('cash'), date, time: sale.time, ts: Date.now(),
        type: 'in', amount: pay.card, category: 'فروش کارت‌خوان',
        account: 'bank',
        description: `کارت‌خوان${cardSplits.length > 1
          ? ` (${cardSplits.map((sp) => `${sp.name} ${fmtMoneyLocal(sp.amount)}`).join(' + ')})`
          : (cardSplits[0]?.name ? ` ${cardSplits[0].name}` : (termName ? ` ${termName}` : ''))} — فروش ${sale.items.reduce((s, i) => s + i.qty, 0)} قلم`,
        refType: 'saleCard', refId: sale.id,
      },
    });
  }

  await db.writeBatch(ops);
  await db.logHistory({ entity: 'sales', entityId: sale.id, action: 'create', after: sale });
  return { sale, warnings };
}

/**
 * اصلاح تفکیک پرداخت یک سند فروش ثبت‌شده: جابه‌جایی بین «نقدی» و «کارت‌خوان»
 * (برای وقتی که اشتباهاً پرداخت با روش نادرست ثبت شده).
 *
 * قاعده‌ها:
 * - مبلغ نسیه (credit) و مبلغ کل فروش تغییر نمی‌کنند؛ جمع «نقدی + کارت‌خوان» باید دقیقاً ثابت بماند.
 * - اسناد صندوق به‌روز می‌شوند؛ اگر بخشی صفر شود همان سند حذف می‌شود (createSale هم سند صفر ثبت نمی‌کند).
 * - اگر مبلغ کارت عوض شد، تفکیک دستگاه‌ها (cardSplits) هم‌خوان می‌شود؛ کسر دستگاه‌ها فقط با انتخاب صریح ترمینال حفظ/ست می‌شود.
 * - پرچم‌های قدیمی excludeFromCashbox روی سند‌های موجود حفظ می‌شوند؛ سند جدید (مثلاً نقدی→کارت) بدون پرچم ساخته می‌شود.
 */
export async function editSalePayments(saleId, { cash, card, cardTerminalId } = {}) {
  const sale = await db.get('sales', saleId);
  if (!sale) throw new Error('سند فروش یافت نشد');
  const oldCash = roundToman(num(sale.payments?.cash, 0));
  const oldCard = roundToman(num(sale.payments?.card, 0));
  const credit = roundToman(num(sale.payments?.credit, 0));
  const newCash = roundToman(num(cash, NaN));
  const newCard = roundToman(num(card, NaN));
  if (!Number.isFinite(newCash) || !Number.isFinite(newCard)) throw new Error('مبلغ‌ها را درست وارد کنید');
  if (newCash < 0 || newCard < 0) throw new Error('مبلغ‌ها نمی‌توانند منفی باشند');
  const oldSum = roundToman(oldCash + oldCard);
  const newSum = roundToman(newCash + newCard);
  if (Math.abs(newSum - oldSum) > 0.5) {
    throw new Error(`جمع نقدی و کارت‌خوان (${fmtMoneyLocal(newSum)}) باید برابر جمع فعلیِ همین دو بخش (${fmtMoneyLocal(oldSum)}) باشد؛ برای تغییر نسیه این ابزار نیست`);
  }
  const totalQty = (sale.items || []).reduce((sum, i) => sum + num(i.qty, 0), 0);

  // هم‌خوانی تفکیک دستگاه‌های کارت‌خوان با مبلغ جدید کارت
  let cardTerminal = sale.cardTerminal || null;
  let cardSplits = Array.isArray(sale.cardSplits) ? [...sale.cardSplits] : [];
  if (newCard !== oldCard) {
    cardSplits = [];
    if (cardTerminalId !== undefined) {
      if (!cardTerminalId) {
        cardTerminal = null;
      } else {
        const t = (getSettings().cardTerminals || []).find((x) => x.id === cardTerminalId);
        cardTerminal = t ? { id: t.id, name: t.name } : null;
      }
    } else if (newCard === 0) {
      cardTerminal = null;
    }
    // در غیر این صورت ترمینال ثبت‌شدهٔ فروش حفظ می‌شود
  } else if (newCard > 0 && cardTerminalId !== undefined && cardTerminalId !== (sale.cardTerminal?.id || '')) {
    // حتی با تغییر نکردن مبلغ، کاربر می‌تواند دستگاه را صریح اصلاح کند
    if (!cardTerminalId) cardTerminal = null;
    else {
      const t = (getSettings().cardTerminals || []).find((x) => x.id === cardTerminalId);
      cardTerminal = t ? { id: t.id, name: t.name } : null;
    }
    cardSplits = [];
  }

  const cashEntries = await db.getAll('cashEntries');
  const findEntry = (refType) => cashEntries.find((e) => e.refType === refType && e.refId === sale.id);
  const ops = [];

  const cashEntry = findEntry('sale');
  if (newCash > 0) {
    if (cashEntry) {
      ops.push({ store: 'cashEntries', value: { ...cashEntry, amount: newCash, updatedAt: Date.now() } });
    } else {
      ops.push({
        store: 'cashEntries',
        value: {
          id: uid('cash'), date: sale.date, time: sale.time, ts: Date.now(),
          type: 'in', amount: newCash, category: 'فروش نقدی',
          description: `فروش ${totalQty} قلم غذا`, account: 'cash', refType: 'sale', refId: sale.id,
        },
      });
    }
  } else if (cashEntry) {
    ops.push({ store: 'cashEntries', delete: cashEntry.id });
  }

  const cardEntry = findEntry('saleCard');
  if (newCard > 0) {
    const termName = cardSplits.length > 1 ? 'چند کارتخوان' : (cardSplits[0]?.name || cardTerminal?.name || '');
    const desc = `کارت‌خوان${termName ? ' ' + termName : ''} — فروش ${totalQty} قلم`;
    if (cardEntry) {
      ops.push({ store: 'cashEntries', value: { ...cardEntry, amount: newCard, description: newCard !== oldCard ? desc : cardEntry.description, updatedAt: Date.now() } });
    } else {
      ops.push({
        store: 'cashEntries',
        value: {
          id: uid('cash'), date: sale.date, time: sale.time, ts: Date.now(),
          type: 'in', amount: newCard, category: 'فروش کارت‌خوان',
          description: desc, account: 'bank', refType: 'saleCard', refId: sale.id,
        },
      });
    }
  } else if (cardEntry) {
    ops.push({ store: 'cashEntries', delete: cardEntry.id });
  }

  const receiptsSum = (sale.creditReceipts || []).reduce((sum, r) => sum + num(r.amount, 0), 0);
  const after = {
    ...sale,
    payments: { cash: newCash, card: newCard, credit },
    cardSplits,
    cardTerminal,
    received: roundToman(newCash + newCard + receiptsSum),
    updatedAt: Date.now(),
  };
  ops.push({ store: 'sales', value: after });
  await db.writeBatch(ops);
  await db.logHistory({
    entity: 'sales', entityId: sale.id, action: 'update', before: sale, after,
    note: `اصلاح تفکیک پرداخت — نقدی: ${oldCash} ← ${newCash} | کارت‌خوان: ${oldCard} ← ${newCard}`,
  });
  return { sale: after };
}

/**
 * دریافت طلب نسیه از مشتری
 * مبلغ دریافتی وارد صندوق می‌شود و طلب باقی‌مانده فروش کاهش می‌یابد
 */
/** روش‌های دریافت طلب نسیه — همه در صندوق ثبت می‌شوند، تفاوت فقط در شکل ورود پول است */
export const CREDIT_RECEIPT_METHODS = [
  { value: 'cash', label: 'نقدی' },
  { value: 'card', label: 'کارتخوان' },
  { value: 'transfer', label: 'انتقال به حساب' },
];

export function receiptMethodLabel(method) {
  return CREDIT_RECEIPT_METHODS.find((m) => m.value === method)?.label || 'نقدی';
}

export async function receiveCredit({ saleId, amount, date = todayJalali(), note = '', method = 'cash' }) {
  const sale = await db.get('sales', saleId);
  if (!sale) throw new Error('سند فروش یافت نشد');
  const remaining = roundToman(num(sale.creditRemaining, 0));
  if (remaining <= 0) throw new Error('طلبی برای این فروش باقی نمانده است');
  const amt = roundToman(num(amount, 0));
  if (amt <= 0) throw new Error('مبلغ دریافتی باید بزرگ‌تر از صفر باشد');
  if (amt > remaining) throw new Error(`مبلغ دریافتی از طلب باقی‌مانده (${fmtMoneyLocal(remaining)}) بیشتر است`);

  const m = CREDIT_RECEIPT_METHODS.some((x) => x.value === method) ? method : 'cash';
  const entry = {
    id: uid('cash'), date, time: nowTime(), ts: Date.now(),
    type: 'in', amount: amt,
    account: (m === 'card' || m === 'transfer') ? 'bank' : 'cash',
    category: 'دریافت نسیه',
    description: `دریافت از ${sale.customer?.name?.trim() || 'مشتری'}${note ? ` — ${note}` : ''}`,
    method: m,
    methodLabel: receiptMethodLabel(m),
    refType: 'creditPayment', refId: sale.id,
  };
  const receipt = {
    id: uid('cr'), cashEntryId: entry.id, date, time: entry.time, ts: entry.ts,
    amount: amt, method: m, methodLabel: receiptMethodLabel(m), note: String(note || ''),
  };
  const after = {
    ...sale,
    creditRemaining: remaining - amt,
    received: roundToman(num(sale.received, 0)) + amt,
    creditReceipts: [...(sale.creditReceipts || []), receipt],
    updatedAt: Date.now(),
  };
  await db.writeBatch([
    { store: 'sales', value: after },
    { store: 'cashEntries', value: entry },
  ]);
  await db.logHistory({
    entity: 'sales', entityId: saleId, action: 'update',
    before: sale, after, note: `دریافت طلب ${amt} تومان (${receipt.methodLabel})`,
  });
  return { sale: after, entry, receipt };
}

/** جمع دریافت‌های نسیه در یک بازه، به تفکیک روش دریافت */
export async function creditReceiptsBreakdown(from, to) {
  const entries = await db.getAll('cashEntries');
  const rows = entries.filter((e) => e.category === 'دریافت نسیه' && e.date >= from && e.date <= to);
  const out = { cash: 0, card: 0, transfer: 0, total: 0, count: rows.length };
  for (const r of rows) {
    const m = CREDIT_RECEIPT_METHODS.some((x) => x.value === r.method) ? r.method : 'cash';
    out[m] = roundToman(out[m] + num(r.amount, 0));
    out.total = roundToman(out.total + num(r.amount, 0));
  }
  return out;
}

/** فروش‌های دارای طلب باقی‌مانده */
export async function outstandingCredits() {
  const rows = (await db.getAll('sales')).filter((s) => num(s.creditRemaining, 0) > 0);
  return {
    sales: rows.sort((a, b) => b.ts - a.ts),
    total: roundToman(rows.reduce((s, x) => s + num(x.creditRemaining, 0), 0)),
  };
}

/**
 * فهرست مشتریان (استخراج از اسناد فروش — بدون جدول جداگانه)
 * کلید: شماره تلفن (در صورت وجود) وگرنه نام؛ مرتب‌شده بر اساس طلب باقی‌مانده.
 */
/**
 * مشتریان استخراج‌شده از اسناد فروش (نام/تلفن) با آمار خرید، طلب و
 * فهرست اقلام خریداری‌شده (items: [{name, qty, total, orders}]).
 */
export async function listCustomers() {
  const sales = await db.getAll('sales');
  const map = new Map();
  for (const s of sales) {
    const name = String(s.customer?.name || '').trim();
    const phoneRaw = String(s.customer?.phone || '').trim();
    const phone = phoneRaw.replace(/[^\d۰-۹]/g, '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
    if (!name && !phone) continue; // فروش بدون هویت مشتری
    const key = phone || normalize(name);
    let c = map.get(key);
    if (!c) {
      c = {
        key, name: '', phone: '', customerId: null, salesCount: 0, total: 0, credit: 0,
        lastDate: '', sales: [], itemMap: new Map(),
      };
      map.set(key, c);
    }
    if (!c.name && name) c.name = name;
    if (!c.phone && phoneRaw) c.phone = phoneRaw;
    if (!c.customerId && s.customer?.id) c.customerId = s.customer.id;
    c.salesCount += 1;
    c.total = roundToman(c.total + num(s.total, 0));
    c.credit = roundToman(c.credit + num(s.creditRemaining, 0));
    c.sales.push(s);
    if (s.date > c.lastDate) c.lastDate = s.date;
    // آمار اقلام خریداری‌شده (چه غذایی، چند عدد، چه مبلغی)
    for (const it of s.items || []) {
      const nm = String(it.foodName || '').trim();
      if (!nm) continue;
      const row = c.itemMap.get(nm) || { name: nm, qty: 0, total: 0, orders: 0 };
      row.qty += num(it.qty, 0);
      row.total = roundToman(row.total + num(it.total, 0));
      row.orders += 1;
      c.itemMap.set(nm, row);
    }
  }
  return [...map.values()]
    .map((c) => ({
      ...c,
      sales: c.sales.sort((a, b) => a.date.localeCompare(b.date) || a.ts - b.ts),
      items: [...c.itemMap.values()].sort((a, b) => b.qty - a.qty || b.total - a.total),
      itemCount: [...c.itemMap.values()].reduce((sum, r) => sum + r.qty, 0),
      itemMap: undefined,
    }))
    .sort((a, b) => b.credit - a.credit || b.total - a.total);
}

/**
 * تسویه حساب مشتری: تقسیم مبلغ پرداختی روی طلب‌های قدیمی‌تر ( FIFO )
 * تا سقف طلب باقی‌مانده — با پرداخت کامل، حساب مشتری صفر می‌شود.
 */
export async function settleCustomer({ key, amount, date = todayJalali(), note = '', method = 'cash' }) {
  const customers = await listCustomers();
  const customer = customers.find((c) => c.key === key);
  if (!customer) throw new Error('مشتری یافت نشد');
  const outstanding = customer.sales.filter((s) => num(s.creditRemaining, 0) > 0);
  const totalCredit = roundToman(outstanding.reduce((sum, s) => sum + num(s.creditRemaining, 0), 0));
  if (totalCredit <= 0) throw new Error('طلبی برای این مشتری باقی نمانده است');
  const amt = roundToman(num(amount, 0));
  if (amt <= 0) throw new Error('مبلغ پرداختی باید بزرگ‌تر از صفر باشد');
  if (amt > totalCredit) throw new Error(`مبلغ پرداختی از طلب باقی‌مانده (${fmtMoneyLocal(totalCredit)}) بیشتر است`);

  let left = amt;
  const results = [];
  for (const s of outstanding) { // قدیمی‌ترین اول
    const take = Math.min(left, num(s.creditRemaining, 0));
    if (take <= 0) continue;
    const r = await receiveCredit({
      saleId: s.id, amount: take, date, method,
      note: note || `تسویه حساب${customer.name ? ` ${customer.name}` : ''}`,
    });
    results.push(r);
    left = roundToman(left - take);
    if (left <= 0) break;
  }
  const paid = roundToman(amt - left);
  return {
    customer,
    paid,
    method: CREDIT_RECEIPT_METHODS.some((x) => x.value === method) ? method : 'cash',
    methodLabel: receiptMethodLabel(method),
    receipts: results.map((r) => r.receipt),
    settledSales: results.length,
    cleared: roundToman(totalCredit - paid) === 0,
    remainingCredit: roundToman(totalCredit - paid),
  };
}

function fmtMoneyLocal(n) {
  return `${Number(n).toLocaleString('fa-IR')} تومان`;
}

/** لیست فروش‌ها با فیلتر */
export async function listSales(filters = {}) {
  let rows = await db.getAll('sales');
  if (filters.from) rows = rows.filter((s) => s.date >= filters.from);
  if (filters.to) rows = rows.filter((s) => s.date <= filters.to);
  if (filters.date) rows = rows.filter((s) => s.date === filters.date);
  if (filters.search) {
    const q = normalize(filters.search);
    rows = rows.filter((s) =>
      normalize(s.customer?.name || '').includes(q) ||
      normalize(s.customer?.phone || '').includes(q) ||
      s.items.some((i) => normalize(i.foodName).includes(q)) ||
      normalize(s.id).includes(q)
    );
  }
  return rows.sort((a, b) => b.ts - a.ts);
}

/** حذف فروش با بازگردانی کامل انبار و صندوق */
export async function deleteSale(id) {
  const sale = await db.get('sales', id);
  if (!sale) throw new Error('سند فروش یافت نشد');

  const ops = [{ store: 'sales', delete: id }];

  // بازگردانی مواد اولیه
  const movs = await db.getByIndex('movements', 'refId', id);
  const byIng = new Map();
  for (const m of movs) {
    if (m.refType !== 'sale') continue;
    const cur = byIng.get(m.ingredientId) || 0;
    byIng.set(m.ingredientId, cur + Math.abs(m.qty));
  }
  for (const [ingId, qtyBack] of byIng) {
    const ing = await db.get('ingredients', ingId);
    if (!ing) continue;
    const newStock = Number((Math.max(0, num(ing.stock, 0)) + qtyBack).toFixed(4));
    const updated = { ...ing, stock: newStock, updatedAt: Date.now() };
    delete updated.deficit;
    ops.push({ store: 'ingredients', value: updated });
    ops.push({
      store: 'movements',
      value: {
        id: uid('mv'), ingredientId: ingId, type: 'in',
        qty: qtyBack, date: sale.date, time: nowTime(), ts: nextTs(),
        refType: 'saleReversal', refId: sale.id,
        note: `انصراف فروش ${sale.items.map((i) => i.foodName).join('، ').slice(0, 50)}`,
        value: Math.round(qtyBack * num(ing.wac, 0)),
        stockAfter: newStock, wacAfter: Number(num(ing.wac, 0).toFixed(4)),
      },
    });
  }

  // حذف اسناد صندوق (فروش نقدی/کارت و دریافت‌های طلب مرتبط)
  const cash = await db.getAll('cashEntries');
  for (const c of cash) {
    if ((c.refType === 'sale' || c.refType === 'saleCard' || c.refType === 'creditPayment') && c.refId === id) {
      ops.push({ store: 'cashEntries', delete: c.id });
    }
  }

  await db.writeBatch(ops);
  await db.logHistory({ entity: 'sales', entityId: id, action: 'delete', before: sale });
  return true;
}

/** دریافت یک سند فروش */
export async function getSale(id) {
  return db.get('sales', id);
}
