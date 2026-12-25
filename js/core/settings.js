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

/* ---------- موتور تم (مستقل از تنظیمات مالی؛ کلید aftab.theme.v1) ----------
   هر تم (خانواده) دو طرح دارد: «طرح روشن» و «طرح تیره».
   دکمهٔ روز/شب نوار بالا فقط بین همان دو طرح جابه‌جا می‌شود. */
export const THEMES = [
  {
    id: 'light', family: 'default', variant: 'light',
    name: 'میزینو — پیش‌فرض', familyName: 'میزینو — پیش‌فرض', variantName: 'طرح روشن',
    desc: 'تم کلاسیک روشن — ظاهر تمیز با کنتراست بالا؛ همان تم پیش‌فرض برنامه.',
    badge: 'پیش‌فرض برنامه',
  },
  {
    id: 'dark', family: 'default', variant: 'dark',
    name: 'میزینو — پیش‌فرض', familyName: 'میزینو — پیش‌فرض', variantName: 'طرح تیره',
    desc: 'تم کلاسیک تاریک — نسخهٔ شبانهٔ همان تم پیش‌فرض برنامه.',
    badge: 'پیش‌فرض برنامه',
  },
  {
    id: 'skeuomorphism-premium', family: 'skeuomorphism', variant: 'light',
    name: 'میزینو — Skeuomorphism Premium', familyName: 'میزینو — Skeuomorphism Premium', variantName: 'طرح روشن',
    desc: 'طراحی واقع‌گرایانه با الهام از تجهیزات حسابداری، سطوح فیزیکی و کنترل‌های سه‌بعدی.',
    badge: 'پریمیوم',
  },
  {
    id: 'skeuomorphism-premium-dark', family: 'skeuomorphism', variant: 'dark',
    name: 'میزینو — Skeuomorphism Premium', familyName: 'میزینو — Skeuomorphism Premium', variantName: 'طرح تیره — کنسول شب',
    desc: 'همان هویت فیزیکی چرمی و برنجی، در نسخهٔ تاریک «کنسول حرفه‌ای شب».',
    badge: 'پریمیوم',
  },
  {
    id: '3d-immersive-light', family: 'immersive', variant: 'light',
    name: 'میزینو — 3D Immersive Premium', familyName: 'میزینو — 3D Immersive Premium', variantName: 'طرح روشن',
    desc: 'محیط مدیریتی سه‌بعدی با کارت‌های شناور، آیکون‌های حجمی و تعاملات فضایی.',
    badge: 'پریمیوم',
  },
  {
    id: '3d-immersive', family: 'immersive', variant: 'dark',
    name: 'میزینو — 3D Immersive Premium', familyName: 'میزینو — 3D Immersive Premium', variantName: 'طرح تیره — Deep Navy',
    desc: 'محیط مدیریتی سه‌بعدی با کارت‌های شناور، آیکون‌های حجمی و تعاملات فضایی.',
    badge: 'پریمیوم',
  },
  {
    id: 'apple-crystal-glass', family: 'glass', variant: 'light',
    name: 'میزینو — شیشه‌ای کریستالی سه‌بعدی', familyName: 'میزینو — Apple Crystal Glass', variantName: 'طرح روشن — Light Glass',
    desc: '«شیشه‌ای کریستالی سه‌بعدی» — فضای شیشه‌ای نسل‌جدید با عمق سه‌بعدی، نور محیطی و مینیمالیسم الهام‌گرفته از Apple (Apple Crystal Glass — 3D Neumorphism).',
    badge: 'پریمیوم',
  },
  {
    id: 'apple-crystal-glass-dark', family: 'glass', variant: 'dark',
    name: 'میزینو — شیشه‌ای کریستالی سه‌بعدی', familyName: 'میزینو — Apple Crystal Glass', variantName: 'طرح تیره — Crystal Night',
    desc: 'همان هویت شیشه‌ای کریستالی در نسخهٔ «شب کریستالی» — شیشهٔ تیره با هاله‌های بنفش و فیروزه‌ای روی آبی عمیق.',
    badge: 'پریمیوم',
  },
  {
    id: 'handcrafted-sketch', family: 'sketch', variant: 'light',
    name: 'میزینو — دست‌نویس و اسکچ', familyName: 'میزینو — دست‌نویس و اسکچ', variantName: 'طرح روشن — دفتر طراحی',
    desc: 'تجربه‌ای هنری با الهام از دفترهای طراحی، کاغذهای رنگی و تصویرسازی‌های دست‌کشیده. (MIZINO — Handcrafted Sketch)',
    badge: 'طرح هنری',
  },
  {
    id: 'handcrafted-sketch-dark', family: 'sketch', variant: 'dark',
    name: 'میزینو — دست‌نویس و اسکچ', familyName: 'میزینو — دست‌نویس و اسکچ', variantName: 'طرح تیره — دفتر شب‌نگار',
    desc: 'همان هویت دفتر طراحی و کاغذهای رنگی، در نسخهٔ شبِ «دفتر شب‌نگار» — آرام و خوانا برای کار شبانه.',
    badge: 'طرح هنری',
  },
];

/** خانواده‌های تم به‌ترتیب نمایش (برای صفحهٔ تنظیمات) */
export const THEME_FAMILIES = [
  { family: 'default', name: 'میزینو — پیش‌فرض', desc: 'هویت کلاسیک میزینو؛ دو طرح روشن و تیره.', badge: 'پیش‌فرض برنامه' },
  { family: 'skeuomorphism', name: 'میزینو — Skeuomorphism Premium', desc: 'طراحی واقع‌گرایانه با الهام از تجهیزات حسابداری، سطوح فیزیکی و کنترل‌های سه‌بعدی.', badge: 'پریمیوم' },
  { family: 'immersive', name: 'میزینو — 3D Immersive Premium', desc: 'محیط مدیریتی سه‌بعدی با کارت‌های شناور، آیکون‌های حجمی و تعاملات فضایی.', badge: 'پریمیوم' },
  { family: 'glass', name: 'میزینو — شیشه‌ای کریستالی سه‌بعدی', desc: '«شیشه‌ای کریستالی سه‌بعدی» — Apple Crystal Glass · 3D Neumorphism: شیشهٔ یخی چندلایه، نور محیطی و رابط مینیمال نسل‌جدید.', badge: 'پریمیوم' },
  { family: 'sketch', name: 'میزینو — دست‌نویس و اسکچ', desc: 'تجربه‌ای هنری با الهام از دفترهای طراحی، کاغذهای رنگی و تصویرسازی‌های دست‌کشیده. (Handcrafted Sketch)', badge: 'طرح هنری' },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

/** شناسهٔ «طرح خواهر» در همان خانواده (روشن ↔ تیره) */
export function siblingTheme(id) {
  const cur = themeById(id);
  const sib = THEMES.find((t) => t.family === cur.family && t.variant !== cur.variant);
  return sib ? sib.id : THEMES[0].id;
}

const THEME_KEY = 'aftab.theme.v1';
const themeIds = () => THEMES.map((t) => t.id);
const META_COLOR = {
  light: '#0f3d2e',
  dark: '#0a1712',
  'skeuomorphism-premium': '#25221f',
  'skeuomorphism-premium-dark': '#16110e',
  '3d-immersive': '#101426',
  '3d-immersive-light': '#edf0f8',
  'handcrafted-sketch': '#F4EBDD',
  'handcrafted-sketch-dark': '#221F1B',
  'apple-crystal-glass': '#DCE9FA',
  'apple-crystal-glass-dark': '#101728',
};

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
