/* ============================================================
   سرویس مشتریان — ثبت دستی مشتری + اشتراک + ادغام با فروش‌ها
   ============================================================ */

import * as db from '../core/db.js';
import { listCustomers } from './salesService.js';
import { uid, todayJalali, addDaysJalali, roundToman } from '../core/utils.js';

/** نرمال‌سازی نام برای کلید یکتا */
function normalizeName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ');
}

/** نرمال‌سازی تلفن: فقط رقم‌ها (فارسی/لاتین) */
export function normalizePhone(phone) {
  return String(phone || '')
    .replace(/[^\d۰-۹]/g, '')
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
}

/** فهرست مشتریان ثبت‌شده در پایگاه داده */
export async function listRegistry() {
  return db.getAll('customers');
}

/**
 * افزودن مشتری جدید (ثبت دستی).
 * نام الزامی؛ تلفن تکراری مجاز نیست.
 */
export async function addCustomer({ name, phone = '', address = '', nationalId = '' }) {
  const n = normalizeName(name);
  if (!n) throw new Error('نام مشتری الزامی است');
  const p = normalizePhone(phone);
  if (p && p.length < 8) throw new Error('شماره تلفن معتبر نیست');
  const all = await listRegistry();
  if (p && all.some((c) => normalizePhone(c.phone) === p)) {
    throw new Error('مشتری با این شماره تلفن قبلاً ثبت شده است');
  }
  const rec = {
    id: uid('cus'),
    name: n,
    phone: String(phone || '').trim(),
    address: String(address || '').trim(),
    nationalId: String(nationalId || '').trim(),
    createdAt: todayJalali(),
    sub: null, // { plan, start, end, note }
  };
  await db.put('customers', rec);
  return rec;
}

/** ویرایش اطلاعات پایه مشتری */
export async function updateCustomer(id, patch) {
  const all = await listRegistry();
  const c = all.find((x) => x.id === id);
  if (!c) throw new Error('مشتری یافت نشد');
  const next = { ...c };
  if (patch.name !== undefined) {
    const n = normalizeName(patch.name);
    if (!n) throw new Error('نام مشتری الزامی است');
    next.name = n;
  }
  if (patch.phone !== undefined) {
    const p = normalizePhone(patch.phone);
    if (p && all.some((x) => x.id !== id && normalizePhone(x.phone) === p)) {
      throw new Error('مشتری با این شماره تلفن قبلاً ثبت شده است');
    }
    next.phone = String(patch.phone || '').trim();
  }
  if (patch.address !== undefined) next.address = String(patch.address || '').trim();
  if (patch.nationalId !== undefined) next.nationalId = String(patch.nationalId || '').trim();
  await db.put('customers', next);
  return next;
}

/**
 * ثبت/به‌روزرسانی اشتراک مشتری.
 * @param {{plan:string, start:string, end:string, note?:string}} sub
 */
export async function setSubscription(id, sub) {
  const all = await listRegistry();
  const c = all.find((x) => x.id === id);
  if (!c) throw new Error('مشتری یافت نشد');
  const plan = String(sub.plan || '').trim();
  const start = String(sub.start || '').trim();
  const end = String(sub.end || '').trim();
  if (!plan) throw new Error('نام طرح اشتراک الزامی است');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    throw new Error('تاریخ شروع و پایان باید به شکل ۱۴۰۴-۰۱-۰۱ باشد');
  }
  if (end < start) throw new Error('تاریخ پایان قبل از شروع است');
  const next = {
    ...c,
    sub: { plan, start, end, note: String(sub.note || '').trim() },
  };
  await db.put('customers', next);
  return next;
}

/** لغو اشتراک مشتری */
export async function clearSubscription(id) {
  const all = await listRegistry();
  const c = all.find((x) => x.id === id);
  if (!c) throw new Error('مشتری یافت نشد');
  const next = { ...c, sub: null };
  await db.put('customers', next);
  return next;
}

/**
 * وضعیت اشتراک نسبت به امروز:
 * none | active | soon (کمتر از ۷ روز مانده) | expired
 */
export function subStatus(sub, today = todayJalali()) {
  if (!sub || !sub.end) return 'none';
  if (sub.end < today) return 'expired';
  const soonLimit = addDaysJalali(today, 7);
  if (sub.end <= soonLimit) return 'soon';
  return 'active';
}

/**
 * ادغام مشتریان فروش‌ها با ثبت دستی:
 * - مشتریان فروش مثل قبل (آمار خرید/طلب) + اطلاعات ثبت‌شده (آدرس، کدملی، اشتراک)
 * - مشتریان دستی بدون فروش هم با آمار صفر نمایش داده می‌شوند
 */
export async function listMergedCustomers() {
  const [fromSales, registry] = await Promise.all([listCustomers(), listRegistry()]);
  const byPhone = new Map();
  const byName = new Map();
  for (const r of registry) {
    const p = normalizePhone(r.phone);
    if (p) byPhone.set(p, r);
    byName.set(normalizeName(r.name), r);
  }
  const usedIds = new Set();
  const registryIds = new Set(registry.map((r) => r.id));

  const merged = fromSales.map((c) => {
    const p = normalizePhone(c.phone);
    const reg = (p && byPhone.get(p)) || byName.get(normalizeName(c.name)) || null;
    if (reg) usedIds.add(reg.id);
    // customerId در سند فروش ممکن است به رکورد دفترچه‌ای اشاره کند که حذف شده؛
    // چنین پیوند منسوخی را نادیده می‌گیریم تا «اشتراک» و «حذف» روی سطرهای
    // مشتق‌شده از فروش درست کار کنند (و در صورت نیاز رکورد جدید ساخته شود).
    const linkedId = c.customerId && registryIds.has(c.customerId) ? c.customerId : null;
    return {
      ...c,
      items: c.items || [],
      itemCount: c.itemCount || 0,
      registryId: reg ? reg.id : linkedId,
      address: reg ? reg.address || '' : '',
      nationalId: reg ? reg.nationalId || '' : '',
      sub: reg ? reg.sub || null : null,
      subStatus: subStatus(reg ? reg.sub : null),
    };
  });

  // مشتریان دستی بدون هیچ فروش
  for (const r of registry) {
    if (usedIds.has(r.id)) continue;
    merged.push({
      key: normalizePhone(r.phone) || normalizeName(r.name),
      registryId: r.id,
      name: r.name,
      phone: r.phone,
      address: r.address || '',
      nationalId: r.nationalId || '',
      sub: r.sub || null,
      subStatus: subStatus(r.sub),
      customerId: null,
      salesCount: 0,
      total: roundToman(0),
      credit: roundToman(0),
      lastDate: '',
      sales: [],
      items: [],
      itemCount: 0,
    });
  }

  return merged.sort(
    (a, b) => b.credit - a.credit || b.total - a.total || a.name.localeCompare(b.name, 'fa'),
  );
}

/**
 * جستجوی مشتری رجیستری: اول با شناسه (اگر از فهرست انتخاب شده)، سپس تلفن، سپس نام.
 * برای سربرگ خریدار در فاکتور رسمی و آمار مشتری.
 */
export async function findRegistryCustomer({ id = '', phone = '', name = '' } = {}) {
  const all = await listRegistry();
  if (id) {
    const byId = all.find((c) => c.id === id);
    if (byId) return byId;
  }
  const p = normalizePhone(phone);
  if (p) {
    const hit = all.find((c) => normalizePhone(c.phone) === p);
    if (hit) return hit;
  }
  const n = normalizeName(name);
  if (n) return all.find((c) => normalizeName(c.name) === n) || null;
  return null;
}

/** شماره‌گذاری اشتراک‌های فعال امروز (برای KPI) */
export function countActiveSubs(list, today = todayJalali()) {
  return list.filter((c) => {
    const st = subStatus(c.sub, today);
    return st === 'active' || st === 'soon';
  }).length;
}

/**
 * حذف رکورد دفترچهٔ مشتری (نام/تلفن/نشانی/کدملی/اشتراک).
 * اسناد فروش، فاکتورها و طلب نسیه هرگز حذف یا تغییر داده نمی‌شوند؛
 * مشتری‌ای که فقط روی اسناد فروش ثبت شده (بدون رکورد دفترچه) قابل حذف نیست.
 * @param {string} id شناسهٔ رکورد دفترچه
 */
export async function deleteCustomer(id) {
  const all = await listRegistry();
  const c = all.find((x) => x.id === id);
  if (!c) throw new Error('مشتری در دفترچه یافت نشد (شاید قبلاً حذف شده باشد)');
  await db.del('customers', id);
  try {
    await db.logHistory({ entity: 'customers', entityId: id, action: 'delete', before: c });
  } catch { /* لاگ اختیاری است */ }
  return { id, name: c.name };
}
