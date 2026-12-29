/* ============================================================
   تست‌های جامع میزینو | MIZINO
   اجرا: npm test
   ============================================================ */

import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

/* ---------- راه‌اندازی محیط مرورگر ---------- */
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/<script[\s\S]*?<\/script>/g, '');

const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });

const define = (k, v) => {
  try { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); }
  catch { globalThis[k] = v; }
};
define('window', dom.window);
define('document', dom.window.document);
define('localStorage', dom.window.localStorage);
define('sessionStorage', dom.window.sessionStorage);
define('navigator', dom.window.navigator);
define('HTMLElement', dom.window.HTMLElement);
define('Node', dom.window.Node);
define('getComputedStyle', dom.window.getComputedStyle.bind(dom.window));
globalThis.__AFTAB_TEST__ = true;

/* ---------- واحدها ---------- */
let passed = 0;
let failed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed += 1;
    failures.push({ name, e });
    console.log(`  ✗ ${name}`);
    console.log(`    ${e.message.split('\n')[0]}`);
  }
}

function section(t) { console.log(`\n■ ${t}`); }

/* ============================================================ */
section('تقویم شمسی و ابزارها');

const U = await import('../js/core/utils.js');

await test('قالب‌بندی اعداد: ارقام فارسی و جداکننده سه‌رقمی', () => {
  assert.equal(U.formatNumInput(1234567), '۱٬۲۳۴٬۵۶۷');
  assert.equal(U.formatNumInput('1500'), '۱٬۵۰۰');
  assert.equal(U.formatNumInput('12.5'), '۱۲٫۵');
  assert.equal(U.formatNumInput(''), '');
  // خواندن مقادیر فارسی/جداکننده‌دار
  assert.equal(U.num('۱٬۲۳۴٬۵۶۷'), 1234567);
  assert.equal(U.num('1,234'), 1234);
  assert.equal(U.num('۱۲٫۵'), 12.5);
  assert.equal(U.num(U.formatNumInput(9876543)), 9876543);
  // نمایش
  assert.equal(U.fmtMoney(1234567), '۱٬۲۳۴٬۵۶۷');
  assert.equal(U.fmtQty(1500), '۱٬۵۰۰');
  assert.equal(U.toFa('1405-09-03'), '۱۴۰۵-۰۹-۰۳');
});

await test('میلادی → شمسی (نوروز ۱۴۰۵)', () => {
  const r = U.toJalaali(2026, 3, 21);
  assert.deepEqual([r.jy, r.jm, r.jd], [1405, 1, 1]);
});
await test('نوروز ۱۴۰۴ = ۲۰۲۵/۰۳/۲۱', () => {
  const r = U.toJalaali(2025, 3, 21);
  assert.deepEqual([r.jy, r.jm, r.jd], [1404, 1, 1]);
});
await test('نوروز ۱۴۰۳ = ۲۰۲۴/۰۳/۲۰', () => {
  const r = U.toJalaali(2024, 3, 20);
  assert.deepEqual([r.jy, r.jm, r.jd], [1403, 1, 1]);
});
await test('نوروز ۱۴۰۲ = ۲۰۲۳/۰۳/۲۱', () => {
  const r = U.toJalaali(2023, 3, 21);
  assert.deepEqual([r.jy, r.jm, r.jd], [1402, 1, 1]);
});
await test('تاریخ امروز ۲۰۲۶/۱۱/۲۴ → ۱۴۰۵/۰۹/۰۳', () => {
  const r = U.toJalaali(2026, 11, 24);
  assert.deepEqual([r.jy, r.jm, r.jd], [1405, 9, 3]);
});
await test('تبدیل وارونه شمسی → میلادی', () => {
  const g = U.toGregorian(1405, 9, 3);
  assert.deepEqual([g.gy, g.gm, g.gd], [2026, 11, 24]);
});
await test('سال کبیسه ۱۴۰۳ (اسفند ۳۰ روزه)', () => {
  assert.equal(U.daysInMonth(1403, 12), 30);
  assert.equal(U.daysInMonth(1404, 12), 29);
});
await test('پیمایش روزها', () => {
  assert.equal(U.addDaysJalali('1405-08-01', 30), '1405-09-01');
  assert.equal(U.addDaysJalali('1405-01-31', 1), '1405-02-01');
  assert.equal(U.addDaysJalali('1404-12-29', 1), '1405-01-01');
});
await test('بازه ماه جاری', () => {
  const m = U.currentJalaliMonth();
  assert.match(m.from, /^\d{4}-\d{2}-01$/);
  assert.ok(m.to >= m.from);
});
await test('ارقام و قالب مبلغ', () => {
  assert.equal(U.toFa(1234), '۱۲۳۴');
  assert.equal(U.toEn('۵۶۷'), '567');
  assert.equal(U.fmtMoney(1250000), '۱٬۲۵۰٬۰۰۰');
  assert.equal(U.normalize('  كيك '), 'کیک');
  assert.equal(U.normalize('۱۴۰۵'), '1405');
});

/* ============================================================ */
section('محاسبات مالی — میانگین موزون و سود');

const M = await import('../js/core/money.js');

await test('ورود کالا و به‌روزرسانی میانگین موزون', () => {
  // ۱۰ کیلو به قیمت کیلویی ۱۰٬۰۰۰ → میانگین ۱۰
  let s = M.wacIn({ stock: 0, wac: 0 }, 10000, 100000);
  assert.equal(s.stock, 10000);
  assert.equal(s.wac, 10);
  // ۵ کیلو به قیمت کیلویی ۲۰٬۰۰۰ → (۱۰۰٬۰۰۰+۱۰۰٬۰۰۰)/۱۵٬۰۰۰
  s = M.wacIn(s, 5000, 100000);
  assert.equal(s.stock, 15000);
  assert.ok(Math.abs(s.wac - 13.3333) < 0.001, `wac=${s.wac}`);
});
await test('خروج از انبار با ارزش میانگین', () => {
  const r = M.wacOut({ stock: 15000, wac: 13.3333 }, 3000);
  assert.equal(r.stock, 12000);
  assert.ok(Math.abs(r.value - 40000) < 1);
});
await test('بازگردانی خرید', () => {
  const r = M.wacReverse({ stock: 15000, wac: 13.3333 }, 5000, 100000);
  assert.equal(r.stock, 10000);
  assert.ok(Math.abs(r.wac - 10) < 0.01, `wac=${r.wac}`);
});
await test('بهای رسپی گردشده', () => {
  assert.equal(M.recipeCost([{ qty: 100, wac: 5.5 }, { qty: 50, wac: 40.2 }]), 2560);
});
await test('اعتبارسنجی پرداخت ترکیبی', () => {
  assert.equal(M.validatePayments(1000, { cash: 400, card: 350, credit: 250 }).ok, true);
  assert.equal(M.validatePayments(1000, { cash: 400, card: 350 }).ok, false);
  assert.equal(M.validatePayments(1000, { cash: -10, card: 1010 }).ok, false);
});
await test('سود ناخالص و خالص', () => {
  const p = M.computeProfit({ revenue: 1000000, cogs: 350000, waste: 20000, expenses: 300000 });
  assert.equal(p.gross, 650000);
  assert.equal(p.net, 330000);
  assert.ok(Math.abs(p.grossMargin - 65) < 0.01);
});

/* ============================================================ */
section('منو — دسته‌بندی نامحدود بدون داده ثابت');

const menu = await import('../js/services/menuService.js');

await test('افزودن و اعتبارسنجی دسته', async () => {
  const c = await menu.addCategory({ name: 'صبحانه' });
  assert.ok(c.id);
  await assert.rejects(() => menu.addCategory({ name: 'صبحانه' }), /وجود دارد/);
  await assert.rejects(() => menu.addCategory({ name: '  ' }), /الزامی/);
});
await test('افزودن غذا و جلوگیری از نام تکراری', async () => {
  const cats = await menu.listCategories();
  const f = await menu.addFood({ categoryId: cats[0].id, name: 'املت گوجه', price: 89000 });
  assert.equal(f.price, 89000);
  await assert.rejects(() => menu.addFood({ categoryId: cats[0].id, name: 'املت گوجه', price: 1000 }), /وجود دارد/);
});
await test('حذف دسته دارای غذا مسدود است', async () => {
  const cats = await menu.listCategories();
  await assert.rejects(() => menu.deleteCategory(cats[0].id), /غذا دارد/);
});
await test('منوی پیشنهادی به‌صورت داده اضافه می‌شود', async () => {
  const before = await menu.listCategories();
  const r = await menu.seedSuggestedMenu();
  assert.ok(r.addedCats > 0 && r.addedFoods > 0, JSON.stringify(r));
  const after = await menu.listCategories();
  assert.ok(after.length > before.length);
  // فقط موارد غیرتکراری اضافه شده‌اند
  const r2 = await menu.seedSuggestedMenu();
  assert.equal(r2.addedCats, 0);
  assert.equal(r2.addedFoods, 0);
});

await test('تصاویر منو: نقشه کامل ۷۰ قلمی، فایل‌های موجود و اعمال روی غذاها', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const entries = Object.entries(menu.MENU_IMAGES);
  assert.ok(entries.length >= 95, `نقشه تصاویر باید حداقل ۹۵ قلم باشد (${entries.length})`);
  // همه فایل‌های نقشه روی دیسک وجود دارند
  for (const [name, file] of entries) {
    const p = path.join(process.cwd(), 'img', 'menu', file);
    assert.ok(fs.existsSync(p), `فایل تصویر موجود نیست: ${name} → ${file}`);
  }
  // همه غذاهای منوی پیشنهادی در نقشه‌اند (پوشش کامل)
  const seedNames = new Set(menu.SUGGESTED_MENU.flatMap((g) => g.foods));
  assert.ok(seedNames.size >= 95, `منوی پیشنهادی باید ≥۹۵ قلم باشد (${seedNames.size})`);
  for (const n of seedNames) assert.ok(menu.MENU_IMAGES[n], `غذای پیشنهادی بدون تصویر: ${n}`);
  // غذاهای seed ساخته‌شده تصویر دارند
  const foods = await menu.listFoods();
  const seeded = foods.filter((f) => seedNames.has(f.name));
  assert.ok(seeded.length > 0);
  for (const f of seeded) assert.ok(f.image, `غذای seed بدون تصویر: ${f.name}`);
  // نام ناشناخته → بدون تصویر می‌ماند
  const cat = (await menu.listCategories())[0];
  const plain = await menu.addFood({ categoryId: cat.id, name: 'غذای تست بی‌تصویر', price: 1000 });
  assert.equal(plain.image, null);
  await menu.applyMenuImages();
  const afterPlain = (await menu.listFoods()).find((x) => x.id === plain.id);
  assert.equal(afterPlain.image, null, 'نام ناشناخته نباید تصویر بگیرد');
  await menu.deleteFood(plain.id);
  // پاک‌شدن تصویر → بازیابی خودکار + دست‌نزدن به تصویر آپلودی کاربر
  const tea = (await menu.listFoods()).find((x) => x.name === 'چای');
  assert.ok(tea?.image?.endsWith('tea.jpg'), 'چای باید عکس tea.jpg داشته باشد');
  await menu.updateFood(tea.id, { image: null });
  await menu.applyMenuImages();
  const tea2 = (await menu.listFoods()).find((x) => x.id === tea.id);
  assert.ok(tea2.image?.endsWith('tea.jpg'), 'تصویر چای بعد از پاک‌شدن بازیابی نشد');
  await menu.updateFood(tea.id, { image: 'data:image/png;base64,AAA' });
  await menu.applyMenuImages();
  const tea3 = (await menu.listFoods()).find((x) => x.id === tea.id);
  assert.equal(tea3.image, 'data:image/png;base64,AAA', 'تصویر آپلودی کاربر نباید جایگزین شود');
  await menu.updateFood(tea.id, { image: './img/menu/tea.jpg' });
  // نوشیدنی‌های جدید در منوی پیشنهادی هستند
  for (const d of ['نوشابه', 'دوغ', 'آب', 'کاپوچینو', 'نسکافه', 'دمنوش']) {
    assert.ok(seedNames.has(d), `نوشیدنی ${d} در منوی پیشنهادی نیست`);
  }
});
await test('ویرایش و حذف غذا', async () => {
  const foods = await menu.listFoods();
  const target = foods.find((f) => f.name === 'املت گوجه');
  const updated = await menu.updateFood(target.id, { price: 95000 });
  assert.equal(updated.price, 95000);
  await menu.deleteFood(target.id);
  const after = await menu.listFoods();
  assert.ok(!after.some((f) => f.id === target.id));
});

await test('گسترش منو: ۲۶ دسته و ≥۹۵ قلم با پوشش تصویر کامل', async () => {
  assert.ok(menu.SUGGESTED_MENU.length >= 26, `تعداد دسته‌ها (${menu.SUGGESTED_MENU.length})`);
  const names = menu.SUGGESTED_MENU.flatMap((g) => g.foods);
  const uniq = new Set(names);
  assert.ok(uniq.size >= 95, `تعداد اقلام یکتا (${uniq.size})`);
  for (const n of uniq) assert.ok(menu.MENU_IMAGES[n], `قلم بدون تصویر: ${n}`);
  // دسته‌های جدید کلیدی وجود دارند
  const cats = menu.SUGGESTED_MENU.map((g) => g.name);
  for (const c of ['کباب', 'پلو', 'سوپ', 'نوشیدنی گرم', 'نوشیدنی سرد', 'دسر']) {
    assert.ok(cats.includes(c), `دسته ${c} اضافه نشده`);
  }
});

await test('قیمت با ارقام فارسی در منو ذخیره می‌شود (باگ Number)', async () => {
  const cat = (await menu.listCategories())[0];
  const f = await menu.addFood({ categoryId: cat.id, name: 'غذای تست قیمت فارسی', price: '۱۲۵٬۰۰۰' });
  assert.equal(f.price, 125000, `addFood با مبلغ فارسی خراب شد: ${f.price}`);
  const u = await menu.updateFood(f.id, { price: '۲۰۰٬۵۰۰' });
  assert.equal(u.price, 200500, `updateFood با مبلغ فارسی خراب شد: ${u.price}`);
  const u2 = await menu.updateFood(f.id, { price: '350000' });
  assert.equal(u2.price, 350000, `updateFood لاتین خراب شد: ${u2.price}`);
  const u3 = await menu.updateFood(f.id, { price: 475000 });
  assert.equal(u3.price, 475000);
  await menu.deleteFood(f.id);
});

/* ============================================================ */
section('مواد اولیه و انبار');

const inv = await import('../js/services/inventoryService.js');

let ingEgg, ingCheese;

await test('تعریف ماده اولیه با واحد تبدیل', async () => {
  ingEgg = await inv.addIngredient({
    name: 'تخم‌مرغ', baseUnit: 'عدد', minStock: 60,
    units: [{ name: 'بسته ۱۲ عددی', factor: 12 }],
  });
  ingCheese = await inv.addIngredient({ name: 'پنیر', baseUnit: 'گرم', minStock: 2000 });
  assert.equal(ingEgg.stock, 0);
  assert.equal(ingEgg.wac, 0);
  const units = inv.unitsFor(ingEgg);
  assert.ok(units.some((u) => u.name === 'بسته ۱۲ عددی' && u.factor === 12));
});
await test('تبدیل واحد به واحد پایه', () => {
  assert.equal(inv.toBaseQty(ingEgg, 3, 'بسته ۱۲ عددی'), 36);
  assert.equal(inv.toBaseQty(ingCheese, 2.5, 'کیلوگرم'), 2500);
});
await test('ورود دستی با بهای خرید و محاسبه میانگین', async () => {
  await inv.manualIn({ ingredientId: ingEgg.id, qty: 100, unit: 'عدد', unitCost: 800000, note: 'خرید بازار' });
  const [egg] = await inv.listIngredients().then((l) => l.filter((i) => i.id === ingEgg.id));
  assert.equal(egg.stock, 100);
  assert.equal(egg.wac, 8000); // ۸۰۰٬۰۰۰ / ۱۰۰
});
await test('خروج دستی و ثبت گردش', async () => {
  await inv.manualOut({ ingredientId: ingEgg.id, qty: 10, note: 'مصرف آشپزخانه' });
  const movs = await inv.listMovements({ ingredientId: ingEgg.id });
  assert.ok(movs.length >= 2);
  const [egg] = await inv.listIngredients().then((l) => l.filter((i) => i.id === ingEgg.id));
  assert.equal(egg.stock, 90);
});
await test('ضایعات با ارزش‌گذاری', async () => {
  await inv.recordWaste({ ingredientId: ingEgg.id, qty: 5, reason: 'شکسته' });
  const waste = await inv.listMovements({ type: 'waste' });
  assert.ok(waste.length === 1);
  assert.equal(waste[0].value, 40000); // ۵ × ۸۰۰۰
});
await test('شمارش واقعی و اعمال اختلاف', async () => {
  await inv.applyCount({ items: [{ ingredientId: ingEgg.id, countQty: 84 }] });
  const [egg] = await inv.listIngredients().then((l) => l.filter((i) => i.id === ingEgg.id));
  assert.equal(egg.stock, 84);
});
await test('هشدار حداقل موجودی', async () => {
  const low = await inv.lowStockList();
  // پنیر موجودی ندارد و حداقل ۲۰۰۰ ثبت شده
  assert.ok(low.some((i) => i.id === ingCheese.id));
});
await test('حذف ماده دارای گردش مسدود است', async () => {
  await assert.rejects(() => inv.deleteIngredient(ingEgg.id), /گردش انبار/);
});
await test('گردش تفصیلی یک ماده (materialFlow)', async () => {
  const r = await inv.materialFlow(ingEgg.id);
  assert.equal(r.ingredient.id, ingEgg.id);
  assert.ok(r.rows.length >= 3, `rows=${r.rows.length}`);
  assert.ok(r.rows.every((m) => m.ingredientId === ingEgg.id));
});

/* ============================================================ */
section('خرید و تأمین‌کنندگان');

const pur = await import('../js/services/purchaseService.js');

let supplier;

await test('تأمین‌کننده و ثبت خرید با ورود به انبار', async () => {
  supplier = await pur.addSupplier({ name: 'عمده‌فروشی مرکزی', phone: '09120000000' });
  const p = await pur.createPurchase({
    supplierId: supplier.id,
    items: [
      { ingredientId: ingCheese.id, qty: 5, unit: 'کیلوگرم', unitPrice: 180000 }, // ۹۰۰٬۰۰۰ تومان
      { ingredientId: ingEgg.id, qty: 36, unit: 'عدد', unitPrice: 9000 }, // ۳۲۴٬۰۰۰
    ],
    paid: 500000,
  });
  assert.equal(p.total, 1224000);
  assert.equal(p.paid, 500000);
  assert.equal(p.remaining, 724000);

  const cheese = (await inv.listIngredients()).find((i) => i.id === ingCheese.id);
  assert.equal(cheese.stock, 5000); // ۵ کیلو → گرم
  assert.ok(Math.abs(cheese.wac - 180) < 0.01, `wac=${cheese.wac}`); // ۹۰۰٬۰۰۰ / ۵٬۰۰۰
});

await test('ثبت خرید با «مبلغ کل ردیف» → قیمت واحد دقیق (بدون گردش بزرگ) محاسبه می‌شود', async () => {
  const sup = await pur.addSupplier({ name: 'عمده‌فروشی مبلغ‌کل تست', phone: '09127776655' });
  const ingTot = await inv.addIngredient({ name: 'پنیر مبلغ‌کل تست', baseUnit: 'گرم', minStock: 0 });
  const p = await pur.createPurchase({
    supplierId: sup.id,
    items: [{ ingredientId: ingTot.id, qty: 3, unit: 'کیلوگرم', total: 1000000 }],
    paid: 1000000,
  });
  const line = p.lines[0];
  assert.equal(line.total, 1000000);
  assert.ok(Math.abs(line.unitPrice - 1000000 / 3) < 0.001, `unitPrice=${line.unitPrice}`);
  const after = (await inv.listIngredients()).find((i) => i.id === ingTot.id);
  assert.equal(after.stock, 3000, '۳ کیلوگرم = ۳۰۰۰ گرم');
  assert.ok(Math.abs(after.wac - 1000000 / 3000) < 0.01, `wac=${after.wac}`);
  // ورود هم‌زمان با مبلغ کل و قیمت واحد — مبلغ کل اولویت دارد
  const p2 = await pur.createPurchase({
    supplierId: sup.id,
    items: [{ ingredientId: ingTot.id, qty: 2, unit: 'کیلوگرم', total: 500000, unitPrice: 999 }],
    paid: 500000,
  });
  assert.equal(p2.lines[0].total, 500000);
  assert.equal(p2.lines[0].unitPrice, 250000);
});
await test('بدهی تأمین‌کننده محاسبه می‌شود', async () => {
  const sups = await pur.listSuppliers();
  const s = sups.find((x) => x.id === supplier.id);
  assert.equal(s.debt, 724000);
});
await test('پرداخت بدهی و کاهش آن', async () => {
  await pur.paySupplier({ supplierId: supplier.id, amount: 224000 });
  const s = (await pur.listSuppliers()).find((x) => x.id === supplier.id);
  assert.equal(s.debt, 500000);
});
await test('پرداخت بیش از بدهی رد می‌شود', async () => {
  await assert.rejects(() => pur.paySupplier({ supplierId: supplier.id, amount: 99999999 }), /بیشتر است/);
});
await test('گزارش روزانه: خریدها با تأمین‌کننده و ریز اقلام دیده می‌شوند', async () => {
  const rep = await import('../js/services/reportService.js');
  const d = await rep.dailyReport(U.todayJalali());
  const dp = d.purchases.find((x) => x.supplierName === 'عمده‌فروشی مرکزی');
  assert.ok(dp, 'سند خرید امروز در گزارش روزانه نیست');
  assert.equal(dp.remaining, 724000);
  const cheeseLine = (dp.lines || []).find((l) => l.ingredientName === 'پنیر');
  assert.ok(cheeseLine, 'خط پنیر در سند خرید نیست');
  assert.equal(cheeseLine.qty, 5);
  assert.equal(cheeseLine.unit, 'کیلوگرم');
  assert.ok((dp.lines || []).some((l) => l.ingredientName === 'تخم‌مرغ'), 'خط تخم‌مرغ نیست');
});

await test('حذف سند خرید انبار را بازمی‌گرداند', async () => {
  const purchases = await pur.listPurchases();
  const p = purchases.find((x) => x.supplierName === 'عمده‌فروشی مرکزی' && (x.lines || []).some((l) => l.ingredientId === ingCheese.id));
  assert.ok(p, 'سند خرید پنیر یافت نشد');
  await pur.deletePurchase(p.id);
  const cheese = (await inv.listIngredients()).find((i) => i.id === ingCheese.id);
  assert.equal(cheese.stock, 0);
  assert.equal(cheese.wac, 0);
});

/* ============================================================ */
section('ویرایش و حذف سند انبار (اصلاح گزینهٔ اشتباه)');

await test('حذف سند خروج، موجودی را برمی‌گرداند', async () => {
  const ing = await inv.addIngredient({ name: 'ماده حذف‌خروج تست', baseUnit: 'گرم', minStock: 0 });
  await inv.manualIn({ ingredientId: ing.id, qty: 500, unit: 'گرم', unitCost: 250000 });
  const before = (await inv.listIngredients()).find((i) => i.id === ing.id).stock;
  const r = await inv.manualOut({ ingredientId: ing.id, qty: 120, unit: 'گرم', note: 'خروج اشتباه' });
  assert.equal((await inv.listIngredients()).find((i) => i.id === ing.id).stock, before - 120);
  await inv.deleteMovement(r.movement.id);
  assert.equal((await inv.listIngredients()).find((i) => i.id === ing.id).stock, before);
});

await test('حذف سند ورودی که اثرش مصرف شده، موجودی منفی نمی‌سازد', async () => {
  const ing = await inv.addIngredient({ name: 'ماده حذف‌ورود تست', baseUnit: 'گرم', minStock: 0 });
  const rIn = await inv.manualIn({ ingredientId: ing.id, qty: 100, unit: 'گرم', unitCost: 200000 });
  await inv.manualOut({ ingredientId: ing.id, qty: 100, unit: 'گرم', note: 'مصرف' });
  await assert.rejects(() => inv.deleteMovement(rIn.movement.id), /منفی/);
});

await test('ویرایش کامل: انتقال سند به مادهٔ دیگر با مقدار/واحد تازه (در یک تراکنش)', async () => {
  const a = await inv.addIngredient({ name: 'انتقال الف تست', baseUnit: 'گرم', minStock: 0 });
  const b = await inv.addIngredient({ name: 'انتقال ب تست', baseUnit: 'کیلوگرم', minStock: 0 });
  const r = await inv.manualIn({ ingredientId: a.id, qty: 1000, unit: 'گرم', unitCost: 500000, note: 'گزینهٔ اشتباه' });
  const stockA0 = (await inv.listIngredients()).find((i) => i.id === a.id).stock;
  const res = await inv.editMovementFull(r.movement.id, { ingredientId: b.id, qty: 1, unit: 'کیلوگرم', note: 'اصلاح گزینه' });
  const afterA = (await inv.listIngredients()).find((i) => i.id === a.id);
  const afterB = (await inv.listIngredients()).find((i) => i.id === b.id);
  assert.equal(afterA.stock, stockA0 - 1000, 'اثر ورود از مادهٔ قبلی برگردانده نشد');
  assert.equal(afterB.stock, 1, '۱ کیلوگرم روی مادهٔ جدید ننشست');
  assert.equal(res.movement.value, 500000, 'ارزش سند ورود حفظ نشد');
  assert.equal(res.movement.ingredientId, b.id);
  assert.ok(String(res.movement.note).includes('اصلاح'));
});

await test('ویرایش همان ماده با واحد فرعی: ۱ کیلوگرم = ۱۰۰۰ گرم', async () => {
  const ing = await inv.addIngredient({ name: 'واحد فرعی تست', baseUnit: 'گرم', minStock: 0, units: [{ name: 'کیلوگرم', factor: 1000 }] });
  const r = await inv.manualIn({ ingredientId: ing.id, qty: 500, unit: 'گرم', unitCost: 100000 });
  await inv.editMovementFull(r.movement.id, { qty: 1, unit: 'کیلوگرم' });
  const after = (await inv.listIngredients()).find((i) => i.id === ing.id);
  assert.equal(after.stock, 1000, 'تبدیل واحد فرعی به پایه انجام نشد');
});

await test('انتقال سند خروج به ماده‌ای که موجودی کافی ندارد انجام نمی‌شود', async () => {
  const a = await inv.addIngredient({ name: 'مبدأ خروج تست', baseUnit: 'گرم', minStock: 0 });
  const b = await inv.addIngredient({ name: 'مقصد خروج تست', baseUnit: 'گرم', minStock: 0 });
  await inv.manualIn({ ingredientId: a.id, qty: 500, unit: 'گرم', unitCost: 100000 });
  const r = await inv.manualOut({ ingredientId: a.id, qty: 200, unit: 'گرم' });
  await assert.rejects(() => inv.editMovementFull(r.movement.id, { ingredientId: b.id, qty: 300, unit: 'گرم' }), /کافی نیست/);
  // هیچ‌چیز جابه‌جا نشد
  assert.equal((await inv.listIngredients()).find((i) => i.id === a.id).stock, 300);
});

section('رسپی و فروش — کسر خودکار انبار');

const rec = await import('../js/services/recipeService.js');
const sales = await import('../js/services/salesService.js');

let foodOmelette;

await test('ذخیره رسپی و محاسبه بهای تمام‌شده', async () => {
  // دوباره پنیر می‌خریم تا موجودی داشته باشیم
  await pur.createPurchase({
    supplierId: supplier.id,
    items: [{ ingredientId: ingCheese.id, qty: 2, unit: 'کیلوگرم', unitPrice: 200000 }],
    paid: 400000,
  });
  const cats = await menu.listCategories();
  const cat = cats.find((c) => c.name === 'املت') || cats[0];
  foodOmelette = await menu.addFood({ categoryId: cat.id, name: 'املت ویژه تست', price: 120000 });
  await rec.saveRecipe(foodOmelette.id, [
    { ingredientId: ingEgg.id, qty: 3, unit: 'عدد' },
    { ingredientId: ingCheese.id, qty: 100, unit: 'گرم' },
  ]);
  const c = await rec.foodCost(foodOmelette.id);
  assert.equal(c.hasRecipe, true);
  // تخم‌مرغ: ۳ × ۸۰۰۰ = ۲۴٬۰۰۰ — پنیر: ۱۰۰ × ۲۰۰ = ۲۰٬۰۰۰ → ۴۴٬۰۰۰
  assert.equal(c.cost, 44000, `cost=${c.cost}`);
});

await test('ثبت فروش نقدی + کسر خودکار مواد', async () => {
  const eggBefore = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  const cheeseBefore = (await inv.listIngredients()).find((i) => i.id === ingCheese.id).stock;

  const { sale, warnings } = await sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 2 }],
    payments: { cash: 240000 },
  });
  assert.equal(sale.total, 240000);
  assert.equal(sale.cogs, 88000); // ۴۴٬۰۰۰ × ۲
  assert.equal(warnings.length, 0, warnings.join(' | '));

  const eggAfter = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  const cheeseAfter = (await inv.listIngredients()).find((i) => i.id === ingCheese.id).stock;
  assert.equal(eggBefore - eggAfter, 6);
  assert.equal(cheeseBefore - cheeseAfter, 200);
});

await test('فروش ترکیبی (نقدی/کارت/نسیه) و صندوق', async () => {
  const cash = await import('../js/services/cashService.js');
  const before = await cash.cashBalance();
  const { sale } = await sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    payments: { cash: 40000, card: 40000, credit: 40000 },
    customer: { name: 'آقای رضایی' },
  });
  assert.equal(sale.payments.credit, 40000);
  const after = await cash.cashBalance();
  // نقد + کارت وارد صندوق می‌شوند؛ بخش نسیه تا دریافت طلب وارد نمی‌شود
  assert.equal(after - before, 80000);
});

await test('فروش با تخفیف و اعتبارسنجی پرداخت', async () => {
  const { sale } = await sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    discount: 20000,
    payments: { cash: 100000 },
  });
  assert.equal(sale.total, 100000);
  assert.equal(sale.subtotal, 120000);
  await assert.rejects(() => sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    payments: { cash: 1000 },
  }), /برابر نیست/);
});

await test('حذف فروش، انبار و صندوق را بازمی‌گرداند', async () => {
  const cash = await import('../js/services/cashService.js');
  const list = await sales.listSales({});
  const target = list[0]; // آخرین فروش (نقدی ۱۰۰٬۰۰۰)
  const balanceBefore = await cash.cashBalance();
  const eggBefore = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;

  await sales.deleteSale(target.id);

  const eggAfter = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  assert.equal(eggAfter - eggBefore, 3);
  const balanceAfter = await cash.cashBalance();
  assert.equal(balanceBefore - balanceAfter, (target.payments.cash || 0) + (target.payments.card || 0));
  assert.ok(!(await sales.listSales({})).some((s) => s.id === target.id));
});

await test('دریافت طلب نسیه از مشتری و کاهش طلب', async () => {
  const cash = await import('../js/services/cashService.js');
  const { sale } = await sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    payments: { credit: 120000 },
    customer: { name: 'مشتری نسیه‌ای' },
  });
  assert.equal(sale.creditRemaining, 120000);

  const bal0 = await cash.cashBalance();
  const { sale: s2 } = await sales.receiveCredit({ saleId: sale.id, amount: 50000, note: 'بخش اول' });
  assert.equal(s2.creditRemaining, 70000);
  assert.equal(await cash.cashBalance(), bal0 + 50000);

  await assert.rejects(() => sales.receiveCredit({ saleId: sale.id, amount: 80000 }), /بیشتر است/);
  await assert.rejects(() => sales.receiveCredit({ saleId: sale.id, amount: 0 }), /بزرگ‌تر از صفر/);

  const { sale: s3 } = await sales.receiveCredit({ saleId: sale.id, amount: 70000 });
  assert.equal(s3.creditRemaining, 0);
  await assert.rejects(() => sales.receiveCredit({ saleId: sale.id, amount: 1000 }), /باقی نمانده/);

  const out = await sales.outstandingCredits();
  assert.ok(!out.sales.some((s) => s.id === sale.id));
});

await test('حذف فروش نسیه، دریافت‌های طلب را هم از صندوق برمی‌دارد', async () => {
  const cash = await import('../js/services/cashService.js');
  const { sale } = await sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    payments: { credit: 120000 },
    customer: { name: 'مشتری دوم' },
  });
  await sales.receiveCredit({ saleId: sale.id, amount: 40000 });
  const balWith = await cash.cashBalance();
  await sales.deleteSale(sale.id);
  const balAfter = await cash.cashBalance();
  assert.equal(balWith - balAfter, 40000);
  assert.ok(!(await sales.outstandingCredits()).sales.some((s) => s.id === sale.id));
});

await test('سرمایه اولیه صندوق از تنظیمات ایجاد و اصلاح می‌شود', async () => {
  const { saveSettings } = await import('../js/core/settings.js');
  const cash = await import('../js/services/cashService.js');
  const base = await cash.cashBalance();

  saveSettings({ initialCash: 1000000 });
  await cash.ensureInitialCash();
  assert.equal(await cash.cashBalance(), base + 1000000);

  saveSettings({ initialCash: 1500000 });
  await cash.ensureInitialCash();
  assert.equal(await cash.cashBalance(), base + 1500000);

  // صفر کردن تنظیمات، سرمایه ثبت‌شده را حذف نمی‌کند (محافظ داده)
  saveSettings({ initialCash: 0 });
  await cash.ensureInitialCash();
  assert.equal(await cash.cashBalance(), base + 1500000);

  saveSettings({ initialCash: 1000000 });
  await cash.ensureInitialCash();
  assert.equal(await cash.cashBalance(), base + 1000000);
  saveSettings({ initialCash: 0 });
});

/* ============================================================ */
section('هزینه‌ها — جلوگیری از دوباره‌شماری');

const exp = await import('../js/services/expenseService.js');

await test('ثبت هزینه و اتصال به صندوق', async () => {
  const e = await exp.addExpense({ category: 'اجاره', amount: 5000000, description: 'اجاره ماه', source: 'cash' });
  assert.ok(e.uniqueKey);
  const list = (await exp.listExpenses({})).filter((x) => x.expenseKind !== 'purchase');
  assert.equal(list.length, 1);
});
await test('قالب دوره‌ای و عدم ایجاد تکراری', async () => {
  await exp.addTemplate({ category: 'قبوض', amount: 800000, day: 5, source: 'cash' });
  const month = '1405-08';
  const r1 = await exp.generateRecurring(month);
  assert.equal(r1.created.length, 1);
  const r2 = await exp.generateRecurring(month);
  assert.equal(r2.created.length, 0);
  assert.equal(r2.skipped, 1);
  const all = await exp.listExpenses({});
  const tplExp = all.filter((e) => e.month === month);
  assert.equal(tplExp.length, 1, 'هر قالب حداکثر یک سند در هر ماه');
});
await test('پرداخت حقوق یکتا برای هر ماه', async () => {
  const stf = await import('../js/services/personnelService.js');
  const worker = await stf.addStaff({ name: 'مریم احمدی', role: 'گارسون', salary: 12000000 });
  await stf.paySalary({ staffId: worker.id, date: '1405-08-01' });
  await assert.rejects(() => stf.paySalary({ staffId: worker.id, date: '1405-08-15' }), /قبلاً پرداخت/);
  const pays = await stf.staffPayments(worker.id);
  assert.equal(pays.length, 1);
});
await test('ویرایش و حذف هزینه', async () => {
  const list = await exp.listExpenses({});
  const rent = list.find((e) => e.category === 'اجاره');
  await exp.updateExpense(rent.id, { amount: 5500000 });
  const after = (await exp.listExpenses({})).find((e) => e.id === rent.id);
  assert.equal(after.amount, 5500000);
  await exp.deleteExpense(rent.id);
  assert.ok(!(await exp.listExpenses({})).some((e) => e.id === rent.id));
});

/* ============================================================ */
section('گزارش‌ها — داشبورد، سود و زیان، روزانه');

const rep = await import('../js/services/reportService.js');

await test('روند ماهانه: ۱۲ ماه اخیر با فروش/سود/خرید/هزینه‌ها', async () => {
  const trend = await rep.monthlyTrend(12);
  assert.equal(trend.length, 12);
  assert.ok(trend.every((m) => typeof m.revenue === 'number' && typeof m.profit === 'number'
    && typeof m.purchases === 'number' && typeof m.expenses === 'number'));
  assert.ok(trend.every((m) => m.revenue >= 0 && m.expenses >= 0 && m.purchases >= 0));
  const cur = U.currentJalaliMonth();
  assert.equal(trend[trend.length - 1].key, `${cur.from.split('-')[0]}-${String(cur.from.split('-')[1]).padStart(2, '0')}`, 'آخرین خانه باید ماه جاری باشد');
  // سود ماه جاری باید با سود داشبورد هم‌خوانی داشته باشد (همان فرمول)
  const d = await rep.dashboardData();
  assert.equal(trend[trend.length - 1].revenue, d.month.revenue, 'فروش ماه جاری با داشبورد یکی نیست');
  assert.equal(trend[trend.length - 1].expenses, d.month.expenses, 'هزینهٔ ماه جاری با داشبورد یکی نیست');
});

await test('داده داشبورد', async () => {
  const d = await rep.dashboardData();
  assert.ok(d.revenueToday >= 0);
  assert.equal(d.series.length, 14);
  assert.ok(d.counts.categories > 0);
  assert.ok(Array.isArray(d.topFoods));
});
await test('گزارش سود و زیان بازه', async () => {
  const m = U.currentJalaliMonth();
  const pnl = await rep.profitLoss(m.from, m.to);
  assert.ok(pnl.revenue > 0);
  assert.equal(pnl.profit.gross, pnl.revenue - pnl.cogs);
  assert.equal(pnl.trend.length, 6);
  assert.ok(pnl.expensesByCategory.length >= 0);
});
await test('گزارش روزانه', async () => {
  const d = await rep.dailyReport(U.todayJalali());
  assert.ok(d.topFoods.length > 0);
  assert.ok(d.profit);
  assert.ok(Array.isArray(d.purchases));
});
await test('ارزش ضایعات در بازه', async () => {
  const w = await rep.wasteValueBetween('0000-01-01', '9999-12-29');
  assert.ok(w > 0);
});
await test('گزارش مقایسه‌ای — بازه فعلی در برابر بازه قبلی هم‌طول', async () => {
  const today = U.todayJalali();
  const from = U.addDaysJalali(today, -6);
  const cmp = await rep.compareWithPrevious(from, today);
  assert.equal(cmp.days, 7);
  assert.equal(cmp.prevTo, U.addDaysJalali(from, -1), 'پایان بازه قبلی باید روز قبل از شروع بازه فعلی باشد');
  assert.equal(cmp.prevFrom, U.addDaysJalali(cmp.prevTo, -6), 'بازه قبلی باید ۷ روز باشد');
  assert.ok(cmp.curr.revenue > 0, 'فروش امروز در بازه فعلی نیست');
  assert.ok(cmp.curr.gross === cmp.curr.revenue - cmp.curr.cogs, 'سود ناخالص نادرست');
  assert.ok(cmp.prev.revenue >= 0 && cmp.prev.net >= 0);
  // سازگاری با گزارش سود و زیان تک‌بازه
  const pnl = await rep.profitLoss(from, today);
  assert.equal(cmp.curr.revenue, pnl.revenue);
  assert.equal(cmp.curr.net, pnl.profit.net);
});

await test('داشبورد: مقایسه با دیروزِ همین ساعت و سن نسیه سازگارند', async () => {
  const d = await rep.dashboardData();
  const a = d.creditAging;
  assert.equal(a.fresh + a.mid + a.old, a.total, 'کلاس‌های سن نسیه جمع نمی‌شوند');
  assert.equal(a.total, d.creditReceivable, 'مجموع سن نسیه باید برابر طلب نسیه کل باشد');
  assert.ok(a.count >= 0 && a.fresh >= 0 && a.mid >= 0 && a.old >= 0);
  assert.equal(typeof d.vsYesterday.deltaPct, 'number');
  assert.ok(d.vsYesterday.yesterdayPartial >= 0);
  assert.ok(d.latestSaleAt === null || (d.latestSaleAt.ts || 0) >= 0);
});

await test('ساعت‌های پرفروش: ماتریس روز × ساعت، فروش بدون ts (قدیمی) و پیک', async () => {
  const dbMod = await import('../js/core/db.js');
  const D = '1406-02-01';
  const mk = (id, date, hour, minute, total, withTs = true) => {
    const d = U.jalaliToDate(date);
    d.setHours(hour, minute, 0, 0);
    const doc = { id, date, time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, total, items: [], payments: { cash: total }, cogs: 0 };
    if (withTs) doc.ts = d.getTime();
    return doc;
  };
  const seeds = [
    mk('heat-t1', D, 7, 10, 1000),
    mk('heat-t2', D, 7, 40, 3000),
    mk('heat-t3', '1406-02-02', 21, 5, 5000),
    mk('heat-t4', D, 12, 30, 0, false), // بدون ts — مسیر قدیمی
  ];
  for (const doc of seeds) await dbMod.put('sales', doc);

  const hd = await rep.hourlyHeatmap('1406-02-01', '1406-02-02');
  const DAY_IDX = [6, 0, 1, 2, 3, 4, 5];
  const di = DAY_IDX.indexOf(U.jalaliToDate(D).getDay());
  const hi7 = hd.hours.indexOf(7);
  assert.ok(hi7 >= 0, 'ساعت ۷ در بازه خروجی نیست');
  assert.equal(hd.cells[hi7][di].count, 2);
  assert.equal(hd.cells[hi7][di].revenue, 4000);
  const hi21 = hd.hours.indexOf(21);
  const di2 = DAY_IDX.indexOf(U.jalaliToDate('1406-02-02').getDay());
  assert.equal(hd.cells[hi21][di2].count, 1);
  const hi12 = hd.hours.indexOf(12);
  assert.equal(hd.cells[hi12][di].count, 1, 'فروش بدون ts شمرده نشد');
  assert.equal(hd.totalCount, 4);
  assert.equal(hd.totalRevenue, 9000);
  assert.equal(hd.peak.hour, 7);
  assert.equal(hd.peak.count, 2);
  assert.ok(hd.hours[0] <= 7 && hd.hours[hd.hours.length - 1] >= 21, 'بازه ساعت‌ها داده‌ها را پوشش نمی‌دهد');

  for (const doc of seeds) await dbMod.del('sales', doc.id);
});

/* ============================================================ */
section('پشتیبان‌گیری و بازیابی');

const bk = await import('../js/services/backupService.js');
const db = await import('../js/core/db.js');

await test('ساخت و بازیابی کامل پشتیبان', async () => {
  const backup = await bk.buildBackup();
  assert.equal(backup.app, 'aftab-breakfast');
  assert.ok(backup.data.sales.length > 0);
  assert.ok(backup.data.ingredients.length > 0);

  const salesCount = backup.data.sales.length;
  const catCount = backup.data.categories.length;

  await bk.wipeAllData();
  assert.equal(await db.count('sales'), 0);
  assert.equal(await db.count('categories'), 0);

  await bk.restoreBackup(backup, 'replace');
  assert.equal(await db.count('sales'), salesCount);
  assert.equal(await db.count('categories'), catCount);
});
await test('اعتبارسنجی فایل خراب', async () => {
  await assert.rejects(() => bk.restoreBackup(null, 'replace'), /معتبر نیست/);
  await assert.rejects(() => bk.restoreBackup({ foo: 1 }, 'replace'), /این برنامه نیست/);
  await assert.rejects(() => bk.restoreBackup({ app: 'other' }, 'replace'), /این برنامه نیست/);
});
await test('ادغام پشتیبان', async () => {
  const backup = await bk.buildBackup();
  const before = await db.count('foods');
  await bk.restoreBackup(backup, 'merge');
  assert.equal(await db.count('foods'), before);
});
await test('پشتیبان هفتگی: تعیین زمان رسیدگی', async () => {
  const now = Date.now();
  assert.equal(bk.weeklyBackupDue(now, null), true);
  assert.equal(bk.weeklyBackupDue(now, new Date(now - 8 * 86400000).toISOString()), true);
  assert.equal(bk.weeklyBackupDue(now, new Date(now - 2 * 86400000).toISOString()), false);
  assert.equal(bk.weeklyBackupDue(now, 'not-a-date'), true);
});
await test('پشتیبان خودکار هفتگی: غیرفعال و پشتیبان تازه کاری نمی‌کنند', async () => {
  const setMod = await import('../js/core/settings.js');
  const orig = setMod.getSettings();
  try {
    setMod.saveSettings({ backupAutoWeekly: false });
    assert.equal((await bk.maybeAutoWeeklyBackup()).reason, 'disabled');
    setMod.saveSettings({ backupAutoWeekly: true, lastBackupAt: new Date().toISOString() });
    assert.equal((await bk.maybeAutoWeeklyBackup()).reason, 'fresh');
  } finally {
    setMod.saveSettings({ backupAutoWeekly: orig.backupAutoWeekly, lastBackupAt: orig.lastBackupAt });
  }
});

/* ============================================================ */
section('سلامت داده‌ها — راستی‌آزمایی و اصلاح');

const integrity = await import('../js/services/integrityService.js');

await test('داده‌های سالم از بررسی سلامت عبور می‌کنند', async () => {
  const r = await integrity.runIntegrityCheck();
  assert.equal(r.ok, true, 'مورد غیرمنتظره: ' + JSON.stringify(r.issues, null, 2));
  assert.ok(r.stats.movements > 0 && r.stats.sales > 0);
});

await test('ناهماهنگی موجودی انبار شناسایی و اصلاح می‌شود', async () => {
  // خراب کردن عمدی موجودی یک ماده
  const ing = (await inv.listIngredients()).find((i) => i.id === ingEgg.id);
  const trueStock = ing.stock;
  await db.put('ingredients', { ...ing, stock: trueStock + 17 });

  const r1 = await integrity.runIntegrityCheck();
  assert.equal(r1.ok, false);
  const issue = r1.issues.find((i) => i.fix.type === 'stock' && i.fix.ingredientId === ingEgg.id);
  assert.ok(issue, 'مورد ناهماهنگی پیدا نشد');
  assert.equal(issue.fix.value, trueStock);

  const fixed = await integrity.fixIssues(r1.issues);
  assert.ok(fixed >= 1);

  const r2 = await integrity.runIntegrityCheck();
  assert.equal(r2.ok, true, JSON.stringify(r2.issues, null, 2));
  const after = (await inv.listIngredients()).find((i) => i.id === ingEgg.id);
  assert.equal(after.stock, trueStock);
});

await test('کلید تکراری هزینه (دوباره‌شماری) شناسایی می‌شود', async () => {
  // شبیه‌سازی داده خراب: کپی یک هزینه با uniqueKey یکسان
  const exps = await db.getAll('expenses');
  const src = exps[0];
  await db.put('expenses', { ...src, id: 'dup_test_1', ts: src.ts + 1 });
  const r = await integrity.runIntegrityCheck();
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.category === 'expense' && /تکراری/.test(i.label)), JSON.stringify(r.issues));
  // پاک‌سازی
  await db.del('expenses', 'dup_test_1');
  const r2 = await integrity.runIntegrityCheck();
  assert.equal(r2.ok, true);
});

await test('طلب نسیه ناهماهنگ اصلاح می‌شود', async () => {
  const allSales = await db.getAll('sales');
  const target = allSales.find((s) => U.num(s.creditRemaining, 0) > 0) || allSales.find((s) => U.num(s.payments?.credit, 0) > 0);
  assert.ok(target, 'فروش نسیه‌ای برای تست یافت نشد');
  const before = target.creditRemaining;
  await db.put('sales', { ...target, creditRemaining: 999999 });

  const r = await integrity.runIntegrityCheck();
  assert.equal(r.ok, false);
  const issue = r.issues.find((i) => i.fix?.type === 'creditRemaining' && i.fix.saleId === target.id);
  assert.ok(issue, 'مورد طلب پیدا نشد');
  assert.equal(issue.fix.value, before);

  await integrity.fixIssues(r.issues);
  const r2 = await integrity.runIntegrityCheck();
  assert.equal(r2.ok, true, JSON.stringify(r2.issues, null, 2));
});

/* ============================================================ */
section('تاریخچه تغییرات');

await test('ایجاد/ویرایش/حذف در تاریخچه ثبت می‌شود', async () => {
  const history = await db.getHistory(500);
  assert.ok(history.length > 5, `history=${history.length}`);
  const cats = await menu.listCategories();
  const c = cats[0];
  await menu.updateCategory(c.id, { name: c.name + ' ' });
  const h2 = await db.getHistory(500);
  assert.ok(h2.some((h) => h.entity === 'categories' && h.action === 'update' && h.entityId === c.id));
  await menu.updateCategory(c.id, { name: c.name.replace(/ $/, '') });
});

/* ============================================================ */
section('راه‌اندازی برنامه و صفحات (jsdom)');

const app = await import('../js/app.js');

await test('initApp بدون خطا اجرا می‌شود و سایدبار را می‌سازد', async () => {
  await app.initApp();
  const items = document.querySelectorAll('.nav-item');
  assert.equal(items.length, 19, `nav items = ${items.length}`);
  assert.equal(document.getElementById('page-title').textContent, 'داشبورد');
  assert.ok(document.getElementById('page').innerHTML.length > 200);
});

await test('ناوبری به همه صفحات بدون خطا', async () => {
  for (const route of app.ROUTES.flatMap((g) => g.modules)) {
    await app.navigate(route.path);
    const page = document.getElementById('page');
    assert.ok(!page.innerHTML.includes('خطا در نمایش صفحه'), `${route.path}: ${page.textContent.slice(0, 120)}`);
    assert.ok(page.innerHTML.length > 100, `${route.path} خالی است`);
    assert.equal(document.getElementById('page-title').textContent, route.title);
  }
});

await test('UI گزارش روزانه: خریدها با تأمین‌کننده و ریز اقلام در جدول دیده می‌شوند', async () => {
  await app.navigate('daily');
  await new Promise((r) => setTimeout(r, 300));
  const page = document.getElementById('page');
  const purchasesCard = [...page.querySelectorAll('.card')].find((c) => c.textContent.includes('ریز اقلام'));
  assert.ok(purchasesCard, 'کارت ریز خریدهای روز در گزارش نیست');
  assert.ok(purchasesCard.textContent.includes('عمده‌فروشی مرکزی'), 'تأمین‌کننده در گزارش نیست');
  assert.ok(purchasesCard.textContent.includes('پنیر'), 'مادهٔ خریداری‌شده در گزارش نیست');
  assert.ok(purchasesCard.textContent.includes('کیلوگرم'), 'واحد خریداری‌شده نیست');
  assert.ok(purchasesCard.textContent.includes('بدهی باقی‌مانده'), 'سطر بدهی نیست');
});

await test('داشبورد: رینگ هدف روزانه و حالت بدون هدف', async () => {
  const setMod = await import('../js/core/settings.js');
  const orig = setMod.getSettings().dailySalesGoal;
  try {
    setMod.saveSettings({ dailySalesGoal: 50000000 });
    await app.navigate('dashboard');
    await new Promise((r) => setTimeout(r, 350));
    assert.ok(document.querySelector('.goal-ring'), 'رینگ هدف در داشبورد نیست');
    assert.ok((document.querySelector('.goal-pct')?.textContent || '').length > 0, 'درصد رینگ خالی است');
    setMod.saveSettings({ dailySalesGoal: 0 });
    await app.navigate('dashboard');
    await new Promise((r) => setTimeout(r, 350));
    assert.ok(document.querySelector('#btn-set-goal'), 'حالت بدون هدف با دکمه تنظیم نمایش داده نشد');
  } finally {
    setMod.saveSettings({ dailySalesGoal: orig });
    await app.navigate('dashboard');
    await new Promise((r) => setTimeout(r, 200));
  }
});

await test('داشبورد: کارت ساعت‌های پرفروش و تغییر بازه ۳۰/۹۰ روز', async () => {
  await app.navigate('dashboard');
  await new Promise((r) => setTimeout(r, 350));
  const wrap = document.getElementById('heat-wrap');
  assert.ok(wrap, 'بخش نقشه‌گرما در داشبورد نیست');
  const b30 = document.querySelector('[data-heat="30"]');
  const b90 = document.querySelector('[data-heat="90"]');
  assert.ok(b30 && b90, 'دکمه‌های ۳۰/۹۰ روز نیستند');
  assert.ok(b30.classList.contains('active'), 'بازه ۳۰ روز پیش‌فرض فعال نیست');
  assert.ok(wrap.innerHTML.length > 20, 'نقشه‌گرما محتوا ندارد');
  b90.click();
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(b90.classList.contains('active') && !b30.classList.contains('active'), 'بازه ۹۰ روز فعال نشد');
  assert.ok(document.getElementById('heat-wrap').innerHTML.length > 20);
});

await test('داشبورد: روند ماهانه با تیک‌های روشن/خاموش سری‌ها', async () => {
  const created = [];
  const prevChart = window.Chart;
  window.Chart = function FakeChart(canvas, cfg) {
    const inst = {
      canvas, cfg, updateCalls: 0, destroyed: false,
      data: JSON.parse(JSON.stringify(cfg.data)),
      update() { this.updateCalls += 1; },
      destroy() { this.destroyed = true; },
    };
    created.push(inst);
    return inst;
  };
  window.Chart.defaults = { font: {}, color: '' };
  window.Chart.getChart = () => created[created.length - 1] || null;
  try {
    await app.navigate('dashboard');
    await new Promise((r) => setTimeout(r, 500));
    const page = document.getElementById('page');
    const boxes = [...page.querySelectorAll('#month-toggles input[data-series]')];
    assert.deepEqual(boxes.map((b) => b.dataset.series), ['revenue', 'profit', 'purchases', 'expenses']);
    assert.ok(boxes.every((b) => b.checked), 'پیش‌فرض همهٔ سری‌ها روشن‌اند');
    const monthly = created[created.length - 1];
    assert.equal(monthly.cfg.data.labels.length, 12, 'نمودار باید ۱۲ ماه داشته باشد');
    assert.equal(monthly.cfg.data.datasets.length, 4);
    assert.equal(monthly.cfg.data.labels[11].split(' ').length, 2, 'برچسب ماه باید شامل نام ماه + سال باشد');
    // خاموش کردن «فروش»
    const rev = boxes.find((b) => b.dataset.series === 'revenue');
    rev.click();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(monthly.data.datasets[0].hidden, true, 'سری فروش خاموش نشد');
    assert.ok(monthly.updateCalls >= 1, 'نمودار به‌روز نشد');
    // روشن کردن دوباره
    rev.click();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(monthly.data.datasets[0].hidden, false, 'سری فروش دوباره روشن نشد');
    // خاموش کردن «سود» و «هزینه‌ها» — دو سری دیگر دست‌نخورده می‌مانند
    boxes.find((b) => b.dataset.series === 'profit').click();
    boxes.find((b) => b.dataset.series === 'expenses').click();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(monthly.data.datasets[3].hidden, true);
    assert.equal(monthly.data.datasets[2].hidden, true);
    assert.equal(monthly.data.datasets[1].hidden, false, 'سری خرید نباید تغییر کند');
    assert.ok((page.querySelector('#monthly-totals')?.textContent || '').includes('جمع ۱۲ ماه'), 'جمع ۱۲ ماه زیر نمودار نیست');
    // انتخاب‌ها در localStorage ذخیره می‌شوند
    const saved = JSON.parse(localStorage.getItem('aftab.monthlyTrend.v1') || '{}');
    assert.equal(saved.profit, false);
    assert.equal(saved.expenses, false);
  } finally {
    if (prevChart === undefined) delete window.Chart; else window.Chart = prevChart;
    localStorage.removeItem('aftab.monthlyTrend.v1');
    await app.navigate('dashboard');
    await new Promise((r) => setTimeout(r, 150));
  }
});

await test('تعامل کامل صفحه فروش (POS): انتخاب غذا → سبد → پرداخت → ثبت', async () => {
  await app.navigate('sales');
  const page = document.getElementById('page');

  const foodCard = page.querySelector(`[data-food="${foodOmelette.id}"]`) || page.querySelector('[data-food]');
  assert.ok(foodCard, 'کارت غذا یافت نشد');
  foodCard.click();
  assert.ok(page.querySelector('.cart-line'), 'قلم به سبد افزوده نشد');

  const payFull = page.querySelector('#pay-full');
  assert.ok(payFull, 'دکمه «پرداخت کامل نقدی» یافت نشد');
  payFull.click();
  assert.ok(page.querySelector('#pay-cash').value !== '', 'مبلغ نقدی پر نشد');

  const salesMod = await import('../js/services/salesService.js');
  const beforeCount = (await salesMod.listSales({ date: U.todayJalali() })).length;

  page.querySelector('#btn-submit-sale').click();
  await new Promise((r) => setTimeout(r, 150));

  const afterCount = (await salesMod.listSales({ date: U.todayJalali() })).length;
  assert.equal(afterCount, beforeCount + 1, 'سند فروش ثبت نشد');
  assert.equal(page.querySelector('.cart-line'), null, 'سبد خرید خالی نشد');
  assert.ok(page.querySelector('#sales-list tbody tr'), 'ردیف فروش در سوابق نمایش داده نشد');
});

await test('دکمهٔ روز/شب فقط بین دو طرح همان خانواده می‌چرخد', async () => {
  const { saveTheme } = await import('../js/core/settings.js');
  saveTheme('light');
  document.getElementById('theme-toggle').click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'dark');
  document.getElementById('theme-toggle').click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'light');
  // در خانوادهٔ پریمیوم اسکئومورفیسم، سوییچ بین طرح روشن و تیره همان خانواده است
  saveTheme('skeuomorphism-premium');
  document.getElementById('theme-toggle').click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'skeuomorphism-premium-dark');
  document.getElementById('theme-toggle').click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'skeuomorphism-premium');
  saveTheme('3d-immersive-light');
  document.getElementById('theme-toggle').click();
  assert.equal(document.documentElement.getAttribute('data-theme'), '3d-immersive');
  saveTheme('light');
});

await test('موتور تم: ذخیره‌سازی مستقل و مهاجرت از تنظیمات قدیمی', async () => {
  const { getTheme, saveTheme, THEMES } = await import('../js/core/settings.js');
  assert.equal(THEMES.length, 10);
  const { siblingTheme } = await import('../js/core/settings.js');
  assert.equal(siblingTheme('light'), 'dark');
  assert.equal(siblingTheme('dark'), 'light');
  assert.equal(siblingTheme('skeuomorphism-premium'), 'skeuomorphism-premium-dark');
  assert.equal(siblingTheme('skeuomorphism-premium-dark'), 'skeuomorphism-premium');
  assert.equal(siblingTheme('3d-immersive'), '3d-immersive-light');
  assert.equal(siblingTheme('3d-immersive-light'), '3d-immersive');
  assert.equal(siblingTheme('handcrafted-sketch'), 'handcrafted-sketch-dark');
  assert.equal(siblingTheme('handcrafted-sketch-dark'), 'handcrafted-sketch');
  assert.equal(siblingTheme('apple-crystal-glass'), 'apple-crystal-glass-dark');
  assert.equal(siblingTheme('apple-crystal-glass-dark'), 'apple-crystal-glass');
  saveTheme('3d-immersive');
  assert.equal(getTheme(), '3d-immersive');
  assert.equal(localStorage.getItem('aftab.theme.v1'), '3d-immersive');
  saveTheme('handcrafted-sketch');
  assert.equal(getTheme(), 'handcrafted-sketch');
  assert.equal(localStorage.getItem('aftab.theme.v1'), 'handcrafted-sketch');
  saveTheme('apple-crystal-glass');
  assert.equal(getTheme(), 'apple-crystal-glass');
  assert.equal(localStorage.getItem('aftab.theme.v1'), 'apple-crystal-glass');
  saveTheme('bogus-id');
  assert.equal(getTheme(), 'light', 'شناسهٔ نامعتبر به پیش‌فرض برمی‌گردد');
  saveTheme('light');
  assert.equal(getTheme(), 'light');
});

await test('باز شدن و بسته شدن مودال', async () => {
  const { openModal, closeAllModals, confirmDialog } = await import('../js/ui/components.js');
  const m = openModal({ title: 'تست', content: '<p>محتوا</p>' });
  assert.ok(document.querySelector('.modal-backdrop'));
  m.close();
  assert.ok(!document.querySelector('.modal-backdrop'));

  const p = confirmDialog('آیا مطمئنید؟');
  document.querySelector('[data-yes]').click();
  assert.equal(await p, true);
  closeAllModals();
});

await test('پیش‌نویس سبد خرید ذخیره و بازیابی می‌شود', async () => {
  localStorage.setItem('aftab.cart.draft', JSON.stringify({
    items: [{ foodId: foodOmelette.id, name: 'املت ویژه تست', price: 120000, qty: 2 }],
    discount: 5000,
    payments: { cash: 0, card: 0, credit: 0 },
    customer: { name: 'مشتری آزمایشی', phone: '0912' },
    savedAt: Date.now(),
  }));

  await app.navigate('sales');
  const page = document.getElementById('page');
  assert.ok(page.querySelector('.cart-line'), 'پیش‌نویس سبد بازیابی نشد');
  assert.equal(page.querySelector('#cust-name')?.value, 'مشتری آزمایشی');
  assert.ok(document.getElementById('cart-fab').classList.contains('visible'), 'نوار سبد شناور فعال نشد');
  // مبالغ به‌صورت ارقام فارسی با جداکننده سه‌رقمی نمایش داده می‌شوند
  assert.equal(page.querySelector('#discount-input')?.value, '۵٬۰۰۰');

  // خالی کردن سبد → حذف پیش‌نویس و مخفی شدن نوار
  page.querySelector('#btn-clear-cart').click();
  await new Promise((r) => setTimeout(r, 60));
  const raw = localStorage.getItem('aftab.cart.draft');
  assert.ok(!raw, 'پیش‌نویس پس از خالی کردن سبد حذف نشد');
  assert.ok(!document.getElementById('cart-fab').classList.contains('visible'));
});

await test('راهنمای درون‌برنامه‌ای باز می‌شود و به بخش‌ها می‌رود', async () => {
  document.getElementById('btn-guide').click();
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال راهنما باز نشد');
  assert.ok(modal.textContent.includes('مسیر پیشنهادی راه‌اندازی'));
  assert.equal(modal.querySelectorAll('[data-goto]').length, 18);

  modal.querySelector('[data-goto="warehouse"]').click();
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال راهنما بسته نشد');
  assert.equal(document.getElementById('page-title').textContent, 'مدیریت انبار');
});

await test('فاکتور رسمی با لوگو، تلفن/نشانی و امضا ساخته می‌شود', async () => {
  const { saveSettings } = await import('../js/core/settings.js');
  saveSettings({ restaurantPhone: '021-77550000', restaurantAddress: 'تهران، خیابان آزادی، پلاک ۱۲' });

  const receipt = await import('../js/core/receipt.js');
  const salesMod = await import('../js/services/salesService.js');
  const list = await salesMod.listSales({});
  assert.ok(list.length > 0, 'سند فروشی برای فاکتور وجود ندارد');

  const el = receipt.buildReceiptElement(list[0]);
  try {
    assert.ok(el.querySelector('img[src*="logo.png"]'), 'لوگوی مجموعه یافت نشد');
    assert.ok(el.textContent.includes('فاکتور فروش رسمی'), 'عنوان رسمی فاکتور نیست');
    assert.ok(el.textContent.includes('021-77550000'), 'تلفن از تنظیمات چاپ نشد');
    assert.ok(el.textContent.includes('خیابان آزادی'), 'نشانی از تنظیمات چاپ نشد');
    assert.ok(el.textContent.includes('امضای صندوقدار'), 'خط امضا نیست');
    assert.ok(el.textContent.includes('شماره فاکتور'), 'جدول مشخصات نیست');
    assert.ok(el.querySelectorAll('table').length >= 3, 'جدول اقلام/مشخصات/امضا کامل نیست');
    assert.ok(el.querySelectorAll('tbody tr').length >= 3, 'ردیف‌های اقلام کم است');
  } finally {
    el.remove();
    saveSettings({ restaurantPhone: '', restaurantAddress: '' });
  }
});

await test('صفحه فاکتورها: جدول، دکمه چاپ و دانلود PDF', async () => {
  await app.navigate('invoices');
  const page = document.getElementById('page');
  assert.equal(document.getElementById('page-title').textContent, 'فاکتورها');
  assert.ok(page.querySelector('#invoices-body table'), 'جدول فاکتورها نیست');
  const row = page.querySelector('#invoices-body tbody tr');
  assert.ok(row, 'ردیف فاکتوری وجود ندارد');
  assert.ok(page.querySelector('[data-print]'), 'دکمه چاپ فاکتور نیست');
  assert.ok(page.querySelector('[data-pdf]'), 'دکمه دانلود PDF نیست');
  assert.ok(page.querySelector('[data-view]'), 'دکمه جزئیات نیست');
  // فیلتر بازه «همه»
  page.querySelector('#iv-all').click();
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(page.querySelector('#invoices-body table'), 'جدول پس از فیلتر همه ناپدید شد');
});

await test('صفحه مشتریان: مودال تسویه حساب برای بدهکار', async () => {
  const salesMod = await import('../js/services/salesService.js');
  // ساخت فروش نسیه‌ای برای مشتری مشخص
  const creditSale = await salesMod.createSale({
    items: [{ foodId: foodOmelette.id, qty: 2 }],
    payments: { cash: 0, card: 0, credit: 240000 },
    customer: { name: 'مشتری نسیه‌ای تست', phone: '09127778899' },
  });
  assert.equal(U.num(creditSale.sale.creditRemaining, 0), 240000);

  await app.navigate('customers');
  const page = document.getElementById('page');
  assert.equal(document.getElementById('page-title').textContent, 'مشتریان');
  assert.ok(page.querySelector('#customers-body table'), 'جدول مشتریان نیست');
  const settleBtn = page.querySelector('[data-settle]');
  assert.ok(settleBtn, 'دکمه تسویه حساب برای بدهکار نیست');
  settleBtn.click();
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال تسویه باز نشد');
  assert.ok(modal.textContent.includes('طلب باقی‌مانده'), 'طلب نمایش داده نشد');
  assert.ok(modal.querySelector('[data-full]'), 'دکمه صفر کردن حساب نیست');
  modal.querySelector('[data-cancel]').click();
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال بسته نشد');
});

await test('تسویه کامل حساب مشتری → صفر شدن طلب', async () => {
  const salesMod = await import('../js/services/salesService.js');
  const before = (await salesMod.outstandingCredits()).total;
  const customers = await salesMod.listCustomers();
  const c = customers.find((x) => x.phone === '09127778899');
  assert.ok(c, 'مشتری نسیه‌ای یافت نشد');
  assert.equal(c.credit, 240000);

  // پرداخت بیشتر از طلب رد می‌شود
  await assert.rejects(() => salesMod.settleCustomer({ key: c.key, amount: 250000 }), /بیشتر است/);

  const { cashBalance } = await import('../js/services/cashService.js');
  const balBefore = await cashBalance();
  const r = await salesMod.settleCustomer({ key: c.key, amount: 240000 });
  assert.equal(r.cleared, true, 'حساب باید صفر شود');
  assert.equal(r.paid, 240000);

  const after = (await salesMod.listCustomers()).find((x) => x.key === c.key);
  assert.equal(after.credit, 0, 'طلب باقی‌مانده صفر نشد');
  const out = await salesMod.outstandingCredits();
  assert.equal(out.total, before - 240000, 'جمع طلب کل کاهش نیافت');
  assert.ok(!out.sales.some((s) => s.id === c.sales[c.sales.length - 1].id), 'سند تسویه‌شده هنوز در طلب‌هاست');
  // واریز کامل به صندوق
  assert.equal(await cashBalance(), balBefore + 240000, 'مبلغ تسویه وارد صندوق نشد');
});

await test('قالب روتین ماهانه: قانون روز + ویرایش قالب', async () => {
  const exp = await import('../js/services/expenseService.js');
  const today = U.todayJalali();
  const day = Number(today.slice(8, 10));
  const mk = U.monthKey(today);

  const tplNow = await exp.addTemplate({ category: 'تست روتین امروز', amount: 2000, day, source: 'cash' });
  const tplFuture = await exp.addTemplate({ category: 'تست روتین آینده', amount: 1000, day: day === 31 ? 31 : day + 1, source: 'cash' });

  const r = await exp.generateRecurring(mk);
  const createdNow = r.created.find((x) => x.recurringId === tplNow.id);
  assert.ok(createdNow, 'سند روتینِ روز جاری ساخته نشد');
  assert.equal(createdNow.date, today, 'تاریخ سند باید روز تعیین‌شده باشد');
  if (day !== 31) {
    assert.ok(!r.created.some((x) => x.recurringId === tplFuture.id), 'سند روز آینده نباید زودتر ثبت شود');
  }
  // اجرای دوباره بدون دوباره‌سازی (کلید یکتا)
  const r2 = await exp.generateRecurring(mk);
  assert.ok(!r2.created.some((x) => x.recurringId === tplNow.id), 'سند تکراری ساخته شد');

  // ویرایش قالب
  const up = await exp.updateTemplate(tplNow.id, { amount: 2500, category: 'تست روتین ویرایش‌شده', day });
  assert.equal(up.amount, 2500);
  const tpls = await exp.listTemplates();
  assert.equal(tpls.find((t) => t.id === tplNow.id).category, 'تست روتین ویرایش‌شده');

  // پاک‌سازی
  await exp.deleteExpense(createdNow.id);
  await exp.deleteTemplate(tplNow.id);
  await exp.deleteTemplate(tplFuture.id);
});

await test('سند گزارش PDF تمیز: صفحه سفید، متن مشکی، جدول اختصاصی', async () => {
  const { buildReportDocument } = await import('../js/core/exporters.js');
  const doc = buildReportDocument({
    title: 'گزارش آزمایشی', brand: 'صبحانه‌سرای آفتاب', range: '۱ تا ۲',
    blocks: [
      { type: 'kpis', items: [{ label: 'درآمد', value: '۱۰۰ تومان' }] },
      { type: 'table', title: 'جدول تست', columns: [{ label: 'شرح' }, { label: 'مبلغ', align: 'num' }], rows: [['ردیف ۱', '۵۰']], totals: ['جمع', '۵۰'] },
      { type: 'note', text: 'یادداشت تست' },
    ],
  });
  try {
    const cs = getComputedStyle(doc);
    assert.equal(cs.backgroundColor, 'rgb(255, 255, 255)', 'پس‌زمینه سفید نیست');
    assert.equal(cs.color, 'rgb(17, 17, 17)', 'متن مشکی نیست');
    assert.ok(doc.textContent.includes('گزارش آزمایشی'), 'عنوان گزارش نیست');
    assert.ok(doc.textContent.includes('جدول تست'), 'عنوان جدول نیست');
    assert.ok(doc.textContent.includes('ردیف ۱'), 'ردیف جدول نیست');
    assert.ok(doc.textContent.includes('یادداشت تست'), 'یادداشت نیست');
    assert.ok(doc.querySelectorAll('table').length >= 2, 'جدول kpis و جدول داده لازم است');
    const td = doc.querySelector('tbody td');
    assert.equal(getComputedStyle(td).color, 'rgb(17, 17, 17)', 'سلول‌ها مشکی نیستند');
    assert.equal(doc.querySelector('canvas'), null, 'سند نباید اسکرین‌شات/نمودار باشد');
  } finally { doc.remove(); }
});

await test('چاپ فاکتور بدون به‌جاماندن المان در صفحه', async () => {
  const { printReceipt, buildReceiptElement } = await import('../js/core/receipt.js');
  const salesMod = await import('../js/services/salesService.js');
  const list = await salesMod.listSales({});
  const origPrint = window.print;
  window.print = () => {}; // jsdom پنجره چاپ ندارد
  try {
    printReceipt(list[0]);
  } finally {
    window.print = origPrint;
  }
  assert.equal(document.getElementById('print-root'), null, 'المان چاپ بعد از print پاک نشد');
  const el = buildReceiptElement(list[0]);
  assert.ok(el.querySelector('img'), 'لوگو در فاکتور نیست');
  el.remove();
});

await test('لوگوی سفارشی از تنظیمات روی فاکتور اعمال می‌شود', async () => {
  const { saveSettings } = await import('../js/core/settings.js');
  const { buildReceiptElement } = await import('../js/core/receipt.js');
  const salesMod = await import('../js/services/salesService.js');
  saveSettings({ restaurantLogo: 'data:image/jpeg;base64,/9j/testlogo' });
  try {
    const list = await salesMod.listSales({});
    const el = buildReceiptElement(list[0]);
    assert.ok(el.querySelector('img').getAttribute('src').startsWith('data:image/jpeg'), 'لوگوی سفارشی اعمال نشد');
    el.remove();
  } finally {
    saveSettings({ restaurantLogo: null });
  }
});

await test('تب «سود هر پرس و سود خالص» در بخش هزینه‌ها', async () => {
  await app.navigate('expenses');
  const page = document.getElementById('page');
  const tabBtn = page.querySelector('[data-tab="profit"]');
  assert.ok(tabBtn, 'تب سود هر پرس نیست');
  tabBtn.click();
  await new Promise((r) => setTimeout(r, 400));
  const body = document.getElementById('tab-body');
  assert.ok(body.textContent.includes('سود خالص ماه جاری'), 'KPI سود خالص نمایش داده نشد');
  assert.ok(body.textContent.includes('سود و زیان هر پرس غذا'), 'عنوان جدول سود هر پرس نیست');
  assert.ok(body.querySelector('table'), 'جدول سود هر پرس ساخته نشد');
  assert.ok(body.querySelectorAll('tbody tr').length > 0, 'هیچ غذایی در جدول سود نیست');
  // بازگشت به تب اسناد
  page.querySelector('[data-tab="list"]').click();
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(document.getElementById('tab-body').textContent.includes('دسته'), 'بازگشت به تب اسناد ناموفق بود');
});

await test('ورودی مبلغ به‌صورت زنده فارسی و سه‌رقمی می‌شود', async () => {
  const inp = document.createElement('input');
  inp.className = 'input num';
  inp.value = '1500';
  document.body.appendChild(inp);
  try {
    inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal(inp.value, '۱٬۵۰۰', 'قالب‌بندی زنده اعمال نشد');
    inp.value = '۱٬۵۰۰0'; // ادامه تایپ
    inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal(inp.value, '۱۵٬۰۰۰');
    inp.value = 'abc';
    inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal(inp.value, 'abc', 'متن غیرعددی نباید خراب شود');
  } finally { inp.remove(); }
});

await test('ورودی‌های عددی و تاریخ با ارقام فارسی ساخته می‌شوند', async () => {
  const { fieldNum, fieldDate } = await import('../js/ui/components.js');
  const n = fieldNum({ id: 't-n', label: 'مبلغ', value: '1234567' });
  assert.ok(n.includes('۱٬۲۳۴٬۵۶۷'), 'مقدار اولیه فارسی با جداکننده نیست');
  const d = fieldDate({ id: 't-d', label: 'تاریخ', value: '1405-09-03' });
  assert.ok(d.includes('data-date-picker'), 'انتخابگر سه‌ستونی نیست');
  assert.ok(d.includes('آذر'), 'ستون ماه به نام فارسی نیست');
  assert.ok(d.includes('۱۴۰۵'), 'ستون سال فارسی نیست');
  assert.ok(d.includes('value="1405-09-03"'), 'مقدار پنهان انگلیسی نیست');
  // مقدار خالی (اختیاری) → گزینه «—»
  const d2 = fieldDate({ id: 't-d2', label: 'انقضا', value: '' });
  assert.ok(d2.includes('value=""'), 'تاریخ خالی باید مقدار پنهان خالی داشته باشد');
  assert.ok(d2.includes('>—<'), 'گزینه «—» برای حالت خالی نیست');
});

await test('فرمت تقویم: «۳ آذر ۱۴۰۵» در نمایش و برچسب نمودار', () => {
  assert.equal(U.fmtDate('1405-09-03'), '۳ آذر ۱۴۰۵');
  assert.equal(U.fmtDateLong('1405-01-01'), '۱ فروردین ۱۴۰۵');
  assert.equal(U.fmtDateShort('1405-09-03'), '۳ آذر');
  assert.equal(U.fmtDate(''), '—');
  // ورودی نامعتبر → مسیر عددی
  assert.equal(U.fmtDate('1404-13-45'), '۱۴۰۴/۱۳/۴۵');
});

await test('ستون‌های تاریخ: تغییر روز/ماه/سال مقدار پنهان را می‌سازد', async () => {
  const { datePickerHTML, setDateValue } = await import('../js/ui/components.js');
  const box = document.createElement('div');
  box.innerHTML = datePickerHTML('t-pick', '1405-09-03');
  document.body.appendChild(box);
  try {
    const hidden = box.querySelector('#t-pick');
    const day = box.querySelector('.dp-day');
    const mon = box.querySelector('.dp-month');
    const yr = box.querySelector('.dp-year');
    assert.equal(hidden.value, '1405-09-03');
    assert.equal(mon.value, '9', 'ماه آذر انتخاب نشده');
    assert.equal(day.value, '3');
    assert.equal(yr.value, '1405');

    // تغییر ماه به دی (۳۱ روز) — روز حفظ می‌شود
    mon.value = '10';
    mon.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(hidden.value, '1405-10-03', 'ماه در مقدار پنهان اعمال نشد');

    // دی ۳۰ روز دارد (ماه‌های ۷ تا ۱۲) — روز ۳۰ آخرین روز است
    day.value = '30';
    day.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(hidden.value, '1405-10-30');

    // روز ۳۱ در دی وجود ندارد → انتخاب نامعتبر به آخرین روز ماه می‌چسبد
    day.value = '31'; // در دی گزینه‌ای ندارد → مقدار خالی می‌شود
    day.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(hidden.value, '', 'روز ناموجود باید مقدار خالی بدهد');

    // اسفند ۱۴۰۴ (غیرکبیسه، ۲۹ روز): مقداردهی برنامه‌ای روز ۳۰ → ۲۹ می‌نشیند
    setDateValue(box, 't-pick', '1404-12-30');
    assert.equal(hidden.value, '1404-12-29', `چسبیدن روز به آخر ماه انجام نشد: ${hidden.value}`);
    assert.equal(box.querySelector('.dp-day').value, '29');

    // فروردین ۳۱ روز دارد
    setDateValue(box, 't-pick', '1405-01-31');
    assert.equal(box.querySelector('.dp-day').value, '31');
    assert.equal(box.querySelector('.dp-month').value, '1');

    // حالت خالی با انتخاب روز پر می‌شود
    setDateValue(box, 't-pick', '');
    assert.equal(hidden.value, '');
    assert.equal(box.querySelector('.dp-day').value, '', 'بعد از خالی کردن روز باید «—» شود');
    day.value = '5';
    mon.value = '6';
    yr.value = '1405';
    day.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(hidden.value, '1405-06-05');

    // مقداردهی برنامه‌ای هم ستون‌ها را همگام می‌کند
    setDateValue(box, 't-pick', '1405-02-15');
    assert.equal(hidden.value, '1405-02-15');
    assert.equal(mon.value, '2');
    assert.equal(day.value, '15');
    assert.equal(yr.value, '1405');
  } finally { box.remove(); }
});

await test('ثبت هزینه با تاریخ و مبلغ فارسی از مودال', async () => {
  await app.navigate('expenses');
  const page = document.getElementById('page');
  page.querySelector('#btn-new').click();
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال هزینه باز نشد');
  modal.querySelector('#x-date').value = U.toFa(U.todayJalali());
  modal.querySelector('#x-cat').value = 'تست فارسی';
  modal.querySelector('#x-amount').value = '۲٬۵۰۰';
  modal.querySelector('[data-save]').click();
  await new Promise((r) => setTimeout(r, 300));

  const exp = await import('../js/services/expenseService.js');
  const rows = await exp.listExpenses({ date: U.todayJalali(), category: 'تست فارسی' });
  assert.equal(rows.length, 1, 'سند با تاریخ فارسی ذخیره نشد');
  assert.equal(rows[0].amount, 2500, 'مبلغ فارسی درست خوانده نشد');
  await exp.deleteExpense(rows[0].id);
});

await test('شماره فاکتور فارسی در رسید + همگام‌سازی لوگوی نوار کناری', async () => {
  const receipt = await import('../js/core/receipt.js');
  const salesMod = await import('../js/services/salesService.js');
  const { saveSettings, syncBrandLogo } = await import('../js/core/settings.js');
  const list = await salesMod.listSales({});
  const el = receipt.buildReceiptElement(list[0]);
  try {
    assert.ok(el.textContent.includes(U.toFa(list[0].id.slice(-8))), 'شماره فاکتور در رسید فارسی نیست');
  } finally { el.remove(); }

  saveSettings({ restaurantLogo: 'data:image/jpeg;base64,abcd' });
  try {
    syncBrandLogo();
    assert.ok(document.querySelector('.brand-logo').src.startsWith('data:image/jpeg'), 'لوگوی نوار کناری همگام نشد');
  } finally {
    saveSettings({ restaurantLogo: null });
    syncBrandLogo();
    assert.ok(document.querySelector('.brand-logo').src.includes('logo.png'), 'لوگو به پیش‌فرض برنگشت');
  }
});


/* ============================================================ */
section('فروش دلخواه، کارتخوان و ویرایش انبار (مرحله جدید)');

await test('فروش دلخواه خارج از منو: بدون اثر انبار، بهای تمام‌شده صفر', async () => {
  const eggBefore = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  const { sale } = await sales.createSale({
    items: [{ custom: true, customName: 'خدمات بسته‌بندی', qty: 2, unitPrice: 50000 }],
    payments: { cash: 100000 },
  });
  assert.equal(sale.total, 100000);
  assert.equal(sale.cogs, 0, `cogs=${sale.cogs}`);
  const item = sale.items[0];
  assert.equal(item.foodId, null, 'foodId باید null باشد');
  assert.equal(item.custom, true);
  assert.equal(item.foodName, 'خدمات بسته‌بندی');
  const eggAfter = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  assert.equal(eggBefore, eggAfter, 'انبار نباید تغییر کند');
});

await test('نام دلخواه خالی → نام پیش‌فرض «قلم دلخواه»', async () => {
  const { sale } = await sales.createSale({
    items: [{ custom: true, qty: 1, unitPrice: 10000 }],
    payments: { cash: 10000 },
  });
  assert.equal(sale.items[0].foodName, 'قلم دلخواه');
});

await test('کارتخوان: اسنپ‌شات دستگاه روی فروش + شرح صندوق با نام دستگاه', async () => {
  const cash = await import('../js/services/cashService.js');
  const { saveSettings, getSettings } = await import('../js/core/settings.js');
  saveSettings({ cardTerminals: [{ id: 'term-test-1', name: 'کارتخوان جلوی میز' }] });
  try {
    const { sale } = await sales.createSale({
      items: [{ custom: true, customName: 'قلم تست کارت', qty: 1, unitPrice: 75000 }],
      payments: { card: 75000 },
      cardTerminal: { id: 'term-test-1', name: 'کارتخوان جلوی میز' },
    });
    assert.ok(sale.cardTerminal, 'sale.cardTerminal ثبت نشد');
    assert.equal(sale.cardTerminal.name, 'کارتخوان جلوی میز');
    const entries = await cash.listCashEntries({});
    const hit = entries.find((e) => e.refId === sale.id && e.refType === 'saleCard');
    assert.ok(hit, 'ورودی صندوق فروش کارت یافت نشد');
    assert.ok(hit.description.includes('کارتخوان جلوی میز'), `شرح صندوق: ${hit.description}`);
  } finally {
    saveSettings({ cardTerminals: [] });
    assert.deepEqual(getSettings().cardTerminals, []);
  }
});

await test('DOM: تنظیمات تم — هر ده طرح در یک بخش واحد نمایش داده می‌شوند؛ انتخاب فوری اعمال و در LocalStorage ذخیره می‌شود', async () => {
  const { saveTheme, getTheme } = await import('../js/core/settings.js');
  saveTheme('light');
  await app.navigate('settings');
  const page = document.getElementById('page');
  assert.ok(page.querySelector('#theme-grid'), 'بخش «تنظیمات تم» در صفحه نیست');
  const cards = [...page.querySelectorAll('.theme-card')];
  assert.equal(cards.length, 10, 'هر ده طرح تم باید دیده شوند');
  const ids = cards.map((c) => c.getAttribute('data-theme-id'));
  assert.deepEqual(ids, ['light', 'dark', 'skeuomorphism-premium', 'skeuomorphism-premium-dark', '3d-immersive-light', '3d-immersive', 'apple-crystal-glass', 'apple-crystal-glass-dark', 'handcrafted-sketch', 'handcrafted-sketch-dark']);
  assert.ok(page.querySelector('#theme-grid').classList.contains('theme-grid-flat'), 'تم‌ها باید در یک شبکهٔ تخت و واحد نمایش داده شوند');
  assert.equal(page.querySelectorAll('.theme-family').length, 0, 'خانواده‌ها دیگر بخش‌های جداگانه ندارند');
  const glass = cards.find((c) => c.getAttribute('data-theme-id') === 'apple-crystal-glass');
  assert.ok(glass.querySelector('.theme-preview[data-theme="apple-crystal-glass"]'), 'پیش‌نمایش کریستال گلس نیست');
  glass.click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'apple-crystal-glass');
  assert.equal(getTheme(), 'apple-crystal-glass');
  const glassDark = cards.find((c) => c.getAttribute('data-theme-id') === 'apple-crystal-glass-dark');
  assert.ok(glassDark.querySelector('.theme-preview[data-theme="apple-crystal-glass-dark"]'), 'پیش‌نمایش Crystal Night نیست');
  glassDark.click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'apple-crystal-glass-dark');
  glass.click();
  assert.ok(page.querySelector('#theme-settings'), 'کارت مجزای «تنظیمات تم» نیست');
  const premium = cards.find((c) => c.getAttribute('data-theme-id') === 'skeuomorphism-premium');
  assert.ok(premium.querySelector('.theme-preview[data-theme="skeuomorphism-premium"]'), 'پیش‌نمایش تم پریمیوم نیست');
  assert.ok(fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('./css/skeuomorphism.css'), 'لینک CSS پریمیوم در index.html نیست');
  premium.click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'skeuomorphism-premium');
  assert.equal(localStorage.getItem('aftab.theme.v1'), 'skeuomorphism-premium');
  assert.equal(getTheme(), 'skeuomorphism-premium');
  assert.ok(premium.classList.contains('active'), 'کارت پریمیوم فعال نشد');
  const immersive = cards.find((c) => c.getAttribute('data-theme-id') === '3d-immersive');
  assert.ok(immersive.querySelector('.theme-preview[data-theme="3d-immersive"]'), 'پیش‌نمایش 3D Immersive نیست');
  immersive.click();
  assert.equal(document.documentElement.getAttribute('data-theme'), '3d-immersive');
  assert.equal(localStorage.getItem('aftab.theme.v1'), '3d-immersive');
  const skeuDark = cards.find((c) => c.getAttribute('data-theme-id') === 'skeuomorphism-premium-dark');
  assert.ok(skeuDark.querySelector('.theme-preview[data-theme="skeuomorphism-premium-dark"]'), 'پیش‌نمایش طرح تیرهٔ اسکئومورفیسم نیست');
  skeuDark.click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'skeuomorphism-premium-dark');
  const sketch = cards.find((c) => c.getAttribute('data-theme-id') === 'handcrafted-sketch');
  assert.ok(sketch.querySelector('.theme-preview[data-theme="handcrafted-sketch"]'), 'پیش‌نمایش دست‌نویس و اسکچ نیست');
  sketch.click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'handcrafted-sketch');
  assert.equal(getTheme(), 'handcrafted-sketch');
  const sketchDark = cards.find((c) => c.getAttribute('data-theme-id') === 'handcrafted-sketch-dark');
  assert.ok(sketchDark.querySelector('.theme-preview[data-theme="handcrafted-sketch-dark"]'), 'پیش‌نمایش دفتر شب‌نگار نیست');
  sketchDark.click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'handcrafted-sketch-dark');
  const light = cards.find((c) => c.getAttribute('data-theme-id') === 'light');
  light.click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'light');
  assert.equal(getTheme(), 'light');
});

await test('ویرایش حرکت ورود دستی: مقدار جدید روی موجودی اعمال می‌شود', async () => {
  const ingX = await inv.addIngredient({ name: 'ماکارونی تست ویرایش', baseUnit: 'گرم' });
  const r1 = await inv.manualIn({ ingredientId: ingX.id, qty: 1000, unit: 'گرم' });
  assert.equal(r1.ingredient.stock, 1000);

  const r2 = await inv.editMovement(r1.movement.id, { qty: 1500 });
  assert.equal(r2.ingredient.stock, 1500, `stock=${r2.ingredient.stock}`);
  assert.equal(r2.movement.qty, 1500);

  const r3 = await inv.editMovement(r1.movement.id, { qty: 400 });
  assert.equal(r3.ingredient.stock, 400);

  // نامعتبر: صفر
  await assert.rejects(() => inv.editMovement(r1.movement.id, { qty: 0 }), /مثبت/);
  const ingAfter = (await inv.listIngredients()).find((i) => i.id === ingX.id);
  assert.equal(ingAfter.stock, 400, 'موجودی نباید تغییر کند وقتی ویرایش رد می‌شود');
});

await test('ویرایش خروج/ضایعات و شمارش', async () => {
  const ingY = await inv.addIngredient({ name: 'روغن تست ویرایش', baseUnit: 'لیتر' });
  const rIn = await inv.manualIn({ ingredientId: ingY.id, qty: 5, unit: 'لیتر' });
  const rOut = await inv.manualOut({ ingredientId: ingY.id, qty: 2, unit: 'لیتر' }); // stock 3
  assert.equal(rOut.ingredient.stock, 3);

  // ویرایش خروج: ۲ → ۱ (خروج کمتر → مانده بیشتر)
  const rEdit = await inv.editMovement(rOut.movement.id, { qty: 1 });
  assert.equal(rEdit.ingredient.stock, 4, `stock=${rEdit.ingredient.stock}`);

  // منفی‌شدن موجودی هنگام ویرایش خروج رد می‌شود (مانده ۴، خروج ۹ → ۴−۹<۰)
  await assert.rejects(() => inv.editMovement(rOut.movement.id, { qty: 9 }), /منفی/);
  const ingYAfter = (await inv.listIngredients()).find((i) => i.id === ingY.id);
  assert.equal(ingYAfter.stock, 4, 'موجودی با ویرایش ردشده نباید تغییر کند');

  // ضایعات: مانده ۴ ← ضایعات ۱ → ۳؛ ویرایش به ۳ → ۳+(−۳−(−۱))=۱
  const rW = await inv.recordWaste({ ingredientId: ingY.id, qty: 1, unit: 'لیتر' });
  assert.equal(rW.ingredient.stock, 3);
  const rW2 = await inv.editMovement(rW.movement.id, { qty: 3 });
  assert.equal(rW2.ingredient.stock, 1, `waste edit stock=${rW2.ingredient.stock}`);

  // شمارش: مانده ۱ ← شمارش واقعی ۱۰ (سیستمی ۱، دلتا +۹)
  await inv.applyCount({ items: [{ ingredientId: ingY.id, countQty: 10 }] });
  const cntMv = (await inv.listMovements()).find((m) => m.refType === 'count' && m.ingredientId === ingY.id);
  assert.ok(cntMv, 'حرکت شمارش ثبت نشد');
  assert.equal(cntMv.stockAfter, 10);
  // ویرایش شمارش به ۱۲: سیستمی لحظه شمارش ۱ ← دلتای جدید +۱۱ ← مانده ۱۰+(۱۱−۹)=۱۲
  const rC = await inv.editMovement(cntMv.id, { qty: 12 });
  assert.equal(rC.ingredient.stock, 12, `count edit stock=${rC.ingredient.stock}`);
});

await test('حرکت‌های فروش/خرید قابل ویرایش مستقیم نیستند', async () => {
  const saleMv = (await inv.listMovements()).find((m) => m.refType === 'sale' || m.refType === 'purchase');
  assert.ok(saleMv, 'برای تست حرکت فروش/خرید لازم است');
  await assert.rejects(() => inv.editMovement(saleMv.id, { qty: 1 }), /قابل ویرایش مستقیم/);
});

await test('تنظیمات: کارتخوان‌ها ذخیره و بازخوانی می‌شوند', async () => {
  const { saveSettings, getSettings } = await import('../js/core/settings.js');
  saveSettings({ cardTerminals: [{ id: 't-a', name: 'صندوق ۱' }, { id: 't-b', name: 'بیرون‌بر' }] });
  try {
    const s = getSettings();
    assert.equal(s.cardTerminals.length, 2);
    assert.equal(s.cardTerminals[1].name, 'بیرون‌بر');
  } finally {
    saveSettings({ cardTerminals: [] });
  }
});

await test('DOM: دکمه فروش دلخواه در POS و ثبت آن در سبد', async () => {
  await app.navigate('sales');
  const page = document.getElementById('page');
  const btn = page.querySelector('#btn-quick-sale');
  assert.ok(btn, 'دکمه «فروش دلخواه» در نوار ابزار نیست');

  btn.click();
  const amount = document.querySelector('#qs-amount');
  assert.ok(amount, 'مودال فروش دلخواه باز نشد');
  amount.value = '83000';
  document.querySelector('#qs-qty').value = '2';
  document.querySelector('.modal [data-save]').click();

  const line = page.querySelector('.cart-line');
  assert.ok(line, 'قلم دلخواه به سبد اضافه نشد');
  assert.ok(line.textContent.includes('دلخواه'), 'نشان «دلخواه» روی قلم نیست');

  // پرداخت کامل نقدی و ثبت
  page.querySelector('#pay-full').click();
  const salesMod = await import('../js/services/salesService.js');
  const before = (await salesMod.listSales({ date: U.todayJalali() })).length;
  page.querySelector('#btn-submit-sale').click();
  await new Promise((r) => setTimeout(r, 200));
  const after = (await salesMod.listSales({ date: U.todayJalali() })).length;
  assert.equal(after, before + 1, 'فروش دلخواه ثبت نشد');
  const last = (await salesMod.listSales({ date: U.todayJalali() }))[0];
  assert.equal(last.items[0].custom, true);
  assert.equal(last.total, 166000, `total=${last.total}`);
});

await test('DOM: تفکیک مبلغ کارت‌خوان بین دستگاه‌ها در POS', async () => {
  const { saveSettings } = await import('../js/core/settings.js');
  saveSettings({ cardTerminals: [{ id: 't-pos-1', name: 'کارتخوان پیشخوان' }] });
  try {
    await app.navigate('sales');
    const page = document.getElementById('page');
    page.querySelector('#btn-quick-sale').click();
    document.querySelector('#qs-amount').value = '40000';
    document.querySelector('.modal [data-save]').click();

    const cardInput = page.querySelector('#pay-card');
    assert.ok(cardInput, 'فیلد پرداخت کارت نیست');
    cardInput.value = '40000';
    cardInput.dispatchEvent(new window.Event('input', { bubbles: true }));

    const rows = page.querySelectorAll('#term-split .term-row');
    assert.equal(rows.length, 1, 'ردیف دستگاه کارت‌خوان ساخته نشد');
    assert.ok(rows[0].textContent.includes('کارتخوان پیشخوان'), `نام دستگاه: ${rows[0].textContent}`);
    const amt = rows[0].querySelector('.term-amt');
    assert.equal(U.num(amt.value, 0), 40000, `مبلغ پیش‌فرض دستگاه=${amt.value}`);
    assert.ok(page.querySelector('#term-hint').textContent.includes('کامل'), `راهنما: ${page.querySelector('#term-hint').textContent}`);

    const salesMod = await import('../js/services/salesService.js');
    page.querySelector('#btn-submit-sale').click();
    await new Promise((r) => setTimeout(r, 200));
    const last = (await salesMod.listSales({ date: U.todayJalali() }))[0];
    assert.ok(last.cardTerminal && last.cardTerminal.name === 'کارتخوان پیشخوان',
      `cardTerminal=${JSON.stringify(last.cardTerminal)}`);
    assert.equal(last.cardSplits.length, 1);
    assert.equal(last.cardSplits[0].amount, 40000);
  } finally {
    saveSettings({ cardTerminals: [] });
  }
});

await test('DOM: «تسویه سریع» — انتخاب دستگاه کارت‌خوان با یک دکمه، بدون وارد کردن دستی مبلغ', async () => {
  const { saveSettings } = await import('../js/core/settings.js');
  saveSettings({ cardTerminals: [{ id: 't-quick-1', name: 'کارتخوان بیرون‌بر' }, { id: 't-quick-2', name: 'کارتخوان پیشخوان' }] });
  try {
    await app.navigate('sales');
    const page = document.getElementById('page');
    page.querySelector('#btn-quick-sale').click();
    document.querySelector('#qs-amount').value = '90000';
    document.querySelector('.modal [data-save]').click();
    await new Promise((r) => setTimeout(r, 100));

    const btn = page.querySelector('#term-quick [data-quick-term="t-quick-2"]');
    assert.ok(btn, 'دکمهٔ تسویهٔ سریع دستگاه پیشخوان نیست');
    btn.click();
    await new Promise((r) => setTimeout(r, 120));

    assert.equal(U.num(page.querySelector('#pay-card').value, 0), 90000, 'مبلغ کارت با یک دکمه پر نشد');
    assert.equal(U.num(page.querySelector('#pay-cash').value, 0), 0, 'نقدی نباید پر شود');
    const amt = page.querySelector('.term-amt[data-amt="t-quick-2"]');
    assert.ok(amt, 'ردیف دستگاه انتخاب‌شده ساخته نشد');
    assert.equal(U.num(amt.value, 0), 90000, `مبلغ دستگاه انتخاب‌شده=${amt.value}`);

    const salesMod = await import('../js/services/salesService.js');
    page.querySelector('#btn-submit-sale').click();
    await new Promise((r) => setTimeout(r, 200));
    const last = (await salesMod.listSales({ date: U.todayJalali() }))[0];
    assert.equal(last.cardTerminal?.name, 'کارتخوان پیشخوان');
    assert.equal(last.cardSplits.length, 1);
    assert.equal(last.cardSplits[0].id, 't-quick-2');
    assert.equal(last.cardSplits[0].amount, 90000);
  } finally {
    saveSettings({ cardTerminals: [] });
  }
});

section('کارت‌خوان: تفکیک مبلغ هر دستگاه');

await test('createSale: تفکیک مبلغ کارت‌خوان بین دو دستگاه روی سند ثبت می‌شود', async () => {
  const cash = await import('../js/services/cashService.js');
  const { sale } = await sales.createSale({
    items: [{ custom: true, customName: 'سفارش دونفره', qty: 1, unitPrice: 100000 }],
    payments: { cash: 20000, card: 80000 },
    cardSplits: [
      { id: 'dev-1', name: 'صندوق ۱', amount: 50000 },
      { id: 'dev-2', name: 'بیرون‌بر', amount: 30000 },
    ],
  });
  assert.equal(sale.payments.card, 80000, `card=${sale.payments.card}`);
  assert.equal(sale.cardSplits.length, 2, `splits=${JSON.stringify(sale.cardSplits)}`);
  assert.deepEqual(sale.cardSplits.map((x) => [x.name, x.amount]), [['صندوق ۱', 50000], ['بیرون‌بر', 30000]]);
  assert.equal(sale.cardTerminal.name, 'چند کارتخوان', `cardTerminal=${JSON.stringify(sale.cardTerminal)}`);

  const entry = (await cash.listCashEntries({})).find((e) => e.refId === sale.id && e.refType === 'saleCard');
  assert.ok(entry, 'سند صندوق کارت‌خوان ثبت نشد');
  assert.equal(entry.amount, 80000, `amount=${entry.amount}`);
  assert.ok(entry.description.includes('صندوق ۱') && entry.description.includes('بیرون‌بر'), entry.description);
});

await test('createSale: جمع تفکیک نابرابر با مبلغ کارت‌خوان رد می‌شود', async () => {
  await assert.rejects(() => sales.createSale({
    items: [{ custom: true, customName: 'سفارش نامعتبر', qty: 1, unitPrice: 100000 }],
    payments: { card: 100000 },
    cardSplits: [
      { id: 'dev-1', name: 'صندوق ۱', amount: 60000 },
      { id: 'dev-2', name: 'بیرون‌بر', amount: 30000 },
    ],
  }), /برابر نیست/);
});

await test('createSale: یک دستگاه = رفتار قبلی (cardTerminal همان دستگاه)', async () => {
  const { sale } = await sales.createSale({
    items: [{ custom: true, customName: 'تک‌دستگاه', qty: 1, unitPrice: 60000 }],
    payments: { card: 60000 },
    cardSplits: [{ id: 'dev-1', name: 'صندوق ۱', amount: 60000 }],
  });
  assert.equal(sale.cardTerminal.id, 'dev-1');
  assert.equal(sale.cardTerminal.name, 'صندوق ۱');
  assert.equal(sale.cardSplits.length, 1);
});

await test('cardTerminalsFlow: جمع هر دستگاه با تفکیک فروش‌ها = کل کارت‌خوان', async () => {
  const cash = await import('../js/services/cashService.js');
  const today = U.todayJalali();
  const before = await cash.cardTerminalsFlow(today, today);
  const sumOf = (rows) => rows.reduce((a, r) => a + r.amount, 0);

  await sales.createSale({
    items: [{ custom: true, customName: 'تفکیک A', qty: 1, unitPrice: 90000 }],
    payments: { card: 90000 },
    cardSplits: [
      { id: 'dev-1', name: 'صندوق ۱', amount: 40000 },
      { id: 'dev-2', name: 'بیرون‌بر', amount: 50000 },
    ],
  });
  await sales.createSale({
    items: [{ custom: true, customName: 'تفکیک B', qty: 1, unitPrice: 25000 }],
    payments: { card: 25000 },
    cardTerminal: { id: 'dev-2', name: 'بیرون‌بر' },
  });

  const after = await cash.cardTerminalsFlow(today, today);
  const delta = (rows, id) => (rows.find((r) => r.id === id)?.amount || 0) - (before.find((r) => r.id === id)?.amount || 0);
  assert.equal(delta(after, 'dev-1'), 40000, 'سهم صندوق ۱');
  assert.equal(delta(after, 'dev-2'), 75000, 'سهم بیرون‌بر (۵۰٬۰۰۰ + ۲۵٬۰۰۰)');
  assert.equal(sumOf(after) - sumOf(before), 115000, 'جمع تفکیک باید با مبلغ کارت‌خوان برابر باشد');
  assert.equal(sumOf(after), await cash.cardSalesFlow(today, today), 'جمع دستگاه‌ها = کل فروش کارت‌خوان');
});

await test('گزارش روزانه: ریز کارت‌خوان به تفکیک دستگاه', async () => {
  const d = await rep.dailyReport(U.todayJalali());
  assert.ok(Array.isArray(d.payments.cardByTerminal), 'cardByTerminal برگردانده نشد');
  const sum = d.payments.cardByTerminal.reduce((a, t) => a + t.amount, 0);
  assert.equal(sum, d.payments.card, `جمع تفکیک=${sum} کل کارت‌خوان=${d.payments.card}`);
  assert.ok(d.payments.cardByTerminal.some((t) => t.name === 'بیرون‌بر'), 'دستگاه «بیرون‌بر» در گزارش نیست');
});

await test('cashReport: مانده ابتدا/پایان، تفکیک دسته‌ها و گردش روزانه', async () => {
  const cash = await import('../js/services/cashService.js');
  const today = U.todayJalali();
  const r = await cash.cashReport('1300-01-01', today);
  const bal = await cash.cashBalance();

  assert.equal(r.opening, 0, `opening=${r.opening}`);
  assert.equal(r.closing, bal, `closing=${r.closing} balance=${bal}`);
  assert.equal(r.inTotal - r.outTotal, r.net, 'net باید ورودی − خروجی باشد');
  assert.equal(r.byCategoryIn.reduce((a, x) => a + x.amount, 0), r.inTotal, 'جمع دسته‌های ورودی');
  assert.equal(r.byCategoryOut.reduce((a, x) => a + x.amount, 0), r.outTotal, 'جمع دسته‌های خروجی');
  assert.equal(r.byDay.reduce((a, d) => a + d.in, 0), r.inTotal, 'جمع روزانه ورودی');
  assert.equal(r.byDay.reduce((a, d) => a + d.out, 0), r.outTotal, 'جمع روزانه خروجی');
  assert.ok(r.byCategoryIn.some((x) => x.name === 'فروش نقدی'), 'دسته «فروش نقدی» در گزارش نیست');
  assert.ok(r.byCategoryIn.some((x) => x.name === 'فروش کارت‌خوان'), 'دسته «فروش کارت‌خوان» در گزارش نیست');

  const terms = await cash.cardTerminalsFlow('1300-01-01', today);
  assert.deepEqual(r.terminals.map((t) => [t.name, t.amount]), terms.map((t) => [t.name, t.amount]), 'تفکیک کارت‌خوان‌ها');
});

await test('cashReport: بازه یک‌روزه، مانده ابتدای همان روز را درست می‌سازد', async () => {
  const cash = await import('../js/services/cashService.js');
  const today = U.todayJalali();
  const r = await cash.cashReport(today, today);
  const bal = await cash.cashBalance();
  assert.equal(r.closing, bal, `closing=${r.closing} balance=${bal}`);
  const flow = await cash.cashFlow(today, today);
  assert.equal(r.opening, bal - flow.net, `opening=${r.opening}`);
  assert.equal(r.byDay.length <= 1, true, `روزها=${r.byDay.length}`);
});

await test('UI صندوق: مودال گزارش صندوق با بازه، میان‌بر امروز و خروجی‌ها', async () => {
  await app.navigate('cashbox');
  await new Promise((r) => setTimeout(r, 320));
  const page = document.getElementById('page');
  const btn = page.querySelector('#btn-report');
  assert.ok(btn, 'دکمه «گزارش صندوق» در نوار ابزار نیست');
  btn.click();
  await new Promise((r) => setTimeout(r, 320));

  const body = document.querySelector('#cr-body');
  assert.ok(body, 'بدنه گزارش باز نشد');
  assert.ok(body.textContent.includes('مانده ابتدای دوره'), `KPI گزارش: ${body.textContent.slice(0, 120)}`);
  assert.ok(body.textContent.includes('ورودی‌ها به تفکیک دسته'), 'جدول دسته‌های ورودی نیست');
  assert.ok(body.textContent.includes('خروجی‌ها به تفکیک دسته'), 'جدول دسته‌های خروجی نیست');
  assert.ok(document.querySelector('.modal [data-pdf]'), 'دکمه PDF نیست');
  assert.ok(document.querySelector('.modal [data-print]'), 'دکمه چاپ نیست');
  assert.ok(document.querySelector('.modal [data-excel]'), 'دکمه اکسل نیست');

  document.querySelector('.modal [data-quick="today"]').click();
  await new Promise((r) => setTimeout(r, 320));
  assert.equal(document.querySelector('#cr-from').value, U.todayJalali(), `from=${document.querySelector('#cr-from').value}`);

  document.querySelector('.modal [data-cancel]').click();
  document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال بسته نشد');
});

await test('اصلاح موجودی: افزایش دستی ماندهٔ بانک با سند «اصلاح موجودی» ثبت و قابل حذف است', async () => {
  const cash = await import('../js/services/cashService.js');
  const before = await cash.accountBalances();
  await app.navigate('cashbox');
  await new Promise((r) => setTimeout(r, 320));
  const btn = document.querySelector('#btn-adjust');
  assert.ok(btn, 'دکمه «اصلاح موجودی» در نوار ابزار نیست');
  btn.click();
  await new Promise((r) => setTimeout(r, 150));
  const modal = document.querySelector('.modal');
  assert.ok(modal, 'مودال اصلاح موجودی باز نشد');
  modal.querySelector('#aj-account').value = 'bank';
  modal.querySelector('#aj-dir').value = 'add';
  modal.querySelector('#aj-amount').value = '250000';
  modal.querySelector('#aj-reason').value = 'اصلاح موجودی تست';
  modal.querySelector('[data-save]').click();
  await new Promise((r) => setTimeout(r, 320));
  const after = await cash.accountBalances();
  assert.equal(after.bank - before.bank, 250000, `بانک باید ۲۵۰٬۰۰۰ افزایش یابد (قبل=${before.bank} بعد=${after.bank})`);
  assert.equal(after.cash, before.cash, 'نقد دخل نباید تغییر کند');
  const hits = await cash.listCashEntries({ search: 'اصلاح موجودی تست' });
  assert.equal(hits.length, 1, `سند اصلاح یافت نشد: ${hits.length}`);
  assert.equal(hits[0].category, 'اصلاح موجودی');
  assert.equal(hits[0].refType, 'manual', 'سند اصلاح باید دستی و قابل حذف باشد');
  await cash.deleteCashEntry(hits[0].id);
  const fin = await cash.accountBalances();
  assert.equal(fin.bank, before.bank, 'با حذف سند اصلاح، ماندهٔ بانک باید به قبل برگردد');
});

await test('صفحه دخل و صندوق: کارت تفکیک کارت‌خوان‌ها با مبلغ هر دستگاه', async () => {
  await app.navigate('cashbox');
  await new Promise((r) => setTimeout(r, 350));
  const card = document.getElementById('card-term-card');
  assert.ok(card, 'کارت تفکیک کارت‌خوان‌ها در صندوق نیست');
  assert.ok(card.textContent.includes('بیرون‌بر'), `نام دستگاه در جدول نیست: ${card.textContent.slice(0, 120)}`);
  assert.ok(card.querySelector('#btn-term-excel'), 'دکمه اکسل تفکیک کارت‌خوان‌ها نیست');
});

await test('DOM: ویرایش حرکت انبار از جدول گردش', async () => {
  await app.navigate('warehouse');
  const page = document.getElementById('page');
  const editBtn = page.querySelector('[data-edit]');
  assert.ok(editBtn, 'دکمه ویرایش در جدول گردش نیست');
  editBtn.click();
  const qty = document.querySelector('#em-qty');
  assert.ok(qty, 'مودال ویرایش حرکت باز نشد');
  document.querySelector('.modal [data-cancel]').click();
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال بسته نشد');
});

section('کسورات مواد اولیه و لیست خرید');

await test('shortageList: کسور، مقدار پیشنهادی و مبلغ تقریبی', async () => {
  const ing = await inv.addIngredient({ name: 'آرد تست کسور', baseUnit: 'کیلوگرم', minStock: 50 });
  let row = (await inv.shortageList()).find((x) => x.id === ing.id);
  assert.ok(row, 'ماده زیر حد بحرانی در فهرست کسورات نیست');
  assert.equal(row.deficit, 50, `deficit=${row.deficit}`);
  assert.equal(row.suggested, 50, `suggested=${row.suggested}`);
  assert.equal(row.below, true);

  // ۲۰ کیلو با بهای کل ۱٬۰۰۰٬۰۰۰ → میانگین ۵۰٬۰۰۰
  await inv.manualIn({ ingredientId: ing.id, qty: 20, unit: 'کیلوگرم', unitCost: 1000000, date: U.todayJalali() });
  row = (await inv.shortageList()).find((x) => x.id === ing.id);
  assert.equal(row.deficit, 30, `deficit پس از ورود=${row.deficit}`);
  assert.equal(row.wac, 50000, `wac=${row.wac}`);
  assert.equal(row.estimated, 30 * 50000, `estimated=${row.estimated}`);

  // رسیدن به بالای حد بحرانی → خروج از کسورات، ولی در حالت includeAll دیده می‌شود
  await inv.manualIn({ ingredientId: ing.id, qty: 40, unit: 'کیلوگرم', unitCost: 2000000, date: U.todayJalali() });
  assert.ok(!(await inv.shortageList()).some((x) => x.id === ing.id), 'ماده بالای حد بحرانی نباید در کسورات بیاید');
  const all = (await inv.shortageList({ includeAll: true })).find((x) => x.id === ing.id);
  assert.ok(all, 'حالت includeAll همه مواد را برنمی‌گرداند');
  assert.equal(all.below, false);
  assert.equal(all.deficit, 0);
});

await test('shortageList: مصرف بیش از موجودی، موجودی را روی صفر نگه می‌دارد', async () => {
  const ing = await inv.addIngredient({ name: 'خامه تست منفی', baseUnit: 'عدد', minStock: 0 });
  const r = await inv.manualOut({ ingredientId: ing.id, qty: 4, unit: 'عدد', date: U.todayJalali(), note: 'مصرف آزمایشی' });
  assert.equal(r.ingredient.stock, 0, 'موجودی نباید منفی شود');
  assert.ok(!('deficit' in r.ingredient), 'کسری انبار نباید ثبت شود');
  assert.ok(r.warn && r.warn.includes('صفر'), `هشدار نگه‌داشتن روی صفر نیامد: ${r.warn}`);
  assert.ok(!(await inv.shortageList()).some((x) => x.id === ing.id), 'بدون حد بحرانی نباید در کسورات باشد');

  // با حد بحرانی، کمبود فقط همان فاصله تا حد بحرانی است
  await db.put('ingredients', { ...(await db.get('ingredients', ing.id)), minStock: 4 });
  const row = (await inv.shortageList()).find((x) => x.id === ing.id);
  assert.ok(row, 'کمبود نسبت به حد بحرانی در کسورات نیست');
  assert.equal(row.stock, 0);
  assert.equal(row.deficit, 4);
  assert.equal(row.suggested, 4);
});

await test('UI انبار: تب «کسورات و لیست خرید» با جدول، انتخاب و جمع مبلغ', async () => {
  await app.navigate('warehouse');
  await new Promise((r) => setTimeout(r, 250));
  const page = document.getElementById('page');
  const tabBtn = page.querySelector('[data-tab="shortage"]');
  assert.ok(tabBtn, 'تب کسورات در مدیریت انبار نیست');
  tabBtn.click();
  await new Promise((r) => setTimeout(r, 300));
  const table = page.querySelector('#sh-table');
  assert.ok(table, 'جدول کسورات رندر نشد');
  assert.ok(page.querySelector('#sh-pdf'), 'دکمه PDF لیست خرید نیست');
  assert.ok(page.querySelector('#sh-print'), 'دکمه چاپ لیست خرید نیست');
  assert.ok(page.querySelector('#sh-excel'), 'دکمه اکسل لیست خرید نیست');
  assert.ok(page.querySelector('#sh-copy'), 'دکمه کپی متن نیست');
  assert.ok(table.querySelector('tbody tr[data-id]'), 'ردیفی در جدول کسورات نیست');

  page.querySelector('#sh-pick-none').click();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(page.querySelector('#sh-count').textContent, U.toFa(0), '«هیچ‌کدام» کار نکرد');

  const row = table.querySelector('tbody tr[data-id]');
  const pick = row.querySelector('.pick');
  pick.checked = true;
  pick.dispatchEvent(new window.Event('change', { bubbles: true }));
  const qty = row.querySelector('.qty');
  qty.value = '7';
  qty.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(page.querySelector('#sh-count').textContent, U.toFa(1), 'شمارش اقلام انتخاب‌شده به‌روز نشد');
  assert.notEqual(page.querySelector('#sh-total').textContent, '۰', 'جمع مبلغ به‌روز نشد');

  page.querySelector('#sh-pick-all').click();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(page.querySelector('#sh-count').textContent, U.toFa(table.querySelectorAll('.pick:checked').length), '«انتخاب همه» کار نکرد');
});

await test('سند لیست خرید: قالب یکسان گزارش با اقلام و جمع', async () => {
  const w = await import('../js/pages/warehouse.js');
  const { buildReportDocument } = await import('../js/core/exporters.js');
  const doc = buildReportDocument(w.purchaseDocCfg([
    { name: 'آرد تست کسور', unit: 'کیلوگرم', qty: 30, wac: 50000 },
    { name: 'خامه تست منفی', unit: 'عدد', qty: 4, wac: 25000 },
  ]));
  const text = doc.textContent;
  assert.ok(doc.classList.contains('report-doc'), 'قالب گزارش اعمال نشد');
  assert.ok(text.includes('لیست خرید مواد اولیه'), 'عنوان سند نیست');
  assert.ok(text.includes('آرد تست کسور') && text.includes('خامه تست منفی'), 'اقلام در سند نیست');
  // ۳۰×۵۰٬۰۰۰ + ۴×۲۵٬۰۰۰ = ۱٬۶۰۰٬۰۰۰
  assert.ok(text.includes(U.fmtMoney(1600000)), 'جمع مبلغ در سند نیست');
});

section('شرکا و تقسیم سود');

const prt = await import('../js/services/partnerService.js');
const cashSvc = await import('../js/services/cashService.js');

await test('شرکا: اعتبارسنجی نام و درصد سهم', async () => {
  const a = await prt.addPartner({ name: 'شریک الف', sharePercent: 60, role: 'شریک فعال' });
  assert.equal(a.sharePercent, 60);
  assert.equal(a.active, true);
  await assert.rejects(() => prt.addPartner({ name: '   ' }), /نام شریک الزامی/);
  await assert.rejects(() => prt.addPartner({ name: 'شریک الف', sharePercent: 10 }), /وجود دارد/);
  await assert.rejects(() => prt.addPartner({ name: 'شریک ج', sharePercent: 50 }), /بیشتر می‌شود/);
  const b = await prt.addPartner({ name: 'شریک ب', sharePercent: 30 });
  assert.equal(await prt.shareTotal(), 90);
  await prt.updatePartner(b.id, { sharePercent: 40 });
  assert.equal(await prt.shareTotal(), 100);
  await assert.rejects(() => prt.updatePartner(b.id, { sharePercent: 45 }), /بیشتر می‌شود/);
});

await test('حساب شریک: آورده، برداشت، وام و اثر هرکدام روی صندوق', async () => {
  const a = (await prt.listPartners()).find((p) => p.name === 'شریک الف');
  const bal0 = await cashSvc.cashBalance();
  const d = U.todayJalali();

  await prt.addPartnerEntry({ partnerId: a.id, type: 'capital', amount: 5000000, date: d });
  assert.equal((await cashSvc.cashBalance()) - bal0, 5000000, 'آورده باید به صندوق اضافه شود');

  await prt.addPartnerEntry({ partnerId: a.id, type: 'withdraw', amount: 1200000, date: d });
  assert.equal((await cashSvc.cashBalance()) - bal0, 3800000, 'برداشت باید از صندوق کسر شود');

  await prt.addPartnerEntry({ partnerId: a.id, type: 'loan', amount: 800000, date: d });
  assert.equal((await cashSvc.cashBalance()) - bal0, 4600000, 'وام شریک باید به صندوق اضافه شود');

  let s = await prt.partnerSummary(a.id);
  assert.equal(s.capital, 5000000);
  assert.equal(s.withdraw, 1200000);
  assert.equal(s.loanBalance, 800000, 'وام نباید در سرمایه بیاید');
  assert.equal(s.equity, 3800000, `equity=${s.equity}`);

  await prt.addPartnerEntry({ partnerId: a.id, type: 'loanRepay', amount: 300000, date: d });
  await prt.addPartnerEntry({ partnerId: a.id, type: 'profit', amount: 1000000, date: d });
  s = await prt.partnerSummary(a.id);
  assert.equal(s.loanBalance, 500000);
  assert.equal(s.equity, 4800000, `equity بعد از سود=${s.equity}`);
  assert.equal((await cashSvc.cashBalance()) - bal0, 4300000, 'سهم سود نباید تا زمان پرداخت از صندوق کم شود');

  await prt.addPartnerEntry({ partnerId: a.id, type: 'adjust', amount: -500000, date: d, note: 'اصلاح تستی مانده حساب' });
  s = await prt.partnerSummary(a.id);
  assert.equal(s.equity, 4300000, 'اصلاح منفی باید مانده را کم کند');
});

await test('وضعیت کلی شرکا: جمع‌ها و درصد تخصیص‌یافته', async () => {
  const ov = await prt.partnersOverview();
  assert.equal(ov.rows.length, 2);
  assert.equal(ov.activeCount, 2);
  assert.equal(ov.shareTotal, 100);
  const a = ov.rows.find((r) => r.name === 'شریک الف');
  assert.equal(ov.totals.capital, a.capital, 'جمع آورده با تنها شریک دارای آورده برابر نیست');
  assert.equal(ov.totals.equity, ov.rows.reduce((s, r) => s + r.equity, 0));
});

await test('تقسیم سود: پیش‌نمایش درصدی، مالیات/اندوخته و ثبت بدون تکرار', async () => {
  const range = { from: '1404-02-01', to: '1404-02-29' };
  await sales.createSale({
    items: [{ custom: true, customName: 'فروش تست شرکا', qty: 1, unitPrice: 3000000 }],
    payments: { cash: 3000000 },
    date: range.from,
  });

  const pv = await prt.previewDistribution({ ...range, basis: 'percent' });
  assert.equal(pv.net, 3000000, `net=${pv.net}`);
  assert.equal(pv.pool, 3000000);
  const sum = pv.rows.reduce((s, r) => s + r.amount, 0);
  assert.equal(sum, pv.allocatedPool, 'جمع سهم‌ها با سود تخصیص‌یافته برابر نیست');
  assert.equal(pv.unallocated, 0);
  const aShare = pv.rows.find((r) => r.name === 'شریک الف');
  assert.equal(aShare.amount, 1800000, `سهم ۶۰٪ = ${aShare.amount}`);

  const withTax = await prt.previewDistribution({ ...range, basis: 'percent', taxPercent: 10, reservePercent: 5 });
  assert.equal(withTax.tax, 300000);
  assert.equal(withTax.reserve, 150000);
  assert.equal(withTax.pool, 2550000);
  assert.equal(withTax.rows.reduce((s, r) => s + r.amount, 0), 2550000);

  const res = await prt.commitDistribution({ ...range, basis: 'percent', date: range.to });
  assert.equal(res.created.length, 2, `created=${res.created.length}`);
  const again = await prt.commitDistribution({ ...range, basis: 'percent', date: range.to });
  assert.equal(again.created.length, 0, 'تقسیم سود تکراری ثبت شد');
  assert.equal(again.skipped.length, 2);

  const hist = await prt.distributionHistory();
  assert.ok(hist.some((h) => h.from === range.from && h.to === range.to), 'تاریخچه تقسیم سود ثبت نشد');
  const a = (await prt.listPartners()).find((p) => p.name === 'شریک الف');
  const s = await prt.partnerSummary(a.id);
  assert.equal(s.profit, 2800000, `جمع سهم سود=${s.profit}`);
});

await test('تقسیم سود بر مبنای سرمایه (آورده)', async () => {
  const b = (await prt.listPartners()).find((p) => p.name === 'شریک ب');
  await prt.addPartnerEntry({ partnerId: b.id, type: 'capital', amount: 3000000, date: U.todayJalali() });
  const range = { from: '1404-03-01', to: '1404-03-31' };
  await sales.createSale({
    items: [{ custom: true, customName: 'فروش تست سرمایه', qty: 1, unitPrice: 800000 }],
    payments: { cash: 800000 },
    date: range.from,
  });
  const pv = await prt.previewDistribution({ ...range, basis: 'capital' });
  assert.equal(pv.net, 800000);
  const a = pv.rows.find((r) => r.name === 'شریک الف');
  const bb = pv.rows.find((r) => r.name === 'شریک ب');
  // آورده الف ۵٬۰۰۰٬۰۰۰ و ب ۳٬۰۰۰٬۰۰۰ → ۵/۸ و ۳/۸
  assert.equal(a.weight, 5000000);
  assert.equal(bb.weight, 3000000);
  assert.equal(a.amount, 500000, `سهم الف=${a.amount}`);
  assert.equal(bb.amount, 300000, `سهم ب=${bb.amount}`);
  assert.equal(pv.allocatedPool, 800000, 'در مبنای سرمایه همه سود تقسیم می‌شود');
});

await test('تقسیم سود: سند رسمی (مالیات/اندوخته) ذخیره و در تاریخچه دیده می‌شود', async () => {
  const range = { from: '1404-06-01', to: '1404-06-30' };
  await sales.createSale({
    items: [{ custom: true, customName: 'فروش تست سند تقسیم', qty: 1, unitPrice: 2000000 }],
    payments: { cash: 2000000 },
    date: range.from,
  });

  const res = await prt.commitDistribution({ ...range, basis: 'percent', taxPercent: 10, reservePercent: 5, date: range.to });
  assert.equal(res.created.length, 2, `created=${res.created.length}`);

  const hist = await prt.distributionHistory();
  const h = hist.find((x) => x.from === range.from && x.to === range.to);
  assert.ok(h, 'تاریخچه تقسیم سود پیدا نشد');
  assert.equal(h.tax, 200000);
  assert.equal(h.reserve, 100000);
  assert.equal(h.count, 2);

  const dbMod = await import('../js/core/db.js');
  const dists = await dbMod.getAll('distributions');
  const d = dists.find((x) => x.from === range.from && x.to === range.to);
  assert.ok(d, 'سند رسمی distributions ذخیره نشد');
  assert.equal(d.tax, 200000);
  assert.equal(d.reserve, 100000);
  assert.equal(d.rows.length, 2);
  assert.equal(d.rows.reduce((sum, r) => sum + r.amount, 0), 1700000, 'جمع سهم‌ها باید ۱٬۷۰۰٬۰۰۰ باشد');
});

await test('دفتر روزنامه: جمع ورودی/خروجی برابر اسناد صندوق و شامل ردیف‌های تعهدی', async () => {
  const jsvc = await import('../js/services/journalService.js');
  const dbMod = await import('../js/core/db.js');
  assert.ok(dbMod.STORE_NAMES.includes('distributions'), 'استور distributions در STORE_NAMES نیست');

  const cash = await dbMod.getAll('cashEntries');
  const sum = (t) => Math.round(cash.filter((e) => e.type === t).reduce((a, e) => a + e.amount, 0));

  const j = await jsvc.buildJournal({});
  assert.equal(j.totals.in, sum('in'), 'ورودی دفتر روزنامه با اسناد صندوق برابر نیست');
  assert.equal(j.totals.out, sum('out'), 'خروجی دفتر روزنامه با اسناد صندوق برابر نیست');
  assert.equal(j.totals.net, sum('in') - sum('out'));
  assert.equal(j.totals.count, j.rows.length);
  assert.ok(j.rows.some((r) => r.accrual), 'ردیف تعهدی در دفتر روزنامه نیست');
  const dates = j.rows.map((r) => r.date);
  assert.deepEqual(dates, [...dates].sort(), 'ردیف‌های دفتر روزنامه مرتب نیستند');

  const range = { from: '1404-06-01', to: '1404-06-30' };
  const jr = await jsvc.buildJournal(range);
  const inRangeCash = cash.filter((e) => e.date >= range.from && e.date <= range.to);
  assert.equal(jr.totals.in, Math.round(inRangeCash.filter((e) => e.type === 'in').reduce((a, e) => a + e.amount, 0)));
  assert.equal(jr.totals.cashCount, inRangeCash.length);
});

await test('اصلاح حساب شریک بدون شرح ثبت نمی‌شود (UI و سرویس)', async () => {
  const b = (await prt.listPartners()).find((p) => p.name === 'شریک ب');
  assert.ok(b, 'شریک ب یافت نشد');
  await assert.rejects(() => prt.addPartnerEntry({ partnerId: b.id, type: 'adjust', amount: 5000, note: '   ' }), /شرح/);
  const entry = await prt.addPartnerEntry({ partnerId: b.id, type: 'adjust', amount: 5000, note: 'اصلاح تستی دفتر روزنامه' });
  assert.ok(entry.id);
});

await test('UI شرکا: جدول، KPI و دکمه‌های عملیات', async () => {
  await app.navigate('partners');
  await new Promise((r) => setTimeout(r, 300));
  const page = document.getElementById('page');
  assert.equal(document.getElementById('page-title').textContent, 'شرکا');
  const table = page.querySelector('#partners-table');
  assert.ok(table, 'جدول شرکا رندر نشد');
  assert.ok(table.textContent.includes('شریک الف'), 'نام شریک در جدول نیست');
  assert.ok(page.querySelector('#btn-new'), 'دکمه شریک جدید نیست');
  assert.ok(page.querySelector('#btn-dist'), 'دکمه تقسیم سود نیست');
  assert.ok(page.querySelector('#btn-pdf'), 'دکمه PDF نیست');
  assert.ok(page.querySelector('[data-move]'), 'دکمه ثبت حرکت نیست');
  assert.ok(page.querySelector('#dist-card').textContent.length > 10, 'کارت تقسیم سودهای ثبت‌شده خالی است');
});

await test('خرید شریکی (آورده): ورود کالا بدون خروج پول از صندوق', async () => {
  const pur = await import('../js/services/purchaseService.js');
  const ing = await inv.addIngredient({ name: 'شکر تست خرید شریک', baseUnit: 'کیلوگرم' });
  const partner = (await prt.listPartners()).find((p) => p.name === 'شریک ب');
  const cash0 = await cashSvc.cashBalance();
  const eq0 = (await prt.partnerSummary(partner.id)).equity;

  const p = await pur.createPurchase({
    date: U.todayJalali(),
    items: [{ ingredientId: ing.id, qty: 10, unit: 'کیلوگرم', unitPrice: 60000 }],
    paymentSource: 'partner-capital',
    partnerId: partner.id,
  });
  assert.equal(p.total, 600000);
  assert.equal(p.paid, 600000, 'خرید شریکی باید تسویه‌شده ثبت شود');
  assert.equal(p.remaining, 0, 'بدهی به تأمین‌کننده نباید ثبت شود');
  assert.equal(p.partnerName, partner.name);
  assert.equal(await cashSvc.cashBalance(), cash0, 'پولی نباید از صندوق خارج شود');

  const s1 = await prt.partnerSummary(partner.id);
  assert.equal(s1.equity - eq0, 600000, 'آورده شریک باید به اندازه خرید افزایش یابد');

  const ingAfter = (await inv.listIngredients()).find((i) => i.id === ing.id);
  assert.equal(ingAfter.stock, 10, 'کالا باید وارد انبار شود');
  assert.equal(ingAfter.wac, 60000, 'بهای میانگین از خرید شریکی حساب شود');
  const mv = (await inv.listMovements()).find((m) => m.refType === 'purchase' && m.refId === p.id);
  assert.ok(mv, 'حرکت انبار خرید ثبت نشد');

  // حذف سند: انبار، میانگین و حساب شریک برگردد
  await pur.deletePurchase(p.id);
  const s2 = await prt.partnerSummary(partner.id);
  assert.equal(s2.equity, eq0, 'با حذف سند، آورده شریک باید برگردد');
  const ingDel = (await inv.listIngredients()).find((i) => i.id === ing.id);
  assert.equal(ingDel.stock, 0);
  assert.equal(await cashSvc.cashBalance(), cash0);
});

await test('خرید شریکی (بدهی): سرمایه ثابت، بدهی به شریک افزایش', async () => {
  const pur = await import('../js/services/purchaseService.js');
  const ing = await inv.addIngredient({ name: 'روغن تست خرید شریک', baseUnit: 'لیتر' });
  const partner = (await prt.listPartners()).find((p) => p.name === 'شریک الف');
  const cash0 = await cashSvc.cashBalance();
  const s0 = await prt.partnerSummary(partner.id);

  const p = await pur.createPurchase({
    items: [{ ingredientId: ing.id, qty: 4, unit: 'لیتر', unitPrice: 250000 }],
    paymentSource: 'partner-loan',
    partnerId: partner.id,
  });
  assert.equal(p.total, 1000000);
  const s1 = await prt.partnerSummary(partner.id);
  assert.equal(s1.equity, s0.equity, 'وام شریک نباید سرمایه را تغییر دهد');
  assert.equal(s1.loanBalance - s0.loanBalance, 1000000, 'بدهی کسب‌وکار به شریک باید افزایش یابد');
  assert.equal(await cashSvc.cashBalance(), cash0);

  await assert.rejects(
    () => pur.createPurchase({
      items: [{ ingredientId: ing.id, qty: 1, unitPrice: 1000 }],
      paymentSource: 'personal-capital',
    }),
    /سرمایه‌گذاری که مبلغ/,
  );
});

await test('خرید با خریدار مشخص و پرداخت از حساب شخصی → افزایش سرمایه سرمایه‌گذار', async () => {
  const pur = await import('../js/services/purchaseService.js');
  const stf = await import('../js/services/personnelService.js');
  const ing = await inv.addIngredient({ name: 'نان تست خریدار', baseUnit: 'عدد' });
  let staffList = await stf.listStaff();
  if (!staffList.length) staffList = [await stf.addStaff({ name: 'کارپرداز تست', role: 'خریدار' })];
  const staff = staffList[0];
  const investor = (await prt.listPartners()).find((p) => p.name === 'شریک ب');
  const eq0 = (await prt.partnerSummary(investor.id)).equity;
  const cash0 = await cashSvc.cashBalance();

  const p = await pur.createPurchase({
    items: [{ ingredientId: ing.id, qty: 100, unit: 'عدد', unitPrice: 5000 }],
    paymentSource: 'personal-capital',
    partnerId: investor.id,
    buyer: { type: 'staff', id: staff.id, name: staff.name },
  });
  assert.equal(p.total, 500000);
  assert.equal(p.buyer.name, staff.name, 'خریدار ذخیره نشد');
  assert.equal(p.buyer.type, 'staff');
  assert.equal(p.paymentSource, 'personal-capital');
  const eq1 = (await prt.partnerSummary(investor.id)).equity;
  assert.equal(eq1 - eq0, 500000, 'مبلغ باید به سرمایه سرمایه‌گذار اضافه شود');
  assert.equal(await cashSvc.cashBalance(), cash0, 'پرداخت شخصی نباید از صندوق کم کند');

  // سازگاری با مقادیر قدیمی منبع پرداخت
  const p2 = await pur.createPurchase({
    items: [{ ingredientId: ing.id, qty: 10, unitPrice: 1000 }],
    paymentSource: 'partner-loan',
    partnerId: investor.id,
  });
  assert.equal(p2.paymentSource, 'personal-loan', 'مقدار قدیمی باید به personal-loan نگاشت شود');
  assert.equal(p2.buyer, null, 'خریدار پیش‌فرض نباید ساخته شود');
});

await test('UI خرید: انتخاب «منبع پرداخت: شریک» و نمایش ستون منبع', async () => {
  await app.navigate('purchases');
  await new Promise((r) => setTimeout(r, 300));
  const page = document.getElementById('page');
  assert.ok(page.textContent.includes('منبع پرداخت'), 'ستون منبع پرداخت در جدول نیست');
  page.querySelector('#btn-new-pur').click();
  await new Promise((r) => setTimeout(r, 250));
  const src = document.querySelector('#pu-src');
  assert.ok(src, 'فیلد منبع پرداخت در مودال خرید نیست');
  assert.ok([...src.options].some((o) => o.value === 'personal-capital'), 'گزینه پرداخت از حساب شخصی نیست');
  const buyer = document.querySelector('#pu-buyer');
  assert.ok(buyer, 'فیلد خریدار در مودال خرید نیست');
  assert.ok([...buyer.options].some((o) => o.value === 'other'), 'گزینه «سایر» برای خریدار نیست');
  const buyerName = document.querySelector('#pu-buyer-name');
  assert.ok(buyerName, 'فیلد نام خریدار نیست');
  assert.equal(buyerName.closest('.field').style.display, '', 'فیلد نام خریدار باید در حالت سایر نمایش داده شود');
  const partnerField = document.querySelector('#pu-partner');
  assert.ok(partnerField && partnerField.options.length > 1, 'لیست شرکا در مودال نیست');
  assert.equal(partnerField.closest('.field').style.display, 'none', 'فیلد شریک باید ابتدا پنهان باشد');
  src.value = 'personal-capital';
  src.dispatchEvent(new window.Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 80));
  assert.notEqual(partnerField.closest('.field').style.display, 'none', 'فیلد شریک نمایش داده نشد');
  assert.equal(document.querySelector('#pu-paid').closest('.field').style.display, 'none', 'فیلد پرداخت نقدی باید پنهان شود');
  document.querySelector('.modal [data-cancel]').click();
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال بسته نشد');
});

await test('سند صورت وضعیت شرکا: نام‌ها و جمع‌ها', async () => {
  const pg = await import('../js/pages/partners.js');
  const { buildReportDocument } = await import('../js/core/exporters.js');
  const ov = await prt.partnersOverview();
  const doc = buildReportDocument(pg.partnersDocCfg(ov));
  const text = doc.textContent;
  assert.ok(doc.classList.contains('report-doc'), 'قالب گزارش اعمال نشد');
  assert.ok(text.includes('صورت وضعیت شرکا'), 'عنوان سند نیست');
  assert.ok(text.includes('شریک الف') && text.includes('شریک ب'), 'نام شرکا در سند نیست');
  assert.ok(text.includes(U.fmtMoney(ov.totals.capital)), 'جمع آورده در سند نیست');
  assert.ok(text.includes(U.fmtMoney(ov.totals.equity)), 'مانده کل در سند نیست');
});

await test('DOM: تنظیمات — کارت کارتخوان‌ها و افزودن/حذف', async () => {
  await app.navigate('settings');
  const page = document.getElementById('page');
  assert.ok(page.querySelector('#add-terminal'), 'دکمه افزودن کارتخوان در تنظیمات نیست');
  page.querySelector('#add-terminal').click();
  await new Promise((r) => setTimeout(r, 150));
  const { getSettings, saveSettings } = await import('../js/core/settings.js');
  try {
    assert.equal(getSettings().cardTerminals.length, 1, 'کارتخوان افزوده نشد');
    const page2 = document.getElementById('page');
    assert.ok(page2.querySelector('.term-name'), 'فیلد نام کارتخوان نیست');
    assert.ok(page2.querySelector('.term-del'), 'دکمه حذف کارتخوان نیست');
  } finally {
    saveSettings({ cardTerminals: [] });
  }
});


/* ============================================================ */
section('PWA — سرویس‌ورکر، کش و نصب‌پذیری');

const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const precacheEntries = (() => {
  const m = swSrc.match(/const PRECACHE = \[([\s\S]*?)\];/);
  assert.ok(m, 'فهرست PRECACHE در sw.js پیدا نشد');
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
})();

await test('فهرست precache: همه فایل‌ها روی دیسک وجود دارند', () => {
  assert.ok(precacheEntries.length >= 50, `تعداد ورودی‌ها: ${precacheEntries.length}`);
  const missing = precacheEntries.filter((p) => {
    const rel = p.replace(/^\.\//, '');
    if (!rel) return false;
    return !fs.existsSync(path.join(root, rel));
  });
  assert.deepEqual(missing, [], `فایل غایب از دیسک: ${missing.join('، ')}`);
});

await test('همه ماژول‌های js و آیکون‌های manifest در precache هستند (آفلاین کامل)', () => {
  const set = new Set(precacheEntries);
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return walk(p);
    return d.name.endsWith('.js') ? [p] : [];
  });
  const jsFiles = walk(path.join(root, 'js')).map((p) => './' + path.relative(root, p).split(path.sep).join('/'));
  const missingJs = jsFiles.filter((p) => !set.has(p));
  assert.deepEqual(missingJs, [], `ماژول غایب از precache: ${missingJs.join('، ')}`);

  const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const missingIcons = man.icons.map((i) => i.src).filter((s) => !set.has(s));
  assert.deepEqual(missingIcons, [], `آیکون manifest غایب از precache: ${missingIcons.join('، ')}`);
});

await test('manifest.json نصب‌پذیر است (RTL، standalone، آیکون‌ها موجود)', () => {
  const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(man.dir, 'rtl');
  assert.equal(man.lang, 'fa');
  assert.equal(man.display, 'standalone');
  assert.ok(man.start_url && man.scope, 'start_url/scope ندارد');
  assert.ok(man.icons.length >= 2, 'آیکون کافی نیست');
  for (const ic of man.icons) {
    const rel = ic.src.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(root, rel)), `آیکون غایب: ${ic.src}`);
    assert.ok(ic.sizes && ic.type === 'image/png', `تعریف ناقص آیکون: ${ic.src}`);
  }
});

await test('ثبت سرویس‌ورکر + نسخه‌بندی کش + متادیتای index.html', () => {
  const appSrc = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  assert.ok(appSrc.includes("serviceWorker.register('./sw.js'"), 'ثبت SW در app.js نیست');
  assert.ok(appSrc.includes("scope: './'"), 'scope سرویس‌ورکر ثبت نشده');
  const cm = swSrc.match(/const CACHE = '([^']+)'/);
  assert.ok(cm && /^aftab-cache-v\d+$/.test(cm[1]), `نام کش نامعتبر: ${cm && cm[1]}`);
  assert.ok(html.includes('rel="manifest"'), 'لینک manifest در index.html نیست');
  assert.ok(html.includes('theme-color'), 'متا theme-color نیست');
  assert.ok(html.includes('apple-touch-icon'), 'آیکون اپل نیست');
});


/* ============================================================ */
section('موبایل POS — بدون اورفلو و گارد حالت دسکتاپ');

await test('card-title اجازه شکستن خط دارد (ردیف عنوان+جست‌وجو+دکمه از عرض موبایل رد نمی‌شود)', () => {
  const css = fs.readFileSync(path.join(root, 'css/components.css'), 'utf8');
  const m = css.match(/\.card-title \{[^}]*\}/s);
  assert.ok(m, '规则 .card-title پیدا نشد');
  assert.ok(m[0].includes('flex-wrap: wrap'), 'flex-wrap: wrap روی .card-title نیست');
});

await test('pay-grid با minmax(0,1fr) — کف عرضی اینپوت‌ها اورفلو نمی‌سازد', () => {
  const css = fs.readFileSync(path.join(root, 'css/components.css'), 'utf8');
  assert.ok(css.includes('grid-template-columns: repeat(3, minmax(0, 1fr))'), 'pay-grid هنوز 1fr خام است');
  assert.ok(/\.pay-grid \.field \{ min-width: 0; \}/.test(css), 'pay-grid .field min-width:0 ندارد');
});

await test('چیپ‌های دسته در ≤992 اسکرول تک‌صفحه‌اند + گارد phone-wide کامل است', () => {
  const css = fs.readFileSync(path.join(root, 'css/components.css'), 'utf8');
  const m992 = css.match(/@media \(max-width: 992px\) \{[\s\S]*?\n\}/);
  assert.ok(m992, 'بلاک ≤992 پیدا نشد');
  assert.ok(m992[0].includes('.cat-chips'), 'اسکرول چیپ‌ها در ≤992 نیست');
  assert.ok(m992[0].includes('overflow-x: auto'), 'overflow-x برای چیپ‌ها نیست');
  // گارد phone-wide: هر دو فایل
  const base = fs.readFileSync(path.join(root, 'css/base.css'), 'utf8');
  assert.ok(base.includes('html.phone-wide #sidebar'), 'گارد sidebar در base.css نیست');
  assert.ok(css.includes('html.phone-wide .pos-layout'), 'گارد pos-layout در components.css نیست');
  assert.ok(css.includes('html.phone-wide .food-grid'), 'گارد food-grid نیست');
});

await test('JS گارد موبایل فعال است و جست‌وجوی POS این‌لاین min-width ندارد', () => {
  const appSrc = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  assert.ok(appSrc.includes('function syncPhoneWide'), 'syncPhoneWide در app.js نیست');
  assert.ok(appSrc.includes('pointer: coarse'), 'تشخیص لمسی وجود ندارد');
  assert.ok(appSrc.includes("classList.toggle('phone-wide'"), 'toggle کلاس phone-wide نیست');
  const salesSrc = fs.readFileSync(path.join(root, 'js/pages/sales.js'), 'utf8');
  assert.ok(!salesSrc.includes('min-width:170px'), 'min-width:170px این‌لاین هنوز در POS هست');
  assert.ok(/flex:\s*1 1 150px/.test(salesSrc), 'search-box انعطاف‌پذیر نیست');
});

await test('ردیف‌های گرید POS در برابر min-content چیپ‌ها منفجر نمی‌شوند', () => {
  const css = fs.readFileSync(path.join(root, 'css/components.css'), 'utf8');
  const m = css.match(/\.pos-layout \{[\s\S]*?\}/);
  assert.ok(m, 'بلاک .pos-layout پیدا نشد');
  assert.ok(m[0].includes('minmax(0, 1fr)'), 'ستون اول pos-layout هنوز 1fr خام است');
  assert.ok(/\.pos-layout > \* \{\s*min-width: 0;\s*\}/.test(css), 'min-width:0 برای فرزندان pos-layout نیست');
  assert.ok(/\.pos-layout \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(css), 'ستون تک‌ستونه (≤1100) مین‌عرض ندارد');
  assert.ok(css.includes('html.phone-wide .pos-layout { grid-template-columns: minmax(0, 1fr);'), 'گارد phone-wide pos-layout مین‌عرض ندارد');
});

await test('چیپ‌های nowrap موبایل (≤992 و phone-wide) min-width:0 دارند', () => {
  const css = fs.readFileSync(path.join(root, 'css/components.css'), 'utf8');
  const m992 = css.match(/@media \(max-width: 992px\) \{[\s\S]*?\n\}/);
  assert.ok(m992, 'بلاک ≤992 پیدا نشد');
  const chips992 = m992[0].match(/\.cat-chips \{[\s\S]*?\}/);
  assert.ok(chips992 && chips992[0].includes('min-width: 0'), 'cat-chips در ≤992 min-width:0 ندارد');
  const pw = css.match(/html\.phone-wide \.cat-chips \{[\s\S]*?\}/);
  assert.ok(pw && pw[0].includes('min-width: 0'), 'cat-chips در phone-wide min-width:0 ندارد');
});

await test('grid-2 موبایل و جعبه نمودارها اورفلوی افقی نمی‌سازند', () => {
  const css = fs.readFileSync(path.join(root, 'css/components.css'), 'utf8');
  const blocks560 = [...css.matchAll(/@media \(max-width: 560px\) \{[\s\S]*?\n\}/g)];
  assert.ok(blocks560.length >= 1, 'بلاک ≤560 پیدا نشد');
  assert.ok(
    blocks560.some((b) => /\.grid-2 \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(b[0])),
    'grid-2 در ≤560 مین‌عرض ندارد',
  );
  assert.ok(css.includes('html.phone-wide .grid-2 { grid-template-columns: minmax(0, 1fr); }'), 'grid-2 در phone-wide مین‌عرض ندارد');
  assert.ok(/\.chart-box canvas \{ max-width: 100%; \}/.test(css), 'canvas نمودار به عرض جعبه محدود نیست');
});

await test('همه جدول‌های data در صفحات داخل table-wrap/tbl-scroll هستند', () => {
  const dir = path.join(root, 'js/pages');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 15, `تعداد فایل صفحات غیرمنتظره: ${files.length}`);
  let total = 0;
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    let idx = 0;
    while ((idx = src.indexOf('<table class="data"', idx)) !== -1) {
      total++;
      const before = src.slice(Math.max(0, idx - 160), idx);
      const line = src.slice(0, idx).split('\n').length;
      assert.ok(
        before.includes('table-wrap') || before.includes('tbl-scroll'),
        `${f}:${line} جدول data بدون table-wrap/tbl-scroll (اورفلوی افقی می‌سازد)`,
      );
      idx += 10;
    }
  }
  assert.ok(total >= 15, `تعداد جدول‌های data کمتر از انتظار: ${total}`);
});

section('مشتریان دستی و اشتراک');

const dbMod = await import('../js/core/db.js');
const custSvc = await import('../js/services/customerService.js');
const settingsMod = await import('../js/core/settings.js');

await test('پایگاه داده: استورهای پایه و نسخه ۶', () => {
  assert.equal(dbMod.DB_VERSION, 6, 'نسخه دیتابیس باید ۶ باشد');
  assert.ok(dbMod.STORE_NAMES.includes('distributions'), 'استور distributions در SCHEMA نیست');
  assert.ok(dbMod.STORE_NAMES.includes('customers'), 'استور customers در SCHEMA نیست');
  assert.ok(dbMod.STORE_NAMES.includes('partners'), 'استور partners در SCHEMA نیست');
  assert.ok(dbMod.STORE_NAMES.includes('partnerEntries'), 'استور partnerEntries در SCHEMA نیست');
  assert.ok(dbMod.STORE_NAMES.includes('proformas'), 'استور proformas در SCHEMA نیست');
});

await test('افزودن مشتری دستی + جلوگیری از تلفن تکراری', async () => {
  const rec = await custSvc.addCustomer({
    name: '  علی رضایی  ', phone: '0912-111 2233', address: 'اصفهان، خیابان چهارباغ', nationalId: '0012345678',
  });
  assert.equal(rec.name, 'علی رضایی', 'نام باید نرمال شود');
  assert.equal(custSvc.normalizePhone(rec.phone), '09121112233', 'تلفن باید نرمال شود');
  assert.equal(rec.sub, null, 'مشتری تازه اشتراک ندارد');
  const list = await custSvc.listRegistry();
  assert.equal(list.length, 1);
  await assert.rejects(() => custSvc.addCustomer({ name: '   ', phone: '09120001122' }), /نام مشتری الزامی/);
  await assert.rejects(
    () => custSvc.addCustomer({ name: 'دیگری', phone: '09121112233' }),
    /قبلاً ثبت شده/,
  );
});

await test('ثبت اشتراک و وضعیت‌ها (فعال/رو به انقضا/منقضی/لغو)', async () => {
  const [c] = await custSvc.listRegistry();
  assert.ok(c, 'مشتری قبلی یافت نشد');
  await assert.rejects(() => custSvc.setSubscription(c.id, { plan: '', start: '1405-01-01', end: '1405-02-01' }), /طرح/);
  await assert.rejects(
    () => custSvc.setSubscription(c.id, { plan: 'ماهانه', start: '1405-02-01', end: '1405-01-01' }),
    /پایان قبل از شروع/,
  );
  const saved = await custSvc.setSubscription(c.id, {
    plan: 'ماهانه ویژه', start: '1405-09-01', end: '1405-10-01', note: 'تست',
  });
  assert.equal(saved.sub.plan, 'ماهانه ویژه');
  assert.equal(custSvc.subStatus(saved.sub, '1405-09-15'), 'active');
  assert.equal(custSvc.subStatus(saved.sub, '1405-09-27'), 'soon', 'کمتر از ۷ روز = رو به انقضا');
  assert.equal(custSvc.subStatus(saved.sub, '1405-10-02'), 'expired');
  assert.equal(custSvc.subStatus(null), 'none');
  const cleared = await custSvc.clearSubscription(c.id);
  assert.equal(cleared.sub, null);
  assert.equal(custSvc.subStatus(cleared.sub), 'none');
});

await test('ادغام مشتریان فروش با ثبت دستی (لیست ادغام‌شده)', async () => {
  // فروش با هویت مشتری
  const { sale } = await sales.createSale({
    items: [{ custom: true, customName: 'قلم ادغام', qty: 1, unitPrice: 150000 }],
    payments: { cash: 150000 },
    customer: { name: 'مریم احمدی', phone: '09355556677' },
  });
  // ثبت دستی همان مشتری با آدرس (تطابق با تلفن)
  const reg = await custSvc.addCustomer({
    name: 'مریم احمدی', phone: '09355556677', address: 'تهران، ولیعصر', nationalId: '1234567890',
  });
  // مشتری دستی بدون هیچ فروش
  const solo = await custSvc.addCustomer({ name: 'مشتری بدون فروش', phone: '09900001111' });

  const merged = await custSvc.listMergedCustomers();
  const m = merged.find((x) => x.phone && custSvc.normalizePhone(x.phone) === '09355556677');
  assert.ok(m, 'مشتری فروش در لیست ادغام نیست');
  assert.ok(m.salesCount >= 1, 'آمار فروش باید حفظ شود');
  assert.equal(m.registryId, reg.id, 'تطابق با رجیستری برقرار نشد');
  assert.equal(m.address, 'تهران، ولیعصر', 'آدرس رجیستری به پروفایل فروش اضافه نشد');
  assert.equal(m.nationalId, '1234567890');

  const soloRow = merged.find((x) => x.registryId === solo.id);
  assert.ok(soloRow, 'مشتری دستی بدون فروش در لیست نیست');
  assert.equal(soloRow.salesCount, 0);
  assert.equal(soloRow.total, 0);
  assert.ok(sale.id);
});

await test('UI مشتریان: دکمه افزودن و مودال ثبت مشتری', async () => {
  await app.navigate('customers');
  const page = document.getElementById('page');
  const addBtn = page.querySelector('#add-customer');
  assert.ok(addBtn, 'دکمه افزودن مشتری نیست');
  addBtn.click();
  let modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال افزودن باز نشد');
  modal.querySelector('#nc-name').value = 'کاربر آزمایشی UI';
  modal.querySelector('#nc-phone').value = '09120009988';
  modal.querySelector('[data-save]').click();
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال پس از ثبت بسته نشد');
  const rows = document.querySelectorAll('#customers-body tbody tr');
  assert.ok([...rows].some((tr) => tr.textContent.includes('کاربر آزمایشی UI')), 'مشتری تازه در جدول نیست');
  // مودال اشتراک
  const subBtn = [...document.querySelectorAll('[data-sub]')].find((b) =>
    b.closest('tr').textContent.includes('کاربر آزمایشی UI'));
  assert.ok(subBtn, 'دکمه اشتراک برای مشتری تازه نیست');
  subBtn.click();
  modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال اشتراک باز نشد');
  modal.querySelector('#sub-plan').value = 'سالانه طلایی';
  modal.querySelector('#sub-start').value = '1405-09-01';
  modal.querySelector('#sub-end').value = '1406-09-01';
  modal.querySelector('[data-save]').click();
  await new Promise((r) => setTimeout(r, 200));
  const row = [...document.querySelectorAll('#customers-body tbody tr')]
    .find((tr) => tr.textContent.includes('کاربر آزمایشی UI'));
  assert.ok(row.textContent.includes('سالانه طلایی'), 'برچسب اشتراک در جدول نیست');
  assert.ok(row.textContent.includes('فعال'), 'وضعیت فعال نمایش داده نشد');
});

section('فاکتور فروش رسمی');

const oi = await import('../js/core/officialInvoice.js');

await test('تبدیل مبلغ به حروف فارسی', () => {
  assert.equal(oi.numberToPersianWords(0), 'صفر');
  assert.equal(oi.numberToPersianWords(5), 'پنج');
  assert.equal(oi.numberToPersianWords(19), 'نوزده');
  assert.equal(oi.numberToPersianWords(21), 'بیست و یک');
  assert.equal(oi.numberToPersianWords(100), 'یکصد');
  assert.equal(oi.numberToPersianWords(101), 'یکصد و یک');
  assert.equal(oi.numberToPersianWords(1000), 'یک هزار');
  assert.equal(oi.numberToPersianWords(1234), 'یک هزار و دویست و سی و چهار');
  assert.equal(oi.numberToPersianWords(5000000), 'پنج میلیون');
  assert.equal(
    oi.numberToPersianWords(123456789),
    'یکصد و بیست و سه میلیون و چهارصد و پنجاه و شش هزار و هفتصد و هشتاد و نه',
  );
  assert.equal(oi.numberToPersianWords(-42), 'چهل و دو', 'مقدار منفی مطلق می‌شود');
});

await test('تنظیمات فاکتور رسمی: کد اقتصادی، شناسه ملی، ارزش افزوده', () => {
  const s = settingsMod.DEFAULT_SETTINGS;
  assert.equal(s.economicCode, '');
  assert.equal(s.nationalId, '');
  assert.equal(s.vatRate, 9);
  assert.equal(s.nextOfficialNo, 1000);
});

await test('محاسبه ارزش افزوده: افزودن به مبلغ فاکتور (نه محتوی)', () => {
  const b = oi.vatBreakdown(1000000, 9);
  assert.equal(b.base, 1000000);
  assert.equal(b.vat, 90000, '۹٪ از ۱٬۰۰۰٬۰۰۰ باید ۹۰٬۰۰۰ باشد');
  assert.equal(b.payable, 1090000, 'قابل پرداخت = خالص + ارزش افزوده');
  const zero = oi.vatBreakdown(500000, 0);
  assert.equal(zero.vat, 0, 'نرخ صفر → بدون ارزش افزوده');
  assert.equal(zero.payable, 500000);
});

await test('ساخت المان فاکتور رسمی: سربرگ، جدول، ارزش افزوده و به حروف', async () => {
  const settingsMod2 = await import('../js/core/settings.js');
  settingsMod2.saveSettings({ economicCode: '4110000000000', nationalId: '1000000000' });
  const { sale } = await sales.createSale({
    items: [{ custom: true, customName: 'پیتزا ویژه', qty: 2, unitPrice: 500000 }],
    payments: { cash: 1000000 },
    customer: { name: 'مشتری رسمی', phone: '09123334455' },
  });
  assert.equal(sale.total, 1000000);
  const el = await oi.buildOfficialInvoice(sale, { officialNo: 1000 });
  const text = el.textContent;
  assert.equal(el.getAttribute('data-official-invoice'), sale.id);
  assert.ok(text.includes('فاکتور فروش رسمی'), 'عنوان فاکتور رسمی نیست');
  assert.ok(text.includes('صبحانه‌سرای آفتاب'), 'نام مجموعه نیست');
  assert.ok(text.includes('4110000000000') || text.includes('۴۱۱۰۰۰۰۰۰۰۰۰۰'), 'کد اقتصادی نیست');
  assert.ok(text.includes('پیتزا ویژه'), 'قلم فروش در جدول نیست');
  assert.ok(text.includes('مبلغ قابل پرداخت به حروف'), 'سطر به حروف نیست');
  // ارزش افزوده «افزوده» می‌شود: ۱٬۰۰۰٬۰۰۰ + ۹٪ = ۱٬۰۹۰٬۰۰۰
  assert.ok(text.includes('۹۰٬۰۰۰'), 'ارزش افزوده ۹٪ از ۱٬۰۰۰٬۰۰۰ باید ۹۰٬۰۰۰ باشد');
  assert.ok(text.includes('۱٬۰۹۰٬۰۰۰'), 'مبلغ قابل پرداخت باید خالص + ارزش افزوده باشد');
  assert.ok(text.includes('یک میلیون و نود هزار'), 'حروف مبلغ باید «یک میلیون و نود هزار» باشد');
  assert.ok(text.includes('مبلغ خالص'), 'سطر مبلغ خالص نیست');
  assert.ok(text.includes('مبلغ قابل پرداخت'), 'جمع قابل پرداخت نیست');
  assert.ok(text.includes('امضا و مهر فروشنده'), 'بلوک امضا نیست');
  assert.ok(text.includes('شماره:'), 'شماره فاکتور نیست');
  // هدر جدول استاندارد
  const ths = [...el.querySelectorAll('thead th')].map((t) => t.textContent.trim());
  assert.deepEqual(ths, ['ردیف', 'شرح کالا / خدمت', 'تعداد', 'واحد', 'قیمت واحد (تومان)', 'مبلغ کل (تومان)']);
});

await test('شماره‌گذاری رسمی: ثبت یک‌باره و پیوسته', async () => {
  const s0 = settingsMod.getSettings().nextOfficialNo || 1000;
  const { sale: sa } = await sales.createSale({
    items: [{ custom: true, customName: 'قلم شماره الف', qty: 1, unitPrice: 100000 }],
    payments: { cash: 100000 },
  });
  const no1 = await oi.ensureOfficialNo(sa);
  assert.equal(no1, s0, 'اولین شماره باید از nextOfficialNo خوانده شود');
  assert.equal(await oi.ensureOfficialNo(sa), no1, 'شماره باید ثابت بماند');
  assert.equal(settingsMod.getSettings().nextOfficialNo, s0 + 1, 'شمارنده یکی نشد');
  const persisted = (await dbMod.getAll('sales')).find((x) => x.id === sa.id);
  assert.equal(persisted.officialNo, no1, 'شماره رسمی در سند فروش ذخیره نشد');

  const { sale: sb } = await sales.createSale({
    items: [{ custom: true, customName: 'قلم شماره ب', qty: 1, unitPrice: 100000 }],
    payments: { cash: 100000 },
  });
  const no2 = await oi.ensureOfficialNo(sb);
  assert.equal(no2, no1 + 1, 'شماره فاکتور بعدی باید یکی بیشتر باشد');
});

await test('UI فاکتورها: دکمه رسمی و پیش‌نمایش فاکتور رسمی', async () => {
  await app.navigate('invoices');
  await new Promise((r) => setTimeout(r, 250));
  const page = document.getElementById('page');
  const btn = page.querySelector('[data-official]');
  assert.ok(btn, 'دکمه فاکتور رسمی در جدول نیست');
  btn.click();
  await new Promise((r) => setTimeout(r, 350));
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'پیش‌نمایش فاکتور رسمی باز نشد');
  const sheet = modal.querySelector('.oi-sheet');
  assert.ok(sheet, 'المان فاکتور رسمی در مودال نیست');
  assert.ok(sheet.textContent.includes('فاکتور فروش رسمی'), 'متن فاکتور رسمی نیست');
  assert.ok(modal.querySelector('[data-print-official]'), 'دکمه چاپ نیست');
  assert.ok(modal.querySelector('[data-pdf-official]'), 'دکمه PDF نیست');
  assert.ok(modal.querySelector('h3').textContent.includes('شماره'), 'شماره رسمی در عنوان مودال نیست');
  modal.querySelector('[data-cancel]').click();
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال بسته نشد');
});

section('صندوق: هر فروش وارد، هر هزینه خارج');

await test('فروش نقدی و کارت‌خوان بلافاصله وارد صندوق می‌شوند، نسیه نه', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const settingsMod3 = await import('../js/core/settings.js');
  settingsMod3.saveSettings({ initialCash: 0 });

  const bal0 = await cashMod.cashBalance();
  await sales.createSale({
    items: [{ custom: true, customName: 'قلم نقدی صندوق', qty: 1, unitPrice: 110000 }],
    payments: { cash: 110000 },
  });
  const bal1 = await cashMod.cashBalance();
  assert.equal(bal1 - bal0, 110000, 'فروش نقدی باید وارد صندوق شود');

  await sales.createSale({
    items: [{ custom: true, customName: 'قلم کارتی صندوق', qty: 1, unitPrice: 220000 }],
    payments: { card: 220000 },
    cardTerminal: { id: 't-cash-1', name: 'کارتخوان تست' },
  });
  const bal2 = await cashMod.cashBalance();
  assert.equal(bal2 - bal1, 220000, 'فروش کارت‌خوان باید وارد صندوق شود');

  await sales.createSale({
    items: [{ custom: true, customName: 'قلم نسیه صندوق', qty: 1, unitPrice: 330000 }],
    payments: { credit: 330000 },
    customer: { name: 'مشتری نسیه صندوق', phone: '09125550000' },
  });
  const bal3 = await cashMod.cashBalance();
  assert.equal(bal3, bal2, 'فروش نسیه تا دریافت طلب نباید وارد صندوق شود');

  // گردش صندوق: ردیف نقدی و کارت‌خوان دیده می‌شود، نسیه نه
  const rows = await cashMod.listCashEntries({});
  assert.ok(rows.some((e) => e.category === 'فروش نقدی'), 'فروش نقدی در گردش صندوق نیست');
  assert.ok(rows.some((e) => e.category === 'فروش کارت‌خوان'), 'فروش کارت‌خوان در گردش صندوق نیست');
  assert.ok(!rows.some((e) => e.excludeFromCashbox), 'ردیف خارج از صندوق در گردش صندوق مانده');
  assert.ok(!rows.some((e) => e.category === 'فروش نسیه'), 'ردیف فروش نسیه در گردش صندوق مانده');
});

await test('هر هزینه — حتی با منبع بانکی — از صندوق کسر می‌شود', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const expMod = await import('../js/services/expenseService.js');
  const bal0 = await cashMod.cashBalance();
  const e = await expMod.addExpense({ category: 'تعمیرات صندوق', amount: 180000, description: 'تعمیر بانکی', source: 'card' });
  const bal1 = await cashMod.cashBalance();
  assert.equal(bal0 - bal1, 180000, 'هزینه بانکی هم باید از صندوق کسر شود');
  await expMod.updateExpense(e.id, { amount: 250000 });
  const bal2 = await cashMod.cashBalance();
  assert.equal(bal0 - bal2, 250000, 'ویرایش هزینه، سند صندوق را هم‌گام نکرد');
  await expMod.deleteExpense(e.id);
  assert.equal(await cashMod.cashBalance(), bal0, 'حذف هزینه باید مبلغ را به صندوق برگرداند');
});

await test('اصلاح منبع پرداخت هزینه (صندوق ↔ بانک) — اثر دخل ثابت می‌ماند', async () => {
  const cashMod2 = await import('../js/services/cashService.js');
  const expMod2 = await import('../js/services/expenseService.js');
  const bal0 = await cashMod2.cashBalance();
  const e = await expMod2.addExpense({ category: 'تعمیرات اصلاح منبع', amount: 120000, description: 'تعمیر یخچال', source: 'cash' });
  const bal1 = await cashMod2.cashBalance();
  assert.equal(bal0 - bal1, 120000, 'هزینه از صندوق کسر نشد');

  const toCard = await expMod2.updateExpense(e.id, { source: 'card' });
  assert.equal(toCard.source, 'card');
  assert.equal(await cashMod2.cashBalance(), bal1, 'تغییر منبع نباید دخل را تغییر دهد');
  const linked = (await db.getAll('cashEntries')).find((c) => c.refType === 'expense' && c.refId === e.id);
  assert.ok(linked, 'سند صندوق مرتبط یافت نشد');
  assert.equal(linked.amount, 120000, 'مبلغ سند صندوق باید هم‌گام بماند');

  const toCash = await expMod2.updateExpense(e.id, { source: 'cash' });
  assert.equal(toCash.source, 'cash');
  assert.equal(await cashMod2.cashBalance(), bal1, 'بازگردانی منبع هم نباید دخل را تغییر دهد');

  await expMod2.deleteExpense(e.id);
  assert.equal(await cashMod2.cashBalance(), bal0, 'حذف هزینه باید مبلغ را به صندوق برگرداند');
});

await test('دریافت طلب نسیه تنها راه ورود نسیه به صندوق است', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const { sale } = await sales.createSale({
    items: [{ custom: true, customName: 'قلم دریافت طلب', qty: 1, unitPrice: 90000 }],
    payments: { credit: 90000 },
    customer: { name: 'مشتری دریافت طلب', phone: '09125551111' },
  });
  const bal0 = await cashMod.cashBalance();
  await sales.receiveCredit({ saleId: sale.id, amount: 40000 });
  const bal1 = await cashMod.cashBalance();
  assert.equal(bal1 - bal0, 40000, 'دریافت طلب باید وارد صندوق شود');
  const rows = await cashMod.listCashEntries({});
  assert.ok(rows.some((e) => e.category === 'دریافت نسیه'), 'ردیف دریافت نسیه ثبت نشد');
});

await test('KPI کارت‌خوان: مجموع فروش کارت‌خوان جدا از صندوق', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const today = U.todayJalali();
  const before = await cashMod.cardSalesFlow(today, today);
  await sales.createSale({
    items: [{ custom: true, customName: 'قلم KPI کارت', qty: 1, unitPrice: 150000 }],
    payments: { card: 150000 },
    cardTerminal: { id: 't-cash-2', name: 'کارتخوان KPI' },
  });
  const after = await cashMod.cardSalesFlow(today, today);
  assert.equal(after - before, 150000, 'کارت‌خوان باید در KPI کارت‌خوان شمرده شود');
  const bal0 = await cashMod.cashBalance();
  await sales.createSale({
    items: [{ custom: true, customName: 'قلم KPI نقد', qty: 1, unitPrice: 60000 }],
    payments: { cash: 60000 },
  });
  assert.equal((await cashMod.cashBalance()) - bal0, 60000, 'فروش نقدی باید وارد صندوق شود');
  assert.ok((await cashMod.listCashEntries({})).some((e) => e.category === 'فروش کارت‌خوان'), 'کارت‌خوان باید در صندوق باشد');
});

await test('UI دخل و صندوق: فروش نقدی و کارت‌خوان در جدول، هیچ ردیف نسیه‌ای', async () => {
  await app.navigate('cashbox');
  await new Promise((r) => setTimeout(r, 250));
  const page = document.getElementById('page');
  assert.equal(document.getElementById('page-title').textContent, 'دخل و صندوق');
  const kpis = [...page.querySelectorAll('.kpi-label')].map((x) => x.textContent.trim());
  assert.ok(kpis.some((k) => k.includes('حساب بانکی')), 'KPI مانده حساب بانکی نیست');
  assert.ok(kpis.some((k) => k.includes('نقدی دخل')), 'KPI موجودی نقدی دخل نیست');
  assert.ok(kpis.some((k) => k.includes('جمع کل دخل')), 'KPI جمع کل دخل نیست');
  const bodyText = page.querySelector('#list').textContent;
  assert.ok(bodyText.includes('فروش کارت‌خوان'), 'ردیف فروش کارت‌خوان در گردش صندوق نیست');
  assert.ok(bodyText.includes('فروش نقدی') || bodyText.includes('دریافت نسیه'), 'حرکات نقدی در جدول نیست');
});

section('مشتری روی فاکتور فروش (POS)');

await test('آمار اقلام خریداری‌شده هر مشتری (چه غذایی، چند عدد)', async () => {
  const { sale } = await sales.createSale({
    items: [
      { custom: true, customName: 'کباب کوبیده', qty: 2, unitPrice: 300000 },
      { custom: true, customName: 'دوغ', qty: 3, unitPrice: 20000 },
    ],
    payments: { cash: 660000 },
    customer: { name: 'سارا آماری', phone: '09120001234' },
  });
  assert.equal(sale.customer.name, 'سارا آماری');
  await sales.createSale({
    items: [{ custom: true, customName: 'کباب کوبیده', qty: 1, unitPrice: 300000 }],
    payments: { cash: 300000 },
    customer: { name: 'سارا آماری', phone: '09120001234' },
  });

  const list = await sales.listCustomers();
  const c = list.find((x) => x.phone === '09120001234');
  assert.ok(c, 'مشتری در فهرست نیست');
  assert.equal(c.salesCount, 2, 'تعداد سند خرید');
  assert.equal(c.itemCount, 6, 'تعداد کل اقلام = ۲+۳+۱');
  const kabab = c.items.find((i) => i.name === 'کباب کوبیده');
  assert.ok(kabab, 'قلم کباب در آمار نیست');
  assert.equal(kabab.qty, 3, 'کباب: ۲+۱ عدد');
  assert.equal(kabab.total, 900000, 'مبلغ کباب');
  assert.equal(kabab.orders, 2, 'در دو سفارش');
  assert.equal(c.items[0].name, 'کباب کوبیده', 'مرتب‌سازی بر اساس تعداد');
});

await test('ثبت فروش با مشتری انتخاب‌شده → شناسه مشتری ذخیره می‌شود', async () => {
  const { addCustomer } = await import('../js/services/customerService.js');
  const rec = await addCustomer({ name: 'مشتری انتخابی', phone: '09129998877' });
  const { sale } = await sales.createSale({
    items: [{ custom: true, customName: 'املت انتخابی', qty: 1, unitPrice: 120000 }],
    payments: { cash: 120000 },
    customer: { id: rec.id, name: rec.name, phone: rec.phone },
  });
  const persisted = (await dbMod.getAll('sales')).find((x) => x.id === sale.id);
  assert.equal(persisted.customer.id, rec.id, 'شناسه مشتری در سند فروش ذخیره نشد');
  const list = await sales.listCustomers();
  const c = list.find((x) => x.phone === '09129998877');
  assert.equal(c.customerId, rec.id, 'شناسه مشتری در فهرست مشتریان نیست');
});

await test('UI ثبت فروش: انتخاب مشتری از فهرست و ثبت سریع مشتری جدید', async () => {
  localStorage.setItem('aftab.cart.draft', JSON.stringify({
    items: [{ custom: true, foodId: null, name: 'قلم تست مشتری', price: 50000, qty: 1 }],
    discount: 0,
    payments: { cash: 50000, card: 0, credit: 0 },
    customer: { name: '', phone: '' },
    savedAt: Date.now(),
  }));
  await app.navigate('sales');
  const page = document.getElementById('page');
  assert.ok(page.querySelector('#pick-customer'), 'دکمه انتخاب مشتری در سبد نیست');
  assert.ok(page.querySelector('#new-customer'), 'دکمه مشتری جدید در سبد نیست');
  assert.ok(page.querySelector('#cust-name'), 'فیلد نام مشتری نیست');

  // انتخاب از فهرست
  page.querySelector('#pick-customer').click();
  await new Promise((r) => setTimeout(r, 250));
  let modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال انتخاب مشتری باز نشد');
  const rows = modal.querySelectorAll('.cust-row');
  assert.ok(rows.length, 'فهرست مشتریان خالی است');
  assert.ok(modal.querySelector('.cust-list').textContent.includes('خرید'), 'آمار خرید در فهرست نیست');
  rows[0].click();
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال بسته نشد');
  const chip = document.querySelector('[data-customer-chip]');
  assert.ok(chip, 'چیپ مشتری انتخاب‌شده نمایش داده نشد');
  const pickedName = document.querySelector('#cust-name').value;
  assert.ok(pickedName, 'نام مشتری در فیلد قرار نگرفت');

  // ثبت سریع مشتری جدید
  document.querySelector('#new-customer').click();
  await new Promise((r) => setTimeout(r, 200));
  modal = document.querySelector('.modal-backdrop');
  assert.ok(modal.querySelector('#qc-name'), 'مودال مشتری جدید باز نشد');
  modal.querySelector('#qc-name').value = 'مشتری تازه POS';
  modal.querySelector('#qc-phone').value = '09121234567';
  modal.querySelector('[data-save]').click();
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(document.querySelector('#cust-name').value, 'مشتری تازه POS', 'مشتری جدید انتخاب نشد');

  // حذف مشتری از فاکتور
  document.querySelector('#cust-clear').click();
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(document.querySelector('#cust-name').value, '', 'مشتری حذف نشد');
  page.querySelector('#btn-clear-cart').click();
});

await test('صفحه مشتریان: جدول اقلام در سوابق مشتری', async () => {
  await app.navigate('customers');
  const page = document.getElementById('page');
  const viewBtn = [...page.querySelectorAll('[data-view]')].find((b) => {
    const row = b.closest('tr');
    return row && row.textContent.includes('سارا آماری');
  });
  assert.ok(viewBtn, 'دکمه سوابق مشتری آماری نیست');
  viewBtn.click();
  await new Promise((r) => setTimeout(r, 250));
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال سوابق باز نشد');
  assert.ok(modal.textContent.includes('غذاهای خریداری‌شده'), 'بخش غذاهای خریداری‌شده نیست');
  assert.ok(modal.textContent.includes('کباب کوبیده'), 'قلم خریداری‌شده در جدول نیست');
  assert.ok(modal.textContent.includes('تعداد اقلام خریداری‌شده'), 'خلاصه تعداد اقلام نیست');
  modal.querySelector('[data-close]').click();
});

/* ============================================================ */
section('دریافت نسیه: روش دریافت پول (نقدی / کارتخوان / انتقال به حساب)');

await test('receiveCredit: روش دریافت روی سند صندوق، فروش و گزارش روزانه ثبت می‌شود', async () => {
  const cash = await import('../js/services/cashService.js');
  const { sale } = await sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    payments: { credit: 120000 },
    customer: { name: 'مشتری روش دریافت', phone: '09121112233' },
  });
  const bal0 = await cash.cashBalance();

  // کارتخوان
  const r1 = await sales.receiveCredit({ saleId: sale.id, amount: 40000, method: 'card', note: 'کارت کشیده شد' });
  assert.equal(r1.entry.method, 'card');
  assert.equal(r1.entry.methodLabel, 'کارتخوان');
  assert.equal(r1.receipt.method, 'card');
  assert.equal(r1.sale.creditReceipts.length, 1);
  assert.equal(r1.sale.creditReceipts[0].amount, 40000);
  assert.equal(await cash.cashBalance(), bal0 + 40000, 'کارتخوان باید وارد صندوق شود');

  // بدون روش (سازگاری با اسناد قدیمی) → نقدی
  const r2 = await sales.receiveCredit({ saleId: sale.id, amount: 50000 });
  assert.equal(r2.entry.method, 'cash');
  assert.equal(r2.entry.methodLabel, 'نقدی');
  assert.equal(r2.sale.creditReceipts.length, 2);

  // روش نامعتبر → نقدی (بدون خطا)
  const r3 = await sales.receiveCredit({ saleId: sale.id, amount: 1, method: 'bitcoin' });
  assert.equal(r3.entry.method, 'cash');

  const b = await sales.creditReceiptsBreakdown(U.todayJalali(), U.todayJalali());
  assert.ok(b.card >= 40000, `card=${b.card}`);
  assert.ok(b.cash >= 50001, `cash=${b.cash}`);
  assert.equal(b.total, b.cash + b.card + b.transfer);

  const daily = await rep.dailyReport(U.todayJalali());
  assert.ok(daily.creditReceived.card >= 40000, `daily.card=${daily.creditReceived.card}`);
  assert.equal(daily.creditReceived.total, daily.creditReceived.cash + daily.creditReceived.card + daily.creditReceived.transfer);
});

await test('settleCustomer: روش «انتقال به حساب» برای همه اسناد تسویه ثبت می‌شود', async () => {
  const cash = await import('../js/services/cashService.js');
  await sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    payments: { credit: 120000 },
    customer: { name: 'مشتری روش دریافت', phone: '09121112233' },
  });
  const c = (await sales.listCustomers()).find((x) => x.phone === '09121112233');
  assert.ok(c && c.credit > 0, 'مشتری بدهکار یافت نشد');
  const bal0 = await cash.cashBalance();

  const r = await sales.settleCustomer({
    key: c.key, amount: c.credit, method: 'transfer', note: 'واریز به حساب فروشگاه',
  });
  assert.equal(r.cleared, true);
  assert.equal(r.methodLabel, 'انتقال به حساب');
  assert.ok(r.receipts.length >= 1, 'رسید تسویه ساخته نشد');
  assert.ok(r.receipts.every((x) => x.method === 'transfer'), 'روش همه رسیدها باید انتقال باشد');
  assert.equal(await cash.cashBalance(), bal0 + r.paid, 'انتقال هم باید وارد صندوق شود');

  const entries = (await db.getAll('cashEntries')).filter((e) => e.refType === 'creditPayment' && r.receipts.some((x) => x.cashEntryId === e.id));
  assert.equal(entries.length, r.receipts.length, 'سند صندوق هر دریافت ثبت نشد');
  assert.ok(entries.every((e) => e.methodLabel === 'انتقال به حساب'));

  const after = (await sales.listCustomers()).find((x) => x.key === c.key);
  assert.equal(after.credit, 0, 'حساب صفر نشد');
});

await test('UI: انتخاب روش دریافت در تسویه مشتری، دریافت طلب فروش و صندوق', async () => {
  // مودال تسویه (صفحه مشتریان)
  await app.navigate('customers');
  await new Promise((r) => setTimeout(r, 250));
  let page = document.getElementById('page');
  const settleBtn = page.querySelector('[data-settle]');
  assert.ok(settleBtn, 'مشتری بدهکار برای مودال تسویه نیست');
  settleBtn.click();
  await new Promise((r) => setTimeout(r, 150));
  const sel = document.querySelector('#settle-method');
  assert.ok(sel, 'انتخاب روش دریافت در مودال تسویه نیست');
  const opts = [...sel.options].map((o) => o.textContent.trim());
  assert.deepEqual(opts, ['نقدی', 'کارتخوان', 'انتقال به حساب'], `options=${opts.join('|')}`);
  document.querySelector('.modal [data-cancel]').click();

  // مودال دریافت طلب (صفحه ثبت فروش) — از طریق نوار طلبات
  await sales.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    payments: { credit: 120000 },
    customer: { name: 'مشتری روش دریافت UI', phone: '09121112244' },
  });
  await app.navigate('sales');
  await new Promise((r) => setTimeout(r, 350));
  page = document.getElementById('page');
  page.querySelector('#btn-show-credit')?.click();
  await new Promise((r) => setTimeout(r, 300));
  const recv = document.querySelector('[data-receive]');
  assert.ok(recv, 'دکمه دریافت طلب در طلبات نسیه نیست');
  recv.click();
  await new Promise((r) => setTimeout(r, 250));
  const rcSel = document.querySelector('#rc-method');
  assert.ok(rcSel, 'انتخاب روش دریافت در مودال دریافت طلب نیست');
  assert.deepEqual([...rcSel.options].map((o) => o.textContent.trim()), ['نقدی', 'کارتخوان', 'انتقال به حساب']);
  // بستن همه مودال‌های باز (فهرست طلبات + دریافت طلب)
  for (const bd of [...document.querySelectorAll('.modal-backdrop')]) {
    (bd.querySelector('[data-cancel]') || bd.querySelector('[data-close]'))?.click();
    await new Promise((r) => setTimeout(r, 120));
  }
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال‌های صفحه فروش بسته نشدند');

  // صندوق: ستون روش دریافت + کارت تفکیک
  await app.navigate('cashbox');
  await new Promise((r) => setTimeout(r, 350));
  page = document.getElementById('page');
  assert.ok(page.querySelector('#credit-in-card'), 'کارت تفکیک دریافت نسیه در صندوق نیست');
  assert.ok(page.textContent.includes('انتقال به حساب'), 'روش انتقال در صندوق دیده نمی‌شود');
  assert.ok(page.textContent.includes('روش دریافت'), 'ستون روش دریافت در جدول صندوق نیست');
  assert.ok(page.querySelector('#list table').textContent.includes('کارتخوان'), 'برچسب روش در جدول صندوق نیست');
});

/* ============================================================ */
section('فیش حقوق پرسنل: پاداش، کارانه، عیدی و کسورات');

await test('computeSalary: مبلغ نهایی = حقوق + مزایا − کسورات', async () => {
  const stf = await import('../js/services/personnelService.js');
  const p = stf.computeSalary({
    base: 10000000, bonus: 500000, commission: 200000, eidi: 1000000,
    insurance: 700000, advance: 300000,
  });
  assert.equal(p.gross, 11700000, `gross=${p.gross}`);
  assert.equal(p.deductions, 1000000, `deductions=${p.deductions}`);
  assert.equal(p.net, 10700000, `net=${p.net}`);
  assert.equal(stf.computeSalary({ base: 5000000 }).net, 5000000);
  assert.throws(() => stf.computeSalary({ base: -1 }), /منفی/);
  assert.throws(() => stf.computeSalary({ base: 1000000, insurance: -5 }), /منفی/);
});

await test('paySalary: مبلغ خالص محاسبه و از صندوق کسر می‌شود', async () => {
  const stf = await import('../js/services/personnelService.js');
  const { cashBalance } = await import('../js/services/cashService.js');
  const worker = await stf.addStaff({ name: 'حسن فیش‌بررسی', role: 'آشپز', salary: 12000000 });
  const bal0 = await cashBalance();

  const rec = await stf.paySalary({
    staffId: worker.id, month: '1405-07', date: '1405-07-05',
    base: 12000000, bonus: 800000, commission: 300000, eidi: 1500000,
    insurance: 900000, advance: 400000, note: 'فیش مهر',
  });
  assert.equal(rec.gross, 14600000, `gross=${rec.gross}`);
  assert.equal(rec.deductions, 1300000, `deductions=${rec.deductions}`);
  assert.equal(rec.amount, 13300000, `net=${rec.amount}`);
  assert.equal(rec.month, '1405-07');
  assert.equal(rec.salaryParts.bonus, 800000);
  assert.equal(rec.salaryParts.insurance, 900000);
  assert.ok(rec.description.includes('پاداش'), rec.description);
  assert.ok(rec.description.includes('بیمه'), rec.description);
  assert.equal(await cashBalance(), bal0 - 13300000, 'مبلغ خالص از صندوق کسر نشد');

  const entries = (await db.getAll('cashEntries')).filter((c) => c.expenseId === rec.id);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].amount, 13300000);

  // همان ماه دوباره پرداخت نمی‌شود، ماه دیگر مجاز است
  await assert.rejects(() => stf.paySalary({ staffId: worker.id, month: '1405-07', date: '1405-07-20' }), /قبلاً پرداخت/);
  await stf.paySalary({ staffId: worker.id, month: '1405-06', date: '1405-06-10', amount: 5000000 });
});

await test('سند حقوق از صفحه هزینه‌ها ویرایش نمی‌شود (نگه‌داشتن ماه یکتا و اجزای فیش)', async () => {
  const expMod = await import('../js/services/expenseService.js');
  const stf = await import('../js/services/personnelService.js');
  const staff = await stf.listStaff();
  const worker = staff.find((x) => x.name === 'حسن فیش‌بررسی');
  const pay = (await stf.staffPayments(worker.id))[0];
  const all = await expMod.listExpenses({});
  assert.ok(all.some((x) => x.id === pay.id), 'سند حقوق در هزینه‌ها نیست');
  await assert.rejects(() => expMod.updateExpense(pay.id, { amount: 1 }), /صفحه «پرسنل»/);
  const again = (await expMod.listExpenses({})).find((x) => x.id === pay.id);
  assert.equal(again.amount, pay.amount, 'مبلغ سند حقوق تغییر کرد');
  assert.equal(again.uniqueKey, pay.uniqueKey, 'کلید یکتای ماه حقوق از بین رفت');
});

await test('paySalary: کسورات بیشتر از جمع حقوق رد می‌شود', async () => {
  const stf = await import('../js/services/personnelService.js');
  const worker = await stf.addStaff({ name: 'کارمند کسورات زیاد', salary: 3000000 });
  await assert.rejects(() => stf.paySalary({
    staffId: worker.id, month: '1405-05', base: 3000000, insurance: 2500000, advance: 1000000,
  }), /بزرگ‌تر از صفر/);
});

await test('UI: مودال پرداخت حقوق فیلدهای مزایا/کسورات و محاسبه زنده دارد', async () => {
  const stf = await import('../js/services/personnelService.js');
  const { cashBalance } = await import('../js/services/cashService.js');
  const worker = await stf.addStaff({ name: 'کارمند مودال حقوق تست', role: 'صندوق‌دار', salary: 10000000 });

  await app.navigate('personnel');
  await new Promise((r) => setTimeout(r, 300));
  const page = document.getElementById('page');
  const row = [...page.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('کارمند مودال حقوق تست'));
  assert.ok(row, 'ردیف پرسنل در جدول نیست');
  row.querySelector('[data-pay]').click();
  await new Promise((r) => setTimeout(r, 200));

  for (const id of ['sp-base', 'sp-bonus', 'sp-commission', 'sp-eidi', 'sp-insurance', 'sp-advance', 'sp-other', 'sp-month', 'sp-date']) {
    assert.ok(document.querySelector(`#${id}`), `فیلد ${id} در مودال نیست`);
  }
  assert.ok(document.querySelector('#sp-net'), 'خلاصه مبلغ نهایی نمایش داده نشد');
  const monthOpts = [...document.querySelector('#sp-month').options].map((o) => o.value);
  assert.ok(monthOpts.includes(U.monthKey(U.todayJalali())), `گزینه ماه جاری نیست: ${monthOpts.join(',')}`);

  const setVal = (id, v) => {
    const el = document.querySelector(`#${id}`);
    el.value = v;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  setVal('sp-bonus', '500000');
  setVal('sp-commission', '250000');
  setVal('sp-eidi', '1000000');
  setVal('sp-insurance', '750000');
  setVal('sp-advance', '500000');
  await new Promise((r) => setTimeout(r, 60));

  const netText = document.querySelector('#sp-net').textContent.replace(/\s+/g, ' ').trim();
  assert.ok(netText.includes(U.fmtMoney(10500000)), `مبلغ نهایی زنده اشتباه است: ${netText}`);
  assert.ok(document.querySelector('#sp-gross').textContent.includes(U.fmtMoney(11750000)), 'جمع مزایا اشتباه است');
  assert.ok(document.querySelector('#sp-ded').textContent.includes(U.fmtMoney(1250000)), 'جمع کسورات اشتباه است');

  const bal0 = await cashBalance();
  document.querySelector('.modal [data-save]').click();
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال پس از ثبت بسته نشد');
  assert.equal(await cashBalance(), bal0 - 10500000, 'خالص از صندوق کسر نشد');

  const pays = await stf.staffPayments(worker.id);
  assert.equal(pays.length, 1);
  assert.equal(pays[0].amount, 10500000);
  assert.equal(pays[0].salaryParts.eidi, 1000000);
  assert.equal(pays[0].month, U.monthKey(U.todayJalali()));

  // تاریخچه پرداخت‌ها: ستون‌های تفکیکی
  row.querySelector('[data-hist]')?.click();
  await new Promise((r) => setTimeout(r, 250));
  const hist = document.querySelector('.modal');
  if (hist) {
    for (const label of ['پاداش', 'کارانه', 'عیدی', 'کسورات', 'خالص پرداختی']) {
      assert.ok(hist.textContent.includes(label), `ستون «${label}» در تاریخچه نیست`);
    }
    hist.querySelector('[data-close]')?.click();
    await new Promise((r) => setTimeout(r, 120));
  }
});

/* ============================================================ */
section('انبار: موجودی هرگز منفی نمی‌شود (روی صفر می‌ماند)');

const moneyMod = await import('../js/core/money.js');
const integMod = await import('../js/services/integrityService.js');

await test('money: خروج بیش از موجودی میانگین را تغییر نمی‌دهد و ورود کامل اضافه می‌شود', () => {
  const o = moneyMod.wacOut({ stock: 2, wac: 1000 }, 5);
  assert.equal(o.stock, -3, 'خروج خام منفی است و لایه سرویس آن را صفر می‌کند');
  assert.equal(o.wac, 1000, 'میانگین نباید تغییر کند');
  assert.equal(o.value, 5000, 'ارزش مصرف بر مبنای مقدار درخواستی محاسبه می‌شود');

  const i1 = moneyMod.wacIn({ stock: 0, wac: 1000 }, 8, 8000);
  assert.equal(i1.stock, 8, 'ورود پس از صفر شدن کامل اضافه می‌شود');
  assert.equal(i1.wac, 1000, `wac=${i1.wac}`);
});

await test('فروش بیشتر از موجودی: موجودی صفر می‌ماند و هیچ کسری ثبت نمی‌شود', async () => {
  const ing = await inv.addIngredient({ name: 'کره تست صفر', baseUnit: 'عدد', minStock: 0 });
  await inv.manualIn({ ingredientId: ing.id, qty: 2, unit: 'عدد', unitCost: 20000 });
  const cats = await menu.listCategories();
  const food = await menu.addFood({ categoryId: cats[0].id, name: 'غذای تست صفر', price: 100000 });
  await rec.saveRecipe(food.id, [{ ingredientId: ing.id, qty: 5, unit: 'عدد' }]);

  const { warnings } = await sales.createSale({ items: [{ foodId: food.id, qty: 1 }], payments: { cash: 100000 } });
  const stored = await db.get('ingredients', ing.id);
  assert.equal(stored.stock, 0, `stock=${stored.stock}`);
  assert.ok(!('deficit' in stored), 'فیلد کسری انبار نباید ساخته شود');
  assert.ok(warnings.some((w) => w.includes('صفر')), `warnings=${warnings.join(' | ')}`);

  const mv = (await inv.listMovements({ ingredientId: ing.id })).find((m) => m.refType === 'sale');
  assert.equal(mv.stockAfter, 0);
  assert.equal(mv.clampedQty, 3, `clampedQty=${mv.clampedQty}`);
  assert.ok(!('deficitAfter' in mv) && !('deficitAdded' in mv), 'حرکت انبار نباید فیلد کسری داشته باشد');
});

await test('خرید بعدی: کل مقدار وارد انبار می‌شود (بدون کسر قبلی)', async () => {
  const { cashBalance } = await import('../js/services/cashService.js');
  const ing = (await inv.listIngredients()).find((i) => i.name === 'کره تست صفر');
  const bal0 = await cashBalance();

  const purchase = await pur.createPurchase({
    items: [{ ingredientId: ing.id, qty: 10, unit: 'عدد', unitPrice: 12000 }],
    paid: 120000,
  });
  const after = (await inv.listIngredients()).find((i) => i.id === ing.id);
  assert.equal(after.stock, 10, `stock=${after.stock}`);
  assert.equal(after.wac, 12000, `wac=${after.wac}`);
  assert.ok(!('deficitSettled' in purchase.lines[0]), 'قلم خرید نباید پوشش کسری داشته باشد');
  assert.ok(!('qtyAdded' in purchase.lines[0]), 'کل مقدار خرید باید وارد شود');
  assert.equal(await cashBalance(), bal0 - 120000, 'کل مبلغ خرید از صندوق کسر می‌شود');

  const mv = (await inv.listMovements({ ingredientId: ing.id })).find((m) => m.refType === 'purchase');
  assert.equal(mv.qty, 10);
  assert.equal(mv.stockAfter, 10);
  assert.ok(!mv.note.includes('کسری'), mv.note);

  await pur.createPurchase({ items: [{ ingredientId: ing.id, qty: 3, unit: 'عدد', unitPrice: 12000 }], paid: 36000 });
  const last = (await inv.listIngredients()).find((i) => i.id === ing.id);
  assert.equal(last.stock, 13, `stock=${last.stock}`);
});

await test('ورود دستی پس از صفر شدن: کل مقدار اضافه می‌شود', async () => {
  const ing = await inv.addIngredient({ name: 'شکر تست صفر', baseUnit: 'عدد', minStock: 0 });
  const out = await inv.manualOut({ ingredientId: ing.id, qty: 6, unit: 'عدد' });
  let stored = await db.get('ingredients', ing.id);
  assert.equal(stored.stock, 0, `stock=${stored.stock}`);
  assert.ok(out.warn && out.warn.includes('صفر'), `warn=${out.warn}`);

  const r = await inv.manualIn({ ingredientId: ing.id, qty: 4, unit: 'عدد', unitCost: 5000 });
  stored = await db.get('ingredients', ing.id);
  assert.equal(stored.stock, 4, `stock=${stored.stock}`);
  assert.ok(!r.warn, `بی‌دلیل هشدار داد: ${r.warn}`);
  const outMv = (await inv.listMovements({ ingredientId: ing.id, type: 'out' }))[0];
  assert.equal(outMv.clampedQty, 6, `clampedQty=${outMv.clampedQty}`);
});

await test('ضایعات بیش از موجودی: موجودی صفر می‌ماند و ارزش کامل ضایعات ثبت می‌شود', async () => {
  const ing = await inv.addIngredient({ name: 'نان تست ضایعات صفر', baseUnit: 'عدد', minStock: 0 });
  await inv.manualIn({ ingredientId: ing.id, qty: 1, unit: 'عدد', unitCost: 3000 });
  const r = await inv.recordWaste({ ingredientId: ing.id, qty: 4, unit: 'عدد', reason: 'سوختن' });
  const stored = await db.get('ingredients', ing.id);
  assert.equal(stored.stock, 0, `stock=${stored.stock}`);
  assert.ok(!('deficit' in stored), 'فیلد کسری نباید ساخته شود');
  assert.ok(r.warn && r.warn.includes('صفر'), `warn=${r.warn}`);
  assert.equal(r.movement.value, 12000); // ارزش ضایعات ۴ × ۳۰۰۰
  assert.equal(r.movement.clampedQty, 3);
});

await test('شمارش واقعی از موجودی صفر: فقط اختلاف ثبت می‌شود', async () => {
  const ing = await inv.addIngredient({ name: 'برنج تست شمارش صفر', baseUnit: 'عدد', minStock: 0 });
  await inv.manualOut({ ingredientId: ing.id, qty: 2, unit: 'عدد' });
  const res = await inv.applyCount({ items: [{ ingredientId: ing.id, countQty: 5 }] });
  const row = (await inv.listIngredients()).find((i) => i.id === ing.id);
  assert.equal(row.stock, 5, `stock=${row.stock}`);
  assert.equal(res.results[0].movement.qty, 5, `qty=${res.results[0].movement.qty}`);
  assert.equal(res.count.diffs[0].sys, 0, `sys=${res.count.diffs[0].sys}`);
});

await test('حذف خرید پس از فروش کامل: موجودی منفی نمی‌شود و گردش هماهنگ می‌ماند', async () => {
  const ing = await inv.addIngredient({ name: 'ماده انصراف خرید', baseUnit: 'عدد', minStock: 0 });
  const p = await pur.createPurchase({ items: [{ ingredientId: ing.id, qty: 5, unit: 'عدد', unitPrice: 10000 }], paid: 50000 });
  await inv.manualOut({ ingredientId: ing.id, qty: 5, unit: 'عدد' });
  await pur.deletePurchase(p.id);
  const stored = await db.get('ingredients', ing.id);
  assert.equal(stored.stock, 0, `stock=${stored.stock}`);
  const res = await integMod.runIntegrityCheck();
  const issue = res.issues.filter((i) => i.category === 'stock' && i.label.includes('ماده انصراف خرید'));
  assert.deepEqual(issue, [], 'گردش و موجودی باید هماهنگ باشند');
});

await test('ensureNoNegativeStock: منفی‌های قدیمی روی صفر متوقف می‌شوند', async () => {
  const ing = await inv.addIngredient({ name: 'ماده منفی قدیمی', baseUnit: 'عدد', minStock: 0 });
  await inv.manualOut({ ingredientId: ing.id, qty: 7, unit: 'عدد' });
  // شبیه‌سازی داده قدیمی: موجودی منفی + فیلد کسری بازمانده از نسخه قبل
  await db.put('ingredients', { ...(await db.get('ingredients', ing.id)), stock: -7, deficit: 0 });

  const fixed = await inv.ensureNoNegativeStock();
  assert.ok(fixed >= 1, `fixed=${fixed}`);
  const row = await db.get('ingredients', ing.id);
  assert.equal(row.stock, 0, `stock=${row.stock}`);
  assert.ok(!('deficit' in row), 'فیلد کسری باید حذف شود');

  const res = await integMod.runIntegrityCheck();
  const stockIssue = res.issues.filter((i) => i.category === 'stock' && i.label.includes('ماده منفی قدیمی'));
  assert.deepEqual(stockIssue, [], 'بررسی سلامت نباید برای این ماده ایراد بگیرد');

  const all = await inv.listIngredients();
  assert.ok(all.every((i) => U.num(i.stock, 0) >= 0), 'هیچ موجودی منفی نباید بماند');
});

await test('حرکت‌های پشت‌سرهم: زمان یکتا و بررسی سلامت بدون خطا', async () => {
  const ing = await inv.addIngredient({ name: 'ماده زمان یکتا', baseUnit: 'عدد', minStock: 0 });
  await inv.manualIn({ ingredientId: ing.id, qty: 5, unit: 'عدد' });
  await inv.manualOut({ ingredientId: ing.id, qty: 7, unit: 'عدد' }); // موجودی روی صفر می‌ماند
  await inv.manualIn({ ingredientId: ing.id, qty: 3, unit: 'عدد' });

  const mvs = await inv.listMovements({ ingredientId: ing.id });
  assert.equal(new Set(mvs.map((m) => m.ts)).size, mvs.length, 'زمان حرکت‌ها باید یکتا (صعودی) باشد');
  const stored = await db.get('ingredients', ing.id);
  assert.equal(stored.stock, 3, `stock=${stored.stock}`);

  const res = await integMod.runIntegrityCheck();
  const issue = res.issues.filter((i) => i.category === 'stock' && i.label.includes('ماده زمان یکتا'));
  assert.deepEqual(issue, [], 'بررسی سلامت نباید خطا بدهد');
});

await test('UI: موجودی صفر بدون برچسب کسری و کمبود فقط نسبت به حد بحرانی', async () => {
  const ing = await inv.addIngredient({ name: 'UI موجودی صفر', baseUnit: 'عدد', minStock: 3 });
  await inv.manualOut({ ingredientId: ing.id, qty: 2, unit: 'عدد' });

  await app.navigate('ingredients');
  await new Promise((r) => setTimeout(r, 300));
  let page = document.getElementById('page');
  let row = [...page.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('UI موجودی صفر'));
  assert.ok(row, 'ردیف ماده در صفحه مواد اولیه نیست');
  assert.ok(!row.textContent.includes('کسری'), `برچسب کسری نباید باشد: ${row.textContent}`);
  assert.ok(!row.textContent.includes('-'), 'موجودی نباید منفی نمایش داده شود');
  assert.ok(row.textContent.includes('۰'), `موجودی صفر نمایش داده نشد: ${row.textContent}`);

  await app.navigate('warehouse');
  await new Promise((r) => setTimeout(r, 300));
  page = document.getElementById('page');
  page.querySelector('[data-tab="shortage"]').click();
  await new Promise((r) => setTimeout(r, 350));
  const srow = [...document.querySelectorAll('#sh-table tbody tr')].find((tr) => tr.textContent.includes('UI موجودی صفر'));
  assert.ok(srow, 'ردیف ماده زیر حد بحرانی در تب کسورات نیست');
  const qtyInput = srow.querySelector('.qty');
  assert.equal(Number(qtyInput.value), 3, `مقدار پیشنهادی خرید=${qtyInput.value}`);
  const shText = document.getElementById('sh-table').textContent;
  assert.ok(!shText.includes('-'), 'مقدار منفی نباید در جدول کسورات دیده شود');
});

/* ============================================================ */
section('ضایعات غذای پخته‌شده (غیرقابل فروش)');

await test('recordFoodWaste: ارزش از بهای رسپی و ثبت در گردش انبار', async () => {
  const cost = await rec.foodCost(foodOmelette.id);
  const before = await rep.wasteValueBetween(U.todayJalali(), U.todayJalali());
  const eggBefore = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;

  const r = await inv.recordFoodWaste({
    foodId: foodOmelette.id, qty: 2, reason: 'برگشت مشتری', date: U.todayJalali(),
  });
  assert.equal(r.perPortion, cost.cost, `perPortion=${r.perPortion} cost=${cost.cost}`);
  assert.equal(r.total, cost.cost * 2, `total=${r.total}`);
  assert.equal(r.movement.type, 'waste');
  assert.equal(r.movement.kind, 'food');
  assert.equal(r.movement.foodId, foodOmelette.id);
  assert.equal(r.movement.qty, -2);
  assert.equal(r.movement.value, -(cost.cost * 2));

  // مواد اولیه به‌صورت پیش‌فرض دست نمی‌خورند
  const eggAfter = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  assert.equal(eggBefore, eggAfter, 'موجودی مواد اولیه نباید تغییر کند');

  const movs = await inv.listMovements();
  const saved = movs.find((m) => m.id === r.movement.id);
  assert.ok(saved, 'سند ضایعات غذا در گردش انبار ثبت نشد');
  assert.equal(saved.ingredientName, foodOmelette.name, `ingredientName=${saved.ingredientName}`);
  assert.equal(saved.baseUnit, 'پرس');

  const after = await rep.wasteValueBetween(U.todayJalali(), U.todayJalali());
  assert.equal(after - before, cost.cost * 2, `waste delta=${after - before}`);

  const daily = await rep.dailyReport(U.todayJalali());
  assert.ok(daily.wasteMovs.some((m) => m.id === r.movement.id), 'سند ضایعات غذا در گزارش روزانه نیست');
  assert.equal(daily.wasteValue, after, `wasteValue=${daily.wasteValue}`);
});

await test('recordFoodWaste: کسر اختیاری مواد اولیه همان تعداد پرس', async () => {
  const eggBefore = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  const cheeseBefore = (await inv.listIngredients()).find((i) => i.id === ingCheese.id).stock;

  const r = await inv.recordFoodWaste({
    foodId: foodOmelette.id, qty: 1, reason: 'سوختن', date: U.todayJalali(), deductIngredients: true,
  });

  const eggAfter = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  const cheeseAfter = (await inv.listIngredients()).find((i) => i.id === ingCheese.id).stock;
  assert.equal(eggBefore - eggAfter, 3, `egg delta=${eggBefore - eggAfter}`);
  assert.equal(cheeseBefore - cheeseAfter, 100, `cheese delta=${cheeseBefore - cheeseAfter}`);

  const children = (await inv.listMovements()).filter((m) => m.refType === 'foodWaste' && m.refId === r.movement.id);
  assert.equal(children.length, 2, `children=${children.length}`);
  assert.ok(children.every((m) => m.type === 'out' && m.qty < 0), 'حرکت‌های کسر مواد باید خروجی باشند');

  // حذف سند، مواد را برمی‌گرداند و ارزش را از ضایعات خارج می‌کند
  const wasteBefore = await rep.wasteValueBetween(U.todayJalali(), U.todayJalali());
  await inv.deleteFoodWaste(r.movement.id);
  const eggBack = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  assert.equal(eggBack, eggBefore, `egg back=${eggBack}`);
  const wasteAfter = await rep.wasteValueBetween(U.todayJalali(), U.todayJalali());
  assert.equal(wasteBefore - wasteAfter, r.total, `waste delta after delete=${wasteBefore - wasteAfter}`);
  assert.ok(!(await inv.listMovements()).some((m) => m.refId === r.movement.id), 'حرکت‌های فرزند پاک نشدند');
});

await test('recordFoodWaste: اعتبارسنجی ورودی‌ها', async () => {
  await assert.rejects(() => inv.recordFoodWaste({ foodId: 'nope', qty: 1 }), /غذا یافت نشد/);
  await assert.rejects(() => inv.recordFoodWaste({ foodId: foodOmelette.id, qty: 0 }), /بزرگ‌تر از صفر/);
});

await test('صفحه انبار: مودال ضایعات تب «غذای پخته‌شده» دارد و ثبت می‌کند', async () => {
  await app.navigate('warehouse');
  await new Promise((r) => setTimeout(r, 300));
  const page = document.getElementById('page');
  page.querySelector('#btn-waste').click();
  await new Promise((r) => setTimeout(r, 120));

  const kind = document.querySelector('#w-kind');
  assert.ok(kind, 'انتخاب نوع ضایعات در مودال نیست');
  const labels = [...kind.options].map((o) => o.textContent);
  assert.ok(labels.some((t) => t.includes('مواد اولیه')), `options=${labels.join('|')}`);
  assert.ok(labels.some((t) => t.includes('غذای پخته')), `options=${labels.join('|')}`);

  kind.value = 'food';
  kind.dispatchEvent(new window.Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 300));

  assert.ok(document.querySelector('#w-food'), 'انتخاب غذا نمایش داده نشد');
  assert.ok(document.querySelector('#w-portions'), 'تعداد پرس نمایش داده نشد');
  assert.ok(document.querySelector('#w-price'), 'بهای هر پرس نمایش داده نشد');
  assert.ok(document.querySelector('#w-deduct'), 'گزینه کسر مواد اولیه نمایش داده نشد');
  const hint = document.querySelector('#w-hint').textContent;
  assert.ok(hint.includes('رسپی'), `راهنمای بهای رسپی نیست: ${hint}`);

  const foodSel = document.querySelector('#w-food');
  foodSel.value = foodOmelette.id;
  foodSel.dispatchEvent(new window.Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 300));
  const portions = document.querySelector('#w-portions');
  portions.value = '3';
  portions.dispatchEvent(new window.Event('input', { bubbles: true }));
  document.querySelector('#w-reason').value = 'ماندن تا فردا';

  document.querySelector('.modal [data-save]').click();
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(!document.querySelector('.modal-backdrop'), 'مودال پس از ثبت بسته نشد');

  const mv = (await inv.listMovements()).find((m) => m.kind === 'food' && m.qty === -3);
  assert.ok(mv, 'سند ضایعات ۳ پرس ثبت نشد');
  assert.equal(mv.note, 'ماندن تا فردا');

  // تب گردش مواد ممکن است از تست‌های قبلی روی تب دیگری مانده باشد
  page.querySelector('[data-tab="movements"]').click();
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(page.textContent.includes('پرس'), 'واحد «پرس» در جدول گردش دیده نمی‌شود');
  assert.ok(page.querySelector('[data-del-fw]'), 'دکمه حذف سند ضایعات غذا در جدول نیست');

  // پاک‌سازی: حذف سند ساخته‌شده در تست UI
  await inv.deleteFoodWaste(mv.id);
});

/* ============================================================ */
section('گزارش‌های Excel — موتور گزارش‌گیری');

const XLSXMod = await import('exceljs');
const ExcelJS = XLSXMod.default || XLSXMod;
const xl = await import('../js/core/excelReport.js');
const svc = await import('../js/services/excelService.js');
const rngSvc = await import('../js/core/utils.js');
const mrange = rngSvc.currentJalaliMonth();

await test('نام هوشمند فایل: نوع گزارش + بازه + زمان خروجی', () => {
  const name = xl.smartFileName('فروش', '1405-09-01', '1405-09-30', 'xlsx');
  assert.match(name, /^MIZINO-فروش-1405-09-01_1405-09-30-\d{8}-\d{4}\.xlsx$/);
  assert.match(xl.smartFileName('x', '', '', 'csv'), /^MIZINO-x-\d{8}-\d{4}\.csv$/);
});

await test('CSV خام با BOM برای نمایش درست فارسی', () => {
  const csv = xl.toCsv([{ label: 'عنوان', key: 'a' }], [{ a: '۱٬۰۰۰' }]);
  assert.equal(csv.charCodeAt(0), 0xFEFF);
  assert.ok(csv.includes('عنوان'));
});

await test('ساخت گزارش جامع از داده‌های واقعی با فرمول‌های زنده', async () => {
  const { wb, filename } = await svc.buildReport('management', { from: mrange.from, to: mrange.to, charts: false });
  assert.match(filename, /^MIZINO-.*\.xlsx$/);
  const buf = await wb.xlsx.writeBuffer();
  assert.ok(buf.byteLength > 4000, `فایل خیلی کوچک است: ${buf.byteLength}`);

  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf);
  const ws = wb2.getWorksheet('خلاصه مدیریتی');
  assert.ok(ws, 'برگه «خلاصه مدیریتی» نیست');
  assert.equal(ws.views[0].rightToLeft, true, 'راست‌چین نیست');
  assert.equal(ws.pageSetup.paperSize, 9, 'کاغذ A4 نیست');
  assert.ok(ws.pageSetup.printArea, 'محدوده چاپ تنظیم نشده');

  const formulas = [];
  ws.eachRow((row) => row.eachCell((cell) => {
    if (cell.value && typeof cell.value === 'object' && cell.value.formula) formulas.push(cell.value.formula);
  }));
  assert.ok(formulas.some((f) => f.includes('$B$')), 'فرمول‌های سود/حاشیه پیدا نشد');

  const detail = wb2.getWorksheet('ریز فروش');
  assert.ok(detail, 'برگه «ریز فروش» نیست');
  assert.ok(detail.views[0].ySplit >= 1, 'فریز ردیف عنوان لازم است');
  let sumFormula = null;
  detail.eachRow((row) => row.eachCell((cell) => {
    if (cell.value && typeof cell.value === 'object' && cell.value.formula && cell.value.formula.startsWith('SUM(')) {
      sumFormula = cell.value.formula;
    }
  }));
  assert.ok(sumFormula, 'ردیف جمع با فرمول SUM نیست');
});

await test('همه انواع گزارش بدون خطا و با محتوا ساخته می‌شوند', async () => {
  for (const t of svc.REPORT_TYPES) {
    const { wb } = await svc.buildReport(t.id, { from: mrange.from, to: mrange.to, charts: false });
    const buf = await wb.xlsx.writeBuffer();
    assert.ok(buf.byteLength > 2000, `${t.id}: فایل خیلی کوچک است`);
  }
});

await test('بازه خالی → پیام خطای فارسی (بدون ساخت فایل)', async () => {
  await assert.rejects(
    () => svc.buildReport('expenses', { from: '1400-01-01', to: '1400-01-02' }),
    /هزینه‌ای ثبت نشده/,
  );
  await assert.rejects(
    () => svc.buildReport('management', { from: '1400-01-01', to: '1400-01-02' }),
    /هیچ داده‌ای/,
  );
});

await test('اعتبارسنجی بازه: تاریخ نامعتبر و «از بعد از تا»', async () => {
  await assert.rejects(
    () => svc.buildReport('sales', { from: '1405-09-30', to: '1405-09-01' }),
    /بعد از/,
  );
  await assert.rejects(
    () => svc.buildReport('sales', { from: '2026/09/01', to: '1405-09-30' }),
    /فرمت/,
  );
});

await test('خروجی سریع جدول: ستون‌های عددی فرمول SUM می‌گیرند', async () => {
  const wb = await xl.composeWorkbook();
  xl.addTableSheet(wb, {
    name: 'تست',
    title: 'تست سریع',
    subtitle: '۳ ردیف',
    columns: [
      { header: 'عنوان', key: 'a', width: 14 },
      { header: 'مبلغ (تومان)', key: 'b', width: 16, numFmt: '#,##0" تومان"', total: true },
    ],
    rows: [{ a: 'الف', b: 1000 }, { a: 'ب', b: 2000 }, { a: 'ج', b: 3000 }],
  });
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf);
  const ws = wb2.getWorksheet('تست');
  let sumFormula = null;
  ws.eachRow((row) => row.eachCell((cell) => {
    if (cell.value && typeof cell.value === 'object' && cell.value.formula && cell.value.formula.startsWith('SUM(')) {
      sumFormula = cell.value.formula;
    }
  }));
  assert.ok(sumFormula, 'فرمول SUM در ردیف جمع یافت نشد');
  assert.ok(ws.autoFilter, 'فیلتر ستون‌ها تنظیم نشده');
});

await test('buildTable: منوی «خروجی» با انتخاب ستون‌ها ساخته و باز می‌شود', async () => {
  const { buildTable } = await import('../js/ui/components.js');
  const el = buildTable({
    columns: [
      { key: 'a', label: 'ستون الف' },
      { key: 'b', label: 'ستون ب' },
    ],
    rows: [{ a: '۱', b: '۲' }],
    excel: { filename: 't', sheetName: 'تست' },
  });
  const pop = el.querySelector('[data-export-pop]');
  assert.ok(pop, 'پاپ‌اور خروجی ساخته نشد');
  assert.equal(pop.querySelectorAll('input[type="checkbox"]').length, 2);
  assert.equal(pop.hidden, true);
  el.querySelector('[data-excel-toggle]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(pop.hidden, false, 'با کلیک روی «خروجی» باز نشد');
  assert.ok(el.querySelector('[data-do-excel]') && el.querySelector('[data-do-csv]'));
});

/* ============================================================ */
section('برداشت مصرف شخصی شریک از انبار');

const wdSvc = await import('../js/services/withdrawalService.js');

await test('مصرف شخصی: موجودی و حساب شریک با بهای میانگین کسر می‌شود، صندوق دست‌نمی‌خورد', async () => {
  const partner = (await prt.listPartners()).find((p) => p.name === 'شریک الف');
  const eggBefore = (await inv.listIngredients()).find((i) => i.id === ingEgg.id);
  const stock0 = eggBefore.stock;
  const wac = U.num(eggBefore.wac, 0);
  assert.ok(wac > 0, 'تخم‌مرغ بهای میانگین دارد (از خرید قبلی)');
  const bal0 = await cashSvc.cashBalance();
  const eq0 = (await prt.partnerSummary(partner.id)).equity;
  const wdBefore = (await prt.partnerSummary(partner.id)).withdraw;

  const r = await wdSvc.recordPersonalWithdrawal({
    ingredientId: ingEgg.id, partnerId: partner.id, qty: 2, unit: 'عدد', date: U.todayJalali(), note: 'برای منزل',
  });
  assert.equal(r.amount, Math.round(2 * wac));
  assert.equal(r.entry.type, 'withdraw');
  assert.equal(r.entry.weekday, U.weekdayOf(U.todayJalali()));

  const eggAfter = (await inv.listIngredients()).find((i) => i.id === ingEgg.id);
  assert.equal(eggAfter.stock, stock0 - 2, 'موجودی کم نشد');
  assert.equal(await cashSvc.cashBalance(), bal0, 'صندوق نباید تغییر کند');

  const sum = await prt.partnerSummary(partner.id);
  assert.equal(sum.withdraw, wdBefore + r.amount, 'برداشت شریک در دفتر ثبت نشد');
  assert.equal(sum.equity, eq0 - r.amount, 'از مانده حساب شریک کسر نشد');

  const movs = await inv.listMovements({ ingredientId: ingEgg.id });
  const mv = movs.find((m) => m.id === r.movement.id);
  assert.ok(mv, 'سند خروج انبار ثبت نشد');
  assert.equal(mv.refType, 'partnerWithdraw');
  assert.ok(mv.weekday, 'روز هفته روی سند ذخیره نشد');
  assert.equal(mv.partnerId, partner.id);
  assert.equal(mv.partnerName, 'شریک الف');
  assert.ok(String(mv.note).includes('مصرف شخصی'), 'شرح مصرف شخصی روی سند نیست');
});

await test('حذف حرکت برداشت مصرف شخصی، موجودی و ماندهٔ شریک را برمی‌گرداند', async () => {
  const partner = (await prt.listPartners()).find((p) => p.name === 'شریک الف');
  const before = (await inv.listIngredients()).find((i) => i.id === ingCheese.id).stock;
  const eq0 = (await prt.partnerSummary(partner.id)).equity;

  const r = await wdSvc.recordPersonalWithdrawal({
    ingredientId: ingCheese.id, partnerId: partner.id, qty: 500, unit: 'گرم', date: U.todayJalali(),
  });
  assert.equal((await inv.listIngredients()).find((i) => i.id === ingCheese.id).stock, before - 500);

  await prt.deletePartnerEntry(r.entry.id);
  assert.equal((await inv.listIngredients()).find((i) => i.id === ingCheese.id).stock, before, 'موجودی برنگشت');
  assert.equal((await prt.partnerSummary(partner.id)).equity, eq0, 'مانده شریک برنگشت');
  const movs = await inv.listMovements({ ingredientId: ingCheese.id });
  assert.ok(!movs.some((m) => m.id === r.movement.id), 'سند خروج انبار برگردانده/حذف نشد');
});

await test('مصرف شخصی بیشتر از موجودی ثبت نمی‌شود', async () => {
  const partner = (await prt.listPartners()).find((p) => p.name === 'شریک الف');
  await assert.rejects(
    () => wdSvc.recordPersonalWithdrawal({ ingredientId: ingEgg.id, partnerId: partner.id, qty: 10 ** 9, unit: 'عدد' }),
    /کافی نیست/,
  );
});

await test('مادهٔ بدون بهای ثبت‌شده قابل برداشت نیست (مبلغ قابل محاسبه نیست)', async () => {
  const partner = (await prt.listPartners()).find((p) => p.name === 'شریک الف');
  const freeIng = await inv.addIngredient({ name: 'ماده بدون بها تست', baseUnit: 'گرم', minStock: 0 });
  await inv.manualIn({ ingredientId: freeIng.id, qty: 100, unit: 'گرم', note: 'ورود بدون بها' }); // wac=0
  await assert.rejects(
    () => wdSvc.recordPersonalWithdrawal({ ingredientId: freeIng.id, partnerId: partner.id, qty: 10, unit: 'گرم' }),
    /بهای ثبت‌شده/,
  );
});

await test('گزارش روزانه: مصرف شخصی شرکا با شریک، ماده و روز دیده می‌شود', async () => {
  const rep = await import('../js/services/reportService.js');
  const d = await rep.dailyReport(U.todayJalali());
  const w = d.personalWithdrawals.find((x) => x.partnerName === 'شریک الف' && x.ingredientName === 'تخم‌مرغ');
  assert.ok(w, 'برداشت مصرف شخصی امروز در گزارش روزانه نیست');
  assert.ok(w.weekday, 'روز برداشت ذخیره نشده');
  assert.equal(w.qtyBase, 2);
  assert.ok(d.personalWithdrawalTotal >= w.value);
  assert.ok(w.value > 0);
});

await test('UI انبار: دکمه «مصرف شخصی شریک» از مودال ثبت می‌کند', async () => {
  await app.navigate('warehouse');
  await new Promise((r) => setTimeout(r, 200));
  const page = document.getElementById('page');
  page.querySelector('#btn-partner-wd').click();
  await new Promise((r) => setTimeout(r, 80));
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال مصرف شخصی باز نشد');
  assert.ok(modal.textContent.includes('مصرف شخصی شریک'), 'عنوان مودال نیست');
  const partner = (await prt.listPartners()).find((p) => p.name === 'شریک الف');
  modal.querySelector('#pw-partner').value = partner.id;
  const ingSel = modal.querySelector('#pw-ing');
  ingSel.value = ingEgg.id;
  ingSel.dispatchEvent(new window.Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 80));
  const stock0 = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  modal.querySelector('#pw-qty').value = '1';
  modal.querySelector('#pw-note').value = 'تست رابط';
  modal.querySelector('[data-save]').click();
  await new Promise((r) => setTimeout(r, 350));
  const stock1 = (await inv.listIngredients()).find((i) => i.id === ingEgg.id).stock;
  assert.equal(stock1, stock0 - 1, 'با ثبت از مودال موجودی کم نشد');
});

section('خروجی PDF «گزارش و خروجی»');

await test('cfg برای هر ۸ نوع گزارش ساخته می‌شود و جدول‌ها ستون/ردیف سازگار دارند', async () => {
  const svc = await import('../js/services/excelService.js');
  const m = U.currentJalaliMonth();
  for (const t of svc.REPORT_TYPES) {
    const cfg = await svc.reportPdfCfg(t.id, { from: m.from, to: m.to });
    assert.ok(cfg.title, `${t.id}: عنوان`);
    assert.ok(cfg.blocks.length >= 2, `${t.id}: بلاک‌ها کم است`);
    assert.ok(cfg.filename.endsWith('.pdf'), `${t.id}: پسوند فایل`);
    assert.ok(cfg.brand, `${t.id}: برند`);
    for (const b of cfg.blocks) {
      if (b.type === 'table') {
        assert.ok(Array.isArray(b.rows), `${t.id}/${b.title}: rows`);
        for (const row of b.rows) assert.equal(row.length, b.columns.length, `${t.id}/${b.title}: ناهمخوانی ستون‌ها`);
        if (b.totals) assert.equal(b.totals.length, b.columns.length, `${t.id}/${b.title}: ناهمخوانی ردیف جمع`);
      } else if (b.type === 'kpis') {
        assert.ok(b.items.length >= 2, `${t.id}: KPIها`);
      }
    }
  }
});

await test('cfg گزارش PDF بازهٔ نامعتبر و خالی را رد می‌کند', async () => {
  const svc = await import('../js/services/excelService.js');
  await assert.rejects(() => svc.reportPdfCfg('sales', { from: '1400-01-01', to: '1399-01-01' }), /بعد از/);
  await assert.rejects(() => svc.reportPdfCfg('sales', { from: '1999-01-01', to: '1999-01-02' }), /فروشی ثبت نشده/);
});

await test('UI مرکز گزارش: دکمهٔ خروجی PDF وجود دارد', async () => {
  await app.navigate('reports');
  await new Promise((r) => setTimeout(r, 200));
  const page = document.getElementById('page');
  assert.ok(page.querySelector('#rp-pdf'), 'دکمهٔ PDF در صفحهٔ گزارش نیست');
  assert.ok(page.querySelector('#rp-excel') && page.querySelector('#rp-csv'), 'دکمه‌های قبلی حذف شده‌اند');
});

section('شماره‌گذاری پشت سرهم فاکتورها');

await test('فروش‌های جدید شماره رسمی عددی می‌گیرند و پشت سرهم‌اند', async () => {
  const menuSvc = await import('../js/services/menuService.js');
  const salesSvc = await import('../js/services/salesService.js');
  const cats = await menuSvc.listCategories();
  const food = await menuSvc.addFood({ categoryId: cats[0].id, name: 'غذای شماره‌دهی تست', price: 50000 });
  const r1 = await salesSvc.createSale({ items: [{ foodId: food.id, qty: 1 }], payments: { cash: 50000 } });
  const r2 = await salesSvc.createSale({ items: [{ foodId: food.id, qty: 1 }], payments: { cash: 50000 } });
  assert.ok(Number.isInteger(r1.sale.officialNo) && r1.sale.officialNo >= 1, 'شماره رسمی اختصاص نیافت');
  assert.equal(r2.sale.officialNo, r1.sale.officialNo + 1, 'شماره‌ها پشت سرهم نیستند');
});

await test('backfillOfficialNos: فروش‌های قدیمی بدون شماره را شماره‌دار می‌کند (یک‌بار و ایدمپوتنت)', async () => {
  const settingsMod2 = await import('../js/core/settings.js');
  settingsMod2.saveSettings({ officialNoBackfillDone: false });
  await db.put('sales', {
    id: 'legacy-sale-officialno-test', date: '1400-01-01', time: '10:00', ts: 1,
    items: [], subtotal: 0, discount: 0, total: 0,
    payments: { cash: 0, card: 0, credit: 0 }, cogs: 0,
    customer: { id: null, name: '', phone: '' }, received: 0, creditRemaining: 0,
    warnings: [], createdAt: 1,
  });
  const salesSvc = await import('../js/services/salesService.js');
  const r = await salesSvc.backfillOfficialNos();
  assert.equal(r.assigned, 1, `assigned=${r.assigned}`);
  const got = await db.get('sales', 'legacy-sale-officialno-test');
  assert.ok(Number.isInteger(got.officialNo) && got.officialNo >= 1);
  const again = await salesSvc.backfillOfficialNos();
  assert.equal(again.assigned, 0, 'اجرای دوباره نباید چیزی تخصیص دهد');
  await db.del('sales', 'legacy-sale-officialno-test');
});

await test('restoreManualMojjodiEntry: سند «موجودی» خارج‌شده به دخل برمی‌گردد (یک‌بار و ایدمپوتنت)', async () => {
  const settingsMod3 = await import('../js/core/settings.js');
  const dbMod2 = await import('../js/core/db.js');
  const cashMod3 = await import('../js/services/cashService.js');
  const entryId = 'mojoodi-restore-test';
  const cardId = 'salecard-legacy-flag-test';
  await dbMod2.put('cashEntries', { id: entryId, date: '1405-09-11', time: '01:01', ts: 1, type: 'in', amount: 8334000, category: 'موجودی', description: 'موجودی صندوق', refType: 'manual', refId: null, excludeFromCashbox: true });
  await dbMod2.put('cashEntries', { id: cardId, date: '1405-09-07', time: '10:00', ts: 2, type: 'in', amount: 100000, category: 'فروش کارت‌خوان', description: 'card', refType: 'saleCard', refId: 'legacy', excludeFromCashbox: true });
  settingsMod3.saveSettings({ mojoodiRestoreDone: false });
  const before = await cashMod3.cashBalance();
  const r = await cashMod3.restoreManualMojjodiEntry();
  assert.equal(r.restored, 1, `restored=${r.restored}`);
  assert.equal(await cashMod3.cashBalance(), before + 8334000, 'ماندهٔ دخل باید به‌اندازهٔ سند موجودی زیاد شود');
  const after = await dbMod2.get('cashEntries', entryId);
  assert.equal(after.excludeFromCashbox, false);
  const cardAfter = await dbMod2.get('cashEntries', cardId);
  assert.equal(cardAfter.excludeFromCashbox, true, 'پرچم فروش کارت‌خوان قدیمی باید دست‌نخورده بماند');
  const again = await cashMod3.restoreManualMojjodiEntry();
  assert.equal(again.restored, 0, 'اجرای دوباره نباید چیزی برگرداند');
  await dbMod2.del('cashEntries', entryId);
  await dbMod2.del('cashEntries', cardId);
  settingsMod3.saveSettings({ mojoodiRestoreDone: true });
});

await test('editSalePayments: جابه‌جایی کامل نقدی → کارت‌خوان (و برگشت) همه‌چیز را هم‌خوان می‌کند', async () => {
  const salesSvc2 = await import('../js/services/salesService.js');
  const menuSvc2 = await import('../js/services/menuService.js');
  const cashMod4 = await import('../js/services/cashService.js');
  const dbMod3 = await import('../js/core/db.js');
  const cats = await menuSvc2.listCategories();
  const food = await menuSvc2.addFood({ categoryId: cats[0].id, name: 'غذای اصلاح پرداخت تست', price: 50000 });
  const { sale } = await salesSvc2.createSale({ items: [{ foodId: food.id, qty: 2 }], payments: { cash: 100000 } });
  const balance = await cashMod4.cashBalance();

  const { sale: after } = await salesSvc2.editSalePayments(sale.id, { cash: 0, card: 100000 });
  assert.equal(after.payments.cash, 0);
  assert.equal(after.payments.card, 100000);
  assert.equal(after.payments.credit, 0);
  assert.equal(after.received, 100000);
  assert.equal(await cashMod4.cashBalance(), balance, 'جمع ورودی صندوق نباید تغییر کند');
  let entries = await dbMod3.getAll('cashEntries');
  assert.ok(!entries.some((e) => e.refType === 'sale' && e.refId === sale.id), 'سند نقدی صفر باید حذف شود');
  assert.equal(entries.find((e) => e.refType === 'saleCard' && e.refId === sale.id)?.amount, 100000);

  const back = await salesSvc2.editSalePayments(sale.id, { cash: 100000, card: 0 });
  assert.equal(back.sale.payments.cash, 100000);
  entries = await dbMod3.getAll('cashEntries');
  assert.ok(!entries.some((e) => e.refType === 'saleCard' && e.refId === sale.id), 'سند کارت‌خوان صفر باید حذف شود');
  assert.equal(entries.find((e) => e.refType === 'sale' && e.refId === sale.id)?.amount, 100000);
  assert.equal(await cashMod4.cashBalance(), balance);

  await salesSvc2.deleteSale(sale.id);
});

await test('editSalePayments: مجموع نقدی+کارت‌خوان ثابت می‌ماند و نسیه دست‌نخورده است', async () => {
  const salesSvc3 = await import('../js/services/salesService.js');
  const menuSvc3 = await import('../js/services/menuService.js');
  const cats = await menuSvc3.listCategories();
  const food = await menuSvc3.addFood({ categoryId: cats[0].id, name: 'غذای اصلاح پرداخت دوم', price: 40000 });
  const { sale } = await salesSvc3.createSale({ items: [{ foodId: food.id, qty: 1 }], payments: { cash: 30000, card: 5000, credit: 5000 }, customer: { name: 'مشتری اصلاح پرداخت' } });

  await assert.rejects(
    () => salesSvc3.editSalePayments(sale.id, { cash: 10000, card: 0 }),
    /باید برابر/,
    'که‌شدن مجموع باید رد شود'
  );

  const ok = await salesSvc3.editSalePayments(sale.id, { cash: 0, card: 35000 });
  assert.equal(ok.sale.payments.credit, 5000, 'نسیه نباید تغییر کند');
  assert.equal(ok.sale.payments.cash, 0);
  assert.equal(ok.sale.payments.card, 35000);
  assert.equal(ok.sale.received, 35000);

  await salesSvc3.deleteSale(sale.id);
});

section('ویرایش مشتری');

await test('ویرایش نام/تلفن/نشانی مشتری: دفترچه و اسناد فروش هماهنگ می‌شوند', async () => {
  const menuSvc = await import('../js/services/menuService.js');
  const svc = await import('../js/services/customerService.js');
  const salesMod = await import('../js/services/salesService.js');
  const dbMod = await import('../js/core/db.js');
  const cats = await menuSvc.listCategories();
  const food = await menuSvc.addFood({ categoryId: cats[0].id, name: 'غذای ویرایش مشتری تست', price: 50000 });
  await salesMod.createSale({
    items: [{ foodId: food.id, qty: 2 }],
    payments: { credit: 100000 },
    customer: { name: 'مشتری قبل از ویرایش', phone: '09120001111' },
  });
  await app.navigate('customers');
  await new Promise((r) => setTimeout(r, 250));
  const page = document.getElementById('page');
  const search = page.querySelector('[data-search]');
  assert.ok(search, 'کادر جست‌وجو در صفحهٔ مشتریان نیست');
  search.value = 'مشتری قبل از ویرایش';
  search.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 450));
  const btn = page.querySelector('tbody tr [data-edit]');
  assert.ok(btn, 'دکمهٔ ویرایش در ردیف مشتری نیست');
  btn.click();
  await new Promise((r) => setTimeout(r, 150));
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال ویرایش باز نشد');
  modal.querySelector('#ec-name').value = 'مشتری بعد از ویرایش';
  modal.querySelector('#ec-phone').value = '09120002222';
  modal.querySelector('#ec-address').value = 'نشانی ویرایش تست';
  modal.querySelector('[data-save]').click();
  await new Promise((r) => setTimeout(r, 300));
  const merged = await svc.listMergedCustomers();
  const c = merged.find((x) => x.name === 'مشتری بعد از ویرایش');
  assert.ok(c, 'مشتری با نام جدید در فهرست نیست');
  assert.equal(c.phone, '09120002222');
  assert.equal(c.address, 'نشانی ویرایش تست');
  assert.equal(c.credit, 100000, 'طلب نسیه پس از ویرایش باید باقی بماند');
  assert.ok(!merged.some((x) => x.name === 'مشتری قبل از ویرایش'), 'ردیف قدیمیِ نام قبلی باقی مانده');
  const sale = (await dbMod.getAll('sales')).find((x) => x.customer?.name === 'مشتری بعد از ویرایش');
  assert.ok(sale, 'سند فروش با هویت جدید یافت نشد');
  assert.equal(sale.customer.phone, '09120002222');
  assert.ok((await svc.listRegistry()).some((x) => x.name === 'مشتری بعد از ویرایش' && x.phone === '09120002222'), 'رکورد دفترچه ثبت نشد');
  document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
});

section('تاریخ‌های پرفروش ماه و سود قلم منو');

await test('monthDaysSales: روزهای ماه با فروش امروز و بهترین روز', async () => {
  const svc = await import('../js/services/reportService.js');
  const salesMod = await import('../js/services/salesService.js');
  const menuSvc = await import('../js/services/menuService.js');
  const cats = await menuSvc.listCategories();
  const food = await menuSvc.addFood({ categoryId: cats[0].id, name: 'غذای روزهای پرفروش تست', price: 60000 });
  await salesMod.createSale({ items: [{ foodId: food.id, qty: 1 }], payments: { cash: 60000 } });
  const t = U.todayJalali();
  const [jy, jm] = t.split('-').map(Number);
  const md = await svc.monthDaysSales(jy, jm);
  assert.equal(md.days.length, U.daysInMonth(jy, jm));
  assert.ok(md.totalCount >= 1, 'تعداد سندهای ماه صفر است');
  assert.ok(md.totalRevenue >= 60000, `totalRevenue=${md.totalRevenue}`);
  assert.ok(md.best && md.best.revenue >= 60000, 'بهترین روز محاسبه نشد');
  assert.ok(md.days.find((d) => d.date === t).count >= 1, 'فروش امروز در گرید نیست');
  assert.ok(md.top3.length >= 1 && md.top3.length <= 3);
  await assert.rejects(() => svc.monthDaysSales(jy, 13), /ماه نامعتبر/);
});

await test('menuItemProfit: مقدار و سود/زیان قلم در ماه (بهای تمام‌شده + تخفیف سرشکن)', async () => {
  const svc = await import('../js/services/reportService.js');
  const rec = await import('../js/services/recipeService.js');
  const menuSvc = await import('../js/services/menuService.js');
  const salesMod = await import('../js/services/salesService.js');
  const newIng = await inv.addIngredient({ name: 'مادهٔ سود قلم تست', baseUnit: 'گرم', minStock: 0 });
  await inv.manualIn({ ingredientId: newIng.id, qty: 1000, unit: 'گرم', unitCost: 300000 }); // ۳۰۰ هر گرم
  const cats = await menuSvc.listCategories();
  const food = await menuSvc.addFood({ categoryId: cats[0].id, name: 'غذای سود قلم تست', price: 120000 });
  await rec.saveRecipe(food.id, [{ ingredientId: newIng.id, qty: 100, unit: 'گرم' }]); // بهای هر پرس ۳۰٬۰۰۰
  await salesMod.createSale({
    items: [{ foodId: food.id, qty: 3 }],
    payments: { cash: 300000 },
    discount: 60000,
  });
  const t = U.todayJalali();
  const [jy, jm] = t.split('-').map(Number);
  const { from, to } = U.jalaliMonthRange(jy, jm);
  const r = await svc.menuItemProfit({ from, to, foodId: food.id });
  assert.equal(r.foodName, 'غذای سود قلم تست');
  assert.equal(r.qty, 3);
  assert.equal(r.orders, 1);
  assert.equal(r.revenue, 360000);
  assert.equal(r.discountShare, 60000);
  assert.equal(r.netRevenue, 300000);
  assert.equal(r.cogs, 90000, `cogs=${r.cogs}`);
  assert.equal(r.profit, 210000, `profit=${r.profit}`);
  assert.equal(r.margin, 70);
  assert.equal(r.avgProfit, 70000);
  await assert.rejects(() => svc.menuItemProfit({ from, to, foodId: '' }), /قلم منو/);
});

await test('UI داشبورد: کارت «تاریخ‌های پرفروش ماه» رندر می‌شود', async () => {
  await app.navigate('dashboard');
  await new Promise((r) => setTimeout(r, 450));
  const page = document.getElementById('page');
  assert.ok(page.querySelector('#days-card'), 'کارت تاریخ‌های پرفروش ماه نیست');
  assert.ok(page.querySelector('#md-wrap .md-day.on'), 'هیچ روز پرفروشی رندر نشد');
  assert.equal(page.querySelector('#md-next').disabled, true, 'دکمهٔ ماه بعد در ماه جاری باید غیرفعال باشد');
  assert.ok(page.querySelector('#md-label').textContent.trim().length > 0, 'برچسب ماه خالی است');
});

await test('UI سود و زیان: کارت «سود و زیان یک قلم منو» محاسبه می‌کند', async () => {
  await app.navigate('profitloss');
  await new Promise((r) => setTimeout(r, 500));
  const page = document.getElementById('page');
  const card = page.querySelector('#mi-card');
  assert.ok(card, 'کارت سود و زیان قلم منو نیست');
  const foodOpt = [...card.querySelectorAll('#mi-food option')].find((o) => o.textContent.includes('غذای سود قلم تست'));
  assert.ok(foodOpt, 'قلم تست در فهرست منو نیست');
  card.querySelector('#mi-food').value = foodOpt.value;
  card.querySelector('#mi-show').click();
  await new Promise((r) => setTimeout(r, 350));
  const text = card.querySelector('#mi-result').textContent;
  assert.ok(text.includes('میزان فروش این قلم'), 'خروجی سود و زیان قلم نمایش داده نشد');
  assert.ok(text.includes('سود') || text.includes('زیان'), 'ردیف سود/زیان نیست');
});

section('مهر و امضای مجموعه روی اسناد چاپی');

await test('مهر و امضا از تنظیمات، روی فاکتور رسمی و پیش‌فاکتور چاپ می‌شود و با حذف ناپدید می‌شود', async () => {
  const { saveSettings } = await import('../js/core/settings.js');
  const stamp = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const oi = await import('../js/core/officialInvoice.js');
  const { buildProformaDocument } = await import('../js/core/proformaDocument.js');
  const sale = {
    id: 'sale-stamp-test', date: '1405-09-03', time: '12:00', ts: 1,
    items: [{ foodName: 'نیمرو مهر تست', qty: 1, unitPrice: 90000, total: 90000 }],
    subtotal: 90000, discount: 0, total: 90000,
    payments: { cash: 90000, card: 0, credit: 0 }, creditRemaining: 0,
  };
  try {
    saveSettings({ restaurantStamp: stamp });
    const el = await oi.buildOfficialInvoice(sale, { officialNo: 7777 });
    const img = el.querySelector('.oi-stamp');
    assert.ok(img, 'مهر روی فاکتور رسمی چاپ نشد');
    assert.equal(img.getAttribute('src'), stamp);
    // سند پیش‌فاکتور ساختگی — بدون مصرف شماره واقعی سری پیش‌فاکتور
    const pf = {
      id: 'pf-stamp-test', number: 9999, date: '1405-09-03', title: 'پیش‌فاکتور',
      buyer: { type: 'company', name: 'شرکت مهر تست' },
      lines: [{ name: 'قلم مهر تست', qty: 1, unit: 'عدد', unitPrice: 10000, total: 10000 }],
      subtotal: 10000, discount: 0, net: 10000, vatEnabled: false, vatRate: 0, vat: 0, payable: 10000,
      status: 'draft', validUntil: '1405-09-10',
    };
    const doc = buildProformaDocument(pf);
    const img2 = doc.querySelector('.oi-stamp');
    assert.ok(img2, 'مهر روی پیش‌فاکتور چاپ نشد');
    assert.equal(img2.getAttribute('src'), stamp);
  } finally {
    saveSettings({ restaurantStamp: null });
  }
  const clean = await oi.buildOfficialInvoice(sale, { officialNo: 7778 });
  assert.ok(!clean.querySelector('.oi-stamp'), 'مهر پس از حذف از تنظیمات نباید چاپ شود');
});

section('پیش‌فاکتور (شماره مستقل + محاسبات + چرخهٔ تبدیل)');

const pfSvc = await import('../js/services/proformaService.js');

await test('پیش‌فاکتور: ساخت با شماره مستقل، تخفیف و ارزش افزوده افزوده', async () => {
  const a = await pfSvc.createProforma({
    buyer: { type: 'company', name: 'شرکت نمونه تست', phone: '02100000000', economicId: '411000000000' },
    items: [{ name: 'بستهٔ پذیرایی سازمانی', qty: 50, unit: 'پرس', unitPrice: 60000 }],
    discount: 100000, vatEnabled: true, vatRate: 10,
  });
  assert.equal(a.number, 1, `number=${a.number}`); // سری مستقل از فاکتور فروش
  assert.equal(a.subtotal, 3000000);
  assert.equal(a.net, 2900000);
  assert.equal(a.vat, 290000);
  assert.equal(a.payable, 3190000);
  assert.equal(a.status, 'draft');
  const b = await pfSvc.createProforma({
    buyer: { name: 'آقای عادلی' },
    items: [{ name: 'صبحانه VIP', qty: 2, unit: 'پرس', unitPrice: 250000 }],
    vatEnabled: false,
  });
  assert.equal(b.number, 2);
  assert.equal(b.payable, 500000);
  assert.equal(b.vat, 0);
});

await test('پیش‌فاکتور: اعتبارسنجی ورودی (خریدار، قلم، تعداد، تخفیف، اعتبار)', async () => {
  await assert.rejects(() => pfSvc.createProforma({ buyer: { name: '  ' }, items: [{ name: 'x', qty: 1, unitPrice: 1 }] }), /نام خریدار/);
  await assert.rejects(() => pfSvc.createProforma({ buyer: { name: 'الف' }, items: [] }), /حداقل یک قلم/);
  await assert.rejects(() => pfSvc.createProforma({ buyer: { name: 'الف' }, items: [{ name: 'x', qty: 0, unitPrice: 1 }] }), /بزرگ‌تر از صفر/);
  await assert.rejects(() => pfSvc.createProforma({ buyer: { name: 'الف' }, items: [{ name: 'x', qty: 1, unitPrice: 10 }], discount: 100 }), /تخفیف/);
  await assert.rejects(() => pfSvc.createProforma({ buyer: { name: 'الف' }, items: [{ name: 'x', qty: 1, unitPrice: 10 }], validUntil: '1399-01-01', date: '1405-01-01' }), /اعتبار/);
});

await test('پیش‌فاکتور: ویرایش شماره را ثابت نگه می‌دارد؛ تبدیل‌شده قابل ویرایش/حذف نیست', async () => {
  const pf = await pfSvc.createProforma({
    buyer: { name: 'شرکت تبدیل تست' },
    items: [{ name: 'قلم تبدیل', qty: 1, unit: 'عدد', unitPrice: 10000 }],
  });
  const edited = await pfSvc.updateProforma(pf.id, {
    buyer: { name: 'شرکت تبدیل تست ویرایش' },
    items: [{ name: 'قلم تبدیل', qty: 3, unit: 'عدد', unitPrice: 10000 }],
  });
  assert.equal(edited.number, pf.number, 'شماره سند عوض شد');
  assert.equal(edited.subtotal, 30000);
  await pfSvc.markConverted(pf.id, 'sale-test-ref');
  await assert.rejects(() => pfSvc.updateProforma(pf.id, { buyer: { name: 'x' }, items: [{ name: 'x', qty: 1, unitPrice: 1 }] }), /تبدیل شده/);
  await assert.rejects(() => pfSvc.removeProforma(pf.id), /تبدیل شده/);
  const got = await pfSvc.getProforma(pf.id);
  assert.equal(got.status, 'converted');
  assert.equal(got.convertedSaleId, 'sale-test-ref');
});

await test('UI پیش‌فاکتور: صفحه رندر می‌شود و دکمهٔ ثبت سند وجود دارد', async () => {
  await app.navigate('proforma');
  await new Promise((r) => setTimeout(r, 250));
  const page = document.getElementById('page');
  assert.ok(page.querySelector('#pf-new'), 'دکمهٔ پیش‌فاکتور جدید نیست');
  assert.ok(page.querySelector('#pf-defaults'), 'دکمهٔ تنظیمات پیش‌فاکتور نیست');
});


await test('پیش‌فاکتور → تبدیل به فروش: سبد POS پیش‌پر می‌شود و پس از ثبت فروش «تبدیل‌شده» می‌شود', async () => {
  const pf = await pfSvc.createProforma({
    buyer: { name: 'شرکت تبدیل کلیک تست', phone: '02111111111' },
    items: [{ name: 'قلم تبدیل کلیک', qty: 2, unit: 'عدد', unitPrice: 75000 }],
    discount: 10000,
  });
  await app.navigate('proforma');
  await new Promise((r) => setTimeout(r, 250));
  const page = document.getElementById('page');
  const btn = page.querySelector(`[data-convert="${pf.id}"]`);
  assert.ok(btn, 'دکمه تبدیل در ردیف پیش‌فاکتور نیست');
  btn.click();
  await new Promise((r) => setTimeout(r, 150));
  const yes = document.querySelector('.modal-backdrop [data-yes]');
  assert.ok(yes, 'مودال تأیید تبدیل باز نشد');
  yes.click();
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(document.getElementById('page-title').textContent, 'ثبت فروش');
  const salesPage = document.getElementById('page');
  const line = salesPage.querySelector('.cart-line');
  assert.ok(line, 'سبد فروش پیش‌پر نشد');
  assert.ok(line.textContent.includes('قلم تبدیل کلیک'), 'قلم پیش‌فاکتور در سبد نیست');
  salesPage.querySelector('#pay-full').click();
  salesPage.querySelector('#btn-submit-sale').click();
  await new Promise((r) => setTimeout(r, 300));
  const got = await pfSvc.getProforma(pf.id);
  assert.equal(got.status, 'converted', `status=${got.status}`);
  assert.ok(got.convertedSaleId, 'فروش ثبت‌شده به پیش‌فاکتور وصل نشد');
  assert.equal(sessionStorage.getItem('proforma-prefill'), null, 'prefill پاک نشد');
});

section('صورت‌حساب بدهکاری مشتری');

await test('customerStatementCfg: فاکتورهای باز، اقلام و جمع‌های سازگار', async () => {
  const menuSvc = await import('../js/services/menuService.js');
  const salesSvc = await import('../js/services/salesService.js');
  const cats = await menuSvc.listCategories();
  const food = await menuSvc.addFood({ categoryId: cats[0].id, name: 'غذای صورت‌حساب تست', price: 70000 });
  await salesSvc.createSale({
    items: [{ foodId: food.id, qty: 2 }],
    payments: { credit: 140000 },
    customer: { name: 'بدهکار صورت‌حساب تست', phone: '09128887766' },
  });
  const merged = await import('../js/services/customerService.js');
  const list = await merged.listMergedCustomers();
  const debtor = list.find((c) => (c.name || '').includes('صورت‌حساب تست') && c.credit > 0);
  assert.ok(debtor, 'مشتری بدهکار در فهرست ادغام‌شده نیست');
  const svc = await import('../js/core/exporters.js');
  const cfg = svc.customerStatementCfg(debtor);
  assert.ok(cfg.filename.endsWith('.pdf'));
  assert.ok(cfg.brand);
  const recap = cfg.blocks.find((b) => b.type === 'table' && b.title === 'فاکتورهای تسویه‌نشده');
  assert.ok(recap, 'جدول فاکتورهای باز نیست');
  assert.ok(recap.rows.length >= 1);
  for (const b of cfg.blocks) {
    if (b.type !== 'table') continue;
    for (const row of b.rows) assert.equal(row.length, b.columns.length, `${b.title}: ناهمخوانی ستون‌ها`);
    if (b.totals) assert.equal(b.totals.length, b.columns.length, `${b.title}: ناهمخوانی ردیف جمع`);
  }
  const kpi = cfg.blocks.find((b) => b.type === 'kpis');
  assert.ok(kpi.items.some((i) => i.label.includes('طلب')), 'کارت KPI طلب نیست');
  assert.ok(cfg.blocks.some((b) => b.type === 'table' && b.title === 'ریز اقلام فاکتورهای باز'), 'جدول ریز اقلام نیست');
});

await test('UI فاکتورها: دکمهٔ «ویرایش» مودال اصلاح پرداخت را باز می‌کند و ذخیره می‌کند', async () => {
  const menuSvc = await import('../js/services/menuService.js');
  const salesSvc = await import('../js/services/salesService.js');
  const cats = await menuSvc.listCategories();
  const food = await menuSvc.addFood({ categoryId: cats[0].id, name: 'غذای ویرایش فاکتور UI', price: 30000 });
  const { sale } = await salesSvc.createSale({ items: [{ foodId: food.id, qty: 1 }], payments: { cash: 30000 } });
  const no = String(sale.officialNo);
  await app.navigate('invoices');
  await new Promise((r) => setTimeout(r, 300));
  const page = document.getElementById('page');
  const search = page.querySelector('[data-search]');
  assert.ok(search, 'کادر جست‌وجو نیست');
  search.value = no;
  search.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 450));

  const editBtn = page.querySelector(`[data-edit-pay="${sale.id}"]`);
  assert.ok(editBtn, 'دکمهٔ ویرایش در ردیف نیست');
  editBtn.click();
  await new Promise((r) => setTimeout(r, 200));
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال اصلاح باز نشد');
  const cashIn = modal.querySelector('#pe-cash');
  const cardIn = modal.querySelector('#pe-card');
  assert.ok(cashIn && cardIn, 'فیلدهای نقدی/کارت‌خوان نیستند');
  cashIn.value = '۰';
  cardIn.value = U.formatNumInput(30000);
  cashIn.dispatchEvent(new window.Event('input', { bubbles: true }));
  cardIn.dispatchEvent(new window.Event('input', { bubbles: true }));
  modal.querySelector('#pe-save').click();
  await new Promise((r) => setTimeout(r, 250));

  const after = await salesSvc.getSale(sale.id);
  assert.equal(after.payments.cash, 0, 'مبلغ نقدی اصلاح نشد');
  assert.equal(after.payments.card, 30000, 'مبلغ کارت‌خوان اصلاح نشد');

  document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
  await salesSvc.deleteSale(sale.id);
});

await test('UI فاکتورها: بعد از جست‌وجو، دکمه‌های ردیف فعال می‌مانند (onRender)', async () => {
  const menuSvc = await import('../js/services/menuService.js');
  const salesSvc = await import('../js/services/salesService.js');
  const cats = await menuSvc.listCategories();
  const food = await menuSvc.addFood({ categoryId: cats[0].id, name: 'غذای onRender تست', price: 40000 });
  const r = await salesSvc.createSale({ items: [{ foodId: food.id, qty: 1 }], payments: { cash: 40000 } });
  const no = String(r.sale.officialNo);
  await app.navigate('invoices');
  await new Promise((res) => setTimeout(res, 300));
  const page = document.getElementById('page');
  const search = page.querySelector('[data-search]');
  assert.ok(search, 'کادر جست‌وجو در صفحهٔ فاکتورها نیست');
  search.value = no;
  search.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise((res) => setTimeout(res, 450));
  const viewBtn = page.querySelector('tbody tr [data-view]');
  assert.ok(viewBtn, 'ردیف جست‌وجوشده دکمهٔ جزئیات ندارد');
  viewBtn.click();
  await new Promise((res) => setTimeout(res, 150));
  assert.ok(document.querySelector('.modal-backdrop'), 'بعد از جست‌وجو، دکمهٔ ردیف کار نمی‌کند');
  document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
});

section('حذف مشتری از دفترچه');

await test('افزودن رکورد مشتری و حذف آن (+ خطای حذف مجدد)', async () => {
  const svc = await import('../js/services/customerService.js');
  const rec = await svc.addCustomer({ name: 'مشتری حذفی تست', phone: '09123334455' });
  assert.ok((await svc.listRegistry()).some((c) => c.id === rec.id), 'رکورد ذخیره نشد');
  const out = await svc.deleteCustomer(rec.id);
  assert.equal(out.name, 'مشتری حذفی تست');
  assert.ok(!(await svc.listRegistry()).some((c) => c.id === rec.id), 'رکورد حذف نشد');
  await assert.rejects(() => svc.deleteCustomer(rec.id), /یافت نشد/);
});

await test('حذف رکورد دفترچه، اسناد فروش و طلب نسیه را پاک نمی‌کند', async () => {
  const svc = await import('../js/services/customerService.js');
  const salesMod = await import('../js/services/salesService.js');
  const rec = await svc.addCustomer({ name: 'نسیه حذف دفترچه', phone: '09127778800' });
  const { sale } = await salesMod.createSale({
    items: [{ foodId: foodOmelette.id, qty: 1 }],
    payments: { credit: 120000 },
    customer: { id: rec.id, name: 'نسیه حذف دفترچه', phone: '09127778800' },
  });
  let merged = await svc.listMergedCustomers();
  const before = merged.find((c) => c.registryId === rec.id);
  assert.ok(before, 'قبل از حذف در فهرست نیست');
  assert.equal(before.credit, 120000);

  await svc.deleteCustomer(rec.id);

  // سند فروش و طلب دست‌نخورده باقی می‌مانند
  const afterSale = (await salesMod.listSales({})).find((x) => x.id === sale.id);
  assert.ok(afterSale, 'سند فروش حذف شد!');
  assert.equal(afterSale.creditRemaining, 120000, 'طلب نسیه تغییر کرد');
  // مشتری همچنان از روی اسناد فروش دیده می‌شود ولی بدون پیوند دفترچه
  merged = await svc.listMergedCustomers();
  const after = merged.find((c) => c.phone === '09127778800');
  assert.ok(after, 'پس از حذف دفترچه، مشتری باید از روی فروش دیده شود');
  assert.equal(after.credit, 120000);
  assert.equal(after.registryId, null, 'پیوند دفترچه باید null شود');
});

await test('UI مشتریان: دکمهٔ حذف دفترچه + تأیید با مودال → حذف از فهرست', async () => {
  const svc = await import('../js/services/customerService.js');
  await svc.addCustomer({ name: 'حذفی رابط تست', phone: '09120000111' });
  await app.navigate('customers');
  await new Promise((r) => setTimeout(r, 250));
  const page = document.getElementById('page');
  const row = [...page.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('حذفی رابط تست'));
  assert.ok(row, 'ردیف مشتری در جدول نیست');
  row.querySelector('[data-del]').click();
  const modal = document.querySelector('.modal-backdrop');
  assert.ok(modal, 'مودال تأیید باز نشد');
  assert.ok(modal.textContent.includes('حذف مشتری'), 'عنوان مودال نیست');
  modal.querySelector('[data-yes]').click();
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!document.getElementById('page').textContent.includes('حذفی رابط تست'), 'مشتری از فهرست حذف نشد');
  assert.ok(!(await svc.listRegistry()).some((c) => c.name === 'حذفی رابط تست'), 'رکورد دفترچه هنوز هست');
});

section('تفکیک نقد دخل / حساب بانکی');

await test('ensureAccountSplit: سندهای قدیمی بر اساس نوع تفکیک می‌شوند (یک‌بار و ایدمپوتنت)', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const settingsMod = await import('../js/core/settings.js');
  const dbMod3 = await import('../js/core/db.js');
  const expSvc = await import('../js/services/expenseService.js');

  // سند دستیِ بدون account (شبیه اسناد قدیمی)
  await dbMod3.put('cashEntries', { id: 'split-legacy-manual', date: '1405-09-01', time: '10:00', ts: 1, type: 'in', amount: 500000, category: 'دستی', description: 'x', refType: 'manual', refId: null });
  // هزینهٔ بانکی (source=card) بدون account
  const bankExp = await expSvc.addExpense({ category: 'تعمیرات تفکیک', amount: 100000, description: 'تعمیر', source: 'card' });
  const linked = (await dbMod3.getAll('cashEntries')).find((e) => e.refType === 'expense' && e.refId === bankExp.id);
  // پاک کردن account برای شبیه‌سازی سند قدیمی
  const { account, ...plain } = linked;
  await dbMod3.put('cashEntries', plain);

  settingsMod.saveSettings({ accountSplitDone: false });
  const r = await cashMod.ensureAccountSplit();
  assert.ok(r.assigned >= 2, `assigned=${r.assigned}`);
  const manual = await dbMod3.get('cashEntries', 'split-legacy-manual');
  assert.equal(manual.account, 'cash');
  const afterLinked = (await dbMod3.getAll('cashEntries')).find((e) => e.refType === 'expense' && e.refId === bankExp.id);
  assert.equal(afterLinked.account, 'bank');
  const again = await cashMod.ensureAccountSplit();
  assert.equal(again.assigned, 0, 'اجرای دوباره نباید چیزی تخصیص دهد');

  await dbMod3.del('cashEntries', 'split-legacy-manual');
  await expSvc.deleteExpense(bankExp.id);
  settingsMod.saveSettings({ accountSplitDone: true });
});

await test('فروش ترکیبی: نقدی به «نقد دخل» و کارت به «حساب بانکی» می‌رود', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const salesSvc4 = await import('../js/services/salesService.js');
  const b0 = await cashMod.accountBalances();
  const { sale } = await salesSvc4.createSale({
    items: [{ custom: true, customName: 'قلم تفکیک فروش', qty: 1, unitPrice: 200000 }],
    payments: { cash: 120000, card: 80000 },
  });
  const b1 = await cashMod.accountBalances();
  assert.equal(b1.cash - b0.cash, 120000, 'نباید نقدیِ فروش غیر از ۱۲۰k برود');
  assert.equal(b1.bank - b0.bank, 80000, 'باید کارت‌خوان ۸۰k به بانک برود');
  assert.equal(b1.total - b0.total, 200000);
  await salesSvc4.deleteSale(sale.id);
});

await test('هزینه با منبع بانک از حساب بانکی کسر می‌شود (نه از نقد دخل)', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const expSvc = await import('../js/services/expenseService.js');
  const b0 = await cashMod.accountBalances();
  const e = await expSvc.addExpense({ category: 'قبوض تفکیک', amount: 150000, description: 'قبض', source: 'card' });
  const b1 = await cashMod.accountBalances();
  assert.equal(b1.bank - b0.bank, -150000, 'هزینه بانکی باید از بانک کم شود');
  assert.equal(b1.cash - b0.cash, 0, 'هزینه بانکی نباید از نقد دخل کم شود');
  assert.equal(b1.total - b0.total, -150000, 'جمع کل دخل باید کم شود');
  const toCash = await expSvc.updateExpense(e.id, { source: 'cash' });
  assert.equal(toCash.source, 'cash');
  const b2 = await cashMod.accountBalances();
  assert.equal(b2.bank - b1.bank, 150000, 'با تغییر منبع به نقد، مبلغ به بانک برمی‌گردد');
  assert.equal(b2.cash - b1.cash, -150000, 'و از نقد دخل کم می‌شود');
  await expSvc.deleteExpense(e.id);
  assert.equal((await cashMod.accountBalances()).total, b0.total);
});

await test('خرید با منبع «حساب بانکی/کارت» از حساب بانکی کسر و بدهی باقی می‌ماند', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const purSvc = await import('../js/services/purchaseService.js');
  const inv = await import('../js/services/inventoryService.js');
  const ing = await inv.addIngredient({ name: 'ماده خرید بانکی تست', baseUnit: 'kg', stock: 0, wac: 0 });
  const b0 = await cashMod.accountBalances();
  const p = await purSvc.createPurchase({
    supplierId: null, date: U.todayJalali(),
    items: [{ ingredientId: ing.id, qty: 1, unit: 'kg', unitPrice: 100000 }],
    paid: 60000, paymentSource: 'card',
  });
  assert.equal(p.paymentSource, 'card');
  assert.equal(p.remaining, 40000, 'باقی بدهی تأمین‌کننده');
  const b1 = await cashMod.accountBalances();
  assert.equal(b1.bank - b0.bank, -60000, 'پرداخت بانکی باید از بانک کم شود');
  assert.equal(b1.cash - b0.cash, 0);
  await purSvc.deletePurchase(p.id);
});

await test('انتقال نقد↔بانک: مانده‌ها جابه‌جا می‌شوند، جمع کل و گردش گزارش ثابت می‌ماند', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const b0 = await cashMod.accountBalances();
  const rep0 = await cashMod.cashReport('1300-01-01', U.todayJalali());
  const { transferId } = await cashMod.createTransfer({ amount: 250000, direction: 'toBank', note: 'واریز تستی' });
  const b1 = await cashMod.accountBalances();
  assert.equal(b1.cash - b0.cash, -250000);
  assert.equal(b1.bank - b0.bank, 250000);
  assert.equal(b1.total, b0.total, 'جمع کل نباید تغییر کند');

  const rep1 = await cashMod.cashReport('1300-01-01', U.todayJalali());
  assert.equal(rep1.inTotal, rep0.inTotal, 'انتقال نباید در ورودی گزارش بنشیند');
  assert.equal(rep1.outTotal, rep0.outTotal, 'انتقال نباید در خروجی گزارش بنشیند');

  await cashMod.deleteTransfer(transferId);
  const b2 = await cashMod.accountBalances();
  assert.equal(b2.cash, b0.cash);
  assert.equal(b2.bank, b0.bank);
});

await test('editSalePayments: سند جدیدِ کارت‌خوان با حساب «بانک» ساخته می‌شود', async () => {
  const cashMod = await import('../js/services/cashService.js');
  const salesSvc5 = await import('../js/services/salesService.js');
  const { sale } = await salesSvc5.createSale({
    items: [{ custom: true, customName: 'قلم اصلاح حساب', qty: 1, unitPrice: 90000 }],
    payments: { cash: 90000 },
  });
  const b0 = await cashMod.accountBalances();
  await salesSvc5.editSalePayments(sale.id, { cash: 0, card: 90000 });
  const dbMod4 = await import('../js/core/db.js');
  const cardEntry = (await dbMod4.getAll('cashEntries')).find((e) => e.refType === 'saleCard' && e.refId === sale.id);
  assert.equal(cardEntry.account, 'bank', 'سند جدید کارت‌خوان باید حساب بانک بگیرد');
  const b1 = await cashMod.accountBalances();
  assert.equal(b1.cash, b0.cash - 90000, 'نقد باید کمتر شود');
  assert.equal(b1.bank, b0.bank + 90000, 'بانک باید بیشتر شود');
  await salesSvc5.deleteSale(sale.id);
});

section('هزینهٔ خودکار خرید');

await test('ثبت خرید، سند هزینهٔ خودکار می‌سازد؛ در هزینهٔ ماه دیده می‌شود ولی سود و زیان را تغییر نمی‌دهد', async () => {
  const purSvc = await import('../js/services/purchaseService.js');
  const expSvc = await import('../js/services/expenseService.js');
  const repSvc = await import('../js/services/reportService.js');
  const inv = await import('../js/services/inventoryService.js');
  const ing = await inv.addIngredient({ name: 'ماده هزینه خودکار تست', baseUnit: 'kg', stock: 0, wac: 0 });
  const today = U.todayJalali();
  const plBefore = await repSvc.profitLoss(today, today);
  const expBefore = (await expSvc.listExpenses({})).length;

  const p = await purSvc.createPurchase({
    supplierId: null, date: today,
    items: [{ ingredientId: ing.id, qty: 1, unit: 'kg', unitPrice: 70000 }],
    paid: 30000, paymentSource: 'card',
  });
  const list = await expSvc.listExpenses({});
  const auto = list.find((e) => e.purchaseId === p.id);
  assert.ok(auto, 'سند هزینهٔ خودکار ساخته نشد');
  assert.equal(auto.amount, 70000, 'مبلغ هزینهٔ خودکار باید کل مبلغ خرید باشد');
  assert.equal(auto.category, 'خرید کالا');
  assert.equal(auto.expenseKind, 'purchase');
  assert.equal(list.length, expBefore + 1, 'تعداد اسناد هزینه باید یکی بیشتر شود');

  const plAfter = await repSvc.profitLoss(today, today);
  assert.equal(plAfter.expensesTotal, plBefore.expensesTotal, 'سود و زیان نباید هزینهٔ خرید را بشمارد');

  await purSvc.deletePurchase(p.id);
  const list2 = await expSvc.listExpenses({});
  assert.ok(!list2.some((e) => e.purchaseId === p.id), 'با حذف خرید، سند هزینهٔ خودکار باید حذف شود');
});

await test('سند هزینهٔ خودکار خرید قابل ویرایش/حذف مستقیم نیست و بک‌فیل ایدمپوتنت است', async () => {
  const purSvc = await import('../js/services/purchaseService.js');
  const expSvc = await import('../js/services/expenseService.js');
  const settingsMod4 = await import('../js/core/settings.js');
  const auto = (await expSvc.listExpenses({})).find((e) => e.expenseKind === 'purchase' || e.purchaseId);
  if (auto) {
    await assert.rejects(() => expSvc.updateExpense(auto.id, { amount: 1000 }), /خرید/);
    await assert.rejects(() => expSvc.deleteExpense(auto.id), /خرید/);
  }
  settingsMod4.saveSettings({ purchaseExpensesBackfillDone: false });
  const r1 = await purSvc.ensurePurchaseExpenses();
  assert.ok(r1.created >= 0);
  const r2 = await purSvc.ensurePurchaseExpenses();
  assert.equal(r2.created, 0, 'بک‌فیل دوباره نباید چیزی بسازد');
  settingsMod4.saveSettings({ purchaseExpensesBackfillDone: true });
});

/* ============================================================ */
console.log('\n════════════════════════════════');
console.log(`نتیجه: ${passed} موفق | ${failed} ناموفق`);
if (failed) {
  console.log('\nجزئیات خطاها:');
  for (const f of failures) {
    console.log(`\n✗ ${f.name}`);
    console.log(f.e.stack.split('\n').slice(0, 6).join('\n'));
  }
  process.exit(1);
}
console.log('✓ همه تست‌ها با موفقیت گذشتند');
