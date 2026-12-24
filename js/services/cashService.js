/* ============================================================
   سرویس صندوق (دخل) — گردش نقدی
   ============================================================ */

import * as db from '../core/db.js';
import { getSettings, saveSettings } from '../core/settings.js';
import { uid, num, todayJalali, nowTime, roundToman } from '../core/utils.js';

/**
 * تفکیک دو بخش دخل: «نقد داخل دخل» و «حساب بانکی» (حساب متصل به دستگاه‌های کارتخوان).
 * هر سند دخل با فیلد account = 'cash' | 'bank' مشخص می‌شود؛ سندهای قدیمی با مهاجرت خودکار تفکیک می‌شوند.
 */
export const ACCOUNTS = [
  { value: 'cash', label: 'نقد دخل' },
  { value: 'bank', label: 'حساب بانکی' },
];

/** حساب یک سند دخل (سندهای بدون account، نقدی فرض می‌شوند) */
export function entryAccount(e) {
  return e?.account === 'bank' ? 'bank' : 'cash';
}

const sumsAccount = (entries, account) => {
  let bal = 0;
  for (const e of entries) {
    if (e.excludeFromCashbox) continue;
    if (entryAccount(e) !== account) continue;
    bal += e.type === 'in' ? num(e.amount, 0) : -num(e.amount, 0);
  }
  return roundToman(bal);
};

/** ماندهٔ یک بخش دخل ('cash' | 'bank') — بدون آرگومان: کل دخل (هر دو بخش) */
export async function accountBalance(account) {
  const entries = await db.getAll('cashEntries');
  if (account === 'cash' || account === 'bank') return sumsAccount(entries, account);
  return roundToman(sumsAccount(entries, 'cash') + sumsAccount(entries, 'bank'));
}

/** ماندهٔ هر دو بخش + جمع کل (با یک بار خواندن) */
export async function accountBalances() {
  const entries = await db.getAll('cashEntries');
  const cash = sumsAccount(entries, 'cash');
  const bank = sumsAccount(entries, 'bank');
  return { cash, bank, total: roundToman(cash + bank) };
}

/**
 * مهاجرت یک‌بارهٔ تفکیک نقد/بانک: هر سند صندوقِ بدون فیلد account را بر اساس نوع می‌سنجد:
 *  - فروش کارت‌خوان (saleCard) و دریافت نسیهٔ کارتی/انتقالی → بانک
 *  - هزینه‌های ثبت‌شده با منبع «حساب بانکی» (source=card) → بانک
 *  - خریدهای ثبت‌شده با منبع بانکی → بانک
 *  - بقیه (نقدی، شریک، حقوق، تأمین‌کننده و…) → نقد داخل دخل
 * ایدمپوتنت است (flag در تنظیمات).
 */
export async function ensureAccountSplit() {
  const st = getSettings();
  if (st.accountSplitDone) return { done: true, assigned: 0 };
  const [entries, expenses, purchases] = await Promise.all([
    db.getAll('cashEntries'),
    db.getAll('expenses'),
    db.getAll('purchases'),
  ]);
  const expById = new Map(expenses.map((e) => [e.id, e]));
  const purById = new Map(purchases.map((p) => [p.id, p]));
  const ops = [];
  for (const e of entries) {
    if (e.account === 'cash' || e.account === 'bank') continue;
    let account = 'cash';
    switch (e.refType) {
      case 'saleCard':
        account = 'bank';
        break;
      case 'creditPayment':
        account = (e.method === 'card' || e.method === 'transfer') ? 'bank' : 'cash';
        break;
      case 'expense':
      case 'staffPayment':
        account = expById.get(e.refId)?.source === 'card' ? 'bank' : 'cash';
        break;
      case 'purchase': {
        const src = purById.get(e.refId)?.paymentSource;
        account = (src === 'card' || src === 'bank') ? 'bank' : 'cash';
        break;
      }
      default:
        account = 'cash';
    }
    ops.push({ store: 'cashEntries', value: { ...e, account } });
  }
  if (ops.length) await db.writeBatch(ops);
  if (ops.length) {
    await db.logHistory({
      entity: 'cashEntries', entityId: 'account-split', action: 'update',
      note: `مهاجرت تفکیک نقد/بانک: ${ops.length} سند دخل با حساب مشخص شد (کارت‌خوان و هزینه‌های بانکی ← بانک؛ بقیه ← نقد)`,
    });
  }
  saveSettings({ accountSplitDone: true });
  return { done: false, assigned: ops.length };
}

/** انتقال پول بین دو بخش دخل (انتقال به/از بانک) — بدون اثر روی جمع کل */
export async function createTransfer({ amount, direction = 'toBank', note = '', date = todayJalali() }) {
  const amt = roundToman(num(amount, 0));
  if (amt <= 0) throw new Error('مبلغ انتقال باید بزرگ‌تر از صفر باشد');
  const toBank = direction !== 'toCash';
  const label = toBank ? 'انتقال نقد به حساب بانکی' : 'برداشت از حساب بانکی به نقد';
  const transferId = uid('tr');
  const ts = Date.now();
  const desc = String(note || '').trim() || label;
  const outEntry = {
    id: uid('cash'), date, time: nowTime(), ts,
    type: 'out', account: toBank ? 'cash' : 'bank', amount: amt,
    category: 'انتقال نقد↔بانک', description: desc,
    refType: 'transfer', refId: transferId,
  };
  const inEntry = {
    id: uid('cash'), date, time: outEntry.time, ts: ts + 1,
    type: 'in', account: toBank ? 'bank' : 'cash', amount: amt,
    category: 'انتقال نقد↔بانک', description: desc,
    refType: 'transfer', refId: transferId,
  };
  await db.writeBatch([
    { store: 'cashEntries', value: outEntry },
    { store: 'cashEntries', value: inEntry },
  ]);
  await db.logHistory({ entity: 'cashEntries', entityId: transferId, action: 'create', after: { out: outEntry, in: inEntry }, note: label });
  return { transferId, outEntry, inEntry };
}

/** حذف یک انتقال (هر دو سمت) — با تأیید کاربر در رابط */
export async function deleteTransfer(transferId) {
  const entries = await db.getAll('cashEntries');
  const legs = entries.filter((e) => e.refType === 'transfer' && e.refId === transferId);
  if (!legs.length) throw new Error('انتقالی با این شناسه یافت نشد');
  const ops = legs.map((e) => ({ store: 'cashEntries', delete: e.id }));
  await db.writeBatch(ops);
  await db.logHistory({ entity: 'cashEntries', entityId: transferId, action: 'delete', before: legs, note: 'حذف انتقال نقد↔بانک' });
  return true;
}

/**
 * ماندهٔ دخل = ورودی‌ها − خروجی‌ها (اسناد excludeFromCashbox شمرده نمی‌شوند).
 * بدون آرگومان: کل دخل (نقدی + حساب بانکی). با 'cash'/'bank': همان بخش.
 */
export async function cashBalance(account) {
  if (account === 'cash' || account === 'bank') return accountBalance(account);
  const entries = await db.getAll('cashEntries');
  let bal = 0;
  for (const e of entries) {
    if (e.excludeFromCashbox) continue;
    bal += e.type === 'in' ? num(e.amount, 0) : -num(e.amount, 0);
  }
  return roundToman(bal);
}

/** مانده صندوق تا پایان یک تاریخ */
export async function cashBalanceTo(date, account) {
  const entries = await db.getAll('cashEntries');
  let bal = 0;
  for (const e of entries) {
    if (e.excludeFromCashbox || e.date > date) continue;
    if (account && entryAccount(e) !== account) continue;
    bal += e.type === 'in' ? num(e.amount, 0) : -num(e.amount, 0);
  }
  return roundToman(bal);
}

/**
 * مهاجرت یک‌باره: سند دستی «موجودی صندوق» که با کلیک روی «حساب بانکی» به‌اشتباه
 * از گردش دخل خارج شده بود (۱۴۰۵-۱۰-۰۴) دوباره وارد گردش می‌شود.
 * فقط اسناد دستیِ ورودیِ دستهٔ «موجودی» برمی‌گردند؛ فروش‌های کارت‌خوانِ قدیمیِ
 * پرچم‌دار و بقیهٔ اسناد دست‌نخورده می‌مانند. ایدمپوتنت است (flag در تنظیمات).
 */
export async function restoreManualMojjodiEntry() {
  const st = getSettings();
  if (st.mojoodiRestoreDone) return { done: true, restored: 0 };
  const entries = await db.getAll('cashEntries');
  const candidates = entries.filter((e) =>
    e.excludeFromCashbox === true &&
    e.refType === 'manual' &&
    e.type === 'in' &&
    (e.category === 'موجودی' || e.description === 'موجودی صندوق')
  );
  if (candidates.length) {
    await db.writeBatch(candidates.map((e) => ({ store: 'cashEntries', value: { ...e, excludeFromCashbox: false } })));
    for (const before of candidates) {
      await db.logHistory({
        entity: 'cashEntries', entityId: before.id, action: 'update',
        before, after: { ...before, excludeFromCashbox: false },
        note: 'اصلاح: سند «موجودی صندوق» دوباره وارد گردش دخل شد',
      });
    }
  }
  saveSettings({ mojoodiRestoreDone: true });
  return { done: false, restored: candidates.length };
}

/** ایجاد/همگام‌سازی موجودی ابتدای صندوق با تنظیمات */
export async function ensureInitialCash() {
  const entries = await db.getAll('cashEntries');
  const existing = entries.find((e) => e.refType === 'initial');
  const amount = roundToman(num(getSettings().initialCash, 0));

  if (existing) {
    // فقط مقادیر مثبت تنظیمات اعمال می‌شوند تا پاک‌شدن تصادفی LocalStorage سرمایه را از بین نبرد
    if (amount > 0 && num(existing.amount, 0) !== amount) {
      const updated = { ...existing, amount, ts: Date.now() };
      await db.put('cashEntries', updated);
      await db.logHistory({ entity: 'cashEntries', entityId: existing.id, action: 'update', before: existing, after: updated, note: 'اصلاح سرمایه اولیه صندوق' });
      return updated;
    }
    return null;
  }
  if (amount <= 0) return null;
  const entry = {
    id: uid('cash'), date: todayJalali(), time: nowTime(), ts: Date.now(),
    type: 'in', amount, category: 'سرمایه اولیه',
    description: 'موجودی ابتدای صندوق',
    refType: 'initial', refId: 'initial',
  };
  await db.put('cashEntries', entry);
  await db.logHistory({ entity: 'cashEntries', entityId: entry.id, action: 'create', after: entry, note: 'سرمایه اولیه صندوق' });
  return entry;
}

/**
 * گردش صندوق. به‌صورت پیش‌فرض فقط حرکات «نقدی» برگردانده می‌شوند؛
 * ورودی‌های کارت‌خوان (excludeFromCashbox) برای گزارش کارت‌خوان نگه
 * داشته می‌شوند و در دخل و مانده صندوق اثری ندارند.
 */
export async function listCashEntries(filters = {}) {
  let rows = await db.getAll('cashEntries');
  if (!filters.includeExcluded) rows = rows.filter((e) => !e.excludeFromCashbox);
  if (filters.from) rows = rows.filter((e) => e.date >= filters.from);
  if (filters.to) rows = rows.filter((e) => e.date <= filters.to);
  if (filters.date) rows = rows.filter((e) => e.date === filters.date);
  if (filters.type) rows = rows.filter((e) => e.type === filters.type);
  if (filters.account === 'cash' || filters.account === 'bank') rows = rows.filter((e) => entryAccount(e) === filters.account);
  if (filters.search) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter((e) =>
      String(e.description || '').toLowerCase().includes(q) ||
      String(e.category || '').toLowerCase().includes(q)
    );
  }
  return rows.sort((a, b) => b.ts - a.ts);
}

/** ثبت دستی در صندوق */
export async function addCashEntry({ type, amount, category = 'دستی', description = '', date = todayJalali(), account = 'cash' }) {
  if (type !== 'in' && type !== 'out') throw new Error('نوع تراکنش نامعتبر است');
  const amt = roundToman(num(amount, 0));
  if (amt <= 0) throw new Error('مبلغ باید بزرگ‌تر از صفر باشد');
  const entry = {
    id: uid('cash'), date, time: nowTime(), ts: Date.now(),
    type, amount: amt,
    account: account === 'bank' ? 'bank' : 'cash',
    category: String(category || 'دستی').trim(),
    description: String(description || '').trim(),
    refType: 'manual', refId: null,
  };
  await db.put('cashEntries', entry);
  await db.logHistory({ entity: 'cashEntries', entityId: entry.id, action: 'create', after: entry, note: 'ثبت دستی صندوق' });
  return entry;
}

export async function deleteCashEntry(id) {
  const before = await db.get('cashEntries', id);
  if (!before) throw new Error('سند یافت نشد');
  if (before.refType === 'transfer') {
    throw new Error('برای حذف انتقال، از گزینهٔ «حذف انتقال» استفاده کنید');
  }
  if (['sale', 'saleCard', 'creditPayment', 'purchase', 'expense', 'supplierPayment', 'staffPayment', 'partner', 'initial'].includes(before.refType)) {
    throw new Error('این سند به یک عملیات اصلی متصل است؛ از همان بخش قابل حذف/انصراف است');
  }
  await db.del('cashEntries', id);
  await db.logHistory({ entity: 'cashEntries', entityId: id, action: 'delete', before });
  return true;
}

/**
 * مجموع فروش کارت‌خوان در یک بازه (جدا از صندوق).
 * این مبالغ به حساب بانکی/دستگاه می‌روند و در دخل نقدی شمرده نمی‌شوند.
 */
export async function cardSalesFlow(from, to) {
  const sales = await db.getAll('sales');
  let total = 0;
  for (const s of sales) {
    if (from && s.date < from) continue;
    if (to && s.date > to) continue;
    total += num(s.payments?.card, 0);
  }
  return roundToman(total);
}

/**
 * تفکیک مبالغ کارت‌خوان به تفکیک هر دستگاه (محاسبه خالص روی اسناد فروش).
 * فروش‌های چنددستگاهی از cardSplits و فروش‌های قدیمی از cardTerminal خوانده می‌شوند.
 * @returns {Array<{id:string, name:string, amount:number, count:number}>}
 */
export function cardTerminalsOfSales(sales) {
  const map = new Map();
  const add = (key, name, amount) => {
    const cur = map.get(key) || { id: key, name: name || 'نامشخص', amount: 0, count: 0 };
    if (name) cur.name = name;
    cur.amount += amount;
    cur.count += 1;
    map.set(key, cur);
  };

  for (const s of sales || []) {
    const card = num(s.payments?.card, 0);
    if (card <= 0) continue;
    const splits = (s.cardSplits || []).filter((x) => num(x.amount, 0) > 0);
    if (splits.length) {
      for (const sp of splits) {
        add(sp.id || `name:${sp.name || 'نامشخص'}`, sp.name || 'نامشخص', num(sp.amount, 0));
      }
    } else {
      const t = s.cardTerminal;
      add(t?.id || (t?.name ? `name:${t.name}` : 'unknown'), t?.name || 'نامشخص', card);
    }
  }

  return [...map.values()]
    .map((r) => ({ ...r, amount: roundToman(r.amount) }))
    .sort((a, b) => b.amount - a.amount || String(a.name).localeCompare(String(b.name), 'fa'));
}

/** تفکیک مبالغ کارت‌خوان در یک بازه زمانی، به تفکیک دستگاه */
export async function cardTerminalsFlow(from, to) {
  const sales = (await db.getAll('sales')).filter((s) => (!from || s.date >= from) && (!to || s.date <= to));
  return cardTerminalsOfSales(sales);
}

/**
 * گزارش صندوق یک بازه: مانده ابتدای دوره، ورودی/خروجی به تفکیک دسته،
 * گردش روزانه، تفکیک کارت‌خوان‌ها و مانده پایان دوره.
 * (همان قاعده مانده صندوق: اسناد excludeFromCashbox نادیده گرفته می‌شوند)
 */
export async function cashReport(from, to) {
  const entries = (await db.getAll('cashEntries')).filter((e) => !e.excludeFromCashbox && e.refType !== 'transfer');
  const inRange = (d) => (!from || d >= from) && (!to || d <= to);
  const signed = (e) => (e.type === 'in' ? num(e.amount, 0) : -num(e.amount, 0));

  const opening = roundToman(entries.filter((e) => from && e.date < from).reduce((s, e) => s + signed(e), 0));
  const rows = entries.filter((e) => inRange(e.date));

  const byCategory = (type) => {
    const map = new Map();
    for (const e of rows) {
      if (e.type !== type) continue;
      const key = e.category || 'سایر';
      map.set(key, (map.get(key) || 0) + num(e.amount, 0));
    }
    return [...map.entries()]
      .map(([name, amount]) => ({ name, amount: roundToman(amount) }))
      .sort((a, b) => b.amount - a.amount);
  };

  const inTotal = roundToman(rows.filter((e) => e.type === 'in').reduce((s, e) => s + num(e.amount, 0), 0));
  const outTotal = roundToman(rows.filter((e) => e.type === 'out').reduce((s, e) => s + num(e.amount, 0), 0));
  const net = roundToman(inTotal - outTotal);

  const dayMap = new Map();
  for (const e of rows) {
    const cur = dayMap.get(e.date) || { date: e.date, in: 0, out: 0 };
    if (e.type === 'in') cur.in += num(e.amount, 0);
    else cur.out += num(e.amount, 0);
    dayMap.set(e.date, cur);
  }
  const byDay = [...dayMap.values()]
    .map((d) => ({ date: d.date, in: roundToman(d.in), out: roundToman(d.out), net: roundToman(d.in - d.out) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    from, to,
    opening,
    inTotal, outTotal, net,
    closing: roundToman(opening + net),
    byCategoryIn: byCategory('in'),
    byCategoryOut: byCategory('out'),
    byDay,
    terminals: await cardTerminalsFlow(from, to),
    count: rows.length,
  };
}

/** گردش نقدی یک بازه: {in, out, net} */
export async function cashFlow(from, to) {
  const rows = await listCashEntries({ from, to });
  let inc = 0, out = 0;
  for (const e of rows) {
    if (e.excludeFromCashbox || e.refType === 'transfer') continue;
    if (e.type === 'in') inc += num(e.amount, 0);
    else out += num(e.amount, 0);
  }
  return { in: roundToman(inc), out: roundToman(out), net: roundToman(inc - out) };
}
