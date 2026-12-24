/* ============================================================
   سرویس شرکا — آورده، برداشت، وام، سهم سود/زیان و مانده حساب هر شریک
   ============================================================ */

import * as db from '../core/db.js';
import { uid, num, todayJalali, nowTime, roundToman, normalize, currentJalaliMonth } from '../core/utils.js';
import { reversePersonalWithdrawalOps } from './withdrawalService.js';

/**
 * انواع حرکت حساب شریک و اثر هرکدام:
 *  - equity: اثر روی «مانده حساب شریک» (+ سرمایه / − بدهی شریک)
 *  - liability: اثر روی «بدهی کسب‌وکار به شریک» (وام)
 *  - cash: 'in' | 'out' | null → آیا از/به صندوق پول جابه‌جا می‌شود؟
 */
export const ENTRY_TYPES = {
  capital: { label: 'آورده (سرمایه)', equity: 1, liability: 0, cash: 'in' },
  withdraw: { label: 'برداشت شریک', equity: -1, liability: 0, cash: 'out' },
  profit: { label: 'سهم سود', equity: 1, liability: 0, cash: null },
  loss: { label: 'سهم زیان', equity: -1, liability: 0, cash: null },
  loan: { label: 'وام شریک به کسب‌وکار', equity: 0, liability: 1, cash: 'in' },
  loanRepay: { label: 'بازپرداخت وام شریک', equity: 0, liability: -1, cash: 'out' },
  adjust: { label: 'اصلاح حساب', equity: 1, liability: 0, cash: null },
};

export const CASH_TYPES = Object.keys(ENTRY_TYPES).filter((t) => ENTRY_TYPES[t].cash);

/* ---------- شرکا ---------- */

export async function listPartners() {
  const rows = await db.getAll('partners');
  return rows.sort((a, b) => (Number(b.active !== false) - Number(a.active !== false))
    || String(a.name).localeCompare(String(b.name), 'fa'));
}

export async function getPartner(id) {
  return db.get('partners', id);
}

/** جمع درصد سهم سود شرکای فعال */
export async function shareTotal() {
  const rows = await listPartners();
  return Number(rows.filter((p) => p.active !== false)
    .reduce((s, p) => s + num(p.sharePercent, 0), 0).toFixed(4));
}

export async function addPartner({ name, phone = '', role = '', sharePercent = 0, active = true, joinedAt = null, notes = '' }) {
  const n = String(name || '').trim();
  if (!n) throw new Error('نام شریک الزامی است');
  const all = await db.getAll('partners');
  if (all.some((p) => normalize(p.name) === normalize(n))) throw new Error('شریکی با این نام وجود دارد');
  const share = Number(num(sharePercent, 0).toFixed(4));
  if (share < 0 || share > 100) throw new Error('درصد سهم سود باید بین ۰ تا ۱۰۰ باشد');
  const currentTotal = all.filter((p) => p.active !== false).reduce((s, p) => s + num(p.sharePercent, 0), 0);
  if (active !== false && currentTotal + share > 100.0001) {
    throw new Error(`جمع درصد شرکا از ۱۰۰٪ بیشتر می‌شود (فعلی: ${currentTotal}٪)`);
  }
  const rec = {
    id: uid('prt'),
    name: n,
    phone: String(phone || '').trim(),
    role: String(role || '').trim(),
    sharePercent: share,
    active: active !== false,
    joinedAt: joinedAt || todayJalali(),
    notes: String(notes || '').trim(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await db.put('partners', rec);
  await db.logHistory({ entity: 'partners', entityId: rec.id, action: 'create', after: rec, note: 'افزودن شریک' });
  return rec;
}

export async function updatePartner(id, patch) {
  const before = await db.get('partners', id);
  if (!before) throw new Error('شریک یافت نشد');
  const name = String(patch.name ?? before.name).trim();
  if (!name) throw new Error('نام شریک الزامی است');
  const all = await db.getAll('partners');
  if (all.some((p) => p.id !== id && normalize(p.name) === normalize(name))) throw new Error('شریکی با این نام وجود دارد');

  const after = {
    ...before,
    name,
    phone: patch.phone ?? before.phone,
    role: patch.role ?? before.role,
    sharePercent: patch.sharePercent != null ? Number(num(patch.sharePercent, 0).toFixed(4)) : num(before.sharePercent, 0),
    active: patch.active !== undefined ? !!patch.active : before.active !== false,
    joinedAt: patch.joinedAt ?? before.joinedAt,
    notes: patch.notes ?? before.notes,
    updatedAt: Date.now(),
  };
  if (after.sharePercent < 0 || after.sharePercent > 100) throw new Error('درصد سهم سود باید بین ۰ تا ۱۰۰ باشد');
  const otherTotal = all.filter((p) => p.id !== id && p.active !== false).reduce((s, p) => s + num(p.sharePercent, 0), 0);
  if (after.active && otherTotal + after.sharePercent > 100.0001) {
    throw new Error(`جمع درصد شرکا از ۱۰۰٪ بیشتر می‌شود (بقیه: ${otherTotal}٪)`);
  }
  await db.put('partners', after);
  await db.logHistory({ entity: 'partners', entityId: id, action: 'update', before, after, note: 'ویرایش شریک' });
  return after;
}

export async function deletePartner(id) {
  const before = await db.get('partners', id);
  if (!before) throw new Error('شریک یافت نشد');
  const entries = (await db.getAll('partnerEntries')).filter((e) => e.partnerId === id);
  if (entries.length) throw new Error('برای این شریک حرکت مالی ثبت شده است؛ به‌جای حذف، غیرفعال کنید');
  await db.del('partners', id);
  await db.logHistory({ entity: 'partners', entityId: id, action: 'delete', before, note: 'حذف شریک' });
  return true;
}

/* ---------- حرکات حساب شریک ---------- */

export async function listPartnerEntries({ partnerId = null, from = null, to = null, type = null } = {}) {
  let rows = await db.getAll('partnerEntries');
  if (partnerId) rows = rows.filter((e) => e.partnerId === partnerId);
  if (from) rows = rows.filter((e) => e.date >= from);
  if (to) rows = rows.filter((e) => e.date <= to);
  if (type) rows = rows.filter((e) => e.type === type);
  return rows.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.ts || 0) - (a.ts || 0));
}

/**
 * ثبت حرکت حساب شریک.
 * @param {object} cfg {partnerId, type, amount, date, note, toCash}
 *  toCash: null → پیش‌فرض نوع تعیین می‌کند؛ true/false → اجبار به جابه‌جایی/عدم جابه‌جایی پول در صندوق
 */
export async function addPartnerEntry({ partnerId, type, amount, date = todayJalali(), note = '', toCash = null }) {
  const def = ENTRY_TYPES[type];
  if (!def) throw new Error('نوع حرکت نامعتبر است');
  const partner = await db.get('partners', partnerId);
  if (!partner) throw new Error('شریک یافت نشد');

  const amt = roundToman(num(amount, 0));
  if (type === 'adjust') {
    if (!amt) throw new Error('مبلغ اصلاح نمی‌تواند صفر باشد');
    if (!String(note || '').trim()) throw new Error('برای «اصلاح حساب» نوشتن شرح الزامی است');
  } else if (amt <= 0) {
    throw new Error('مبلغ باید بزرگ‌تر از صفر باشد');
  }

  const entry = {
    id: uid('pe'),
    partnerId,
    partnerName: partner.name,
    type,
    label: def.label,
    amount: amt,
    date,
    time: nowTime(),
    ts: Date.now(),
    note: String(note || '').trim(),
    createdAt: Date.now(),
  };

  const cashWanted = toCash === null || toCash === undefined ? !!def.cash : !!toCash && !!def.cash;
  const ops = [{ store: 'partnerEntries', value: entry }];

  if (def.cash && cashWanted) {
    const isIn = def.cash === 'in';
    entry.cashEntryId = entry.id;
    ops.push({
      store: 'cashEntries',
      value: {
        id: uid('cash'),
        date,
        time: entry.time,
        ts: Date.now(),
        type: isIn ? 'in' : 'out',
        account: 'cash',
        amount: Math.abs(amt),
        category: `شریک: ${def.label}`,
        description: `${partner.name}${entry.note ? ` — ${entry.note}` : ''}`,
        refType: 'partner',
        refId: entry.id,
        partnerId,
      },
    });
  }

  await db.writeBatch(ops);
  await db.logHistory({ entity: 'partnerEntries', entityId: entry.id, action: 'create', after: entry, note: `${partner.name} — ${def.label}` });
  return entry;
}

/**
 * ثبت حرکت شریک متصل به یک سند دیگر (مثل خرید انبار) — بدون جابه‌جایی پول در صندوق.
 * refType/refId برای پیدا کردن و برگشت دادن حرکت هنگام حذف سند مبدأ استفاده می‌شود.
 */
export async function addLinkedPartnerEntry({
  partnerId, type, amount, date = todayJalali(), note = '',
  refType = null, refId = null, uniqueKey = null,
}) {
  const def = ENTRY_TYPES[type];
  if (!def) throw new Error('نوع حرکت نامعتبر است');
  const partner = await db.get('partners', partnerId);
  if (!partner) throw new Error('شریک یافت نشد');
  const amt = roundToman(num(amount, 0));
  if (amt <= 0) throw new Error('مبلغ باید بزرگ‌تر از صفر باشد');
  if (uniqueKey) {
    const dup = await db.getByIndex('partnerEntries', 'uniqueKey', uniqueKey);
    if (dup.length) throw new Error('این حرکت قبلاً ثبت شده است');
  }
  const entry = {
    id: uid('pe'),
    partnerId,
    partnerName: partner.name,
    type,
    label: def.label,
    amount: amt,
    date,
    time: nowTime(),
    ts: Date.now(),
    note: String(note || '').trim(),
    refType,
    refId,
    uniqueKey,
    createdAt: Date.now(),
  };
  await db.put('partnerEntries', entry);
  await db.logHistory({ entity: 'partnerEntries', entityId: entry.id, action: 'create', after: entry, note: `${partner.name} — ${def.label}` });
  return entry;
}

/** حرکات متصل به یک سند (برای برگشت هنگام حذف سند) */
export async function partnerEntriesByRef(refType, refId) {
  if (!refType || !refId) return [];
  const rows = await db.getAll('partnerEntries');
  return rows.filter((e) => e.refType === refType && e.refId === refId);
}

export async function deletePartnerEntry(id) {
  const before = await db.get('partnerEntries', id);
  if (!before) throw new Error('حرکت یافت نشد');
  const ops = [{ store: 'partnerEntries', delete: id }];
  // اگر این حرکت «برداشت مصرف شخصی از انبار» باشد، حذف آن موجودی را هم برمی‌گرداند
  if (before.refType === 'movement' && before.refId) {
    ops.push(...await reversePersonalWithdrawalOps(before.refId));
  }
  const cash = await db.getAll('cashEntries');
  for (const c of cash) {
    if (c.refType === 'partner' && c.refId === id) ops.push({ store: 'cashEntries', delete: c.id });
  }
  await db.writeBatch(ops);
  await db.logHistory({ entity: 'partnerEntries', entityId: id, action: 'delete', before, note: 'حذف حرکت شریک' });
  return true;
}

/* ---------- محاسبات هر شریک ---------- */

const sumBy = (rows, type) => roundToman(rows.filter((e) => e.type === type).reduce((s, e) => s + num(e.amount, 0), 0));

/** جمع‌بندی کامل حساب یک شریک */
export function summarize(partner, entries) {
  const rows = entries || [];
  const capital = sumBy(rows, 'capital');
  const withdraw = sumBy(rows, 'withdraw');
  const profit = sumBy(rows, 'profit');
  const loss = sumBy(rows, 'loss');
  const loan = sumBy(rows, 'loan');
  const loanRepay = sumBy(rows, 'loanRepay');
  const adjust = roundToman(rows.filter((e) => e.type === 'adjust').reduce((s, e) => s + num(e.amount, 0), 0));
  const equity = roundToman(capital - withdraw + profit - loss + adjust);
  const loanBalance = roundToman(loan - loanRepay);
  return {
    id: partner.id,
    name: partner.name,
    role: partner.role || '',
    phone: partner.phone || '',
    sharePercent: num(partner.sharePercent, 0),
    active: partner.active !== false,
    joinedAt: partner.joinedAt || '',
    notes: partner.notes || '',
    capital, withdraw, profit, loss, adjust,
    loan, loanRepay, loanBalance,
    equity,
    moves: rows.length,
  };
}

/** وضعیت کامل همه شرکا + جمع‌ها */
export async function partnersOverview() {
  const [partners, entries] = await Promise.all([listPartners(), db.getAll('partnerEntries')]);
  const rows = partners.map((p) => summarize(p, entries.filter((e) => e.partnerId === p.id)));
  const total = (k) => roundToman(rows.reduce((s, r) => s + num(r[k], 0), 0));
  return {
    rows,
    totals: {
      capital: total('capital'),
      withdraw: total('withdraw'),
      profit: total('profit'),
      loss: total('loss'),
      equity: total('equity'),
      loanBalance: total('loanBalance'),
    },
    shareTotal: Number(rows.filter((r) => r.active).reduce((s, r) => s + r.sharePercent, 0).toFixed(4)),
    activeCount: rows.filter((r) => r.active).length,
  };
}

/** خلاصه یک شریک (برای صفحه جزئیات/گزارش) */
export async function partnerSummary(partnerId) {
  const partner = await db.get('partners', partnerId);
  if (!partner) throw new Error('شریک یافت نشد');
  const entries = await listPartnerEntries({ partnerId });
  return { ...summarize(partner, entries), entries };
}

/* ---------- تقسیم سود ---------- */

/**
 * پیش‌نمایش تقسیم سود یک بازه.
 * @param {object} cfg {from,to,basis:'percent'|'capital',taxPercent,reservePercent}
 * basis=percent → به نسبت «درصد سهم سود» هر شریک
 * basis=capital → به نسبت «سرمایه (آورده)» هر شریک تا پایان بازه
 */
export async function previewDistribution({ from, to, basis = 'percent', taxPercent = 0, reservePercent = 0 }) {
  if (!from || !to) throw new Error('بازه تقسیم سود را مشخص کنید');
  if (from > to) throw new Error('تاریخ شروع بعد از پایان است');
  const { profitLoss } = await import('./reportService.js');
  const pl = await profitLoss(from, to);

  const net = roundToman(num(pl.profit.net, 0));
  const tax = roundToman(net * (num(taxPercent, 0) / 100));
  const reserve = roundToman(net * (num(reservePercent, 0) / 100));
  const pool = roundToman(net - tax - reserve);

  const { rows } = await partnersOverview();
  const active = rows.filter((r) => r.active);
  if (!active.length) throw new Error('شریک فعالی ثبت نشده است');

  const weights = active.map((r) => ({
    partner: r,
    weight: basis === 'capital' ? Math.max(0, num(r.capital, 0)) : num(r.sharePercent, 0),
  }));
  const totalWeight = weights.reduce((s, w) => s + w.weight, 0);
  if (totalWeight <= 0) {
    throw new Error(basis === 'capital'
      ? 'هیچ شریکی آورده (سرمایه) ثبت نکرده است'
      : 'درصد سهم سود شرکا صفر است؛ ابتدا درصد هر شریک را تعیین کنید');
  }

  // در مبنای درصدی، فقط بخش تخصیص‌یافته تقسیم می‌شود؛ بقیه سهم کسب‌وکار می‌ماند
  const allocatedPool = roundToman(pool * Math.min(1, totalWeight / 100));
  const shares = weights.map((w) => ({
    partnerId: w.partner.id,
    name: w.partner.name,
    sharePercent: w.partner.sharePercent,
    weight: w.weight,
    amount: roundToman(allocatedPool * (w.weight / totalWeight)),
  }));

  // باقیمانده رُند به بزرگ‌ترین سهم اضافه می‌شود تا جمع دقیقاً برابر باشد
  const diff = roundToman(allocatedPool - shares.reduce((s, x) => s + x.amount, 0));
  if (diff && shares.length) {
    const biggest = shares.reduce((a, b) => (b.amount > a.amount ? b : a), shares[0]);
    biggest.amount = roundToman(biggest.amount + diff);
  }

  return {
    from, to, basis,
    net,
    taxPercent: num(taxPercent, 0),
    reservePercent: num(reservePercent, 0),
    tax,
    reserve,
    pool,
    allocatedPool,
    unallocated: roundToman(pool - allocatedPool),
    isLoss: pool < 0,
    rows: shares,
    salesCount: pl.salesCount,
    expensesTotal: pl.expensesTotal,
  };
}

/**
 * ثبت تقسیم سود. برای هر شریک یک سند «سهم سود» یا «سهم زیان» ساخته می‌شود.
 * کلید یکتا مانع ثبت دوباره همان بازه برای همان شریک می‌شود.
 */
export async function commitDistribution(cfg) {
  const preview = await previewDistribution(cfg);
  const date = cfg.date || preview.to;
  const ops = [];
  const created = [];
  const skipped = [];

  for (const row of preview.rows) {
    if (!row.amount) continue;
    const uniqueKey = `dist:${preview.from}:${preview.to}:${preview.basis}:${row.partnerId}`;
    const dup = await db.getByIndex('partnerEntries', 'uniqueKey', uniqueKey);
    if (dup.length) { skipped.push(row.name); continue; }
    const type = row.amount > 0 ? 'profit' : 'loss';
    const rec = {
      id: uid('pe'),
      partnerId: row.partnerId,
      partnerName: row.name,
      type,
      label: ENTRY_TYPES[type].label,
      amount: Math.abs(row.amount),
      date,
      time: nowTime(),
      ts: Date.now(),
      note: `تقسیم سود دوره ${preview.from} تا ${preview.to} (${preview.basis === 'capital' ? 'نسبت سرمایه' : 'درصد سهم'})`,
      uniqueKey,
      period: { from: preview.from, to: preview.to },
      basis: preview.basis,
      createdAt: Date.now(),
    };
    ops.push({ store: 'partnerEntries', value: rec });
    created.push(rec);
  }

  if (created.length) {
    ops.push({
      store: 'distributions',
      value: {
        id: uid('dist'),
        from: preview.from, to: preview.to, basis: preview.basis,
        net: preview.net,
        taxPercent: preview.taxPercent, tax: preview.tax,
        reservePercent: preview.reservePercent, reserve: preview.reserve,
        pool: preview.pool, allocatedPool: preview.allocatedPool,
        unallocated: preview.unallocated, isLoss: preview.isLoss,
        salesCount: preview.salesCount, expensesTotal: preview.expensesTotal,
        rows: preview.rows.map((r) => ({ partnerId: r.partnerId, name: r.name, sharePercent: r.sharePercent, weight: r.weight, amount: r.amount })),
        date,
        createdAt: Date.now(),
      },
    });
  }
  if (ops.length) await db.writeBatch(ops);
  if (created.length) {
    await db.logHistory({
      entity: 'partnerEntries', entityId: 'distribution', action: 'create',
      note: `تقسیم ${preview.isLoss ? 'زیان' : 'سود'} بازه ${preview.from} تا ${preview.to} برای ${created.length} شریک`,
    });
  }
  return { preview, created, skipped };
}

/** حرکات تقسیم سود ثبت‌شده در یک بازه — شامل مالیات/اندوخته ثبت‌شده */
export async function distributionHistory(limit = 50) {
  const stored = await db.getAll('distributions').catch(() => []);
  const storedKeys = new Set(stored.map((d) => `${d.from}|${d.to}|${d.basis}`));

  const rows = (await db.getAll('partnerEntries')).filter((e) => e.uniqueKey);
  const groups = new Map();
  for (const e of rows) {
    const key = `${e.period?.from}|${e.period?.to}|${e.basis}`;
    if (storedKeys.has(key)) continue; // از سند رسمی تقسیم سود می‌آید
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        from: e.period?.from || '',
        to: e.period?.to || '',
        basis: e.basis || 'percent',
        date: e.date,
        total: 0,
        count: 0,
        type: e.type,
        tax: null,
        reserve: null,
      });
    }
    const g = groups.get(key);
    g.total = roundToman(g.total + (e.type === 'loss' ? -num(e.amount, 0) : num(e.amount, 0)));
    g.count += 1;
  }

  const official = stored.map((d) => ({
    key: `${d.from}|${d.to}|${d.basis}`,
    from: d.from,
    to: d.to,
    basis: d.basis || 'percent',
    date: d.date,
    total: roundToman((d.rows || []).reduce((sum, r) => sum + num(r.amount, 0), 0)),
    count: (d.rows || []).length,
    type: d.isLoss ? 'loss' : 'profit',
    tax: num(d.tax, 0),
    reserve: num(d.reserve, 0),
    taxPercent: num(d.taxPercent, 0),
    reservePercent: num(d.reservePercent, 0),
  }));

  return [...official, ...groups.values()]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, limit);
}

/** بازه ماه جاری شمسی برای پیش‌فرض تقسیم سود */
export function currentMonthRange() {
  const m = currentJalaliMonth();
  return { from: m.from, to: m.to };
}
