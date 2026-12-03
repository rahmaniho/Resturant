/* ============================================================
   محاسبات مالی — بهای تمام‌شده، میانگین موزون، سود
   ============================================================ */

import { roundToman, num } from './utils.js';

/**
 * اعمال ورود کالا روی میانگین موزون
 * @param {{stock:number, wac:number}} state موجودی فعلی (واحد پایه) و بهای میانگین هر واحد
 * @param {number} inQty مقدار ورود (واحد پایه، مثبت)
 * @param {number} inValue ارزش ریالی ورود (تومان)
 * @returns {{stock:number, wac:number, value:number}}
 */
export function wacIn(state, inQty, inValue) {
  const stock = num(state.stock, 0);
  const wac = num(state.wac, 0);
  const q = num(inQty, 0);
  const v = num(inValue, 0);
  if (q <= 0) return { stock, wac, value: stock * wac };
  const oldV = stock > 0 ? stock * wac : 0;
  const newQty = stock + q;
  const newValue = oldV + v;
  const newWac = newQty > 0 ? newValue / newQty : 0;
  return { stock: newQty, wac: newWac, value: newValue };
}

/**
 * خروج از انبار (مصرف/ضایعات) — بهای تمام‌شده خروج با میانگین فعلی
 * خروج از موجودی منفی مجاز است (با هشدار در لایه UI)
 */
export function wacOut(state, outQty) {
  const stock = num(state.stock, 0);
  const wac = num(state.wac, 0);
  const q = Math.abs(num(outQty, 0));
  const value = q * wac;
  const newQty = stock - q;
  // اگر موجودی صفر شد، میانگین را نگه می‌داریم تا ادامه محاسبات سالم بماند
  return { stock: newQty, wac, value, outValue: value };
}

/**
 * بازگردانی خرید (حذف سند خرید): ارزش خرید از مخزن کم می‌شود
 */
export function wacReverse(state, qty, lineTotal) {
  const stock = num(state.stock, 0);
  const wac = num(state.wac, 0);
  const q = Math.abs(num(qty, 0));
  const t = Math.abs(num(lineTotal, 0));
  const newQty = stock - q;
  let newValue = stock * wac - t;
  if (newQty <= 0) return { stock: newQty, wac: 0, value: Math.max(0, newValue) };
  newValue = Math.max(0, newValue);
  return { stock: newQty, wac: newValue / newQty, value: newValue };
}

/**
 * طرح ورود کالا با «پوشش کسری قبلی».
 * اگر انبار کسری داشته باشد (به‌خاطر مصرف بیش از موجودی)، ابتدا همان مقدار از
 * ورودی جدید کسر می‌شود و فقط باقی‌مانده به موجودی اضافه می‌گردد.
 * @param {{stock:number,wac:number,deficit:number}} state
 * @returns {{stock:number,wac:number,deficit:number,added:number,settled:number,addedValue:number,writtenOff:number}}
 */
export function planInflow(state, inQty, inValue) {
  const stock = num(state?.stock, 0);
  const wac = num(state?.wac, 0);
  const d = Math.max(0, num(state?.deficit, 0));
  const q = num(inQty, 0);
  const v = num(inValue, 0);
  if (q <= 0) {
    return { stock, wac, deficit: d, added: 0, settled: 0, addedValue: 0, writtenOff: 0 };
  }
  const settled = Math.min(q, d);
  const added = Number((q - settled).toFixed(4));
  const unitValue = v / q;
  const addedValue = Number((unitValue * added).toFixed(4));
  const next = wacIn({ stock, wac }, added, addedValue);
  return {
    stock: Number(next.stock.toFixed(4)),
    wac: next.wac,
    deficit: Number(Math.max(0, d - settled).toFixed(4)),
    added,
    settled: Number(settled.toFixed(4)),
    addedValue: Math.round(addedValue),
    writtenOff: Math.round(unitValue * settled),
  };
}

/**
 * طرح خروج کالا — موجودی هرگز منفی نمی‌شود؛ مقدارِ بیشتر از موجودی به «کسری» می‌رود
 * تا در اولین ورود بعدی از همان ورودی کسر شود.
 * @param {{stock:number,wac:number,deficit:number}} state
 * @returns {{stock:number,wac:number,deficit:number,takenFromStock:number,extra:number,value:number}}
 */
export function planOutflow(state, outQty) {
  const stock = Math.max(0, num(state?.stock, 0));
  const wac = num(state?.wac, 0);
  const d = Math.max(0, num(state?.deficit, 0));
  const q = Math.abs(num(outQty, 0));
  const takenFromStock = Math.min(q, stock);
  const extra = Number((q - takenFromStock).toFixed(4));
  return {
    stock: Number((stock - takenFromStock).toFixed(4)),
    wac,
    deficit: Number((d + extra).toFixed(4)),
    takenFromStock: Number(takenFromStock.toFixed(4)),
    extra,
    value: q * wac,
  };
}

/** ارزش فعلی موجودی انبار */
export function stockValue(ingredients) {
  return (ingredients || []).reduce((s, it) => s + (num(it.stock, 0) * num(it.wac, 0)), 0);
}

/**
 * بهای تمام‌شده یک پرسیشن غذا از روی رسپی
 * @param {Array<{qty:number, wac:number}>} items اقلام رسپی با مقدار به واحد پایه و بهای میانگین
 * @returns {number} تومان (گردشده)
 */
export function recipeCost(items) {
  const total = (items || []).reduce((s, it) => s + num(it.qty, 0) * num(it.wac, 0), 0);
  return roundToman(total);
}

/** جمع فروش از اقلام */
export function linesTotal(items) {
  return (items || []).reduce((s, it) => s + num(it.qty, 0) * num(it.unitPrice, 0), 0);
}

/**
 * اعتبارسنجی پرداخت‌های ترکیبی: نقدی + کارت + نسیه === مبلغ کل
 */
export function validatePayments(total, payments) {
  const cash = num(payments?.cash, 0);
  const card = num(payments?.card, 0);
  const credit = num(payments?.credit, 0);
  if (cash < 0 || card < 0 || credit < 0) return { ok: false, msg: 'مبالغ پرداخت نمی‌توانند منفی باشند' };
  const sum = roundToman(cash) + roundToman(card) + roundToman(credit);
  const t = roundToman(total);
  if (sum !== t) {
    return { ok: false, msg: `جمع پرداخت‌ها (${sum}) با مبلغ کل (${t}) برابر نیست` };
  }
  return { ok: true, cash: roundToman(cash), card: roundToman(card), credit: roundToman(credit) };
}

/** سود ناخالص و خالص */
export function computeProfit({ revenue = 0, cogs = 0, waste = 0, expenses = 0 }) {
  const gross = roundToman(revenue) - roundToman(cogs);
  const net = gross - roundToman(waste) - roundToman(expenses);
  return {
    revenue: roundToman(revenue),
    cogs: roundToman(cogs),
    gross,
    waste: roundToman(waste),
    expenses: roundToman(expenses),
    net,
    grossMargin: revenue > 0 ? (gross / revenue) * 100 : 0,
    netMargin: revenue > 0 ? (net / revenue) * 100 : 0,
  };
}
