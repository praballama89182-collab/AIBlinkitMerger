import ExcelJS from 'exceljs';
import type { AnyTable, DataRow } from '../types/analytics';

const MONEY_COLS = new Set([
  'SPENDS',
  'SPEND',
  'AD SALES',
  'SALES',
  'TOTAL SALES',
  'OVERALL SALES',
  'OV SALES',
  'ORGANIC SALES (₹)',
  'OVERALL SALES (₹)',
  'SALES REVENUE (₹)',
  'GROSS SALES (₹)',
  'SALES (₹)',
  'ESTIMATED BUDGET CONSUMED',
  'DIRECT SALES',
  'INDIRECT SALES',
  'GROSS_SALES',
  'TOTAL_AD_SALES',
  'MRP SALES (₹)',
]);

const DECIMAL_COLS = new Set([
  'CPM',
  'ROAS',
  'AD ROAS',
  'BLENDED ROAS',
  'TROAS',
  'AOV',
  'AOV (₹)',
  'CPA',
  'CPA (₹)',
  'DIRECT ROAS',
  'TOTAL ROAS',
  'DRR',
  'DRR (UNITS/DAY)',
  'SALES DRR',
  'INV 30D DRR',
  'ACTIVE DRR',
  'MRP DRR',
  'ORDER RATE/DAY',
  'MRP ORDER RATE/DAY',
  'DOH (DAYS)',
  'REGIONAL DOH',
  'TOTAL DOH (+INC)',
  'NET COVER (+INC)',
  'HALO RATIO',
]);

const MVP_COLS = new Set(['AVG MVP', 'MOST VIEWED POSITION']);

const PCT_COLS = new Set([
  'ACOS',
  'TACOS',
  'T-ACOS',
  'SHARE %',
  'SPEND SHARE %',
  'ORGANIC SHARE %',
  'AD SHARE %',
  'DEMAND SHARE %',
  'STOCK SHARE %',
  'ALLOCATION GAP %',
  'CTR %',
  'ATC %',
]);

export interface ExportKpiItem {
  label: string;
  value: string | number;
  note?: string;
}

export interface CapturedChartSnapshot {
  title: string;
  png: Uint8Array;
  width: number;
  height: number;
}

export interface RichChartExportSpec {
  sheetName: string;
  title: string;
  columns: string[];
  rows: DataRow[];
  snapshot?: CapturedChartSnapshot | null;
}

function argb(hex: string): string {
  return `FF${hex.replace('#', '').toUpperCase()}`;
}

function makeFill(hex: string): ExcelJS.Fill {
  return {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: argb(hex) },
  };
}

function makeBorder(hex = 'CBD5E1'): Partial<ExcelJS.Borders> {
  const side: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: argb(hex) } };
  return { top: side, left: side, bottom: side, right: side };
}

function writeCellValue(
  cell: ExcelJS.Cell,
  val: unknown,
  colName: string,
  font: Partial<ExcelJS.Font>,
  fill?: ExcelJS.Fill
) {
  cell.font = font;
  if (fill) cell.fill = fill;
  const colU = String(colName).toUpperCase().trim();

  if (val === null || val === undefined || (typeof val === 'number' && Number.isNaN(val))) {
    cell.value = null;
    return;
  }

  if (typeof val === 'number' && Number.isFinite(val)) {
    if (MVP_COLS.has(colU)) {
      const mvpRounded = Math.round((val + Number.EPSILON) * 10) / 10;
      cell.value = mvpRounded;
      cell.numFmt = Math.abs(mvpRounded - Math.round(mvpRounded)) < 1e-6 ? '#,##0' : '#,##0.0';
      return;
    }
    const rounded = Math.round((val + Number.EPSILON) * 100) / 100;
    if (PCT_COLS.has(colU)) {
      cell.value = rounded / 100.0;
      cell.numFmt = '0.00%';
    } else if (MONEY_COLS.has(colU)) {
      cell.value = rounded;
      cell.numFmt = Math.abs(rounded - Math.round(rounded)) < 1e-6 ? '#,##0' : '#,##0.00';
    } else if (DECIMAL_COLS.has(colU)) {
      cell.value = rounded;
      cell.numFmt = '#,##0.00';
    } else {
      cell.value = rounded;
      cell.numFmt = Math.abs(rounded - Math.round(rounded)) < 1e-6 ? '#,##0' : '#,##0.00';
    }
  } else if (typeof val === 'string' && (val.trim().endsWith('%') || PCT_COLS.has(colU))) {
    const parsed = Number(val.replace(/%/g, '').replace(/,/g, '').trim());
    if (Number.isFinite(parsed) && val.trim() !== '') {
      const rounded = Math.round((parsed + Number.EPSILON) * 100) / 100;
      cell.value = rounded / 100.0;
      cell.numFmt = '0.00%';
    } else {
      cell.value = val;
    }
  } else {
    cell.value = val as ExcelJS.CellValue;
  }
}

function autoFitColumns(ws: ExcelJS.Worksheet, minWidth = 11, maxWidth = 36) {
  ws.columns.forEach((col) => {
    let maxLen = minWidth;
    col.eachCell?.({ includeEmpty: true }, (cell) => {
      const len = String(cell.value ?? '').length;
      if (len + 2 > maxLen) maxLen = len + 2;
    });
    col.width = Math.min(Math.max(maxLen, minWidth), maxWidth);
  });
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\\/*?:[\]]/g, '_').trim() || 'Sheet';
  let base = cleaned.slice(0, 31);
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let counter = 2;
  while (counter < 99) {
    const suffix = `_${counter}`;
    const cand = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    if (!used.has(cand)) {
      used.add(cand);
      return cand;
    }
    counter += 1;
  }
  used.add(base);
  return base;
}

function populateStyledAnyTableWorksheet(
  ws: ExcelJS.Worksheet,
  table: AnyTable,
  sheetKey = ''
) {
  const headerPrimaryFill = makeFill('1E3A8A');
  const headerSecondaryFill = makeFill('0284C7');
  const headerFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('FFFFFF') },
  };
  const indexFill = makeFill('F8FAFC');
  const indexFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('1E3A8A') },
  };
  const totalFill = makeFill('DBEAFE');
  const totalFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('1E3A8A') },
  };
  const regionFill = makeFill('E0F2FE');
  const regionFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('0369A1') },
  };
  const cityFill = makeFill('EFF6FF');
  const cityFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('1D4ED8') },
  };
  const dataFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    color: { argb: argb('1E293B') },
  };
  const alignCenter: Partial<ExcelJS.Alignment> = {
    horizontal: 'center',
    vertical: 'middle',
    wrapText: false,
  };
  const alignLeft: Partial<ExcelJS.Alignment> = {
    horizontal: 'left',
    vertical: 'middle',
    wrapText: false,
  };
  const border = makeBorder('CBD5E1');

  const isKeyword =
    sheetKey === 'Keyword_MoM' ||
    (table.kind === 'multi' &&
      ['KEYWORD', 'SEARCH TERM', 'TARGETING VALUE'].includes(table.indexName.trim().toUpperCase()));

  if (table.kind === 'multi') {
    const a1 = ws.getCell(1, 1);
    a1.value = '';
    a1.fill = headerPrimaryFill;
    a1.border = border;

    let currentCol = 2;
    for (const month of table.months) {
      const subCount = table.columns.filter((c) => c.month === month).length;
      if (subCount > 1) {
        ws.mergeCells(1, currentCol, 1, currentCol + subCount - 1);
      }
      const cell = ws.getCell(1, currentCol);
      cell.value = month;
      cell.fill = headerPrimaryFill;
      cell.font = headerFont;
      cell.alignment = alignCenter;
      for (let c = currentCol; c < currentCol + subCount; c++) {
        ws.getCell(1, c).border = border;
        ws.getCell(1, c).fill = headerPrimaryFill;
      }
      currentCol += subCount;
    }

    const a2 = ws.getCell(2, 1);
    a2.value = table.indexName;
    a2.fill = headerSecondaryFill;
    a2.font = headerFont;
    a2.alignment = alignLeft;
    a2.border = border;

    table.columns.forEach((col, idx) => {
      const cell = ws.getCell(2, idx + 2);
      cell.value = col.metric;
      cell.fill = headerSecondaryFill;
      cell.font = headerFont;
      cell.alignment = alignCenter;
      cell.border = border;
    });

    table.rows.forEach((row, rOffset) => {
      const rIdx = 3 + rOffset;
      const isTotal = ['grand total', 'aggregate / average'].includes(
        row.indexValue.trim().toLowerCase()
      );
      const idxCell = ws.getCell(rIdx, 1);
      idxCell.value = row.indexValue;
      idxCell.fill = isTotal ? totalFill : indexFill;
      idxCell.font = isTotal ? totalFont : indexFont;
      idxCell.alignment = alignLeft;
      idxCell.border = border;

      table.columns.forEach((col, cOffset) => {
        const valCell = ws.getCell(rIdx, cOffset + 2);
        valCell.alignment = alignCenter;
        valCell.border = border;
        writeCellValue(
          valCell,
          row.values[col.key],
          col.metric,
          isTotal ? totalFont : dataFont,
          isTotal ? totalFill : undefined
        );
      });
    });

    ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 2 }];
    ws.columns.forEach((col, idx) => {
      let maxLen = 0;
      col.eachCell?.({ includeEmpty: true }, (cell) => {
        const len = String(cell.value ?? '').length;
        if (len > maxLen) maxLen = len;
      });
      if (idx === 0) {
        const normal = Math.min(Math.max(maxLen + 2, 12), 34);
        col.width = isKeyword ? Math.max(14, Math.round(normal * 0.65 * 10) / 10) : normal;
      } else {
        col.width = Math.min(Math.max(maxLen + 2, 11), 20);
      }
    });
  } else {
    table.columns.forEach((colName, cIdx) => {
      const cell = ws.getCell(1, cIdx + 1);
      cell.value = colName;
      cell.fill = headerPrimaryFill;
      cell.font = headerFont;
      cell.alignment = cIdx === 0 ? alignLeft : alignCenter;
      cell.border = border;
    });

    table.rows.forEach((row, rOffset) => {
      const rIdx = 2 + rOffset;
      const firstVal = table.columns.length > 0 ? String(row[table.columns[0]] ?? '').trim() : '';
      const firstLow = firstVal.toLowerCase();
      const isGrandTotal =
        firstLow === 'grand total' ||
        firstLow === 'aggregate / average' ||
        firstLow.startsWith('grand total') ||
        firstLow.startsWith('aggregate');
      const isRegion = firstVal.startsWith('📍');
      const isCity = firstVal.startsWith('🏙️') || firstVal.trimStart().startsWith('🏙️');

      table.columns.forEach((colName, cOffset) => {
        const valCell = ws.getCell(rIdx, cOffset + 1);
        valCell.alignment = cOffset === 0 ? alignLeft : alignCenter;
        valCell.border = border;

        let font = dataFont;
        let fill: ExcelJS.Fill | undefined;
        if (isGrandTotal) {
          font = totalFont;
          fill = totalFill;
        } else if (isRegion) {
          font = regionFont;
          fill = regionFill;
        } else if (isCity) {
          font = cityFont;
          fill = cityFill;
        }
        writeCellValue(valCell, row[colName], colName, font, fill);
      });
    });

    ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
    autoFitColumns(ws, 11, 38);
  }
}

export async function captureSvgElementToPng(
  svgEl: SVGSVGElement
): Promise<CapturedChartSnapshot | null> {
  try {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

    const vb = svgEl.viewBox?.baseVal;
    const rect = svgEl.getBoundingClientRect();
    const rawW = vb && vb.width > 0 ? vb.width : Math.max(480, rect.width || 720);
    const rawH = vb && vb.height > 0 ? vb.height : Math.max(240, rect.height || 300);

    clone.setAttribute('width', String(rawW));
    clone.setAttribute('height', String(rawH));
    clone.style.fontFamily = 'Arial, Helvetica, sans-serif';

    const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bgRect.setAttribute('x', '0');
    bgRect.setAttribute('y', '0');
    bgRect.setAttribute('width', String(rawW));
    bgRect.setAttribute('height', String(rawH));
    bgRect.setAttribute('fill', '#FFFFFF');
    clone.insertBefore(bgRect, clone.firstChild);

    const serialized = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const pngBytes = await new Promise<Uint8Array | null>((resolve) => {
      const img = new Image();
      const timeoutId = window.setTimeout(() => {
        URL.revokeObjectURL(url);
        resolve(null);
      }, 2500);

      img.onload = () => {
        window.clearTimeout(timeoutId);
        try {
          const scale = 2;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(rawW * scale);
          canvas.height = Math.round(rawH * scale);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            async (blob) => {
              URL.revokeObjectURL(url);
              if (!blob) {
                resolve(null);
                return;
              }
              const buf = await blob.arrayBuffer();
              resolve(new Uint8Array(buf));
            },
            'image/png',
            1.0
          );
        } catch {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };

      img.onerror = () => {
        window.clearTimeout(timeoutId);
        URL.revokeObjectURL(url);
        resolve(null);
      };

      img.src = url;
    });

    if (!pngBytes) return null;
    return {
      title: '',
      png: pngBytes,
      width: Math.round(rawW),
      height: Math.round(rawH),
    };
  } catch {
    return null;
  }
}

export async function captureSvgChartsInContainer(
  containerEl: HTMLElement | null
): Promise<CapturedChartSnapshot[]> {
  if (!containerEl) return [];
  const holders = Array.from(
    containerEl.querySelectorAll<HTMLElement>('[data-export-chart-title]')
  );
  const snapshots: CapturedChartSnapshot[] = [];

  for (const holder of holders) {
    const title = holder.getAttribute('data-export-chart-title') || 'Chart';
    const svg = holder.querySelector('svg');
    if (!svg) continue;
    const snap = await captureSvgElementToPng(svg);
    if (snap) {
      snapshots.push({
        ...snap,
        title,
      });
    }
  }
  return snapshots;
}

export async function exportRichSectionWorkbook(opts: {
  title: string;
  subtitle?: string;
  kpis?: ExportKpiItem[];
  charts?: RichChartExportSpec[];
  tables?: Record<string, AnyTable | null | undefined>;
  visualSnapshots?: CapturedChartSnapshot[];
}): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const usedNames = new Set<string>();
  const border = makeBorder('CBD5E1');
  const headerPrimaryFill = makeFill('1E3A8A');
  const headerSecondaryFill = makeFill('0284C7');
  const stripeFill = makeFill('F8FAFC');
  const headerFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('FFFFFF') },
  };
  const titleFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 13,
    bold: true,
    color: { argb: argb('1E3A8A') },
  };
  const boldDataFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('0F172A') },
  };
  const dataFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    color: { argb: argb('1E293B') },
  };

  // 1. Overview KPIs sheet (when KPI metrics exist)
  if (opts.kpis && opts.kpis.length > 0) {
    const ws = wb.addWorksheet(sanitizeSheetName('Overview_KPIs', usedNames), {
      properties: { tabColor: { argb: argb('1E3A8A') } },
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    ws.mergeCells(1, 1, 1, 3);
    const titleCell = ws.getCell(1, 1);
    titleCell.value = opts.title;
    titleCell.font = titleFont;
    titleCell.alignment = { horizontal: 'left', vertical: 'middle' };

    if (opts.subtitle) {
      ws.mergeCells(2, 1, 2, 3);
      const subCell = ws.getCell(2, 1);
      subCell.value = opts.subtitle;
      subCell.font = { name: 'Arial', size: 9.5, color: { argb: argb('64748B') } };
    }

    const headerRow = opts.subtitle ? 4 : 3;
    ['KPI METRIC', 'VALUE', 'DETAILS / CONTEXT'].forEach((h, idx) => {
      const c = ws.getCell(headerRow, idx + 1);
      c.value = h;
      c.fill = headerPrimaryFill;
      c.font = headerFont;
      c.alignment = { horizontal: idx === 1 ? 'center' : 'left', vertical: 'middle' };
      c.border = border;
    });

    opts.kpis.forEach((k, idx) => {
      const r = headerRow + 1 + idx;
      const fill = idx % 2 === 1 ? stripeFill : undefined;

      const c1 = ws.getCell(r, 1);
      c1.value = k.label;
      c1.font = boldDataFont;
      if (fill) c1.fill = fill;
      c1.alignment = { horizontal: 'left', vertical: 'middle' };
      c1.border = border;

      const c2 = ws.getCell(r, 2);
      writeCellValue(c2, k.value, k.label, boldDataFont, fill);
      c2.alignment = { horizontal: 'center', vertical: 'middle' };
      c2.border = border;

      const c3 = ws.getCell(r, 3);
      c3.value = k.note || '';
      c3.font = dataFont;
      if (fill) c3.fill = fill;
      c3.alignment = { horizontal: 'left', vertical: 'middle' };
      c3.border = border;
    });

    ws.views = [{ state: 'frozen', ySplit: headerRow }];
    ws.getColumn(1).width = 34;
    ws.getColumn(2).width = 24;
    ws.getColumn(3).width = 48;
  }

  // 2. Charts with underlying series + embedded PNG images
  if (opts.charts && opts.charts.length > 0) {
    for (const ch of opts.charts) {
      if (ch.rows.length === 0 && !ch.snapshot) continue;
      const ws = wb.addWorksheet(sanitizeSheetName(ch.sheetName, usedNames), {
        properties: { tabColor: { argb: argb('0284C7') } },
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
      });

      const colSpan = Math.max(3, ch.columns.length);
      ws.mergeCells(1, 1, 1, colSpan);
      const tCell = ws.getCell(1, 1);
      tCell.value = ch.title;
      tCell.font = titleFont;
      tCell.alignment = { horizontal: 'left', vertical: 'middle' };

      if (ch.columns.length > 0 && ch.rows.length > 0) {
        ch.columns.forEach((colName, cIdx) => {
          const c = ws.getCell(3, cIdx + 1);
          c.value = colName;
          c.fill = headerSecondaryFill;
          c.font = headerFont;
          c.alignment = { horizontal: cIdx === 0 ? 'left' : 'center', vertical: 'middle' };
          c.border = border;
        });

        ch.rows.forEach((row, rIdx) => {
          const excelRow = 4 + rIdx;
          const fill = rIdx % 2 === 1 ? stripeFill : undefined;
          ch.columns.forEach((colName, cIdx) => {
            const cell = ws.getCell(excelRow, cIdx + 1);
            cell.border = border;
            cell.alignment = { horizontal: cIdx === 0 ? 'left' : 'center', vertical: 'middle' };
            writeCellValue(cell, row[colName], colName, dataFont, fill);
          });
        });

        ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 3 }];
        autoFitColumns(ws, 12, 34);
      }

      if (ch.snapshot && ch.snapshot.png.byteLength > 0) {
        const imgId = wb.addImage({
          buffer: ch.snapshot.png as unknown as ExcelJS.Buffer,
          extension: 'png',
        });
        const startRowZeroBased = ch.rows.length > 0 ? ch.rows.length + 5 : 2;
        const targetW = Math.min(820, Math.max(540, ch.snapshot.width));
        const ratio = ch.snapshot.height > 0 ? ch.snapshot.height / ch.snapshot.width : 0.42;
        ws.addImage(imgId, {
          tl: { col: 0, row: startRowZeroBased },
          ext: { width: targetW, height: Math.round(targetW * ratio) },
        });
      }
    }
  }

  // 3. Any extra rendered SVG snapshots (e.g. Pie charts or Regional bar charts) on a dedicated Visuals tab
  if (opts.visualSnapshots && opts.visualSnapshots.length > 0) {
    const ws = wb.addWorksheet(sanitizeSheetName('Chart_Snapshots', usedNames), {
      properties: { tabColor: { argb: argb('0891B2') } },
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    let cursorRow = 1;
    for (const snap of opts.visualSnapshots) {
      ws.mergeCells(cursorRow, 1, cursorRow, 8);
      const tCell = ws.getCell(cursorRow, 1);
      tCell.value = snap.title || 'Chart Visual';
      tCell.font = titleFont;
      cursorRow += 1;

      const imgId = wb.addImage({
        buffer: snap.png as unknown as ExcelJS.Buffer,
        extension: 'png',
      });
      const targetW = Math.min(780, Math.max(480, snap.width));
      const ratio = snap.height > 0 ? snap.height / snap.width : 0.5;
      const targetH = Math.round(targetW * ratio);
      ws.addImage(imgId, {
        tl: { col: 0, row: cursorRow - 1 },
        ext: { width: targetW, height: targetH },
      });
      // Advance cursor (~20px per Excel row)
      cursorRow += Math.max(14, Math.ceil(targetH / 20) + 2);
    }
  }

  // 4. Tables
  if (opts.tables) {
    for (const [sheetKey, tbl] of Object.entries(opts.tables)) {
      if (!tbl || tbl.rows.length === 0) continue;
      const ws = wb.addWorksheet(sanitizeSheetName(sheetKey, usedNames), {
        properties: { tabColor: { argb: argb('1D4ED8') } },
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
      });
      populateStyledAnyTableWorksheet(ws, tbl, sheetKey);
    }
  }

  if (wb.worksheets.length === 0) {
    wb.addWorksheet('Summary').getCell(1, 1).value = 'No Data Available';
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function styleAndExportPivot(
  table: AnyTable,
  sheetName = 'Comparison'
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    properties: { tabColor: { argb: argb('1D4ED8') } },
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  populateStyledAnyTableWorksheet(ws, table, sheetName);
  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function exportCompactMomWorkbook(
  pivotDict: Record<string, AnyTable | null | undefined>
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();

  for (const [sheetName, table] of Object.entries(pivotDict)) {
    if (!table || table.rows.length === 0) continue;
    const ws = wb.addWorksheet(sanitizeSheetName(sheetName, used), {
      properties: { tabColor: { argb: argb('1D4ED8') } },
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });
    populateStyledAnyTableWorksheet(ws, table, sheetName);
  }

  if (wb.worksheets.length === 0) {
    const ws = wb.addWorksheet('Sheet1');
    ws.getCell(1, 1).value = 'No Data';
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

function populateStyledRawWorksheet(
  ws: ExcelJS.Worksheet,
  columns: string[],
  rows: DataRow[]
) {
  const headerFill = makeFill('1E3A8A');
  const headerFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('FFFFFF') },
  };
  const stripeFill = makeFill('F8FAFC');
  const dataFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    color: { argb: argb('1E293B') },
  };
  const border = makeBorder('CBD5E1');

  if (columns.length === 0) return;

  columns.forEach((colName, cIdx) => {
    const cell = ws.getCell(1, cIdx + 1);
    cell.value = colName;
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = border;
  });

  rows.forEach((row, rOffset) => {
    const rIdx = 2 + rOffset;
    const isStriped = rOffset % 2 === 1;
    columns.forEach((colName, cOffset) => {
      const valCell = ws.getCell(rIdx, cOffset + 1);
      valCell.border = border;
      valCell.alignment = {
        horizontal: typeof row[colName] === 'number' ? 'right' : 'left',
        vertical: 'middle',
      };
      writeCellValue(
        valCell,
        row[colName],
        colName,
        dataFont,
        isStriped ? stripeFill : undefined
      );
    });
  });

  ws.views = [{ state: 'frozen', ySplit: 1 }];
  autoFitColumns(ws, 12, 36);
}

export async function convertDataframeToExcelDownload(
  columns: string[],
  rows: DataRow[],
  sheetName = 'Sheet1'
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    properties: { tabColor: { argb: argb('1D4ED8') } },
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  populateStyledRawWorksheet(ws, columns, rows);
  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function exportMultiSheetWorkbook(
  sheets: Array<{ sheetName: string; columns: string[]; rows: DataRow[] }>
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sanitizeSheetName(sheet.sheetName, used), {
      properties: { tabColor: { argb: argb('1D4ED8') } },
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    populateStyledRawWorksheet(ws, sheet.columns, sheet.rows);
  }
  if (wb.worksheets.length === 0) {
    wb.addWorksheet('Sheet1').getCell(1, 1).value = 'No Data';
  }
  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export function triggerExcelDownload(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
