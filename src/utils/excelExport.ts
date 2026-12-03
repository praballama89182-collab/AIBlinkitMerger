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
  'TROAS',
  'AOV',
  'AOV (₹)',
  'DIRECT ROAS',
  'TOTAL ROAS',
  'DRR (UNITS/DAY)',
  'SALES DRR',
  'INV 30D DRR',
  'ACTIVE DRR',
  'MRP DRR',
  'ORDER RATE/DAY',
  'MRP ORDER RATE/DAY',
  'DOH (DAYS)',
  'TOTAL DOH (+INC)',
]);

const PCT_COLS = new Set(['ACOS', 'TACOS', 'T-ACOS', 'SHARE %']);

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
    if (PCT_COLS.has(colU)) {
      cell.value = val / 100.0;
      cell.numFmt = '0.00%';
    } else if (MONEY_COLS.has(colU)) {
      cell.value = Math.round(val);
      cell.numFmt = '#,##0';
    } else if (DECIMAL_COLS.has(colU)) {
      cell.value = Math.round(val * 100) / 100;
      cell.numFmt = '#,##0.00';
    } else {
      cell.value = Math.round(val * 100) / 100;
      cell.numFmt = Number.isInteger(val) ? '#,##0' : '#,##0.00';
    }
  } else if (typeof val === 'string' && (val.includes('%') || PCT_COLS.has(colU))) {
    const parsed = Number(val.replace(/%/g, '').trim());
    if (Number.isFinite(parsed) && val.trim() !== '') {
      cell.value = parsed / 100.0;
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

export async function styleAndExportPivot(
  table: AnyTable,
  sheetName = 'Comparison'
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    properties: { tabColor: { argb: argb('1D4ED8') } },
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const headerPrimaryFill = makeFill('1E3A8A');
  const headerSecondaryFill = makeFill('0284C7');
  const headerFontPrimary: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('FFFFFF') },
  };
  const headerFontSecondary: Partial<ExcelJS.Font> = {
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
      cell.font = headerFontPrimary;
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
    a2.font = headerFontSecondary;
    a2.alignment = alignLeft;
    a2.border = border;

    table.columns.forEach((col, idx) => {
      const cell = ws.getCell(2, idx + 2);
      cell.value = col.metric;
      cell.fill = headerSecondaryFill;
      cell.font = headerFontSecondary;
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
  } else {
    table.columns.forEach((colName, cIdx) => {
      const cell = ws.getCell(1, cIdx + 1);
      cell.value = colName;
      cell.fill = headerPrimaryFill;
      cell.font = headerFontPrimary;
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
  }

  autoFitColumns(ws, 11, 38);
  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function exportCompactMomWorkbook(
  pivotDict: Record<string, AnyTable | null | undefined>
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const headerPrimaryFill = makeFill('1E3A8A');
  const headerSecondaryFill = makeFill('0284C7');
  const headerFontPrimary: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: argb('FFFFFF') },
  };
  const headerFontSecondary: Partial<ExcelJS.Font> = {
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
  const dataFont: Partial<ExcelJS.Font> = {
    name: 'Arial',
    size: 10,
    color: { argb: argb('1E293B') },
  };
  const alignLeft: Partial<ExcelJS.Alignment> = {
    horizontal: 'left',
    vertical: 'middle',
    wrapText: true,
  };
  const alignCenter: Partial<ExcelJS.Alignment> = {
    horizontal: 'center',
    vertical: 'middle',
    wrapText: true,
  };
  const alignCenterData: Partial<ExcelJS.Alignment> = {
    horizontal: 'center',
    vertical: 'middle',
    wrapText: false,
  };
  const border = makeBorder('CBD5E1');

  for (const [sheetName, table] of Object.entries(pivotDict)) {
    if (!table || table.rows.length === 0) continue;
    const ws = wb.addWorksheet(sheetName.slice(0, 31), {
      properties: { tabColor: { argb: argb('1D4ED8') } },
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    const isKeyword =
      sheetName === 'Keyword_MoM' ||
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
        cell.font = headerFontPrimary;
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
      a2.font = headerFontSecondary;
      a2.alignment = alignLeft;
      a2.border = border;

      table.columns.forEach((col, idx) => {
        const cell = ws.getCell(2, idx + 2);
        cell.value = col.metric;
        cell.fill = headerSecondaryFill;
        cell.font = headerFontSecondary;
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
          valCell.alignment = alignCenterData;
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
    } else {
      table.columns.forEach((colName, cIdx) => {
        const cell = ws.getCell(1, cIdx + 1);
        cell.value = colName;
        cell.fill = headerPrimaryFill;
        cell.font = headerFontPrimary;
        cell.alignment = cIdx === 0 ? alignLeft : alignCenter;
        cell.border = border;
      });

      table.rows.forEach((row, rOffset) => {
        const rIdx = 2 + rOffset;
        const firstVal = table.columns.length > 0 ? String(row[table.columns[0]] ?? '').trim() : '';
        const firstLow = firstVal.toLowerCase();
        const isTotal =
          ['grand total', 'aggregate / average'].includes(firstLow) ||
          firstLow.startsWith('grand total') ||
          firstLow.startsWith('aggregate');

        table.columns.forEach((colName, cOffset) => {
          const valCell = ws.getCell(rIdx, cOffset + 1);
          valCell.alignment = cOffset === 0 ? alignLeft : alignCenterData;
          valCell.border = border;
          writeCellValue(
            valCell,
            row[colName],
            colName,
            isTotal ? totalFont : dataFont,
            isTotal ? totalFill : undefined
          );
        });
      });

      ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
    }

    ws.columns.forEach((col, idx) => {
      let maxLen = 0;
      col.eachCell?.({ includeEmpty: true }, (cell) => {
        const len = String(cell.value ?? '').length;
        if (len > maxLen) maxLen = len;
      });
      if (idx === 0) {
        const normal = Math.min(Math.max(maxLen + 2, 12), 32);
        col.width = isKeyword ? Math.max(14, Math.round(normal * 0.6 * 10) / 10) : normal;
      } else {
        col.width = Math.min(Math.max(maxLen + 2, 11), 18);
      }
    });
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
  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sheet.sheetName.slice(0, 31), {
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
