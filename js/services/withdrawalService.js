/* ============================================================
   سرویس برداشت مصرف شخصی شریک از انبار
   خروج غیرنقدی کالا به حساب شریک: موجودی کسر می‌شود و به مبلغ
   بهای میانگین وزنی (WAC) لحظهٔ خروج از ماندهٔ حساب شریک
   کم می‌شود — بدون عبور از صندوق و بدون اثر روی بهای تمام‌شدهٔ فروش.
   ============================================================ */

import * as db from '../core/db.js';
import { wacIn, wacOut } from '../core/money.js';
import { toBaseQty } from './inventoryService.js';
import { uid, nextTs, num, roundToman, todayJalali, nowTime, toFa, fmtQty, weekdayOf } from '../core/utils.js';

/**
 * ثبت «برداشت مصرف شخصی» — دو سند در یک تراکنش:
 *  ۱) سند خروج انبار (movements) با بهای میانگین وزنی لحظه‌ای
 *  ۲) حرکت «برداشت شریک» (partnerEntries, type='withdraw') با لینک دوطرفه — بدون جابه‌جایی وجه نقد
 * @returns {{ movement: object, entry: object, amount: number, ingredientName: string }}
 */
export async function recordPersonalWithdrawal({ ingredientId, partnerId, qty, unit = null, date = todayJalali(), note = '' }) {
  const partner = await db.get('partners', partnerId);
  if (!partner) throw new Error('شریک یافت نشد');
  const ing = await db.get('ingredients', ingredientId);
  if (!ing) throw new Error('ماده اولیه یافت نشد');
  const q = num(qty, 0);
  if (q <= 0) throw new Error('مقدار برداشت باید بزرگ‌تر از صفر باشد');

  const baseQty = toBaseQty(ing, q, unit || ing.baseUnit);
  const stock = Math.max(0, num(ing.stock, 0));
  if (baseQty > stock) {
    throw new Error(`موجودی «${ing.name}» کافی نیست — موجود: ${toFa(fmtQty(stock))} ${ing.baseUnit}`);
  }
  const wac = num(ing.wac, 0);
  if (wac <= 0) {
    throw new Error('این ماده بهای ثبت‌شده‌ای ندارد؛ ابتدا یک سند خرید/ورود با بها برای آن ثبت کنید تا مبلغ برداشت قابل محاسبه باشد');
  }

  const noteTxt = String(note || '').trim();
  const out = wacOut({ stock, wac }, baseQty);
  const value = roundToman(out.value);
  if (value <= 0) throw new Error('مبلغ برداشت محاسبه نشد (بهای میانگین صفر است)');

  const time = nowTime();
  const weekday = weekdayOf(date);
  const mvId = uid('mv');
  const entryId = uid('pe');
  const qtyLabel = `${fmtQty(baseQty)} ${ing.baseUnit}`;
  const detail = `${ing.name} — ${fmtQty(q)} ${unit || ing.baseUnit} (${qtyLabel})`;
  const fullNote = noteTxt ? `${detail} — ${noteTxt}` : detail;
  const newStock = Number(Math.max(0, out.stock).toFixed(4));

  // «روز هفته» داخل خود اسناد هم ذخیره می‌شود تا بدون محاسبهٔ مجدد قابل استناد باشد
  const movement = {
    id: mvId, ingredientId, type: 'out',
    qty: -baseQty, date, time, ts: nextTs(),
    refType: 'partnerWithdraw', refId: entryId,
    partnerId: partner.id, partnerName: partner.name,
    weekday,
    note: `مصرف شخصی — ${partner.name} — ${fullNote}`,
    value, stockAfter: newStock, wacAfter: Number(wac.toFixed(4)), clampedQty: 0,
  };
  const entry = {
    id: entryId, partnerId: partner.id, partnerName: partner.name,
    type: 'withdraw', label: 'برداشت شریک',
    amount: value, date, time, ts: Date.now(), weekday,
    note: `مصرف شخصی از انبار: ${fullNote} — بهای میانگین ${roundToman(wac)} تومان`,
    refType: 'movement', refId: mvId,
    uniqueKey: `stockWithdraw:${mvId}`,
    createdAt: Date.now(),
  };

  await db.writeBatch([
    { store: 'ingredients', value: { ...ing, stock: newStock, wac, updatedAt: Date.now() } },
    { store: 'movements', value: movement },
    { store: 'partnerEntries', value: entry },
  ]);
  await db.logHistory({
    entity: 'partnerEntries', entityId: entry.id, action: 'create', after: entry,
    note: `مصرف شخصی انبار — ${partner.name} — ${ing.name} ×${qtyLabel}`,
  });
  return { movement, entry, amount: value, ingredientName: ing.name };
}

/**
 * فهرست «برداشت‌های مصرف شخصی» در یک بازه (برای گزارش‌ها)
 * @returns آرایه‌ای از { date, weekday, partnerId, partnerName, ingredientId, ingredientName, qtyBase, unit, value, note }
 */
export async function listPersonalWithdrawals({ from = null, to = null, partnerId = null } = {}) {
  const [movs, ings] = await Promise.all([db.getAll('movements'), db.getAll('ingredients')]);
  const ingMap = new Map(ings.map((i) => [i.id, i]));
  return movs
    .filter((m) => m.refType === 'partnerWithdraw')
    .filter((m) => (!from || m.date >= from) && (!to || m.date <= to))
    .filter((m) => (!partnerId || m.partnerId === partnerId))
    .map((m) => {
      const ing = ingMap.get(m.ingredientId);
      return {
        ...m,
        qtyBase: Math.abs(num(m.qty, 0)),
        unit: ing?.baseUnit || '',
        ingredientName: ing?.name || '—',
      };
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.ts || 0) - (a.ts || 0));
}

/** بازگردانی موجودی وقتی حرکتِ متصلِ شریک حذف می‌شود (موجودی با همان بهای خروج برمی‌گردد) */
export async function reversePersonalWithdrawalOps(movementId) {
  const mv = await db.get('movements', movementId);
  if (!mv || mv.refType !== 'partnerWithdraw') return [];
  const ing = await db.get('ingredients', mv.ingredientId);
  const qtyBase = Math.abs(num(mv.qty, 0));
  const wac = num(ing?.wac, 0) || (qtyBase > 0 ? num(mv.value, 0) / qtyBase : 0);
  const state = ing ? wacIn({ stock: Math.max(0, num(ing.stock, 0)), wac }, qtyBase, qtyBase * wac) : null;
  const ops = [];
  if (ing && state) {
    ops.push({
      store: 'ingredients',
      value: { ...ing, stock: Number(state.stock.toFixed(4)), wac: state.wac, updatedAt: Date.now() },
    });
  }
  ops.push({ store: 'movements', delete: mv.id });
  return ops;
}
