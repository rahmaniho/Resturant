/* ============================================================
   مرکز گزارش و خروجی — ساخت گزارش‌های Excel حرفه‌ای از داده‌های واقعی
   ============================================================ */

import { REPORT_TYPES, exportReport, exportReportCsv } from '../services/excelService.js';
import { icon, toast, datePickerHTML, setDateValue } from '../ui/components.js';
import {
  todayJalali, currentJalaliMonth, lastMonths, jalaliMonthRange, toEn, escapeHtml,
} from '../core/utils.js';
import { getSettings } from '../core/settings.js';

export const path = 'reports';
export const title = 'گزارش و خروجی';
export const iconKey = 'chart';

const SHEETS_OF = {
  management: ['خلاصه مدیریتی', 'روند روزانه/ماهانه', 'پرفروش‌ترین‌ها', 'ریز فروش'],
  sales: ['فروش'],
  profitloss: ['سود و زیان'],
  expenses: ['تفکیک دسته', 'ریز هزینه‌ها'],
  cashbox: ['خلاصه صندوق', 'گردش روزانه', 'ورودی‌ها', 'خروجی‌ها', 'کارت‌خوان‌ها'],
  topfoods: ['پرفروش‌ترین‌ها'],
  inventory: ['انبار'],
  debtors: ['بدهکاران'],
};

let selectedType = 'management';
const month = currentJalaliMonth();
let fromDate = month.from;
let toDate = month.to;

export async function render(root) {
  root.innerHTML = `
    <div class="page-enter">
      <div class="section-head">
        <h2>مرکز گزارش و خروجی</h2>
        <div class="spacer"></div>
        <span class="text-sm text-muted">خروجی از داده‌های واقعی برنامه — بدون هیچ داده آزمایشی</span>
      </div>

      <div class="grid-2" style="align-items:start">
        <div class="card">
          <div class="card-title">${icon('calendar')} ۱) بازه زمانی گزارش</div>
          <div class="chip-row" id="rp-presets" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
            <button class="chip" data-preset="today" type="button">امروز</button>
            <button class="chip active" data-preset="month" type="button">این ماه</button>
            <button class="chip" data-preset="last-month" type="button">ماه قبل</button>
            <button class="chip" data-preset="year" type="button">امسال</button>
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end">
            <div>
              <label class="text-sm" for="rp-from-day" style="display:block;margin-bottom:6px;color:var(--text-soft)">از تاریخ</label>
              ${datePickerHTML('rp-from', fromDate, { style: 'width:190px' })}
            </div>
            <div>
              <label class="text-sm" for="rp-to-day" style="display:block;margin-bottom:6px;color:var(--text-soft)">تا تاریخ</label>
              ${datePickerHTML('rp-to', toDate, { style: 'width:190px' })}
            </div>
          </div>
          <div class="text-sm text-muted" style="margin-top:8px">گزارش «موجودی انبار» مستقل از بازه است و موجودی لحظه‌ای را می‌سازد.</div>

          <div class="card-title" style="margin-top:18px">${icon('chart')} ۲) نوع گزارش</div>
          <div class="report-types" id="rp-types" role="radiogroup" aria-label="نوع گزارش">
            ${REPORT_TYPES.map((t) => `
              <button class="rtype${t.id === selectedType ? ' active' : ''}" data-type="${t.id}" type="button" role="radio" aria-checked="${t.id === selectedType}">
                <span class="rtype-radio" aria-hidden="true"></span>
                <span>
                  <span class="rtype-label">${escapeHtml(t.label)}</span>
                  <span class="rtype-desc">${escapeHtml(t.desc)}</span>
                </span>
              </button>`).join('')}
          </div>

          <label id="rp-charts-row" style="display:flex;align-items:center;gap:10px;margin-top:12px;cursor:pointer;font-size:13px">
            <input type="checkbox" id="rp-charts" checked style="width:17px;height:17px;accent-color:var(--green-700)" />
            <span>نمودار تحلیلی داخل گزارش درج شود <span class="text-muted">(گزارش‌های جامع/پرفروش‌ترین‌ها)</span></span>
          </label>

          <div class="report-actions">
            <button class="btn btn-gold btn-lg" id="rp-excel" type="button">${icon('excel')} دانلود فایل Excel</button>
            <button class="btn btn-outline btn-lg" id="rp-csv" type="button">دانلود CSV خام</button>
          </div>
          <div class="calc-note">${icon('info')}<span><b>قابل بازبینی حسابدار:</b> سلول‌های محاسباتی (سود، حاشیه، سهم از درآمد، ارزش انبار و جمع‌ها) با <b>فرمول واقعی Excel</b> نوشته می‌شوند؛ فریز سرستون، فیلتر هر ستون، قالب‌بندی RTL/فارسی، مبالغ تومانی و صفحه‌آرایی چاپ A4 با تکرار سرستون‌ها در هر صفحه — همه رعایت شده‌اند.</span></div>
        </div>

        <div class="card" id="rp-detail" aria-live="polite"></div>
      </div>
    </div>`;

  const detailEl = root.querySelector('#rp-detail');
  const chartsRow = root.querySelector('#rp-charts-row');

  const renderDetail = () => {
    const t = REPORT_TYPES.find((x) => x.id === selectedType);
    chartsRow.style.visibility = t.charts ? 'visible' : 'hidden';
    detailEl.innerHTML = `
      <div class="card-title">${icon('excel')} ${escapeHtml(t.label)}</div>
      <p class="text-sm" style="line-height:2;color:var(--text-soft)">${escapeHtml(t.desc)}</p>
      <div style="margin:10px 0 2px;font-size:12px;color:var(--muted)">شیت‌های داخل فایل:</div>
      <div>${(SHEETS_OF[t.id] || []).map((s) => `<span class="sheet-badge">${escapeHtml(s)}</span>`).join('')}</div>
      <hr style="border:none;border-top:1px solid var(--border);margin:14px 0" />
      <div class="card-title" style="margin-bottom:8px">${icon('check')} چه چیزهایی داخل فایل است؟</div>
      <ul class="text-sm" style="line-height:2.1;padding-right:18px;color:var(--text-soft);list-style:disc">
        <li>سربرگ برند «${escapeHtml(getBrand())}» + عنوان گزارش + تاریخ تولید</li>
        <li>بخش «خلاصه آماری» با شاخص‌های کلیدی همان گزارش</li>
        <li>جدول داده با فیلتر ستون‌ها، فریز سطر عنوان و راه‌راه خوانا</li>
        <li>ردیف جمع با فرمول <b>SUM</b> واقعی Excel</li>
        <li>مبالغ به تومان با جداکننده هزارگان و درصد با ٪ فارسی</li>
        <li>چاپ A4: محدوده چاپ، تکرار سرستون‌ها در صفحات و شماره صفحه</li>
        <li>نام فایل هوشمند: نوع گزارش + بازه + تاریخ و ساعت خروجی</li>
      </ul>
      <hr style="border:none;border-top:1px solid var(--border);margin:14px 0" />
      <div class="card-title" style="margin-bottom:8px">${icon('refresh')} خروجی سریع از جدول‌های برنامه</div>
      <p class="text-sm" style="line-height:2;color:var(--text-soft)">در همه جدول‌های برنامه (فروش، هزینه‌ها، مشتریان، موجودی و…) دکمهٔ «خروجی» بالای هر جدول، <b>همان ردیف‌های نمایان</b> — با فیلتر و جست‌وجوی فعال و ستون‌های انتخابی شما — را به Excel یا CSV می‌دهد.</p>`;
  };

  const syncPresetChips = (preset) => {
    root.querySelectorAll('#rp-presets .chip').forEach((c) => c.classList.toggle('active', c.dataset.preset === preset));
  };

  const applyPreset = (preset) => {
    const t = todayJalali();
    if (preset === 'today') { fromDate = t; toDate = t; }
    else if (preset === 'month') { const m = currentJalaliMonth(); fromDate = m.from; toDate = m.to; }
    else if (preset === 'last-month') { const lm = lastMonths(2)[0]; fromDate = lm.from; toDate = lm.to; }
    else if (preset === 'year') { const { jy } = currentJalaliMonth(); fromDate = jalaliMonthRange(jy, 1).from; toDate = jalaliMonthRange(jy, 12).to; }
    setDateValue(root, 'rp-from', fromDate);
    setDateValue(root, 'rp-to', toDate);
    syncPresetChips(preset);
  };

  root.querySelectorAll('#rp-presets .chip').forEach((chip) => {
    chip.addEventListener('click', () => applyPreset(chip.dataset.preset));
  });

  root.querySelector('#rp-from').addEventListener('change', () => { fromDate = toEn(root.querySelector('#rp-from').value).trim(); syncPresetChips(''); });
  root.querySelector('#rp-to').addEventListener('change', () => { toDate = toEn(root.querySelector('#rp-to').value).trim(); syncPresetChips(''); });

  root.querySelectorAll('#rp-types .rtype').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedType = btn.dataset.type;
      root.querySelectorAll('#rp-types .rtype').forEach((b) => {
        const on = b.dataset.type === selectedType;
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', String(on));
      });
      renderDetail();
    });
  });

  const busy = (btn, on, label) => {
    if (on) {
      btn.disabled = true;
      btn.dataset.label = btn.innerHTML;
      btn.innerHTML = `${icon('refresh')} ${escapeHtml(label)}`;
    } else {
      btn.disabled = false;
      btn.innerHTML = btn.dataset.label || btn.innerHTML;
    }
  };

  const currentRange = () => {
    const from = toEn(root.querySelector('#rp-from').value).trim();
    const to = toEn(root.querySelector('#rp-to').value).trim();
    if (selectedType !== 'inventory') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        toast('بازه را کامل انتخاب کنید (روز/ماه/سال)', 'warn');
        return null;
      }
      if (from > to) {
        toast('«از تاریخ» نباید بعد از «تا تاریخ» باشد', 'warn');
        return null;
      }
    }
    return { from, to };
  };

  const chartsOn = () => Boolean(root.querySelector('#rp-charts')?.checked);

  root.querySelector('#rp-excel').addEventListener('click', async (e) => {
    const range = currentRange();
    if (!range) return;
    const btn = e.currentTarget;
    busy(btn, true, 'در حال ساخت اکسل…');
    try {
      const { filename } = await exportReport(selectedType, { ...range, charts: chartsOn() });
      toast(`فایل «${filename}» ساخته شد`, 'success', 4200);
    } catch (err) {
      toast(err.message || 'خطا در ساخت فایل اکسل', 'error', 4500);
    } finally {
      busy(btn, false);
    }
  });

  root.querySelector('#rp-csv').addEventListener('click', async (e) => {
    const range = currentRange();
    if (!range) return;
    const btn = e.currentTarget;
    busy(btn, true, 'در حال ساخت CSV…');
    try {
      const { filename } = await exportReportCsv(selectedType, { ...range, charts: false });
      toast(`فایل «${filename}» ساخته شد`, 'success', 4200);
    } catch (err) {
      toast(err.message || 'خطا در ساخت CSV', 'error', 4500);
    } finally {
      busy(btn, false);
    }
  });

  renderDetail();
}

function getBrand() {
  try {
    return getSettings().restaurantName || 'میزینو | MIZINO';
  } catch {
    return 'میزینو | MIZINO';
  }
}
