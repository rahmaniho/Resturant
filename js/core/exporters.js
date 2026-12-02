/* ============================================================
   خروجی‌ها — اکسل (SheetJS) و PDF (jsPDF + html2canvas)
   ============================================================ */

import { downloadBlob, escapeHtml, toFa } from './utils.js';

/**
 * خروجی اکسل از یک جدول
 * @param {string} filename
 * @param {string} sheetName
 * @param {Array<{key:string,label:string}>} columns
 * @param {Array<object>} rows
 */
export function exportTableExcel(filename, sheetName, columns, rows) {
  const XLSX = window.XLSX;
  if (!XLSX) throw new Error('کتابخانه اکسل بارگذاری نشده است');
  const data = rows.map((r) => {
    const o = {};
    for (const c of columns) o[c.label] = r[c.key] == null ? '' : r[c.key];
    return o;
  });
  const ws = data.length
    ? XLSX.utils.json_to_sheet(data)
    : XLSX.utils.aoa_to_sheet(columns.map((c) => [c.label]) .concat([columns.map(() => '')]));
  ws['!cols'] = columns.map((c) => ({ wch: Math.max(12, Math.min(34, (c.label || '').length + 14)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, (sheetName || 'Sheet').slice(0, 28));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

/**
 * خروجی PDF از یک عنصر DOM (متن فارسی از طریق رندر مرورگر شکل می‌گیرد)
 * @param {HTMLElement} element
 * @param {string} filename
 * @param {{title?:string, subtitle?:string, landscape?:boolean}} opts
 */
/**
 * چیدمان یک تصویر روی یک برگه A4.
 * حالت پیش‌فرض: «همه در یک صفحه» — اگر ارتفاع طبیعی از برگه بیشتر شود،
 * تصویر به‌اندازه‌ای کوچک می‌شود که کامل در یک صفحه جا شود (بدون بریدگی).
 * خروجی خالص و قابل تست است.
 */
export function pdfPageLayout(imgW, imgH, {
  pageW = 210, pageH = 297, margin = 8, fitPage = true,
} = {}) {
  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2;
  const naturalH = (imgH * availW) / imgW;

  if (!fitPage) {
    const pages = Math.max(1, Math.ceil(naturalH / availH));
    return { x: margin, y: margin, w: availW, h: naturalH, scale: 1, pages };
  }
  if (naturalH <= availH) {
    return { x: margin, y: margin, w: availW, h: naturalH, scale: 1, pages: 1 };
  }
  const k = availH / naturalH;
  const w = availW * k;
  return { x: margin + (availW - w) / 2, y: margin, w, h: availH, scale: k, pages: 1 };
}

/**
 * خروجی PDF از یک عنصر DOM.
 * @param {{title?:string, subtitle?:string, landscape?:boolean, width?:number,
 *          margin?:number, scale?:number, fitPage?:boolean}} opts
 * fitPage پیش‌فرض true است: کل محتوا در یک برگه جا داده می‌شود و هرگز
 * وسط جدول/ردیف بریده نمی‌شود.
 */
export async function exportElementPdf(element, filename, opts = {}) {
  const jsPDF = window.jspdf?.jsPDF;
  if (!jsPDF) throw new Error('کتابخانه PDF بارگذاری نشده است');

  const width = Math.round(opts.width || element.getBoundingClientRect().width || 794);
  const landscape = !!opts.landscape;
  const fitPage = opts.fitPage !== false;

  const probe = new jsPDF({ orientation: landscape ? 'l' : 'p', unit: 'mm', format: 'a4' });
  const pageW = probe.internal.pageSize.getWidth();
  const pageH = probe.internal.pageSize.getHeight();
  const margin = opts.margin == null ? 8 : opts.margin;

  // اندازه واقعی محتوا (پیش از رندر) تا نسبت جا شدن در صفحه معلوم شود
  const naturalH = element.offsetHeight || 1;
  const layoutGuess = pdfPageLayout(width, naturalH, { pageW, pageH, margin, fitPage });
  // اگر قرار است کوچک شود، رزولوشن رندر را بالا می‌بریم تا چاپ تیز بماند
  const autoScale = layoutGuess.scale < 1 ? Math.min(4, Math.max(2, 2 / layoutGuess.scale)) : undefined;

  const canvas = await renderElementToCanvas(element, { width, scale: opts.scale || autoScale });
  const layout = pdfPageLayout(canvas.width, canvas.height, { pageW, pageH, margin, fitPage });

  const pdf = new jsPDF({ orientation: landscape ? 'l' : 'p', unit: 'mm', format: 'a4', compress: true });
  const imgData = canvas.toDataURL('image/jpeg', 0.95);

  if (layout.pages <= 1) {
    pdf.addImage(imgData, 'JPEG', layout.x, layout.y, layout.w, layout.h);
  } else {
    // حالت چندصفحه‌ای (اگر صریحاً fitPage:false خواسته شود)
    let heightLeft = layout.h;
    let position = margin;
    pdf.addImage(imgData, 'JPEG', layout.x, position, layout.w, layout.h);
    heightLeft -= pageH - margin * 2;
    while (heightLeft > 0) {
      position = heightLeft - layout.h + margin;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', layout.x, position, layout.w, layout.h);
      heightLeft -= pageH - margin * 2;
    }
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
  return { pages: layout.pages, scale: layout.scale };
}

/**
 * رندر عنصر به canvas با «موتور چیدمان خود مرورگر» (SVG + foreignObject).
 * دلیل: html2canvas متن فارسی را حرف‌به‌حرف می‌کشد و بلندی خط را غلط
 * محاسبه می‌کند (نویسه‌ها به هم می‌ریزند و متن جابه‌جا می‌شود). روش
 * foreignObject همان چیزی را که در چاپ می‌بینید رندر می‌کند.
 * اگر html-to-image در دسترس نباشد، به html2canvas برمی‌گردیم.
 */
export async function renderElementToCanvas(element, { width = 794, scale } = {}) {
  if (typeof document.fonts?.ready?.then === 'function') {
    await Promise.race([
      document.fonts.ready.catch(() => {}),
      new Promise((r) => setTimeout(r, 2000)),
    ]);
  }
  const ratio = scale || Math.min(3, Math.max(2, window.devicePixelRatio || 2));
  const htmlToImage = window.htmlToImage;

  // عنصر موقتاً به یک نگه‌دارنده بیرون از دید منتقل می‌شود تا
  // (۱) در جریان عادی چیدمان باشد و (۲) چیزی از صفحه پرش نکند.
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;background:#fff;z-index:-1;pointer-events:none`;
  const parent = element.parentNode;
  const next = element.nextSibling;
  const prevCss = element.style.cssText;

  host.appendChild(element);
  document.body.appendChild(host);
  element.style.position = 'static';
  element.style.right = 'auto';
  element.style.left = 'auto';
  element.style.top = 'auto';
  element.style.margin = '0';
  element.style.width = `${width}px`;
  element.style.maxWidth = 'none';

  try {
    if (htmlToImage?.toCanvas) {
      return await htmlToImage.toCanvas(element, {
        width,
        height: element.offsetHeight,
        pixelRatio: ratio,
        backgroundColor: '#ffffff',
        cacheBust: false,
        style: { margin: '0' },
      });
    }
    const html2canvas = window.html2canvas;
    if (!html2canvas) throw new Error('کتابخانه ساخت PDF بارگذاری نشده است');
    element.classList.add('pdf-capture');
    try {
      return await html2canvas(element, {
        scale: ratio,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: Math.max(element.scrollWidth + 80, 900),
        windowHeight: element.scrollHeight + 80,
      });
    } finally {
      element.classList.remove('pdf-capture');
    }
  } finally {
    element.style.cssText = prevCss;
    if (parent) {
      if (next && next.parentNode === parent) parent.insertBefore(element, next);
      else parent.appendChild(element);
    }
    host.remove();
  }
}

/**
 * سند گزارش «تمیز» برای PDF: صفحه سفید، متن مشکی، جدول‌های اختصاصی همان گزارش
 * (نه اسکرین‌شات صفحه برنامه).
 *
 * cfg: {
 *   title, subtitle?, range?, brand?, logo?,
 *   blocks: Array<
 *     {type:'kpis', items:[{label, value}]},
 *     {type:'table', title?, columns:[{label, align?:'num'|'center'}], rows:Array<Array<string>>, totals?:Array<string>},
 *     {type:'note', text},
 *     {type:'text', text}
 *   >
 * }
 * @returns {HTMLElement} عنصر آماده (باید append و سپس حذف شود)
 */
export function buildReportDocument(cfg) {
  const brand = cfg.brand || 'صبحانه‌سرای آفتاب';
  const logo = cfg.logo || './icons/logo.png';
  const wrap = document.createElement('div');
  wrap.className = 'report-doc';
  wrap.style.cssText = 'background:#fff;color:#111;width:794px;padding:22px 26px;box-sizing:border-box';

  const cellCls = (a) => (a === 'num' ? 'rdoc-num' : a === 'center' ? 'rdoc-center' : 'rdoc-right');

  const blockHtml = (b) => {
    if (b.type === 'kpis') {
      return `<table class="rdoc-table rdoc-kpis">
        <tbody><tr>
          ${b.items.map((k) => `<td>
            <div class="rdoc-kpi-label">${escapeHtml(k.label)}</div>
            <div class="rdoc-kpi-value">${escapeHtml(String(k.value))}</div>
          </td>`).join('')}
        </tr></tbody>
      </table>`;
    }
    if (b.type === 'table') {
      return `${b.title ? `<div class="rdoc-sec">${escapeHtml(b.title)}</div>` : ''}
      <table class="rdoc-table">
        <thead><tr>
          ${b.columns.map((c) => `<th class="${cellCls(c.align)}">${escapeHtml(c.label)}</th>`).join('')}
        </tr></thead>
        <tbody>
          ${b.rows.map((r) => `<tr>${r.map((c, i) => `<td class="${cellCls(b.columns[i]?.align)}">${escapeHtml(c == null ? '' : String(c))}</td>`).join('')}</tr>`).join('')}
          ${b.totals ? `<tr class="rdoc-total">${b.totals.map((c, i) => `<td class="${cellCls(b.columns[i]?.align)}">${escapeHtml(c == null ? '' : String(c))}</td>`).join('')}</tr>` : ''}
        </tbody>
      </table>`;
    }
    if (b.type === 'note') {
      return `<div class="rdoc-note">${escapeHtml(b.text)}</div>`;
    }
    if (b.type === 'text') {
      return `<div class="rdoc-text">${escapeHtml(b.text)}</div>`;
    }
    return '';
  };

  wrap.innerHTML = `
    <style>
      /* قالب گزارش — فشرده و منسجم برای جا شدن کامل در یک برگه A4 */
      .report-doc, .report-doc * { box-sizing: border-box; }
      .report-doc { font-family: Vazirmatn, Tahoma, sans-serif; direction: rtl; color: #111; }
      .rdoc-head { display: flex; align-items: center; gap: 10px; border-bottom: 2.5px solid #0f3d2e; padding-bottom: 7px; }
      .rdoc-logo { width: 40px; height: 40px; border-radius: 9px; object-fit: cover; background: #fff; border: 1px solid #ddd; flex: none; }
      .rdoc-brand { font-size: 14px; font-weight: 800; color: #0f3d2e; line-height: 1.4; }
      .rdoc-sub { font-size: 10px; color: #555; margin-top: 1px; }
      .rdoc-meta { text-align: left; font-size: 9.5px; color: #555; line-height: 1.6; flex: none; }
      .rdoc-title { font-size: 15.5px; font-weight: 800; color: #0f3d2e; text-align: center; margin: 8px 0 6px; }
      .rdoc-sec {
        font-size: 11.5px; font-weight: 800; color: #0f3d2e; margin: 9px 0 4px;
        border-right: 3px solid #0f3d2e; padding-right: 6px; line-height: 1.5;
        break-inside: avoid; page-break-after: avoid;
      }
      .rdoc-table { width: 100%; border-collapse: collapse; margin: 0 0 2px; break-inside: avoid; page-break-inside: avoid; }
      .rdoc-table th {
        background: #0f3d2e; color: #fff; font-size: 10px; font-weight: 700;
        padding: 4px 6px; border: 1px solid #0f3d2e; line-height: 1.5;
      }
      .rdoc-table td {
        border: 1px solid #c9c4b6; padding: 3.5px 6px; font-size: 10.5px; line-height: 1.6;
        color: #111; font-variant-numeric: tabular-nums;
      }
      .rdoc-table tbody tr:nth-child(even) td { background: #faf9f5; }
      .rdoc-total td { background: #efe8d8 !important; font-weight: 800; }
      .rdoc-right { text-align: right; }
      .rdoc-center { text-align: center; }
      .rdoc-num { text-align: center; direction: ltr; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .rdoc-kpis td { padding: 6px 8px !important; text-align: center !important; }
      .rdoc-kpi-label { font-size: 10px; color: #444; }
      .rdoc-kpi-value { font-size: 12.5px; font-weight: 800; color: #0f3d2e; margin-top: 2px; direction: ltr; }
      .rdoc-note {
        font-size: 9.5px; color: #444; border: 1px dashed #a9a294; border-radius: 6px;
        padding: 5px 8px; margin-top: 8px; line-height: 1.7; break-inside: avoid;
      }
      .rdoc-text { font-size: 10.5px; line-height: 1.8; margin: 5px 0; }
      .rdoc-foot {
        margin-top: 9px; border-top: 1px solid #bbb; padding-top: 5px;
        font-size: 9px; color: #666; display: flex; justify-content: space-between; gap: 8px;
      }
      @media print {
        .report-doc { padding: 0 !important; width: 100% !important; }
        .rdoc-table, .rdoc-sec, .rdoc-note, .rdoc-kpis { break-inside: avoid; page-break-inside: avoid; }
        @page { size: A4; margin: 9mm; }
      }
    </style>

    <div class="rdoc-head">
      <img class="rdoc-logo" src="${escapeHtml(logo)}" alt="" />
      <div style="flex:1">
        <div class="rdoc-brand">${escapeHtml(brand)}</div>
        <div class="rdoc-sub">${escapeHtml(cfg.subtitle || 'گزارش رسمی')}</div>
      </div>
      <div class="rdoc-meta">
        ${cfg.range ? `<div>${escapeHtml(cfg.range)}</div>` : ''}
        <div>تاریخ گزارش: ${escapeHtml(shamsiToday())}</div>
      </div>
    </div>
    <div class="rdoc-title">${escapeHtml(cfg.title || '')}</div>
    ${(cfg.blocks || []).map(blockHtml).join('')}
    <div class="rdoc-foot">
      <span>${escapeHtml(brand)} — صادرشده از میزینو</span>
      <span>${escapeHtml(cfg.footer || `ساعت تولید: ${new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}`)}</span>
    </div>`;
  return wrap;
}

/**
 * خروجی PDF یک سند گزارش تمیز (سفید/مشکی + جدول‌ها)
 */
export async function exportReportPdf(cfg, filename) {
  const doc = buildReportDocument(cfg);
  doc.style.position = 'fixed';
  doc.style.right = '-20000px';
  doc.style.top = '0';
  document.body.appendChild(doc);
  try {
    // fitPage: کل گزارش در یک برگه A4، بدون شکستن به صفحه بعد
    await exportElementPdf(doc, filename, { width: 794, margin: 7, fitPage: true });
  } finally {
    doc.remove();
  }
}

/** تاریخ شمسی امروز به‌صورت متن (برای سربرگ گزارش‌ها) */
function shamsiToday() {
  try {
    return new Date().toLocaleDateString('fa-IR');
  } catch { return ''; }
}

/**
 * چاپ مستقیم یک «برگه گزارش» در مرورگر، طوری که کل برگه در یک صفحه A4 جا شود.
 * (همان محاسبه‌ای که برای PDF استفاده می‌شود، فقط با بزرگ‌نمایی CSS)
 */
export async function printSheet(element, { width = 794, margin = 8 } = {}) {
  if (!element) throw new Error('برگه گزارش یافت نشد');
  const clone = element.cloneNode(true);
  clone.id = 'print-root';
  clone.classList.add('print-sheet');
  clone.style.cssText = `width:${width}px;max-width:none;background:#fff;color:#111;margin:0 auto;padding:0;box-shadow:none`;
  document.body.appendChild(clone);
  try {
    if (typeof document.fonts?.ready?.then === 'function') {
      await Promise.race([document.fonts.ready.catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    }
    // در چاپ، ۱px = 1/96 اینچ؛ اندازه کاغذ را به px تبدیل می‌کنیم.
    // مرورگرها معمولاً حاشیه پیش‌فرض خودشان (~۱۲mm) را هم اعمال می‌کنند،
    // پس با حاشیه محافظه‌کارانه حساب می‌کنیم تا هرگز صفحه دوم نسازد.
    const mmToPx = (mm) => (mm / 25.4) * 96;
    const safeMargin = Math.max(margin, 12);
    const availW = mmToPx(210 - safeMargin * 2);
    const availH = mmToPx(297 - safeMargin * 2);
    const h = clone.offsetHeight || 1;
    const scale = Math.min(1, (availW - 4) / width, (availH - 8) / h);
    if (scale < 1) clone.style.zoom = String(Number(scale.toFixed(4)));
    if (typeof window.print === 'function') window.print();
    return { scale, pages: 1 };
  } finally {
    clone.remove();
  }
}

/**
 * ساخت جدول موقت در DOM برای خروجی PDF
 * @param {{title:string, subtitle?:string, head:string[], rows:Array<Array<string|number>>, totals?:Array<string|number>}} cfg
 */
export function buildPdfSheet(cfg) {
  const wrap = document.createElement('div');
  wrap.className = 'export-sheet';
  wrap.style.position = 'fixed';
  wrap.style.right = '-10000px';
  wrap.style.top = '0';
  wrap.style.width = '794px';
  wrap.style.background = '#fff';
  wrap.style.fontFamily = "'Vazirmatn', Tahoma, sans-serif";
  wrap.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0f3d2e;padding-bottom:10px;margin-bottom:14px">
      <div>
        <h3 style="font-size:20px;color:#0f3d2e">${escapeHtml(cfg.title)}</h3>
        <div style="font-size:12px;color:#666">${escapeHtml(cfg.subtitle || '')}</div>
      </div>
      <div style="font-size:11px;color:#888;text-align:left">${escapeHtml(brand)}<br/>${toFa(new Date().toLocaleDateString('fa-IR'))}</div>
    </div>
    <table class="data" style="min-width:0">
      <thead><tr>${cfg.head.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
      <tbody>
        ${(cfg.rows || []).map((r) => `<tr>${r.map((c, i) => `<td class="${i > 0 ? 'num' : ''}">${escapeHtml(c == null ? '' : String(c))}</td>`).join('')}</tr>`).join('')}
        ${cfg.totals ? `<tr style="background:#efe8d8;font-weight:800">${cfg.totals.map((c, i) => `<td class="${i > 0 ? 'num' : ''}">${escapeHtml(c == null ? '' : String(c))}</td>`).join('')}</tr>` : ''}
      </tbody>
    </table>
    <div style="margin-top:14px;font-size:11px;color:#888">تاریخ تولید گزارش: ${toFa(new Date().toLocaleString('fa-IR'))}</div>
  `;
  document.body.appendChild(wrap);
  return wrap;
}
