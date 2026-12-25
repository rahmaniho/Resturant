/* ============================================================
   صفحه تنظیمات — هویت برند، ظاهر، صندوق، سیستم
   ============================================================ */

import { getSettings, saveSettings, resetSettings, saveTheme, getTheme, THEMES, THEME_FAMILIES, themeById, syncBrandLogo } from '../core/settings.js';
import { ensureInitialCash, cashBalance } from '../services/cashService.js';
import { getHistory } from '../core/db.js';
import {
  icon, toast, confirmDialog, buildTable, openModal,
  fieldText, fieldNum, fieldSelect,
} from '../ui/components.js';
import { fmtMoney, fmtDate, toFa, escapeHtml, num, todayJalali, uid } from '../core/utils.js';

export const path = 'settings';
export const title = 'تنظیمات';
export const iconKey = 'settings';

let ctx = null;

export async function render(root) {
  ctx = {
    settings: getSettings(),
    balance: await cashBalance(),
    history: await getHistory(300),
  };
  const s = ctx.settings;

  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head"><h2>تنظیمات</h2></div>

      <div class="grid-2">
        <div class="card" id="theme-settings" style="grid-column:1/-1">
          <div class="card-title">${icon('settings')} تنظیمات تم
            <div class="spacer"></div>
            <span class="hint">با انتخاب تم، تمام صفحات فوراً تغییر می‌کنند و انتخاب در همین دستگاه ذخیره می‌شود</span>
          </div>
          <div class="theme-families" id="theme-grid">
            ${THEME_FAMILIES.map((fam) => {
              const members = THEMES.filter((t) => t.family === fam.family);
              return `
              <div class="theme-family" role="radiogroup" aria-label="${escapeHtml(fam.name)}">
                <div class="theme-family-head">
                  <span class="theme-family-name">${escapeHtml(fam.name)}</span>
                  <span class="badge ${fam.badge === 'پریمیوم' ? 'gold' : ''}">${escapeHtml(fam.badge)}</span>
                  <span class="theme-family-active hint">${themeById(getTheme()).family === fam.family ? 'طرح فعال: ' + escapeHtml(themeById(getTheme()).variantName) : ''}</span>
                </div>
                <p class="theme-family-desc">${escapeHtml(fam.desc)}</p>
                <div class="theme-grid">
                  ${members.map((t) => `
                  <button type="button" class="theme-card ${getTheme() === t.id ? 'active' : ''}" data-theme-id="${t.id}" role="radio" aria-checked="${getTheme() === t.id}">
                    <span class="theme-check">${icon('check')}</span>
                    <span class="theme-preview" data-theme="${t.id}" aria-hidden="true">
                      <span class="tp-shell">
                        <span class="tp-side"><i class="on"></i><i></i><i></i><i></i><i></i></span>
                        <span class="tp-main">
                          <span class="tp-bar"></span>
                          <span class="tp-kpi"><span class="tp-kpi-label"></span><span class="tp-kpi-value"></span></span>
                          <span class="tp-chart" aria-hidden="true"><svg viewBox="0 0 120 26" preserveAspectRatio="none"><polyline points="2,21 22,15 40,18 58,9 78,13 98,5 118,10" fill="none" stroke="var(--gold-500)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/></svg></span>
                          <span class="tp-row"><span class="tp-btn"></span><span class="tp-input"></span></span>
                        </span>
                      </span>
                    </span>
                    <span class="theme-meta">
                      <span class="theme-name">${escapeHtml(t.variantName)}${t.variant === 'light' ? ' <span class="badge">روشن</span>' : ' <span class="badge solid">تیره</span>'}</span>
                      <span class="theme-desc">${escapeHtml(t.desc)}</span>
                    </span>
                  </button>`).join('')}
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>
        <div class="card">
          <div class="card-title">${icon('settings')} هویت و ظاهر</div>
          <div class="form-grid">
            <div class="field">
              <label for="set-name">نام مجموعه</label>
              <input class="input" id="set-name" value="${escapeHtml(s.restaurantName)}" />
            </div>
            <div class="field">
              <label for="set-phone">تلفن (روی فاکتور)</label>
              <input class="input" id="set-phone" dir="ltr" value="${escapeHtml(s.restaurantPhone || '')}" placeholder="021-…" />
            </div>
            <div class="field">
              <label for="set-address">نشانی (روی فاکتور)</label>
              <input class="input" id="set-address" value="${escapeHtml(s.restaurantAddress || '')}" placeholder="استان، شهر، خیابان" />
            </div>
            <div class="field">
              <label for="set-national">شناسه ملی (فاکتور رسمی)</label>
              <input class="input" id="set-national" dir="ltr" value="${escapeHtml(s.nationalId || '')}" placeholder="10xxxxxxxxxx" />
            </div>
            <div class="field">
              <label for="set-economic">کد اقتصادی (فاکتور رسمی)</label>
              <input class="input" id="set-economic" dir="ltr" value="${escapeHtml(s.economicCode || '')}" placeholder="411xxxxxxxxx" />
            </div>
            <div class="field">
              <label for="set-expiry">هشدار انقضا (روز قبل از تاریخ)</label>
              <input class="input num" id="set-expiry" dir="ltr" value="${toFa(s.expiryAlertDays)}" inputmode="decimal" />
            </div>
            <div class="field">
              <label>&nbsp;</label>
              <label class="checkbox-row"><input type="checkbox" id="set-lowstock" ${s.lowStockAlerts ? 'checked' : ''} /> نمایش هشدار کمبود موجودی</label>
            </div>
            <div class="field" style="grid-column:1/-1">
              <label>لوگوی مجموعه (چاپ فاکتور و سربرگ گزارش‌ها)</label>
              <div class="flex" style="gap:10px;align-items:center;flex-wrap:wrap">
                <img id="logo-preview" src="${escapeHtml(s.restaurantLogo || './icons/logo.png')}" alt=""
                     style="width:48px;height:48px;border-radius:10px;object-fit:cover;border:1px solid var(--border,#ccc);background:#fff" />
                <input type="file" id="set-logo" accept="image/*" class="input" style="max-width:250px;padding:7px" />
                <button class="btn btn-ghost btn-sm" id="logo-clear" type="button">${icon('trash')} حذف لوگو</button>
              </div>
              <span class="hint">تصویر خودکار کوچک می‌شود و فقط روی همین دستگاه می‌ماند؛ در فاکتور چاپی و PDF گزارش‌ها استفاده می‌شود.</span>
            </div>
            <div class="field" style="grid-column:1/-1">
              <label>مهر و امضای مجموعه (فاکتور رسمی و پیش‌فاکتور)</label>
              <div class="flex" style="gap:10px;align-items:center;flex-wrap:wrap">
                ${s.restaurantStamp
                  ? `<img id="stamp-preview" src="${escapeHtml(s.restaurantStamp)}" alt="مهر و امضا"
                     style="max-height:72px;max-width:190px;object-fit:contain;border:1px dashed var(--border,#ccc);border-radius:10px;background:#fff;padding:4px" />`
                  : '<span id="stamp-empty" class="text-muted text-sm" style="border:1px dashed var(--border,#ccc);border-radius:10px;padding:14px 18px">بدون مهر و امضا</span>'}
                <input type="file" id="set-stamp" accept="image/*" class="input" style="max-width:250px;padding:7px" />
                <button class="btn btn-ghost btn-sm" id="stamp-clear" type="button">${icon('trash')} حذف مهر و امضا</button>
              </div>
              <span class="hint">تصویر مهر/امضا (ترجیحاً PNG با پس‌زمینهٔ شفاف)؛ هنگام چاپ یا PDF فاکتور رسمی و پیش‌فاکتور روی بخش «امضا و مهر فروشنده» چاپ می‌شود.</span>
            </div>
          </div>
          <button class="btn btn-primary mt-16" id="save-appearance" type="button">ذخیره تنظیمات</button>
        </div>

        <div class="card">
          <div class="card-title">${icon('chart')} هدف فروش روزانه</div>
          <div class="form-grid">
            <div class="field" style="grid-column:1/-1">
              <label for="set-goal">هدف فروش هر روز (تومان)</label>
              <input class="input num" id="set-goal" dir="ltr" value="${s.dailySalesGoal ? fmtMoney(s.dailySalesGoal) : ''}" placeholder="۱۰٬۰۰۰٬۰۰۰" inputmode="decimal" />
              <span class="hint">رینگ پیشرفت روزانه روی داشبورد با این مبلغ پر می‌شود. خالی یا صفر = بدون رینگ</span>
            </div>
          </div>
          <div class="flex mt-16">
            <button class="btn btn-primary" id="save-goal" type="button">ذخیره هدف</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title">${icon('wallet')} صندوق</div>
          <div class="form-grid">
            <div class="field">
              <label for="set-cash">موجودی ابتدای صندوق (تومان)</label>
              <input class="input num" id="set-cash" dir="ltr" value="${fmtMoney(s.initialCash)}" inputmode="decimal" />
              <span class="hint">پس از ذخیره، یک سند «سرمایه اولیه» در صندوق ثبت می‌شود</span>
            </div>
            <div class="field">
              <label>مانده فعلی صندوق</label>
              <input class="input" value="${fmtMoney(ctx.balance)} تومان" disabled />
            </div>
          </div>
          <div class="flex mt-16">
            <button class="btn btn-primary" id="save-cash" type="button">ذخیره و ثبت</button>
            <label class="checkbox-row"><input type="checkbox" id="set-recurring" ${s.recurringAuto ? 'checked' : ''} /> ایجاد خودکار هزینه‌های دوره‌ای هنگام باز شدن برنامه</label>
            <label class="checkbox-row"><input type="checkbox" id="set-backup-auto" ${s.backupAutoWeekly !== false ? 'checked' : ''} /> پشتیبان‌گیری خودکار هفتگی (دانلود فایل پشتیبان، هنگام باز شدن برنامه هر ۷ روز)</label>
          </div>
        </div>
      </div>

      <div class="card mt-16">
        <div class="card-title">${icon('wallet')} کارتخوان‌ها
          <div class="spacer"></div>
          <button class="btn btn-outline btn-sm" id="add-terminal" type="button">${icon('plus')} کارتخوان</button>
        </div>
        <div class="text-sm text-muted" style="margin-bottom:10px">در هنگام ثبت فروش با پرداخت کارت، می‌توانید دستگاه را انتخاب کنید؛ نام آن روی فاکتور و در صندوق ثبت می‌شود.</div>
        <div id="term-list" class="flex flex-wrap" style="gap:8px;align-items:center">
          ${(s.cardTerminals || []).map((tm) => `
            <span class="flex term-row" style="gap:6px;align-items:center;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:6px 8px">
              <input class="input term-name" data-id="${escapeHtml(tm.id)}" value="${escapeHtml(tm.name)}" style="width:160px;padding:6px 10px;font-size:13px" />
              <button class="btn btn-ghost btn-sm term-del" data-id="${escapeHtml(tm.id)}" type="button" title="حذف" style="padding:6px">${icon('trash')}</button>
            </span>`).join('') || '<span class="text-muted text-sm">کارتخوانی ثبت نشده؛ با دکمه بالا اضافه کنید</span>'}
        </div>
      </div>

      <div class="card mt-16">
        <div class="card-title">${icon('expense')} دسته‌های هزینه
          <div class="spacer"></div>
          <button class="btn btn-outline btn-sm" id="add-exp-cat" type="button">${icon('plus')} دسته</button>
        </div>
        <div class="flex flex-wrap" style="gap:8px" id="exp-cats">
          ${(s.expenseCategories || []).map((c) => `<span class="badge" style="padding:6px 12px">${escapeHtml(c)}</span>`).join('') || '<span class="text-muted text-sm">بدون دسته</span>'}
        </div>
      </div>

      <div class="card mt-16">
        <div class="card-title">${icon('refresh')} سیستم</div>
        <div class="flex flex-wrap">
          <button class="btn btn-outline" id="btn-update-sw" type="button">${icon('refresh')} بروزرسانی برنامه (Service Worker)</button>
          <button class="btn btn-outline" id="btn-history" type="button">${icon('eye')} تاریخچه تغییرات (${toFa(ctx.history.length)})</button>
          <button class="btn btn-danger-outline btn-outline" id="btn-reset-settings" type="button">بازنشانی تنظیمات</button>
        </div>
      </div>

      <div class="card mt-16" id="history-card">
        <div class="card-title">${icon('eye')} تاریخچه تغییرات اخیر</div>
        <div id="history-box"><div class="text-muted text-sm">برای نمایش، دکمه «تاریخچه تغییرات» را بزنید</div></div>
      </div>
    </div>`;

  root.querySelectorAll('.theme-card').forEach((card) => {
    card.addEventListener('click', () => {
      const id = card.getAttribute('data-theme-id');
      saveTheme(id);
      const meta = themeById(id);
      root.querySelectorAll('.theme-card').forEach((c) => {
        const on = c.getAttribute('data-theme-id') === id;
        c.classList.toggle('active', on);
        c.setAttribute('aria-checked', String(on));
      });
      const cur = themeById(getTheme());
      root.querySelectorAll('.theme-family').forEach((famEl, i) => {
        const fam = THEME_FAMILIES[i];
        const tag = famEl.querySelector('.theme-family-active');
        if (tag && fam) tag.textContent = fam.family === cur.family ? `طرح فعال: ${cur.variantName}` : '';
      });
      toast(`${meta.variantName} «${meta.familyName}» فعال شد`, 'success');
    });
  });

  root.querySelector('#save-appearance').addEventListener('click', () => {
    saveSettings({
      restaurantName: root.querySelector('#set-name').value.trim() || 'صبحانه‌سرای آفتاب',
      restaurantPhone: root.querySelector('#set-phone').value.trim(),
      restaurantAddress: root.querySelector('#set-address').value.trim(),
      nationalId: root.querySelector('#set-national')?.value.trim() || '',
      economicCode: root.querySelector('#set-economic')?.value.trim() || '',
      expiryAlertDays: Math.max(0, num(root.querySelector('#set-expiry').value, 7)),
      lowStockAlerts: root.querySelector('#set-lowstock').checked,
    });
    document.querySelector('.brand-title').textContent = getSettings().restaurantName;
    document.title = `${getSettings().restaurantName} | میزینو`;
    syncBrandLogo();
    toast('تنظیمات ذخیره شد');
  });

  /* ---------- مهر و امضای مجموعه ---------- */
  root.querySelector('#set-stamp')?.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('یک فایل تصویری انتخاب کنید', 'warn'); return; }
    try {
      const dataUrl = await resizeImage(file, 400, true);
      saveSettings({ restaurantStamp: dataUrl });
      toast('مهر و امضا ذخیره شد و روی فاکتورها چاپ می‌شود');
      await render(document.getElementById('page'));
    } catch {
      toast('خواندن تصویر ممکن نشد؛ فایل دیگری انتخاب کنید', 'error');
    }
  });
  root.querySelector('#stamp-clear')?.addEventListener('click', async () => {
    if (!getSettings().restaurantStamp) { toast('مهر و امضایی ثبت نشده', 'info'); return; }
    saveSettings({ restaurantStamp: null });
    toast('مهر و امضا حذف شد');
    await render(document.getElementById('page'));
  });

  /* ---------- لوگوی مجموعه ---------- */
  root.querySelector('#set-logo')?.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('یک فایل تصویری انتخاب کنید', 'warn'); return; }
    try {
      const dataUrl = await resizeImage(file, 300);
      saveSettings({ restaurantLogo: dataUrl });
      syncBrandLogo();
      toast('لوگو ذخیره شد و روی فاکتورها اعمال می‌شود');
      await render(document.getElementById('page'));
    } catch {
      toast('خواندن تصویر ممکن نشد؛ فایل دیگری انتخاب کنید', 'error');
    }
  });
  root.querySelector('#logo-clear')?.addEventListener('click', async () => {
    if (!getSettings().restaurantLogo) { toast('لوگویی ثبت نشده', 'info'); return; }
    saveSettings({ restaurantLogo: null });
    syncBrandLogo();
    toast('لوگو حذف شد');
    await render(document.getElementById('page'));
  });

  root.querySelector('#save-goal')?.addEventListener('click', () => {
    const goal = Math.max(0, Math.round(num(root.querySelector('#set-goal').value, 0)));
    saveSettings({ dailySalesGoal: goal });
    toast(goal ? 'هدف فروش روزانه ذخیره شد' : 'هدف فروش روزانه حذف شد');
    render(root);
  });

  root.querySelector('#save-cash').addEventListener('click', async () => {
    try {
      const amount = Math.round(num(root.querySelector('#set-cash').value, 0));
      if (amount < 0) throw new Error('مبلغ نمی‌تواند منفی باشد');
      saveSettings({ initialCash: amount, recurringAuto: root.querySelector('#set-recurring').checked, backupAutoWeekly: root.querySelector('#set-backup-auto').checked });
      const entry = await ensureInitialCash();
      toast(entry ? 'موجودی ابتدای صندوق ثبت شد' : 'تنظیمات صندوق ذخیره شد');
      await render(root);
    } catch (e) { toast(e.message, 'error'); }
  });

  root.querySelector('#add-exp-cat').addEventListener('click', () => {
    const content = document.createElement('div');
    content.innerHTML = fieldText({ id: 'ec-name', label: 'نام دسته هزینه' });
    const modal = openModal({
      title: 'دسته هزینه جدید', content,
      footer: `<button class="btn btn-primary" data-save type="button">افزودن</button><button class="btn btn-ghost" data-cancel type="button">انصراف</button>`,
    });
    modal.foot.querySelector('[data-cancel]').addEventListener('click', modal.close);
    modal.foot.querySelector('[data-save]').addEventListener('click', () => {
      const name = content.querySelector('#ec-name').value.trim();
      if (!name) return;
      const list = getSettings().expenseCategories || [];
      if (!list.includes(name)) saveSettings({ expenseCategories: [...list, name] });
      modal.close();
      toast('افزوده شد');
      render(root);
    });
  });

  root.querySelector('#add-terminal').addEventListener('click', async () => {
    const list = [...(getSettings().cardTerminals || [])];
    list.push({ id: uid('term'), name: `کارتخوان ${toFa(list.length + 1)}` });
    saveSettings({ cardTerminals: list });
    toast('کارتخوان افزوده شد؛ نام را ویرایش کنید');
    await render(root);
  });

  root.querySelectorAll('.term-name').forEach((inp) => inp.addEventListener('change', () => {
    const list = [...(getSettings().cardTerminals || [])];
    const tm = list.find((x) => x.id === inp.dataset.id);
    if (!tm) return;
    const name = inp.value.trim();
    if (!name) { inp.value = tm.name; toast('نام کارتخوان خالی نمی‌ماند', 'warn'); return; }
    tm.name = name;
    saveSettings({ cardTerminals: list });
    toast('نام کارتخوان ذخیره شد');
  }));

  root.querySelectorAll('.term-del').forEach((b) => b.addEventListener('click', async () => {
    const list = [...(getSettings().cardTerminals || [])];
    const tm = list.find((x) => x.id === b.dataset.id);
    if (!tm) return;
    const ok = await confirmDialog(`کارتخوان «${tm.name}» حذف شود؟ فروش‌های قبلی که با این دستگاه ثبت شده‌اند دست‌نخورده می‌مانند.`, { danger: true, confirmText: 'حذف' });
    if (!ok) return;
    saveSettings({ cardTerminals: list.filter((x) => x.id !== b.dataset.id) });
    toast('کارتخوان حذف شد');
    await render(root);
  }));

  root.querySelector('#btn-update-sw').addEventListener('click', async () => {
    try {
      if (!('serviceWorker' in navigator)) { toast('Service Worker در این مرورگر پشتیبانی نمی‌شود', 'warn'); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) { toast('Service Worker هنوز ثبت نشده؛ صفحه را یک بار باز و بسته کنید', 'warn'); return; }
      await reg.update();
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        toast('نسخه جدید فعال شد؛ صفحه تازه می‌شود', 'success');
        setTimeout(() => window.location.reload(), 700);
      } else {
        toast('برنامه در آخرین نسخه است', 'info');
      }
    } catch (e) { toast(e.message, 'error'); }
  });

  root.querySelector('#btn-history').addEventListener('click', () => {
    const box = root.querySelector('#history-box');
    if (!ctx.history.length) { box.innerHTML = '<div class="text-muted text-sm">هنوز تغییری ثبت نشده</div>'; return; }
    const table = buildTable({
      columns: [
        { key: 'atText', label: 'زمان' },
        { key: 'entityLabel', label: 'بخش' },
        { key: 'actionLabel', label: 'عملیات' },
        { key: 'note', label: 'شرح' },
      ],
      rows: ctx.history.map((h) => ({
        ...h,
        atText: new Date(h.ts).toLocaleString('fa-IR'),
        entityLabel: entityLabel(h.entity),
        actionLabel: actionLabel(h.action),
        note: h.note || (h.after?.name || h.before?.name || h.entityId || ''),
      })),
      searchKeys: ['entityLabel', 'actionLabel', 'note'],
      excel: { filename: `history-${todayJalali()}`, sheetName: 'تاریخچه' },
    });
    box.innerHTML = '';
    box.appendChild(table);
  });

  root.querySelector('#btn-reset-settings').addEventListener('click', async () => {
    const ok = await confirmDialog('تنظیمات به حالت پیش‌فرض بازنشانی شود؟ داده‌ها دست‌نخورده می‌مانند.', { danger: true, confirmText: 'بازنشانی' });
    if (!ok) return;
    resetSettings();
    saveTheme('light');
    toast('تنظیمات بازنشانی شد');
    setTimeout(() => window.location.reload(), 600);
  });
}

function entityLabel(e) {
  const map = {
    categories: 'دسته‌بندی', foods: 'غذا', ingredients: 'ماده اولیه',
    suppliers: 'تأمین‌کننده', purchases: 'خرید', recipes: 'رسپی',
    sales: 'فروش', movements: 'گردش انبار', expenses: 'هزینه',
    expenseTemplates: 'قالب هزینه', cashEntries: 'صندوق', counts: 'شمارش',
    staff: 'پرسنل', history: 'تاریخچه', backup: 'پشتیبان', menu: 'منو',
  };
  return map[e] || e;
}

function actionLabel(a) {
  const map = { create: 'ایجاد', update: 'ویرایش', delete: 'حذف', import: 'بازیابی', system: 'سیستم' };
  return map[a] || a;
}

/** کوچک‌سازی تصویر لوگو (حداکثر عرض maxW) و تبدیل به dataURL */
function resizeImage(file, maxW, keepAlpha = false) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read-failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode-failed'));
      img.onload = () => {
        try {
          const scale = Math.min(1, maxW / Math.max(1, img.width));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) { reject(new Error('canvas-unavailable')); return; }
          if (!keepAlpha) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          } else {
            ctx.drawImage(img, 0, 0, w, h); // پس‌زمینهٔ شفاف حفظ می‌شود
            resolve(canvas.toDataURL('image/png'));
          }
        } catch (err) { reject(err); }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
