/* ============================================================
   سرویس گزارش‌ها — داشبورد، سود و زیان، گزارش روزانه
   ============================================================ */

import * as db from '../core/db.js';
import { computeProfit as profit } from '../core/money.js';
import { cashFlow, cashBalance, cardTerminalsOfSales } from './cashService.js';
import { lowStockList, expiryList } from './inventoryService.js';
import { listSuppliers } from './purchaseService.js';
import {
  num, roundToman, todayJalali, addDaysJalali, lastMonths,
  currentJalaliMonth, jalaliToDate, toFa,
  jalaliMonthRange, daysInMonth, weekdayOf, MONTHS,
} from '../core/utils.js';

/* ---------- ساعت‌های پرفروش (نقشه‌گرمای روز × ساعت) ---------- */

/**
 * محاسبه ماتریس فروش بر اساس روز هفته (شنبه تا جمعه) × ساعت.
 * @param {string} from 'YYYY-MM-DD' شمسی
 * @param {string} to 'YYYY-MM-DD' شمسی
 * @returns {{from:string,to:string,hours:number[],dayNames:string[],cells:Array<Array<{count:number,revenue:number}>>,maxRevenue:number,maxCount:number,peak:{day:string,hour:number,count:number,revenue:number}|null,totalCount:number,totalRevenue:number}}
 */
export async function hourlyHeatmap(from, to) {
  const DAY_IDX = [6, 0, 1, 2, 3, 4, 5]; // شنبه..جمعه — شاخص Date.getDay
  const DAY_NAMES = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

  const sales = await db.getAll('sales');
  const inRange = sales.filter((s) => s.date >= from && s.date <= to);

  const parsed = [];
  let minHour = 23, maxHour = 0;
  for (const s of inRange) {
    const d = s.ts ? new Date(s.ts) : null;
    let hour = null, weekday = null;
    if (d && !Number.isNaN(d.getTime())) {
      hour = d.getHours();
      weekday = d.getDay();
    } else {
      // فروش‌های قدیمی بدون ts: از زمان «HH:MM» و تاریخ استفاده می‌شود
      const m = /^(\d{1,2}):/.exec(s.time || '');
      hour = m ? Number(m[1]) : null;
      try { weekday = jalaliToDate(s.date).getDay(); } catch { weekday = null; }
    }
    if (hour == null || weekday == null) continue;
    parsed.push({ hour, weekday, sale: s });
    if (hour < minHour) minHour = hour;
    if (hour > maxHour) maxHour = hour;
  }

  const startHour = parsed.length ? Math.min(6, minHour) : 6;
  const endHour = parsed.length ? Math.max(23, maxHour) : 14;
  const hours = [];
  for (let h = startHour; h <= endHour; h += 1) hours.push(h);

  const cells = hours.map(() => DAY_IDX.map(() => ({ count: 0, revenue: 0 })));
  let maxRevenue = 0, maxCount = 0;
  for (const { hour, weekday, sale } of parsed) {
    const di = DAY_IDX.indexOf(weekday);
    const hi = hour - startHour;
    if (di < 0 || hi < 0 || hi >= hours.length) continue;
    const c = cells[hi][di];
    c.count += 1;
    c.revenue = roundToman(c.revenue + num(sale.total, 0));
    if (c.revenue > maxRevenue) maxRevenue = c.revenue;
    if (c.count > maxCount) maxCount = c.count;
  }

  let peak = null;
  cells.forEach((row, hi) => row.forEach((c, di) => {
    if (c.count === 0) return;
    if (!peak || c.count > peak.count || (c.count === peak.count && c.revenue > peak.revenue)) {
      peak = { day: DAY_NAMES[di], hour: hours[hi], count: c.count, revenue: c.revenue };
    }
  }));

  return {
    from, to, hours, dayNames: DAY_NAMES, cells, maxRevenue, maxCount, peak,
    totalCount: parsed.length,
    totalRevenue: roundToman(parsed.reduce((a, p) => a + num(p.sale.total, 0), 0)),
  };
}

/* ---------- تاریخ‌های پرفروش ماه (روز × فروش) ---------- */


/**
 * مبلغ/تعداد فروش هر روز یک ماه شمسی (برای نمایش «تاریخ‌های پرفروش ماه»).
 * @param {number} jy سال شمسی
 * @param {number} jm ماه (۱..۱۲)
 * @returns {{jy:number,jm:number,monthLabel:string,from:string,to:string,days:Array<{day:number,date:string,weekday:string,weekdayIdx:number,count:number,revenue:number}>,maxRevenue:number,best:object|null,top3:object[],totalCount:number,totalRevenue:number}}
 */
export async function monthDaysSales(jy, jm) {
  const y = Number(jy), m = Number(jm);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) throw new Error('ماه نامعتبر است');
  const { from, to } = jalaliMonthRange(y, m);
  const dim = daysInMonth(y, m);
  const sales = await db.getAll('sales');
  const byDay = new Map();
  for (const sale of sales) {
    if (sale.date < from || sale.date > to) continue;
    const cur = byDay.get(sale.date) || { count: 0, revenue: 0 };
    cur.count += 1;
    cur.revenue = roundToman(cur.revenue + num(sale.total, 0));
    byDay.set(sale.date, cur);
  }
  const days = [];
  let maxRevenue = 0, totalCount = 0, totalRevenue = 0;
  for (let d = 1; d <= dim; d += 1) {
    const date = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const agg = byDay.get(date) || { count: 0, revenue: 0 };
    let weekdayIdx = null;
    try { weekdayIdx = jalaliToDate(date).getDay(); } catch { weekdayIdx = null; }
    days.push({
      day: d, date, weekday: weekdayOf(date), weekdayIdx,
      count: agg.count, revenue: agg.revenue,
    });
    if (agg.revenue > maxRevenue) maxRevenue = agg.revenue;
    totalCount += agg.count;
    totalRevenue = roundToman(totalRevenue + agg.revenue);
  }
  let best = null;
  for (const d of days) {
    if (d.count === 0) continue;
    if (!best || d.revenue > best.revenue || (d.revenue === best.revenue && d.count > best.count)) best = d;
  }
  const top3 = days.filter((d) => d.count > 0).sort((a, b) => b.revenue - a.revenue || b.count - a.count).slice(0, 3);
  return {
    jy: y, jm: m, from, to, days, maxRevenue, best, top3, totalCount, totalRevenue,
    monthLabel: `${MONTHS[m - 1]} ${toFa(y)}`,
  };
}

/* ---------- سود و زیان یک قلم منو در ماه ---------- */

/**
 * تحلیل فروش و سود/زیان یک غذای منو در بازه.
 * تخفیف کل هر سند به‌صورت سرشکن (بر اساس سهم هر قلم از مبلغ ناخالص سند) لحاظ می‌شود.
 * بهای تمام‌شده از نسخهٔ ثبت‌شده هنگام فروش (item.cost) خوانده می‌شود.
 * @param {{from:string,to:string,foodId:string}} cfg
 */
export async function menuItemProfit({ from, to, foodId }) {
  if (!foodId) throw new Error('قلم منو را انتخاب کنید');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '')) {
    throw new Error('بازه تاریخ نامعتبر است');
  }
  const sales = await db.getAll('sales');
  let qty = 0, revenue = 0, discountShare = 0, cogs = 0, orders = 0, foodName = '';
  for (const s of sales) {
    if (s.date < from || s.date > to) continue;
    const items = s.items || [];
    const subtotal = num(s.subtotal, 0) || items.reduce((a, i) => a + num(i.total, 0), 0);
    const discount = num(s.discount, 0);
    let hit = false;
    for (const it of items) {
      if (it.foodId !== foodId) continue;
      hit = true;
      const lineTotal = num(it.total, 0);
      const share = subtotal > 0 ? lineTotal / subtotal : 0;
      qty += num(it.qty, 0);
      revenue = roundToman(revenue + lineTotal);
      discountShare = roundToman(discountShare + discount * share);
      cogs = roundToman(cogs + num(it.cost, 0));
      if (it.foodName) foodName = it.foodName;
    }
    if (hit) orders += 1;
  }
  const netRevenue = roundToman(revenue - discountShare);
  const profit = roundToman(netRevenue - cogs);
  const margin = netRevenue > 0 ? Math.round((profit / netRevenue) * 1000) / 10 : 0;
  const avgProfit = qty > 0 ? roundToman(profit / qty) : 0;
  return {
    foodName, from, to, foodId, orders,
    qty: Math.round(qty * 1000) / 1000,
    revenue, discountShare, netRevenue, cogs, profit, margin, avgProfit,
  };
}

/* ---------- داشبورد ---------- */

export async function dashboardData() {
  const today = todayJalali();
  const from14 = addDaysJalali(today, -13);

  const [sales, expenses, ingredients, categories, foods, suppliers, recipes, movements] = await Promise.all([
    db.getAll('sales'), db.getAll('expenses'), db.getAll('ingredients'),
    db.getAll('categories'), db.getAll('foods'),
    listSuppliers(), db.getAll('recipes'), db.getAll('movements'),
  ]);

  const todaySales = sales.filter((s) => s.date === today);
  const todayExp = expenses.filter((e) => e.date === today);

  const revenueToday = roundToman(todaySales.reduce((s, x) => s + num(x.total, 0), 0));
  const cogsToday = roundToman(todaySales.reduce((s, x) => s + num(x.cogs, 0), 0));
  const discountToday = roundToman(todaySales.reduce((s, x) => s + num(x.discount, 0), 0));
  const wasteToday = await wasteValueBetween(today, today, movements);

  // سری ۱۴ روز
  const series = [];
  for (let i = 0; i < 14; i += 1) {
    const d = addDaysJalali(from14, i);
    const daySales = sales.filter((s) => s.date === d);
    series.push({
      date: d,
      revenue: roundToman(daySales.reduce((s, x) => s + num(x.total, 0), 0)),
      count: daySales.length,
    });
  }

  // ترکیب پرداخت (امروز)
  const paySplit = {
    cash: roundToman(todaySales.reduce((s, x) => s + num(x.payments?.cash, 0), 0)),
    card: roundToman(todaySales.reduce((s, x) => s + num(x.payments?.card, 0), 0)),
    credit: roundToman(todaySales.reduce((s, x) => s + num(x.payments?.credit, 0), 0)),
  };

  // پرفروش‌ترین غذاها (۳۰ روز)
  const from30 = addDaysJalali(today, -29);
  const foodCount = new Map();
  for (const s of sales) {
    if (s.date < from30 || s.date > today) continue;
    for (const it of s.items || []) {
      const cur = foodCount.get(it.foodName) || { name: it.foodName, qty: 0, revenue: 0 };
      cur.qty += num(it.qty, 0);
      cur.revenue += num(it.total, 0);
      foodCount.set(it.foodName, cur);
    }
  }
  const topFoods = [...foodCount.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 7);

  const balance = await cashBalance();
  const supplierDebt = roundToman(suppliers.reduce((s, x) => s + num(x.debt, 0), 0));
  const creditReceivable = roundToman(sales.reduce((s, x) => s + num(x.creditRemaining, 0), 0));

  // مقایسه با دیروزِ همین ساعت (بر اساس مُهر زمانی فروش‌ها)
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const saleMin = (x) => {
    const d = x.ts ? new Date(x.ts) : null;
    if (d && !Number.isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
    const m = /^([0-9]{1,2}):([0-9]{2})/.exec(x.time || '');
    return m ? Number(m[1]) * 60 + Number(m[2]) : 24 * 60; // بدون زمان: کل روز (محتاطانه)
  };
  const yest = addDaysJalali(today, -1);
  const yesterdayPartial = roundToman(sales
    .filter((x) => x.date === yest && saleMin(x) <= nowMin)
    .reduce((sum, x) => sum + num(x.total, 0), 0));
  const deltaPct = yesterdayPartial > 0
    ? Math.round(((revenueToday - yesterdayPartial) / yesterdayPartial) * 100)
    : (revenueToday > 0 ? 100 : 0);

  // سن طلب‌های نسیه (۰ تا ۷ روز / ۸ تا ۳۰ روز / بیش از ۳۰ روز)
  const todayD = jalaliToDate(today);
  const creditAging = { fresh: 0, mid: 0, old: 0, total: 0, count: 0 };
  for (const x of sales) {
    const open = num(x.creditRemaining, 0);
    if (open <= 0 || !x.date) continue;
    const age = Math.max(0, Math.floor((todayD - jalaliToDate(x.date)) / 86400000));
    creditAging.total += open;
    creditAging.count += 1;
    if (age <= 7) creditAging.fresh += open;
    else if (age <= 30) creditAging.mid += open;
    else creditAging.old += open;
  }
  creditAging.fresh = roundToman(creditAging.fresh);
  creditAging.mid = roundToman(creditAging.mid);
  creditAging.old = roundToman(creditAging.old);
  creditAging.total = roundToman(creditAging.total);

  const latestSale = sales.reduce((m, x) => ((x.ts || 0) > ((m && m.ts) || 0) ? x : m), null);
  const lowStock = await lowStockList();
  const expiring = await expiryList(getExpiryDays());

  const recentSales = sales.sort((a, b) => b.ts - a.ts).slice(0, 6);

  const profitToday = profit({ revenue: revenueToday, cogs: cogsToday, waste: wasteToday, expenses: todayExp.reduce((s, e) => s + num(e.amount, 0), 0) });

  return {
    today, revenueToday, cogsToday, discountToday, wasteToday,
    profitToday, salesCountToday: todaySales.length,
    series, paySplit, topFoods,
    balance, supplierDebt, creditReceivable,
    lowStock, expiring,
    counts: {
      categories: categories.length, foods: foods.length,
      ingredients: ingredients.length, recipes: recipes.length,
      activeFoods: foods.filter((f) => f.active !== false).length,
    },
    recentSales,
    latestSaleAt: latestSale ? { date: latestSale.date, time: latestSale.time, ts: latestSale.ts || 0 } : null,
    vsYesterday: { yesterdayDate: yest, yesterdayPartial, deltaPct },
    creditAging,
    month: await monthSummary(currentJalaliMonth().from, currentJalaliMonth().to, { sales, expenses, movements }),
  };
}

function getExpiryDays() {
  try {
    const s = JSON.parse(localStorage.getItem('aftab.settings.v1') || '{}');
    return num(s.expiryAlertDays, 7);
  } catch { return 7; }
}

/** ارزش ضایعات در بازه (از روی حرکات انبار) */
export async function wasteValueBetween(from, to, movsPre = null) {
  const movs = movsPre || await db.getAll('movements');
  return roundToman(movs
    .filter((m) => m.type === 'waste' && m.date >= from && m.date <= to)
    .reduce((s, m) => s + Math.abs(num(m.value, 0)), 0));
}

/* ---------- خلاصه مالی یک بازه ---------- */

/** هزینه‌های مؤثر برای سود و زیان (هزینه‌های خودکار خرید مستثنا — بهای تمام‌شده جداگانه لحاظ می‌شود) */
const businessExpenses = (rows) => rows.filter((x) => x.expenseKind !== 'purchase' && !x.purchaseId);

async function rangeCore(from, to, pre = null) {
  const preSales = pre?.sales, preExpenses = pre?.expenses;
  const [sales, expenses] = (preSales && preExpenses)
    ? [preSales, preExpenses]
    : await Promise.all([preSales || db.getAll('sales'), preExpenses || db.getAll('expenses')]);
  const inRange = (d) => d >= from && d <= to;
  const s = sales.filter((x) => inRange(x.date));
  const e = businessExpenses(expenses).filter((x) => inRange(x.date));

  const revenue = roundToman(s.reduce((sum, x) => sum + num(x.total, 0), 0));
  const grossSales = roundToman(s.reduce((sum, x) => sum + num(x.subtotal, 0), 0));
  const discount = roundToman(s.reduce((sum, x) => sum + num(x.discount, 0), 0));
  const cogs = roundToman(s.reduce((sum, x) => sum + num(x.cogs, 0), 0));
  const payments = {
    cash: roundToman(s.reduce((sum, x) => sum + num(x.payments?.cash, 0), 0)),
    card: roundToman(s.reduce((sum, x) => sum + num(x.payments?.card, 0), 0)),
    credit: roundToman(s.reduce((sum, x) => sum + num(x.payments?.credit, 0), 0)),
    // تفکیک مبلغ کارت‌خوان به تفکیک هر دستگاه
    cardByTerminal: cardTerminalsOfSales(s),
  };
  const waste = await wasteValueBetween(from, to, pre?.movements || null);
  const expByCat = new Map();
  for (const x of e) expByCat.set(x.category, (expByCat.get(x.category) || 0) + num(x.amount, 0));
  const expensesTotal = roundToman([...expByCat.values()].reduce((a, b) => a + b, 0));
  const flow = await cashFlow(from, to);

  return {
    from, to,
    salesCount: s.length,
    grossSales, discount, revenue, cogs, payments,
    waste, expensesTotal,
    expensesByCategory: [...expByCat.entries()].map(([name, amount]) => ({ name, amount: roundToman(amount) })).sort((a, b) => b.amount - a.amount),
    cashflow: flow,
    profit: profit({ revenue, cogs, waste, expenses: expensesTotal }),
    sales: s, expenses: e,
  };
}

/**
 * روند ماهانه برای نمودار داشبورد: آخرین n ماه شمسی
 * @returns {Array<{key,label,fullLabel,revenue,cogs,waste,profit,purchases,expenses,salesCount}>}
 */
export async function monthlyTrend(count = 12) {
  const months = lastMonths(count);
  const [sales, expenses, purchases, movs] = await Promise.all([
    db.getAll('sales'), db.getAll('expenses'), db.getAll('purchases'), db.getAll('movements'),
  ]);
  return months.map((m) => {
    const inRange = (d) => d >= m.from && d <= m.to;
    const s = sales.filter((x) => inRange(x.date));
    const revenue = roundToman(s.reduce((a, x) => a + num(x.total, 0), 0));
    const cogs = roundToman(s.reduce((a, x) => a + num(x.cogs, 0), 0));
    const ex = roundToman(businessExpenses(expenses).filter((x) => inRange(x.date)).reduce((a, x) => a + num(x.amount, 0), 0));
    const purchasesTotal = roundToman(purchases.filter((x) => inRange(x.date)).reduce((a, x) => a + num(x.total, 0), 0));
    const waste = roundToman(movs.filter((x) => x.type === 'waste' && inRange(x.date)).reduce((a, x) => a + Math.abs(num(x.value, 0)), 0));
    const [jy] = m.key.split('-');
    return {
      key: m.key,
      label: m.label,
      fullLabel: `${m.label} ${toFa(jy)}`,
      revenue,
      cogs,
      waste,
      profit: revenue - cogs - waste - ex,
      purchases: purchasesTotal,
      expenses: ex,
      salesCount: s.length,
    };
  });
}

/** گزارش سود و زیان بازه */
export async function profitLoss(from, to) {
  const core = await rangeCore(from, to);
  // روند ۶ ماه اخیر برای نمودار
  const months = lastMonths(6);
  const sales = await db.getAll('sales');
  const expenses = await db.getAll('expenses');
  const trend = [];
  for (const m of months) {
    const rev = roundToman(sales.filter((s) => s.date >= m.from && s.date <= m.to).reduce((a, s) => a + num(s.total, 0), 0));
    const cg = roundToman(sales.filter((s) => s.date >= m.from && s.date <= m.to).reduce((a, s) => a + num(s.cogs, 0), 0));
    const ex = roundToman(businessExpenses(expenses).filter((s) => s.date >= m.from && s.date <= m.to).reduce((a, s) => a + num(s.amount, 0), 0));
    trend.push({ label: m.label, key: m.key, revenue: rev, cogs: cg, expenses: ex, net: rev - cg - ex });
  }
  return { ...core, trend };
}

/** خلاصه یک ماه */
async function monthSummary(from, to, pre = null) {
  const core = await rangeCore(from, to, pre);
  return {
    from, to,
    revenue: core.revenue, cogs: core.cogs,
    expenses: core.expensesTotal, waste: core.waste,
    profit: core.profit, salesCount: core.salesCount,
  };
}

/** تعداد روز یک بازه شمسی (شامل هر دو سر) */
function dayCount(from, to) {
  const ms = jalaliToDate(to) - jalaliToDate(from);
  return Math.max(1, Math.round(ms / 86400000) + 1);
}

/**
 * مقایسه بازه جاری با بازه قبلی هم‌طول (بلافاصله قبل از آن).
 * مثال: ۷ روز اخیر در برابر ۷ روز پیش از آن.
 */
export async function compareWithPrevious(from, to) {
  const days = dayCount(from, to);
  const prevTo = addDaysJalali(from, -1);
  const prevFrom = addDaysJalali(prevTo, -(days - 1));
  const [a, b] = await Promise.all([rangeCore(from, to), rangeCore(prevFrom, prevTo)]);
  const pick = (r) => ({
    revenue: r.revenue,
    cogs: r.cogs,
    gross: r.profit.gross,
    net: r.profit.net,
    expenses: r.expensesTotal,
    waste: r.waste,
    salesCount: r.salesCount,
  });
  return { days, from, to, prevFrom, prevTo, curr: pick(a), prev: pick(b) };
}

/* ---------- گزارش روزانه ---------- */

export async function dailyReport(date = todayJalali()) {
  const core = await rangeCore(date, date);
  const [movs, counts, purchases, cashEntries, ingredients] = await Promise.all([
    db.getAll('movements'), db.getAll('counts'), db.getAll('purchases'), db.getAll('cashEntries'), db.getAll('ingredients'),
  ]);
  const ingName = new Map(ingredients.map((i) => [i.id, i]));
  const dayMovs = movs.filter((m) => m.date === date);
  const wasteMovs = dayMovs.filter((m) => m.type === 'waste');

  // دریافت نسیه روز به تفکیک روش دریافت (نقدی / کارتخوان / انتقال به حساب)
  const creditRows = cashEntries.filter((e) => e.category === 'دریافت نسیه' && e.date === date);
  const creditReceived = { cash: 0, card: 0, transfer: 0, total: 0, count: creditRows.length };
  for (const e of creditRows) {
    const m = ['cash', 'card', 'transfer'].includes(e.method) ? e.method : 'cash';
    creditReceived[m] = roundToman(creditReceived[m] + num(e.amount, 0));
    creditReceived.total = roundToman(creditReceived.total + num(e.amount, 0));
  }

  // پرفروش‌ترین غذاهای روز
  const foodMap = new Map();
  for (const s of core.sales) {
    for (const it of s.items || []) {
      const cur = foodMap.get(it.foodName) || { name: it.foodName, qty: 0, revenue: 0, cost: 0 };
      cur.qty += num(it.qty, 0);
      cur.revenue += num(it.total, 0);
      cur.cost += num(it.cost, 0);
      foodMap.set(it.foodName, cur);
    }
  }
  const topFoods = [...foodMap.values()].sort((a, b) => b.revenue - a.revenue);

  const dayPurchases = purchases.filter((p) => p.date === date);
  // برداشت‌های مصرف شخصی شرکا (سند خروج انبار متصل به حرکت شریک)
  const personalWithdrawals = movs
    .filter((m) => m.refType === 'partnerWithdraw' && m.date === date)
    .map((m) => {
      const ing = ingName.get(m.ingredientId);
      return {
        id: m.id, partnerId: m.partnerId || null, partnerName: m.partnerName || '—',
        ingredientId: m.ingredientId, ingredientName: ing?.name || '—',
        qtyBase: Math.abs(num(m.qty, 0)), unit: ing?.baseUnit || '',
        value: num(m.value, 0), date: m.date, weekday: m.weekday || '', time: m.time || '', note: m.note || '',
      };
    })
    .sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const personalWithdrawalTotal = roundToman(personalWithdrawals.reduce((a, w) => a + num(w.value, 0), 0));
  const prevDate = addDaysJalali(date, -1);
  const prevCore = await rangeCore(prevDate, prevDate);

  return {
    date,
    ...core,
    wasteMovs,
    wasteValue: core.waste,
    creditReceived,
    topFoods,
    purchases: dayPurchases,
    purchaseTotal: roundToman(dayPurchases.reduce((a, p) => a + num(p.total, 0), 0)),
    personalWithdrawals,
    personalWithdrawalTotal,
    countsToday: counts.filter((c) => c.date === date),
    vsPrev: {
      revenueDelta: core.revenue - prevCore.revenue,
      countDelta: core.salesCount - prevCore.salesCount,
    },
    lowStock: await lowStockList(),
  };
}

/** جست‌وجوی سریع داشبورد: خلاصه موجودی */
export async function inventorySummary() {
  const ingredients = await db.getAll('ingredients');
  return {
    count: ingredients.length,
    value: roundToman(ingredients.reduce((s, i) => s + num(i.stock, 0) * num(i.wac, 0), 0)),
    low: await lowStockList(),
  };
}
