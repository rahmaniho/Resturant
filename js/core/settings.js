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

/* ---------- موتور تم (مستقل از تنظیمات مالی؛ کلید aftab.theme.v1) ---------- */

export const THEMES = [
  {
    id: 'light',
    name: 'میزینو — پیش‌فرض',
    desc: 'تم کلاسیک روشن — ظاهر تمیز با کنتراست بالا؛ همان تم پیش‌فرض برنامه.',
    badge: 'پیش‌فرض برنامه',
  },
  {
    id: 'dark',
    name: 'میزینو — پیش‌فرض تاریک',
    desc: 'تم کلاسیک تاریک — نسخهٔ شبانهٔ همان تم پیش‌فرض برنامه.',
    badge: 'پیش‌فرض برنامه',
  },
  {
    id: 'skeuomorphism-premium',
    name: 'میزینو — Skeuomorphism Premium',
    desc: 'طراحی واقع‌گرایانه با الهام از تجهیزات حسابداری، سطوح فیزیکی و کنترل‌های سه‌بعدی.',
    badge: 'پریمیوم',
  },
];

const THEME_KEY = 'aftab.theme.v1';
const themeIds = () => THEMES.map((t) => t.id);
const META_COLOR = { light: '#0f3d2e', dark: '#0a1712', 'skeuomorphism-premium': '#25221f' };

/** تم فعال — با مهاجرت یک‌باره از تنظیمات قدیمی */
export function getTheme() {
  let id = null;
  try { id = localStorage.getItem(THEME_KEY); } catch { /* noop */ }
  if (!themeIds().includes(id)) {
    try {
      const legacy = JSON.parse(localStorage.getItem('aftab.settings.v1') || '{}');
      id = legacy?.theme;
    } catch { id = null; }
    if (!themeIds().includes(id)) id = 'light';
    try { localStorage.setItem(THEME_KEY, id); } catch { /* noop */ }
  }
  return id;
}

/** اعمال تم روی <html> + رنگ مرورگر */
export function applyTheme(theme) {
  const t = themeIds().includes(theme) ? theme : 'light';
  document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLOR[t]);
  return t;
}

/** ذخیرهٔ تم (فقط کلید تم) و اعمال فوری */
export function saveTheme(id) {
  const t = themeIds().includes(id) ? id : 'light';
  try { localStorage.setItem(THEME_KEY, t); } catch { /* noop */ }
  return applyTheme(t);
}
