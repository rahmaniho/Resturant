/* ============================================================
   میزینو | MIZINO — نقطه ورود برنامه (روتر و چیدمان)
   ============================================================ */

import { getSettings, getTheme, saveTheme, applyTheme, THEMES, syncBrandLogo } from './core/settings.js';
import { openDB } from './core/db.js';
import { ensureInitialCash } from './services/cashService.js';
import { generateRecurring } from './services/expenseService.js';
import { applyMenuImages } from './services/menuService.js';
import { ICONS, icon, toast, confirmDialog, openModal } from './ui/components.js';
import { todayJalali, fmtDateLong, fmtDateShort, weekdayOf, toFa, monthKey, escapeHtml, formatNumInput, daysInMonth, dateToJalali } from './core/utils.js';

import * as dashboard from './pages/dashboard.js';
import * as sales from './pages/sales.js';
import * as invoices from './pages/invoices.js';
import * as proforma from './pages/proforma.js';
import * as customers from './pages/customers.js';
import * as menu from './pages/menu.js';
import * as ingredients from './pages/ingredients.js';
import * as warehouse from './pages/warehouse.js';
import * as recipes from './pages/recipes.js';
import * as purchases from './pages/purchases.js';
import * as cashbox from './pages/cashbox.js';
import * as expenses from './pages/expenses.js';
import * as profitloss from './pages/profitloss.js';
import * as reports from './pages/reports.js';
import * as daily from './pages/daily.js';
import * as partners from './pages/partners.js';
import * as personnel from './pages/personnel.js';
import * as backupPage from './pages/backupPage.js';
import * as settingsPage from './pages/settings.js';

/** نقشه مسیرها — ترتیب نمایش در سایدبار */
export const ROUTES = [
  { group: 'عمومی', modules: [dashboard, sales, invoices, proforma, customers] },
  { group: 'گزارش‌ها', modules: [reports] },
  { group: 'منو و انبار', modules: [menu, ingredients, warehouse, recipes, purchases] },
  { group: 'مالی', modules: [cashbox, expenses, profitloss, daily, partners] },
  { group: 'سیستم', modules: [personnel, backupPage, settingsPage] },
];

const PAGE_MODULES = ROUTES.flatMap((g) => g.modules);
let currentPath = null;
let booted = false;
let deferredInstallPrompt = null;

/* ---------- سایدبار ---------- */

function renderSidebar() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  nav.innerHTML = ROUTES.map((g) => `
    <div class="nav-group-label">${escapeHtml(g.group)}</div>
    ${g.modules.map((m) => `
      <button class="nav-item" data-route="${m.path}" type="button">
        <span class="nav-icon">${ICONS[m.iconKey] || ICONS.dashboard}</span>
        <span>${escapeHtml(m.title)}</span>
      </button>`).join('')}
  `).join('');

  nav.querySelectorAll('[data-route]').forEach((b) => {
    b.addEventListener('click', () => {
      navigate(b.dataset.route);
      document.getElementById('app')?.classList.remove('sidebar-open');
    });
  });
}

function setActive(path) {
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.route === path);
  });
}

/* ---------- ناوبری ---------- */

export async function navigate(path) {
  const mod = PAGE_MODULES.find((m) => m.path === path) || dashboard;
  if (window.location.hash !== `#/${mod.path}`) {
    window.location.hash = `#/${mod.path}`;
  }
  await renderPage(mod);
}

async function renderPage(mod) {
  currentPath = mod.path;
  setActive(mod.path);
  const titleEl = document.getElementById('page-title');
  if (titleEl) titleEl.textContent = mod.title;
  const root = document.getElementById('page');
  if (!root) return;
  root.innerHTML = '<div class="empty-state"><p>در حال بارگذاری…</p></div>';
  try {
    await mod.render(root);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="alert danger">${icon('alert')}<div><b>خطا در نمایش صفحه:</b> ${escapeHtml(e.message || String(e))}</div></div>`;
  }
}

function pathFromHash() {
  const h = window.location.hash.replace(/^#\/?/, '');
  return h || dashboard.path;
}

/* ---------- راه‌اندازی ---------- */

export async function initApp() {
  if (booted) return;
  booted = true;

  // تنظیمات و تم
  const settings = getSettings();
  applyTheme(getTheme());
  document.querySelector('.brand-title').textContent = settings.restaurantName;
  document.title = `${settings.restaurantName} | میزینو`;
  syncBrandLogo();

  // انتخابگر تاریخ سه‌ستونی: تغییر روز/ماه/سال ← مقدار پنهان 'YYYY-MM-DD'
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || t.tagName !== 'SELECT' || !t.classList) return;
    if (!t.classList.contains('dp-day') && !t.classList.contains('dp-month') && !t.classList.contains('dp-year')) return;
    const wrap = t.closest('[data-date-picker]');
    const inp = wrap?.querySelector('input[data-date]');
    if (!inp) return;
    const daySel = wrap.querySelector('.dp-day');
    const monSel = wrap.querySelector('.dp-month');
    const yrSel = wrap.querySelector('.dp-year');
    if (t !== daySel) {
      // بازسازی گزینه‌های روز هنگام تغییر ماه/سال (با حفظ روز قبلی تا حد امکان)
      const y = Number(yrSel.value);
      const m = Number(monSel.value);
      const prev = Number(daySel.value) || 0;
      const max = daysInMonth(y, m);
      daySel.innerHTML = '<option value="">—</option>' +
        Array.from({ length: max }, (_, i) => `<option value="${i + 1}">${toFa(i + 1)}</option>`).join('');
      if (prev > 0) daySel.value = String(Math.min(prev, max));
    }
    const d = daySel.value;
    if (!d) {
      inp.value = '';
    } else {
      const y = Number(yrSel.value);
      const m = Number(monSel.value);
      const max = daysInMonth(y, m);
      let dd = Number(d);
      if (dd > max) { dd = max; daySel.value = String(dd); }
      inp.value = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
    try { inp.dispatchEvent(new (inp.ownerDocument.defaultView.Event)('change', { bubbles: true })); } catch { /* noop */ }
  });

  // قالب‌بندی زنده اعداد در همه ورودی‌ها: ارقام فارسی + جداکننده سه‌رقمی
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT' || !el.classList || !el.classList.contains('num')) return;
    const old = el.value;
    const formatted = formatNumInput(old);
    if (formatted === old) return;
    const start = el.selectionStart;
    const delta = formatted.length - old.length;
    el.value = formatted;
    if (start != null) {
      const pos = Math.max(0, Math.min(formatted.length, start + delta));
      try { el.setSelectionRange(pos, pos); } catch { /* noop */ }
    }
  });

  // پایگاه داده
  try {
    await openDB();
  } catch (e) {
    document.getElementById('page').innerHTML =
      `<div class="alert danger">${icon('alert')}<div><b>خطا در باز کردن پایگاه داده:</b> ${escapeHtml(e.message || '')}<br/>مرورگر خود را به‌روز کنید یا حالت خصوصی را ببندید.</div></div>`;
    return;
  }

  // موجودی انبار هرگز منفی نمی‌ماند (منفی‌های قدیمی روی صفر متوقف می‌شوند)
  try {
    try {
      const { backfillOfficialNos } = await import('./services/salesService.js');
      const bf = await backfillOfficialNos();
      if (bf.assigned) console.log(`[boot] ${bf.assigned} فروش قدیمی شماره رسمی گرفت`);
    } catch (e) { console.warn('[boot] شماره‌گذاری فاکتورها', e); }
    try {
      const { restoreManualMojjodiEntry } = await import('./services/cashService.js');
      const rf = await restoreManualMojjodiEntry();
      if (rf.restored) console.log(`[boot] ${rf.restored} سند «موجودی صندوق» به گردش دخل برگشت`);
    } catch (e) { console.warn('[boot] برگرداندن سند موجودی صندوق', e); }
    try {
      const { ensureAccountSplit } = await import('./services/cashService.js');
      const sp = await ensureAccountSplit();
      if (sp.assigned) console.log(`[boot] تفکیک نقد/بانک روی ${sp.assigned} سند دخل اعمال شد`);
    } catch (e) { console.warn('[boot] تفکیک نقد/بانک', e); }
    try {
      const { ensurePurchaseExpenses } = await import('./services/purchaseService.js');
      const pe = await ensurePurchaseExpenses();
      if (pe.created) console.log(`[boot] ${pe.created} سند هزینهٔ خودکار برای خریدهای قبلی ساخته شد`);
    } catch (e) { console.warn('[boot] هزینه‌های خودکار خرید', e); }
    const { ensureNoNegativeStock } = await import('./services/inventoryService.js');
    await ensureNoNegativeStock();
  } catch (e) {
    console.warn('اصلاح موجودی منفی:', e);
  }

  // صندوق، تصاویر منو و هزینه‌های دوره‌ای
  try {
    await ensureInitialCash();
    await applyMenuImages();
    if (settings.recurringAuto) {
      const r = await generateRecurring(monthKey(todayJalali()));
      if (r.created.length) toast(`${toFa(r.created.length)} هزینه دوره‌ای ایجاد شد`, 'info');
    }
  } catch (e) {
    console.warn('راه‌اندازی اولیه:', e);
  }

  // نوار بالا — تاریخ امروز
  const dateEl = document.getElementById('topbar-date');
  if (dateEl) dateEl.textContent = `${fmtDateLong(todayJalali())} — ${weekdayOf(todayJalali())}`;

  // سایدبار و ناوبری
  renderSidebar();
  window.addEventListener('hashchange', () => {
    const p = pathFromHash();
    if (p !== currentPath) {
      const mod = PAGE_MODULES.find((m) => m.path === p) || dashboard;
      renderPage(mod);
    }
  });

  // دکمه‌های نوار بالا
  document.getElementById('menu-toggle')?.addEventListener('click', () => {
    document.getElementById('app')?.classList.toggle('sidebar-open');
  });
  document.getElementById('sidebar-overlay')?.addEventListener('click', () => {
    document.getElementById('app')?.classList.remove('sidebar-open');
  });
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const order = THEMES.map((t) => t.id);
    const cur = order.indexOf(getTheme());
    const next = order[(cur + 1) % order.length];
    saveTheme(next);
    const meta = THEMES.find((t) => t.id === next);
    toast(`تم «${meta?.name.split('— ')[1] || next}» فعال شد`, 'info', 1600);
    if (currentPath === 'dashboard' || currentPath === 'profitloss') {
      const mod = PAGE_MODULES.find((m) => m.path === currentPath);
      renderPage(mod);
    }
  });

  // Service Worker (آفلاین)
  registerSW();

  // دکمه نصب PWA
  setupInstallPrompt();

  // راهنمای استفاده
  document.getElementById('btn-guide')?.addEventListener('click', openGuide);

  // گارد موبایل + تطبیق با تغییر اندازه پنجره/چرخش
  syncPhoneWide();
  window.addEventListener('resize', syncPhoneWide);
  window.addEventListener('orientationchange', syncPhoneWide);

  // چیپ وضعیت پشتیبان‌گیری + پشتیبان خودکار هفتگی
  refreshBackupChip();
  document.getElementById('topbar-backup')?.addEventListener('click', () => navigate('backup'));
  window.addEventListener('aftab:backup-changed', refreshBackupChip);
  autoWeeklyBackup();

  // مسیر اولیه
  const initial = pathFromHash();
  const mod = PAGE_MODULES.find((m) => m.path === initial) || dashboard;
  await renderPage(mod);
}

/**
 * گارد موبایل: مرورگر تلفن با عرض دید >992 (حالت «نسخه دسکتاپ» یا
 * زوم-out) → کلاس phone-wide تا چیدمان موبایل (سایدبار کشویی، تک‌ستونه)
 * اجباری شود. روی دسکتاپ واقعی (نشانگر دقیق) هرگز فعال نمی‌شود.
 */
function syncPhoneWide() {
  try {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const phoneScreen = Math.min(window.screen.width, window.screen.height) <= 640;
    const wideView = window.innerWidth > 992;
    document.documentElement.classList.toggle('phone-wide', touch && phoneScreen && wideView);
  } catch { /* noop */ }
}

/** نصب PWA — نمایش دکمه فقط وقتی مرورگر اجازه نصب بدهد */
function setupInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById('btn-install')?.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    document.getElementById('btn-install')?.classList.add('hidden');
    toast('برنامه با موفقیت روی دستگاه نصب شد', 'success');
  });
  document.getElementById('btn-install')?.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') toast('در حال نصب…', 'info');
      } catch { /* noop */ }
      deferredInstallPrompt = null;
      document.getElementById('btn-install')?.classList.add('hidden');
    } else {
      toast('از منوی مرورگر گزینه «Add to Home Screen» یا «نصب برنامه» را بزنید', 'info', 5000);
    }
  });
}

/** به‌روزرسانی چیپ وضعیت پشتیبان‌گیری در نوار بالا */
export function refreshBackupChip() {
  const el = document.getElementById('topbar-backup');
  if (!el) return;
  const text = document.getElementById('topbar-backup-text');
  const last = getSettings().lastBackupAt;
  const lastDate = last ? new Date(last) : null;
  const valid = lastDate && !Number.isNaN(lastDate.getTime());
  const ageDays = valid ? Math.floor((Date.now() - lastDate.getTime()) / (24 * 3600 * 1000)) : null;
  el.classList.remove('is-fresh', 'is-stale', 'is-never');
  if (!valid) {
    el.classList.add('is-never');
    if (text) text.textContent = 'پشتیبان گرفته نشده';
    el.title = 'هنوز هیچ پشتیبانی گرفته نشده؛ برای دانلود فایل پشتیبان کلیک کنید';
    return;
  }
  const dateStr = dateToJalali(lastDate);
  const fresh = ageDays <= 7;
  el.classList.add(fresh ? 'is-fresh' : 'is-stale');
  if (text) text.textContent = fresh ? `پشتیبان: ${fmtDateShort(dateStr)}` : `پشتیبان: ${toFa(ageDays)} روز پیش`;
  el.title = fresh
    ? `آخرین پشتیبان: ${fmtDateLong(dateStr)} — برای دانلود یا بازیابی کلیک کنید`
    : `آخرین پشتیبان ${toFa(ageDays)} روز پیش بود (${fmtDateLong(dateStr)})؛ بهتر است همین حالا فایل تازه بگیرید`;
}

/** پشتیبان خودکار هفتگی: در صورت رسیدن زمان، فایل دانلود می‌شود (یا راهنمایی نشان داده می‌شود) */
async function autoWeeklyBackup() {
  try {
    const { maybeAutoWeeklyBackup } = await import('./services/backupService.js');
    const r = await maybeAutoWeeklyBackup();
    refreshBackupChip();
    if (r.created) {
      toast('پشتیبان هفتگی به‌صورت خودکار دانلود شد', 'success', 5000);
    } else if (r.reason === 'error') {
      toast('دانلود خودکار پشتیبان ممکن نشد؛ از بخش «پشتیبان‌گیری» فایل بگیرید', 'warn', 7000);
    }
  } catch (e) {
    console.warn('پشتیبان خودکار هفتگی:', e);
  }
}

/** راهنمای کاربری درون‌برنامه‌ای */
function openGuide() {
  const sections = [
    ['dashboard', 'داشبورد', 'فروش امروز با رینگ هدف، مقایسه با دیروزِ همین ساعت، سود، صندوق، هشدارهای انبار و نسیه قدیمی؛ نمودار «روند ماهانه» با تیک‌های روشن/خاموش فروش/سود/خرید/هزینه‌ها؛ نقشه‌گرمای «ساعت‌های پرفروش» و «تاریخ‌های پرفروش ماه» (گرید روزهای هر ماه بر اساس مبلغ فروش، با مرور ماه‌های گذشته)؛ تازه‌سازی دستی با دکمهٔ «تازه‌سازی».'],
    ['sales', 'ثبت فروش', 'غذا را انتخاب کنید، تعداد و تخفیف و نحوه پرداخت (نقدی/کارت/نسیه) را مشخص و ثبت کنید. «فروش دلخواه» برای اقلام خارج از منو و انتخاب دستگاه کارت‌خوان هنگام پرداخت کارت. مواد اولیه خودکار کسر می‌شود.'],
    ['invoices', 'فاکتورها', 'فهرست همه فاکتورها با جزئیات، چاپ فاکتور و دانلود PDF واحد؛ شماره فاکتور فقط عدد و پشت سرهم است؛ وضعیت تسویه یا نسیه هر سند. دکمه‌های هر ردیف حتی بعد از جست‌وجو فعال می‌مانند.'],
    ['customers', 'مشتریان', 'پروفایل مشتریان از روی فروش‌ها: مجموع خرید و طلب باقی‌مانده؛ با «ویرایش» (مداد) نام/تلفن/نشانی/کد ملی مشتری اصلاح می‌شود و اسناد فروش او هم هماهنگ می‌شوند؛ دکمهٔ «صورت‌حساب» برگهٔ رسمی بدهکاری (فاکتورهای باز + ریز اقلام + پرداخت‌ها) را چاپ/PDF می‌کند؛ با «تسویه حساب» حساب نسیه صفر می‌شود؛ حذف با دکمهٔ سطل فقط رکورد دفترچه را پاک می‌کند (اسناد فروش باقی می‌مانند).'],
    ['menu', 'مدیریت منو', 'دسته‌بندی و غذای نامحدود بسازید؛ یا از «منوی پیشنهادی» شروع کنید و ویرایش کنید.'],
    ['ingredients', 'مواد اولیه', 'هر ماده را با واحد پایه و واحدهای تبدیل تعریف کنید؛ حداقل موجودی و تاریخ انقضا بدهید.'],
    ['warehouse', 'مدیریت انبار', 'ورود/خروج دستی، ثبت ضایعات، شمارش واقعی موجودی و گردش مواد؛ هر سند دستی/ضایعات/شمارش قابل «ویرایش کامل» (انتقال به مادهٔ دیگر + تغییر مقدار/واحد/تاریخ/یادداشت) و قابل حذف است (اثرش روی انبار و میانگین دقیقاً برگردانده می‌شود). «مصرف شخصی شریک» کالا را به بهای میانگین از موجودی و از حساب شریک کسر می‌کند (بدون صندوق).'],
    ['recipes', 'دستور پخت', 'برای هر غذا مواد و مقادیر را ثبت کنید تا بهای تمام‌شده و سود خودکار محاسبه شود.'],
    ['purchases', 'خرید و تأمین‌کنندگان', 'ثبت خرید با دو روش ورود بها: قیمت واحد یا «مبلغ کل ردیف» (قیمت واحد به‌صورت دقیق تا ۴ رقم اعشار حفظ می‌شود تا رسپی و بهای تمام‌شده دقیق‌تر شود)، ورود کالا با میانگین موزون، بدهی و پرداخت تأمین‌کنندگان.'],
    ['cashbox', 'دخل و صندوق', 'گردش نقدی صندوق: ورودی‌ها و خروجی‌ها با فیلتر تاریخ.'],
    ['expenses', 'هزینه‌ها', 'ثبت هزینه‌ها با دسته دلخواه؛ «هزینه‌های روتین ماهانه» (اجاره، شارژ و…) در روز تعیین‌شده خودکار ثبت می‌شوند + جدول سود هر پرس غذا و سود خالص.'],
    ['profitloss', 'گزارش سود و زیان', 'درآمد، بهای تمام‌شده، ضایعات، هزینه‌ها و سود خالص بازه دلخواه + خروجی اکسل و PDF + «دفتر روزنامه» (همه رویدادهای مالی با ردیف‌های تعهدی و PDF چندبرگه‌ای/اکسل برای حسابدار) + «سود و زیان یک قلم منو» (ماه‌به‌ماه: تعداد فروش، تخفیف سرشکن، بهای تمام‌شده و سود/زیان هر غذا).'],
    ['proforma', 'پیش‌فاکتور', 'صدور پیش‌فاکتور برای مشتریان سازمانی/عادی: اقلام آزاد یا از منو، تخفیف، ارزش افزوده، شرایط پرداخت، شروط و پانوشت کاملاً سفارشی، شماره‌گذاری عددی پشت سرهم (سری مستقل)، چاپ/PDF رسمی برنددار و «تبدیل به فروش» (انتقال اقلام به سبد POS). تنظیمات پیش‌فرض در «تنظیمات پیش‌فاکتور» و در هر سند قابل تغییر است.'],
    ['reports', 'مرکز گزارش و خروجی', 'گزارش‌های Excel حرفه‌ای با فرمول‌های زنده + خروجی PDF رسمی A4 + خروجی CSV (جامع مدیریتی، فروش، سود و زیان، هزینه‌ها، صندوق، پرفروش‌ها، انبار، نسیه)؛ بازه و نوع گزارش دلخواه + خروجی سریع جدول‌ها با ستون‌های انتخابی.'],
    ['daily', 'گزارش روزانه', 'خلاصه کامل یک روز: فروش به تفکیک غذا، پرداخت‌ها، خرید و ضایعات.'],
    ['personnel', 'مدیریت پرسنل', 'پرسنل و حقوق ماهانه؛ پرداخت حقوق هر ماه فقط یک بار پذیرفته می‌شود.'],
    ['backup', 'پشتیبان‌گیری', 'دانلود JSON، بازیابی کامل یا ادغام، خروجی اکسل کامل و بررسی سلامت داده‌ها.'],
    ['settings', 'تنظیمات', 'نام مجموعه، تلفن/نشانی و لوگو و «مهر و امضا» (روی فاکتور رسمی و پیش‌فاکتور)، تم روشن/تاریک، کارت‌خوان‌های متعدد با نام دلخواه، موجودی ابتدای صندوق و دسته‌های هزینه.'],
  ];

  const content = document.createElement('div');
  content.innerHTML = `
    <div class="alert info mb-16">${icon('info')}<div><b>به میزینو خوش آمدید.</b> همه داده‌ها روی همین دستگاه ذخیره می‌شوند و برای انتقال بین دستگاه‌ها حتماً پشتیبان بگیرید.</div></div>

    <div class="card-title">مسیر پیشنهادی راه‌اندازی (یک‌بار)</div>
    <div class="summary-rows mb-16">
      <div class="s-row"><span class="label"><b>۱.</b> تنظیمات</span><span class="text-sm">نام مجموعه، تم و <b>موجودی ابتدای صندوق</b> را وارد کنید</span></div>
      <div class="s-row"><span class="label"><b>۲.</b> مدیریت منو</span><span class="text-sm">دسته‌ها و غذاها را بسازید یا «منوی پیشنهادی» را بزنید</span></div>
      <div class="s-row"><span class="label"><b>۳.</b> مواد اولیه + رسپی</span><span class="text-sm">مواد را تعریف و برای غذاهای پرتقاضا دستور پخت ثبت کنید</span></div>
      <div class="s-row"><span class="label"><b>۴.</b> خرید</span><span class="text-sm">اولین خرید را ثبت کنید تا کالا وارد انبار و بدهی محاسبه شود</span></div>
      <div class="s-row"><span class="label"><b>۵.</b> ثبت فروش</span><span class="text-sm">هر روز فروش‌ها را ثبت و از گزارش‌ها استفاده کنید</span></div>
    </div>

    <div class="card-title">راهنمای بخش‌ها</div>
    <div class="summary-rows mb-16">
      ${sections.map(([key, title, desc]) => `
        <div class="s-row" style="align-items:flex-start">
          <span class="label" style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-goto="${key}" type="button" style="padding:0 6px;color:var(--gold-text);font-weight:700">${escapeHtml(title)} ›</button></span>
          <span class="text-sm" style="text-align:left;flex:1">${escapeHtml(desc)}</span>
        </div>`).join('')}
    </div>

    <div class="card-title">نکات کلیدی</div>
    <div class="alert warn mb-8">${icon('alert')}<div><b>پرداخت ترکیبی:</b> در ثبت فروش می‌توانید نقدی، کارت و نسیه را با هم وارد کنید؛ جمع باید با مبلغ کل برابر باشد.</div></div>
    <div class="alert warn mb-8">${icon('alert')}<div><b>نسیه:</b> مبلغ نسیه در «طلب مشتری» می‌ماند؛ از بخش «مشتریان» با «تسویه حساب» می‌توانید کل طلب یک مشتری را یکجا دریافت و حسابش را صفر کنید.</div></div>
    <div class="alert warn mb-8">${icon('alert')}<div><b>ضایعات و شمارش:</b> از بخش انبار ثبت کنید؛ ارزش ضایعات در سود و زیان لحاظ می‌شود.</div></div>
    <div class="alert success mb-8">${icon('check')}<div><b>آفلاین:</b> پس از یک بار بازدید، برنامه بدون اینترنت هم کار می‌کند و به صفحه اصلی گوشی قابل نصب است.</div></div>
    <div class="alert info">${icon('backup')}<div><b>پشتیبانی:</b> پشتیبان خودکار هفتگی به‌صورت پیش‌فرض روشن است (فایل JSON هنگام باز شدن برنامه دانلود می‌شود). وضعیت آخرین پشتیبان همیشه در نوار بالا دیده می‌شود؛ آن را سبز نگه دارید.</div></div>`;

  const modal = openModal({ title: 'راهنمای استفاده', content, size: 'wide' });
  content.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => {
    modal.close();
    navigate(b.dataset.goto);
  }));
}

async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    // اگر نسخه‌ای از قبل فعال بوده، با تعویض کنترل‌کننده یک‌بار صفحه نو می‌شود
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });

    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    // بررسی فوری نسخه جدید (به‌جای انتظار تا ۲۴ ساعت مرورگر)
    reg.update().catch(() => {});
    // اگر نسخه جدیدی از قبل نصب و منتظر است، همان اول کار فعال شود
    if (reg.waiting && hadController) reg.waiting.postMessage({ type: 'SKIP_WAITING' });

    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw?.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('نسخه جدیدی آماده است؛ از تنظیمات می‌توانید بروزرسانی کنید', 'info', 5000);
        }
      });
    });
    // پیام فعال‌سازی فوری نسخه جدید
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'SKIP_WAITING') window.location.reload();
    });
  } catch (e) {
    console.warn('ثبت Service Worker ناموفق', e);
  }
}

/* ---------- اجرا ---------- */
if (typeof document !== 'undefined' && !globalThis.__AFTAB_TEST__) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}
