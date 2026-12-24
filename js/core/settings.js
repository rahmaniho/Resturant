/* ============================================================
   تنظیمات برنامه — LocalStorage
   ============================================================ */

const KEY = 'aftab.settings.v1';

export const DEFAULT_SETTINGS = {
  restaurantName: 'صبحانه‌سرای آفتاب',
  restaurantPhone: '', // تلفن چاپ‌شونده روی فاکتور
  restaurantAddress: '', // نشانی چاپ‌شونده روی فاکتور
  restaurantLogo: null, // dataURL لوگو (چاپ فاکتور و سربرگ گزارش‌ها)
  restaurantStamp: null, // dataURL تصویر مهر/امضای مجموعه (فاکتور رسمی و پیش‌فاکتور)
  economicCode: '', // کد اقتصادی (فاکتور رسمی)
  nationalId: '', // شناسه ملی (فاکتور رسمی)
  vatRate: 9, // نرخ ارزش افزوده (٪) در فاکتور رسمی
  nextOfficialNo: 1000, // شماره رسمی بعدی فاکتورها
  officialNoBackfillDone: false, // مهاجرت یک‌باره: تخصیص شماره به فروش‌های قدیمی بدون officialNo
  mojoodiRestoreDone: false, // مهاجرت یک‌باره: برگرداندن سند دستی «موجودی صندوق» به گردش دخل
  accountSplitDone: false, // مهاجرت یک‌باره: تفکیک اسناد دخل به «نقد دخل» / «حساب بانکی»
  purchaseExpensesBackfillDone: false, // مهاجرت یک‌باره: ساخت سند هزینهٔ خودکار برای خریدهای قدیمی
  nextProformaNo: 1, // شمارهٔ پیش‌فاکتور بعدی (سری مستقل از فاکتور)
  proformaValidityDays: 7, // اعتبار پیش‌فرض پیش‌فاکتور (روز)
  proformaTerms: '', // متن شروط استاندارد درج‌شونده در پیش‌فاکتور (پیش‌فرض قابل ویرایش در هر سند)
  proformaFooterNote: '', // پانوشت پیش‌فرض پیش‌فاکتور
  theme: 'light', // light | dark
  initialCash: 0, // موجودی ابتدای صندوق (تومان)
  expenseCategories: ['اجاره', 'حقوق', 'قبوض', 'حمل‌ونقل', 'تعمیرات', 'لوازم آشپزخانه', 'بهداشتی', 'متفرقه'],
  cardTerminals: [], // دستگاه‌های کارتخوان تعریف‌شده توسط مدیر
  recurringAuto: true, // ایجاد خودکار هزینه‌های دوره جاری
  dailySalesGoal: 0, // هدف فروش روزانه (تومان) — ۰ یعنی تعیین نشده
  backupAutoWeekly: true, // پشتیبان‌گیری خودکار هفتگی (دانلود فایل هنگام باز شدن برنامه)
  lowStockAlerts: true,
  expiryAlertDays: 7,
  lastBackupAt: null,
};

let cache = null;

export function getSettings() {
  if (cache) return cache;
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    stored = {};
  }
  cache = { ...DEFAULT_SETTINGS, ...stored };
  return cache;
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch (e) {
    console.warn('ذخیره تنظیمات ناموفق', e);
  }
  return next;
}

export function resetSettings() {
  cache = null;
  try { localStorage.removeItem(KEY); } catch { /* noop */ }
  return { ...DEFAULT_SETTINGS };
}

/** همگام‌سازی لوگوی فروشگاه در نوار کناری (تنظیمات ← لوگو) */
export function syncBrandLogo() {
  const el = document.querySelector('.brand-logo');
  if (!el) return;
  const logo = getSettings().restaurantLogo;
  el.src = logo || './icons/logo.png';
}

export function applyTheme(theme) {
  const t = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0a1712' : '#0f3d2e');
  saveSettings({ theme: t });
}
