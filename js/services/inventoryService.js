/* ============================================================
   سرویس مواد اولیه و انبار — گردش، میانگین موزون، ضایعات، شمارش
   ============================================================ */

import * as db from '../core/db.js';
import { wacIn, wacOut, wacReverse } from '../core/money.js';
import { uid, nextTs, num, normalize, todayJalali, nowTime, addDaysJalali, isValidJalali, roundToman } from '../core/utils.js';

export const BASE_UNITS = ['گرم', 'میلی‌لیتر', 'عدد', 'کیلوگرم', 'لیتر'];
/** عوامل تبدیل نسبت به واحد پایه (کیلوگرم→گرم ۱۰۰۰ و…) — در لایه انتخاب واحد استفاده می‌شود */
export const COMMON_UNITS = [
  { name: 'گرم', factorToBase: { گرم: 1 } },
  { name: 'کیلوگرم', factorToBase: { گرم: 1000, کیلوگرم: 1 } },
  { name: 'میلی‌لیتر', factorToBase: { 'میلی‌لیتر': 1 } },
  { name: 'لیتر', factorToBase: { 'میلی‌لیتر': 1000, لیتر: 1 } },
  { name: 'عدد', factorToBase: { عدد: 1 } },
  { name: 'بسته', factorToBase: { عدد: 1, 'بسته': 1 } },
  { name: 'قلم', factorToBase: { عدد: 1, قلم: 1 } },
  { name: 'شیشه', factorToBase: { 'میلی‌لیتر': 1, شیشه: 1 } },
];

/** تبدیل مقدار به واحد پایه مواد اولیه */
export function toBaseQty(ingredient, qty, unit) {
  const q = num(qty, 0);
  const base = ingredient.baseUnit || 'گرم';
  const u = String(unit || base);
  if (u === base) return q;
  const custom = (ingredient.units || []).find((x) => x.name === u);
  if (custom) return q * num(custom.factor, 1);
  const common = COMMON_UNITS.find((x) => x.name === u);
  if (common && common.factorToBase[base] != null) return q * common.factorToBase[base];
  // تبدیل نامشخص: فرض برابری
  return q;
}

/** واحدهای قابل انتخاب برای یک ماده */
export function unitsFor(ingredient) {
  const base = ingredient.baseUnit || 'گرم';
  const list = [{ name: base, factor: 1 }];
  for (const u of ingredient.units || []) {
    if (u.name && u.name !== base) list.push({ name: u.name, factor: num(u.factor, 1) });
  }
  return list;
}

async function joinIngredientName(items) {
  const ings = await db.getAll('ingredients');
  const map = new Map(ings.map((i) => [i.id, i]));
  return items.map((m) => {
    const ing = map.get(m.ingredientId);
    return {
      ...m,
      ingredientName: ing?.name || m.foodName || '—',
      baseUnit: ing?.baseUnit || (m.kind === 'food' ? 'پرس' : ''),
    };
  });
}

/* ---------- مواد اولیه ---------- */

export async function listIngredients() {
  const all = await db.getAll('ingredients');
  return all
    .map((i) => {
      const { deficit, ...rest } = i; // فیلد کسری دیگر وجود ندارد
      return { ...rest, stock: Math.max(0, num(i.stock, 0)) };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fa'));
}

/**
 * پاک‌سازی یک‌باره: موجودی منفی به صفر تبدیل می‌شود و فیلد قدیمی «deficit» حذف می‌گردد.
 */
export async function ensureNoNegativeStock() {
  const all = await db.getAll('ingredients');
  const ops = [];
  let fixed = 0;
  for (const i of all) {
    const needsClamp = num(i.stock, 0) < 0;
    const hasDeficit = Object.prototype.hasOwnProperty.call(i, 'deficit');
    if (!needsClamp && !hasDeficit) continue;
    const next = { ...i, stock: Math.max(0, num(i.stock, 0)), updatedAt: Date.now() };
    delete next.deficit;
    ops.push({ store: 'ingredients', value: next });
    if (needsClamp) fixed += 1;
  }
  if (ops.length) await db.writeBatch(ops);
  return fixed;
}

export async function addIngredient({ name, baseUnit, units = [], minStock = 0, expiryDate = null, notes = '' }) {
  const n = String(name || '').trim();
  if (!n) throw new Error('نام ماده اولیه الزامی است');
  if (!baseUnit) throw new Error('واحد پایه را انتخاب کنید');
  const all = await db.getAll('ingredients');
  if (all.some((i) => normalize(i.name) === normalize(n))) throw new Error('ماده اولیه با این نام وجود دارد');
  const ing = {
    id: uid('ing'), name: n, baseUnit,
    units: (units || []).filter((u) => u.name && num(u.factor, 0) > 0).map((u) => ({ name: String(u.name).trim(), factor: num(u.factor, 1) })),
    minStock: num(minStock, 0),
    expiryDate: expiryDate || null,
    notes: String(notes || '').trim(),
    stock: 0, wac: 0,
    createdAt: Date.now(), updatedAt: Date.now(),
  };
  await db.put('ingredients', ing);
  await db.logHistory({ entity: 'ingredients', entityId: ing.id, action: 'create', after: ing });
  return ing;
}

export async function updateIngredient(id, patch) {
  const before = await db.get('ingredients', id);
  if (!before) throw new Error('ماده اولیه یافت نشد');
  const name = String(patch.name ?? before.name).trim();
  if (!name) throw new Error('نام ماده اولیه الزامی است');
  const all = await db.getAll('ingredients');
  if (all.some((i) => i.id !== id && normalize(i.name) === normalize(name))) throw new Error('ماده اولیه با این نام وجود دارد');
  const after = {
    ...before,
    name,
    baseUnit: patch.baseUnit ?? before.baseUnit,
    units: patch.units !== undefined ? patch.units.filter((u) => u.name && num(u.factor, 0) > 0) : before.units,
    minStock: patch.minStock != null ? num(patch.minStock, 0) : before.minStock,
    expiryDate: patch.expiryDate !== undefined ? patch.expiryDate : before.expiryDate,
    notes: patch.notes ?? before.notes,
    updatedAt: Date.now(),
  };
  // تغییر واحد پایه فقط بدون گردش مجاز است
  if (after.baseUnit !== before.baseUnit) {
    const mv = await db.getByIndex('movements', 'ingredientId', id);
    if (mv.length) throw new Error('واحد پایه پس از ثبت گردش قابل تغییر نیست');
  }
  await db.put('ingredients', after);
  await db.logHistory({ entity: 'ingredients', entityId: id, action: 'update', before, after });
  return after;
}

export async function deleteIngredient(id) {
  const before = await db.get('ingredients', id);
  if (!before) throw new Error('ماده اولیه یافت نشد');
  const mv = await db.getByIndex('movements', 'ingredientId', id);
  if (mv.length) throw new Error('این ماده گردش انبار دارد و قابل حذف نیست؛ برای حفظ سوابق غیرفعال کنید');
  const recipes = await db.getAll('recipes');
  if (recipes.some((r) => (r.items || []).some((i) => i.ingredientId === id))) {
    throw new Error('این ماده در رسپی استفاده شده و قابل حذف نیست');
  }
  await db.del('ingredients', id);
  await db.logHistory({ entity: 'ingredients', entityId: id, action: 'delete', before });
  return true;
}

/**
 * ویرایش حرکت انبار — فقط دستی (manual)، ضایعات (waste) و شمارش (count).
 * qty ذخیره‌شده علامت‌دار است: ورود +، خروج/ضایعات −، شمارش دلتا (±).
 * تفاوت مقدار جدید با مقدار قبلی روی موجودی فعلی اعمال می‌شود؛ میانگین موزون
 * دست نمی‌خورد و گردشِ ثبت‌شده همیشه با مانده سازگار می‌ماند.
 */
export async function editMovement(id, patch) {
  const mv = await db.get('movements', id);
  if (!mv) throw new Error('حرکت یافت نشد');
  if (!['manual', 'waste', 'count'].includes(mv.refType)) {
    throw new Error('این حرکت مرتبط با فروش/خرید است و قابل ویرایش مستقیم نیست');
  }
  const ing = await db.get('ingredients', mv.ingredientId);
  if (!ing) throw new Error('ماده اولیه یافت نشد');

  const oldSigned = Number(mv.qty);
  const absOld = Math.abs(oldSigned);
  const input = num(patch.qty, NaN);
  if (!Number.isFinite(input) || input <= 0) throw new Error('مقدار باید عدد مثبت باشد');

  let newSigned;
  if (mv.type === 'in') newSigned = input;
  else if (mv.type === 'out' || mv.type === 'waste') newSigned = -input;
  else {
    // شمارش: ورودی = مقدار شمارش‌شده جدید.
    // سیستمیِ لحظه شمارش = stockAfter − دلتای همان حرکت؛ دلتای جدید نسبت به همان سیستمی.
    const sysAtCount = Number((Number(mv.stockAfter) - oldSigned).toFixed(3));
    newSigned = Number((input - sysAtCount).toFixed(3));
  }

  let date = mv.date;
  if (patch.date != null && String(patch.date).trim() !== '') {
    date = normalize(String(patch.date)).slice(0, 10);
    const p = date.split('-').map(Number);
    if (p.length !== 3 || p.some((n) => !Number.isFinite(n)) || !isValidJalali(p[0], p[1], p[2])) {
      throw new Error('تاریخ نامعتبر (مثال: 1405-08-15)');
    }
  }
  const note = patch.note != null ? String(patch.note).trim() : mv.note;

  const newStockRaw = Number((Number(ing.stock) + (newSigned - oldSigned)).toFixed(3));
  if (newStockRaw < -1e-9) throw new Error('موجودی جدید ماده اولیه نمی‌تواند منفی باشد؛ مقدار را کمتر کنید');
  const finalStock = Math.max(0, newStockRaw);

  const wac = Number(mv.wacAfter ?? ing.wac ?? 0);
  let value = null;
  if (mv.value != null) {
    if (mv.type === 'in') {
      // حفظ بهای واحد اصلی (ارزش ÷ مقدار قبلی)
      value = roundToman(absOld > 0 ? (Number(mv.value) / absOld) * input : 0);
    } else {
      value = roundToman(Math.abs(newSigned) * wac);
    }
  }

  const next = {
    ...mv,
    qty: Number(newSigned.toFixed(3)),
    stockAfter: finalStock,
    date,
    note,
    value: value == null ? null : Number(value.toFixed(0)),
    updatedAt: Date.now(),
  };

  await db.writeBatch([
    { store: 'movements', value: next },
    { store: 'ingredients', value: { ...ing, stock: finalStock, updatedAt: Date.now() } },
  ]);
  await db.logHistory({ entity: 'movements', entityId: id, action: 'update', before: mv, after: next, note: 'ویرایش حرکت انبار' });

  return { movement: next, ingredient: { ...ing, stock: finalStock } };
}

const MOVEMENT_MANAGEABLE = ['manual', 'waste', 'count'];

/** حرکت‌های قابل حذف/ویرایش کامل (خرید/فروش و «مصرف شخصی شریک» از بخش خودشان اصلاح می‌شوند) */
function assertMovementManageable(mv) {
  if (!MOVEMENT_MANAGEABLE.includes(mv.refType) || mv.kind === 'food') {
    throw new Error('فقط حرکت‌های دستی، ضایعات مواد اولیه و شمارش قابل حذف/انتقال هستند؛ خرید و فروش و «مصرف شخصی شریک» از بخش خودشان اصلاح می‌شوند');
  }
  if (mv.refType === 'partnerWithdraw') {
    throw new Error('این سند «مصرف شخصی شریک» است؛ برای حذف/اصلاح از دفتر شریک اقدام کنید');
  }
}

/** عملیات‌های برگرداندن اثر یک حرکت روی مادهٔ خودش (بدون حذف سند) */
function reverseMovementOps(ing, mv) {
  const stock = Math.max(0, num(ing.stock, 0));
  const absQ = Math.abs(num(mv.qty, 0));
  if (mv.type === 'in') {
    if (absQ > stock + 1e-9) {
      throw new Error('با حذف این ورود، موجودی منفی می‌شود؛ ابتدا همان مقدار را اصلاح/مصرف کنید');
    }
    const value = mv.value != null ? num(mv.value, 0) : absQ * num(mv.wacAfter ?? ing.wac, 0);
    const state = wacReverse({ stock, wac: num(ing.wac, 0) }, absQ, value);
    return [{ store: 'ingredients', value: { ...ing, stock: Math.max(0, Number(state.stock.toFixed(3))), wac: state.wac, updatedAt: Date.now() } }];
  }
  if (mv.type === 'out' || mv.type === 'waste') {
    const unitCost = mv.wacAfter != null ? num(mv.wacAfter, 0) : num(ing.wac, 0);
    const state = wacIn({ stock, wac: num(ing.wac, 0) }, absQ, absQ * unitCost);
    return [{ store: 'ingredients', value: { ...ing, stock: Number(state.stock.toFixed(3)), wac: state.wac, updatedAt: Date.now() } }];
  }
  if (mv.type === 'adjust') {
    const newStock = Number((stock - num(mv.qty, 0)).toFixed(3));
    if (newStock < -1e-9) throw new Error('با حذف این شمارش، موجودی منفی می‌شود');
    return [{ store: 'ingredients', value: { ...ing, stock: Math.max(0, newStock), updatedAt: Date.now() } }];
  }
  return [];
}

/**
 * حذف یک حرکت انبار (دستی/ضایعات مواد اولیه/شمارش) — اثر آن به‌صورت امن از موجودی برگردانده می‌شود.
 * اسناد خرید/فروش و «مصرف شخصی شریک» از همین‌جا قابل حذف نیستند.
 */
export async function deleteMovement(id) {
  const mv = await db.get('movements', id);
  if (!mv) throw new Error('حرکت یافت نشد');
  assertMovementManageable(mv);
  const ing = await db.get('ingredients', mv.ingredientId);
  if (!ing) throw new Error('ماده اولیه یافت نشد');
  const ops = reverseMovementOps(ing, mv);
  ops.push({ store: 'movements', delete: id });
  await db.writeBatch(ops);
  await db.logHistory({ entity: 'movements', entityId: id, action: 'delete', before: mv, note: 'حذف حرکت انبار' });
  return { ingredient: ing };
}

function assertValidDateStr(date) {
  const p = String(date).split('-').map(Number);
  if (p.length !== 3 || p.some((n) => !Number.isFinite(n)) || !isValidJalali(p[0], p[1], p[2])) {
    throw new Error('تاریخ نامعتبر (مثال: 1405-08-15)');
  }
}

/**
 * ویرایش کامل یک حرکت انبار — علاوه بر مقدار/تاریخ/شرح، امکان «انتقال سند به مادهٔ دیگر»
 * (وقتی گزینهٔ اشتباه انتخاب شده). ارزش سند ورود حفظ می‌شود؛ اثر فعلی از مادهٔ قبلی برگردانده
 * و روی مادهٔ جدید با مقدار/واحد تازه اعمال می‌شود — همه در یک تراکنش.
 * شمارش به مادهٔ دیگر منتقل نمی‌شود (معنا ندارد).
 */
export async function editMovementFull(id, patch = {}) {
  const mv = await db.get('movements', id);
  if (!mv) throw new Error('حرکت یافت نشد');
  assertMovementManageable(mv);

  const newIngredientId = patch.ingredientId && patch.ingredientId !== mv.ingredientId ? patch.ingredientId : null;
  if (!newIngredientId) {
    // همان ماده — مسیر موجود (مقدار/تاریخ/شرح)؛ واحد فرعی به واحد پایه تبدیل می‌شود
    let qtyToSave = patch.qty;
    if (patch.unit && mv.type !== 'adjust') {
      const ingSame = await db.get('ingredients', mv.ingredientId);
      qtyToSave = ingSame ? toBaseQty(ingSame, num(patch.qty, 0), patch.unit) : patch.qty;
    }
    return editMovement(id, { ...patch, qty: qtyToSave });
  }
  if (mv.type === 'adjust') throw new Error('سند شمارش را نمی‌توان به مادهٔ دیگری منتقل کرد');

  const oldIng = await db.get('ingredients', mv.ingredientId);
  const newIng = await db.get('ingredients', newIngredientId);
  if (!oldIng || !newIng) throw new Error('مادهٔ اولیه یافت نشد');

  // ۱) برگرداندن اثر فعلی از مادهٔ قبلی
  const ops = reverseMovementOps(oldIng, mv);

  // ۲) اعمال روی مادهٔ جدید
  const qtyIn = num(patch.qty, NaN);
  if (!Number.isFinite(qtyIn) || qtyIn <= 0) throw new Error('مقدار باید عدد مثبت باشد');
  const newBase = toBaseQty(newIng, qtyIn, patch.unit || newIng.baseUnit);
  let date = mv.date;
  if (patch.date != null && String(patch.date).trim() !== '') {
    date = normalize(String(patch.date)).slice(0, 10);
    assertValidDateStr(date);
  }
  const note = patch.note != null ? String(patch.note).trim() : mv.note;
  const newStock0 = Math.max(0, num(newIng.stock, 0));

  let nextMv;
  if (mv.type === 'in') {
    // ارزش کل سند ورود روی مادهٔ جدید حفظ می‌شود
    const keepValue = mv.value != null ? num(mv.value, 0) : newBase * num(newIng.wac, 0);
    const st = wacIn({ stock: newStock0, wac: num(newIng.wac, 0) }, newBase, keepValue);
    const ns = Number(st.stock.toFixed(3));
    ops.push({ store: 'ingredients', value: { ...newIng, stock: ns, wac: st.wac, updatedAt: Date.now() } });
    nextMv = { ...mv, ingredientId: newIng.id, qty: newBase, stockAfter: ns, wacAfter: Number(st.wac.toFixed(4)), value: Math.round(keepValue), date, note, updatedAt: Date.now() };
  } else {
    if (newBase > newStock0 + 1e-9) {
      throw new Error(`موجودی «${newIng.name}» کافی نیست (${newStock0} ${newIng.baseUnit}) — انتقال سند خروج انجام نشد`);
    }
    const st = wacOut({ stock: newStock0, wac: num(newIng.wac, 0) }, newBase);
    const ns = Number(Math.max(0, st.stock).toFixed(3));
    ops.push({ store: 'ingredients', value: { ...newIng, stock: ns, wac: st.wac, updatedAt: Date.now() } });
    nextMv = { ...mv, ingredientId: newIng.id, qty: -newBase, stockAfter: ns, wacAfter: Number(st.wac.toFixed(4)), value: Math.round(st.value), date, note, updatedAt: Date.now() };
  }
  ops.push({ store: 'movements', value: nextMv });
  await db.writeBatch(ops);
  await db.logHistory({ entity: 'movements', entityId: id, action: 'update', before: mv, after: nextMv, note: 'ویرایش کامل حرکت انبار (انتقال به مادهٔ دیگر)' });
  return { movement: nextMv };
}

/* ---------- گردش انبار ---------- */

export async function listMovements(filters = {}) {
  let rows = await db.getAll('movements');
  if (filters.ingredientId) rows = rows.filter((m) => m.ingredientId === filters.ingredientId);
  if (filters.type) rows = rows.filter((m) => m.type === filters.type);
  if (filters.from) rows = rows.filter((m) => m.date >= filters.from);
  if (filters.to) rows = rows.filter((m) => m.date <= filters.to);
  rows.sort((a, b) => b.ts - a.ts || (b.id > a.id ? 1 : -1));
  if (filters.limit) rows = rows.slice(0, filters.limit);
  return joinIngredientName(rows);
}

async function applyMovement({ ingredientId, type, signedQty, date, time, refType = '', refId = '', note = '', unitCost = null, value = null }) {
  const ing = await db.get('ingredients', ingredientId);
  if (!ing) throw new Error('ماده اولیه یافت نشد');
  const qty = num(signedQty, 0);
  const base = { stock: Math.max(0, num(ing.stock, 0)), wac: num(ing.wac, 0) };
  let val = value;
  let clamped = 0;

  if (qty > 0) {
    // ورود: unitCost (تومان هر واحد پایه) یا value کل
    const inValue = val != null ? num(val, 0) : num(unitCost, 0) * qty;
    const state = wacIn(base, qty, inValue);
    ing.stock = state.stock;
    ing.wac = state.wac;
    val = inValue;
  } else if (qty < 0) {
    const out = wacOut(base, qty);
    // موجودی هرگز منفی نمی‌شود؛ اگر بیشتر از موجودی مصرف شود، صفر می‌ماند
    clamped = Math.max(0, Number((-out.stock).toFixed(4)));
    ing.stock = Math.max(0, Number(out.stock.toFixed(4)));
    ing.wac = out.wac;
    val = out.value;
  }
  delete ing.deficit;
  ing.updatedAt = Date.now();

  const mv = {
    id: uid('mv'), ingredientId, type,
    qty, date, time: time || nowTime(),
    ts: nextTs(), refType, refId,
    note: String(note || ''),
    value: Math.round(num(val, 0)),
    stockAfter: ing.stock,
    wacAfter: Number(ing.wac.toFixed(4)),
    clampedQty: clamped,
  };
  await db.writeBatch([
    { store: 'ingredients', value: ing },
    { store: 'movements', value: mv },
  ]);
  return { movement: mv, ingredient: ing };
}

/** ورود دستی (با امکان ثبت بهای خرید برای به‌روزرسانی میانگین) */
export async function manualIn({ ingredientId, qty, unit = null, unitCost = null, date = todayJalali(), note = '' }) {
  const ing = await db.get('ingredients', ingredientId);
  if (!ing) throw new Error('ماده اولیه یافت نشد');
  const q = num(qty, 0);
  if (q <= 0) throw new Error('مقدار ورود باید بزرگ‌تر از صفر باشد');
  const baseQty = toBaseQty(ing, q, unit || ing.baseUnit);
  const r = await applyMovement({
    ingredientId, type: 'in', signedQty: baseQty, date, refType: 'manual',
    note: note || `ورود دستی ${fmtQtyLocal(q)} ${unit || ing.baseUnit}`,
    unitCost: unitCost != null && unitCost !== '' ? num(unitCost, 0) / baseQty : null,
  });
  await db.logHistory({ entity: 'movements', entityId: r.movement.id, action: 'create', after: r.movement, note: 'ورود دستی' });
  return r;
}

/** خروج دستی (مصرف بدون فروش) */
export async function manualOut({ ingredientId, qty, unit = null, date = todayJalali(), note = '' }) {
  const ing = await db.get('ingredients', ingredientId);
  if (!ing) throw new Error('ماده اولیه یافت نشد');
  const q = num(qty, 0);
  if (q <= 0) throw new Error('مقدار خروج باید بزرگ‌تر از صفر باشد');
  const baseQty = toBaseQty(ing, q, unit || ing.baseUnit);
  const r = await applyMovement({
    ingredientId, type: 'out', signedQty: -baseQty, date, refType: 'manual',
    note: note || `خروج دستی ${fmtQtyLocal(q)} ${unit || ing.baseUnit}`,
  });
  await db.logHistory({ entity: 'movements', entityId: r.movement.id, action: 'create', after: r.movement, note: 'خروج دستی' });
  if (r.movement.clampedQty > 0) {
    return {
      ...r,
      warn: `موجودی «${ing.name}» کافی نبود؛ موجودی روی صفر ماند`,
    };
  }
  return r;
}

/** ثبت ضایعات */
export async function recordWaste({ ingredientId, qty, unit = null, reason = '', date = todayJalali() }) {
  const ing = await db.get('ingredients', ingredientId);
  if (!ing) throw new Error('ماده اولیه یافت نشد');
  const q = num(qty, 0);
  if (q <= 0) throw new Error('مقدار ضایعات باید بزرگ‌تر از صفر باشد');
  const baseQty = toBaseQty(ing, q, unit || ing.baseUnit);
  const r = await applyMovement({
    ingredientId, type: 'waste', signedQty: -baseQty, date, refType: 'waste',
    note: reason || 'ضایعات',
  });
  await db.logHistory({ entity: 'movements', entityId: r.movement.id, action: 'create', after: r.movement, note: 'ضایعات' });
  if (r.movement.clampedQty > 0) {
    return {
      ...r,
      warn: `موجودی «${ing.name}» کافی نبود؛ موجودی روی صفر ماند`,
    };
  }
  return r;
}

/**
 * ثبت ضایعات «غذای پخته‌شده» (غیرقابل فروش).
 * ارزش ضایعات از بهای رسپی همان غذا × تعداد پرس محاسبه می‌شود و در سود و زیان لحاظ می‌گردد.
 * @param {object} cfg {foodId, qty, unitCost?, reason?, date?, deductIngredients?}
 *   unitCost: بهای هر پرس (اختیاری؛ پیش‌فرض از رسپی)
 *   deductIngredients: اگر روشن باشد، مواد اولیه همان تعداد پرس از انبار کسر می‌شود
 */
export async function recordFoodWaste({
  foodId, qty = 1, unitCost = null, reason = '', date = todayJalali(), deductIngredients = false,
}) {
  const food = await db.get('foods', foodId);
  if (!food) throw new Error('غذا یافت نشد');
  const q = num(qty, 0);
  if (q <= 0) throw new Error('تعداد پرس باید بزرگ‌تر از صفر باشد');

  const { foodCost } = await import('./recipeService.js');
  const info = await foodCost(foodId);
  const perPortion = unitCost != null && unitCost !== ''
    ? roundToman(num(unitCost, 0))
    : roundToman(info.cost);
  if (perPortion < 0) throw new Error('بهای هر پرس نمی‌تواند منفی باشد');
  const totalValue = roundToman(perPortion * q);

  const mv = {
    id: uid('mv'),
    ingredientId: null,
    kind: 'food',
    foodId,
    foodName: food.name,
    type: 'waste',
    qty: -q,
    portions: q,
    date,
    time: nowTime(),
    ts: nextTs(),
    refType: 'foodWaste',
    refId: '',
    note: String(reason || '').trim() || `ضایعات ${food.name}`,
    value: -totalValue,
    perPortion,
    stockAfter: null,
    wacAfter: null,
  };

  const ops = [{ store: 'movements', value: mv }];

  // اختیاری: کسر مواد اولیه رسپی از انبار (وقتی هنوز کسر نشده است)
  if (deductIngredients && info.hasRecipe && info.lines.length) {
    for (const line of info.lines) {
      const ing = await db.get('ingredients', line.ingredientId);
      if (!ing) continue;
      const baseQty = Number((line.baseQty * q).toFixed(4));
      if (baseQty <= 0) continue;
      const out = wacOut({ stock: num(ing.stock, 0), wac: num(ing.wac, 0) }, -baseQty);
      const stockAfter = Math.max(0, Number(out.stock.toFixed(4)));
      ops.push({ store: 'ingredients', value: { ...ing, stock: stockAfter, wac: out.wac, updatedAt: Date.now() } });
      ops.push({
        store: 'movements',
        value: {
          id: uid('mv'), ingredientId: ing.id, type: 'out',
          qty: -baseQty, date, time: mv.time, ts: nextTs(),
          refType: 'foodWaste', refId: mv.id,
          note: `مواد مصرفی ضایعات ${food.name}`,
          value: out.value, stockAfter,
          wacAfter: Number(out.wac.toFixed(4)),
          clampedQty: Math.max(0, Number((-out.stock).toFixed(4))),
        },
      });
    }
  }

  await db.writeBatch(ops);
  await db.logHistory({ entity: 'movements', entityId: mv.id, action: 'create', after: mv, note: 'ضایعات غذای پخته‌شده' });
  return { movement: mv, perPortion, total: totalValue, hasRecipe: info.hasRecipe, warnings: info.warnings };
}

/** حذف سند ضایعات غذا (و برگرداندن مواد اولیهای که با آن کسر شده بود) */
export async function deleteFoodWaste(id) {
  const mv = await db.get('movements', id);
  if (!mv || mv.type !== 'waste' || mv.kind !== 'food') throw new Error('سند ضایعات غذا یافت نشد');
  const ops = [{ store: 'movements', delete: id }];
  const children = (await db.getAll('movements')).filter((m) => m.refType === 'foodWaste' && m.refId === id);
  for (const ch of children) {
    const ing = await db.get('ingredients', ch.ingredientId);
    if (ing) {
      const back = wacIn({ stock: num(ing.stock, 0), wac: num(ing.wac, 0) }, Math.abs(num(ch.qty, 0)), Math.abs(num(ch.value, 0)));
      ops.push({ store: 'ingredients', value: { ...ing, stock: back.stock, wac: back.wac, updatedAt: Date.now() } });
    }
    ops.push({ store: 'movements', delete: ch.id });
  }
  await db.writeBatch(ops);
  await db.logHistory({ entity: 'movements', entityId: id, action: 'delete', before: mv, note: 'حذف ضایعات غذا' });
  return true;
}

/** شمارش واقعی و اعمال اختلاف */
export async function applyCount({ date = todayJalali(), items = [], note = '' }) {
  const ops = [];
  const results = [];
  for (const it of items) {
    const ing = await db.get('ingredients', it.ingredientId);
    if (!ing) continue;
    const countQty = Math.max(0, num(it.countQty, 0));
    const sys = Math.max(0, num(ing.stock, 0));
    const diff = Number((countQty - sys).toFixed(3));
    if (Math.abs(diff) < 1e-9) continue;
    const r = await applyMovement({
      ingredientId: ing.id, type: 'adjust', signedQty: diff, date, refType: 'count',
      note: note || `شمارش: سیستمی ${fmtQtyLocal(sys)} ← واقعی ${fmtQtyLocal(countQty)}`,
    });
    results.push(r);
    ops.push({ ingredientId: ing.id, sys, countQty, diff, after: r.ingredient.stock });
  }
  const countRec = {
    id: uid('cnt'), date, ts: Date.now(), note: String(note || '').trim(),
    items: results.map((r) => ({ ingredientId: r.movement.ingredientId, after: r.ingredient.stock })),
    diffs: ops,
  };
  await db.put('counts', countRec);
  await db.logHistory({ entity: 'counts', entityId: countRec.id, action: 'create', after: countRec, note: 'شمارش موجودی' });
  return { count: countRec, results };
}

/** بازگردانی خرید (توسط purchaseService) */
export async function reversePurchaseLine(ingredientId, qtyBase, lineTotal) {
  const ing = await db.get('ingredients', ingredientId);
  if (!ing) return null;
  const qty = Math.abs(num(qtyBase, 0));
  const stock = Math.max(0, num(ing.stock, 0));
  const state = wacReverse({ stock, wac: num(ing.wac, 0) }, Math.min(qty, stock), lineTotal);
  ing.stock = Math.max(0, state.stock);
  ing.wac = state.wac;
  delete ing.deficit;
  ing.updatedAt = Date.now();
  await db.put('ingredients', ing);
  return ing;
}

/* ---------- گزارش‌ها ---------- */

export async function lowStockList() {
  const all = await listIngredients();
  return all.filter((i) => i.minStock > 0 && num(i.stock, 0) <= num(i.minStock, 0));
}

/**
 * فهرست کمبود مواد اولیه برای تهیه «لیست خرید».
 * کمبود = موجودی برابر یا زیر حد بحرانی (minStock).
 * suggested = مقدار پیشنهادی خرید برای رسیدن به حد بحرانی.
 */
export async function shortageList({ includeAll = false } = {}) {
  const all = await listIngredients();
  const rows = all.map((i) => {
    const stock = Math.max(0, num(i.stock, 0));
    const minStock = num(i.minStock, 0);
    const wac = num(i.wac, 0);
    const deficit = Math.max(0, Number((minStock - stock).toFixed(3)));  // فاصله تا حد بحرانی
    const below = minStock > 0 && stock <= minStock;
    return {
      ...i,
      stock, minStock, wac,
      deficit,
      below,
      suggested: deficit,
      estimated: roundToman(deficit * wac),
    };
  }).filter((r) => includeAll || r.below);
  return rows.sort((a, b) => (b.deficit - a.deficit) || String(a.name).localeCompare(String(b.name), 'fa'));
}

export async function expiryList(days = 7) {
  const all = await listIngredients();
  const today = todayJalali();
  const limit = addDaysJalali(today, days);
  return all
    .filter((i) => i.expiryDate)
    .map((i) => ({ ...i, expired: i.expiryDate < today, soon: i.expiryDate >= today && i.expiryDate <= limit }))
    .filter((i) => i.expired || i.soon)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

/** گردش یک ماده در بازه */
export async function materialFlow(ingredientId, from, to) {
  const ing = await db.get('ingredients', ingredientId);
  if (!ing) throw new Error('ماده اولیه یافت نشد');
  const rows = (await db.getByIndex('movements', 'ingredientId', ingredientId))
    .filter((m) => (!from || m.date >= from) && (!to || m.date <= to))
    .sort((a, b) => a.ts - b.ts);
  return { ingredient: ing, rows };
}

/* کمکی محلی */
function fmtQtyLocal(n) {
  const x = num(n, 0);
  return Number.isInteger(x) ? String(x) : String(Number(x.toFixed(3)));
}
