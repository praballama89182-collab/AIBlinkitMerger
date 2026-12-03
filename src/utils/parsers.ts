import * as XLSX from 'xlsx';
import type {
  AdRow,
  DataRow,
  ParsedAdDataset,
  ParsedSalesDataset,
  SalesRow,
} from '../types/analytics';

const MONTH_NAMES_UPPER = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

const EXCLUDED_AD_SHEETS = new Set([
  'consolidated_master',
  'summary',
  'overall',
  'ads dump',
  'overall dump',
]);

export function parseRobustNumeric(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function parseFlexibleDate(val: unknown): Date | null {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    // Excel serial date (days since 1899-12-30)
    if (val > 20000 && val < 80000) {
      const utcDays = Math.floor(val - 25569);
      const d = new Date(utcDays * 86400 * 1000);
      if (!Number.isNaN(d.getTime())) {
        return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      }
    }
    return null;
  }

  const s = String(val).trim();
  if (!s || ['nan', 'none', 'na', 'n/a', 'nat'].includes(s.toLowerCase())) return null;

  // YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) return dt;
  }

  // MM/DD/YYYY or DD/MM/YYYY (matching pandas dayfirst=False default for slash dates)
  const slashMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s.*)?$/);
  if (slashMatch) {
    let p1 = Number(slashMatch[1]);
    let p2 = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (y < 100) y += 2000;
    // Pandas dayfirst=False tries month first; if p1 > 12, swap to DD/MM
    if (p1 > 12 && p2 <= 12) {
      const tmp = p1;
      p1 = p2;
      p2 = tmp;
    }
    if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) {
      const dt = new Date(y, p1 - 1, p2);
      if (!Number.isNaN(dt.getTime())) return dt;
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return null;
}

export function formatDateYmd(dt: Date | null): string | null {
  if (!dt || Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateSlash(dt: Date | null): string | null {
  if (!dt || Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

export function getMonthUpper(dt: Date | null): string | null {
  if (!dt || Number.isNaN(dt.getTime())) return null;
  return MONTH_NAMES_UPPER[dt.getMonth()] ?? null;
}

function stripFileExt(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

function isNaString(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  const cleaned = String(val).trim().toUpperCase();
  return ['NA', 'N/A', 'NAN', 'NONE', ''].includes(cleaned);
}

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function sheetToColumnsAndRows(ws: XLSX.WorkSheet): { columns: string[]; rows: DataRow[] } {
  const rowsRaw = XLSX.utils.sheet_to_json<DataRow>(ws, {
    defval: null,
    raw: true,
  });
  if (rowsRaw.length === 0) {
    const aoa = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1 });
    const header = Array.isArray(aoa[0])
      ? aoa[0].map((c, idx) => (c !== null && c !== undefined && String(c).trim() !== '' ? String(c).trim() : `Unnamed: ${idx}`))
      : [];
    return { columns: header, rows: [] };
  }
  const colSet = new Set<string>();
  for (const r of rowsRaw) {
    for (const k of Object.keys(r)) {
      colSet.add(k);
    }
  }
  return { columns: Array.from(colSet), rows: rowsRaw };
}

async function readWorkbookFromFile(file: File): Promise<XLSX.WorkBook> {
  const buffer = await file.arrayBuffer();
  return XLSX.read(buffer, { type: 'array', cellDates: false, raw: true });
}

export async function parseSalesFiles(files: File[]): Promise<ParsedSalesDataset> {
  const allRows: SalesRow[] = [];
  const colSet = new Set<string>();
  const errors: string[] = [];

  for (const sFile of files) {
    try {
      const wb = await readWorkbookFromFile(sFile);
      const sheetsToRead = sFile.name.toLowerCase().endsWith('.csv')
        ? [wb.SheetNames[0]].filter(Boolean)
        : wb.SheetNames;

      for (const sName of sheetsToRead) {
        const ws = wb.Sheets[sName];
        if (!ws) continue;
        const { columns, rows } = sheetToColumnsAndRows(ws);
        columns.forEach((c) => colSet.add(c));
        for (const r of rows) {
          allRows.push(r as SalesRow);
        }
      }
    } catch (err: any) {
      errors.push(`Error reading sales file ${sFile.name}: ${err?.message || String(err)}`);
    }
  }

  if (allRows.length === 0) {
    return { masterSalesDf: [], columns: Array.from(colSet), errors };
  }

  const cols = Array.from(colSet);
  const dateCand = ['Order Date', 'date', 'Date', 'ORDER_DATE'].find((c) => cols.includes(c)) ?? null;
  const grossCand =
    ['Total Gross Bill Amount', 'Gross Amount', 'Total Amount', 'Bill Amount'].find((c) => cols.includes(c)) ?? null;
  const qtyCand = ['Quantity', 'Qty', 'Units'].find((c) => cols.includes(c)) ?? null;

  for (const row of allRows) {
    if (dateCand) {
      const dt = parseFlexibleDate(row[dateCand]);
      row._sales_dt = dt;
      row.Month = getMonthUpper(dt) || '';
      row.Date_str = formatDateYmd(dt) || '';
      row.Day = dt ? dt.getDate() : null;
    } else {
      row._sales_dt = null;
      row.Month = '';
      row.Date_str = '';
      row.Day = null;
    }

    row._gross_amt = grossCand ? parseRobustNumeric(row[grossCand]) : 0.0;
    row._qty = qtyCand ? parseRobustNumeric(row[qtyCand]) : 1.0;
  }

  return {
    masterSalesDf: allRows,
    columns: cols,
    errors,
  };
}

export async function parseAdFiles(files: File[]): Promise<ParsedAdDataset> {
  const rawFilesDict: ParsedAdDataset['rawFilesDict'] = {};
  const consolidatedRawTabsTemp: Record<string, { colSet: Set<string>; rows: DataRow[] }> = {};
  const consolidatedFrames: Array<{ tabName: string; columns: string[]; rows: DataRow[] }> = [];
  const errors: string[] = [];

  for (const file of files) {
    const fileLower = file.name.toLowerCase();
    const fallbackMonthName = stripFileExt(file.name).toUpperCase();
    rawFilesDict[file.name] = {};

    try {
      const wb = await readWorkbookFromFile(file);
      let sheetsToProcess: string[];
      if (fileLower.endsWith('.csv')) {
        sheetsToProcess = wb.SheetNames.slice(0, 1);
      } else {
        const rawSheets = wb.SheetNames.length > 1 ? wb.SheetNames.slice(1) : wb.SheetNames;
        sheetsToProcess = rawSheets.filter(
          (s) => !EXCLUDED_AD_SHEETS.has(s.trim().toLowerCase())
        );
      }

      for (const origSheetName of sheetsToProcess) {
        const sheetName = fileLower.endsWith('.csv') ? 'Sheet1' : origSheetName;
        const ws = wb.Sheets[origSheetName];
        if (!ws) continue;

        const { columns, rows } = sheetToColumnsAndRows(ws);
        // Save pristine raw copy before mutation
        rawFilesDict[file.name][sheetName] = {
          columns: [...columns],
          rows: rows.map((r) => ({ ...r })),
        };

        const dateCol =
          ['Date', 'date', 'Day', 'DATE', 'date_ist', 'timestamp'].find((c) => columns.includes(c)) ?? null;

        const enrichedRows: DataRow[] = rows.map((orig) => {
          const r: DataRow = { ...orig };
          if (dateCol) {
            const dt = parseFlexibleDate(r[dateCol]);
            r._date_dt = dt;
            r.Month = getMonthUpper(dt) || fallbackMonthName;
            r.Date = formatDateYmd(dt);
          } else {
            r._date_dt = null;
            r.Month = fallbackMonthName;
            r.Date = null;
          }
          r['Tab Name'] = sheetName;
          return r;
        });

        if (!consolidatedRawTabsTemp[sheetName]) {
          consolidatedRawTabsTemp[sheetName] = { colSet: new Set<string>(), rows: [] };
        }
        columns.forEach((c) => consolidatedRawTabsTemp[sheetName].colSet.add(c));
        consolidatedRawTabsTemp[sheetName].colSet.add('Month');
        consolidatedRawTabsTemp[sheetName].colSet.add('Date');
        for (const er of enrichedRows) {
          consolidatedRawTabsTemp[sheetName].rows.push({ ...er });
        }

        consolidatedFrames.push({
          tabName: sheetName,
          columns,
          rows: enrichedRows,
        });
      }
    } catch (err: any) {
      errors.push(`Error processing ${file.name}: ${err?.message || String(err)}`);
    }
  }

  const consolidatedRawTabs: ParsedAdDataset['consolidatedRawTabs'] = {};
  for (const [tName, val] of Object.entries(consolidatedRawTabsTemp)) {
    consolidatedRawTabs[tName] = {
      columns: Array.from(val.colSet),
      rows: val.rows,
    };
  }

  if (consolidatedFrames.length === 0) {
    return {
      finalDf: [],
      columns: [],
      rawFilesDict,
      consolidatedRawTabs,
      matchCol: null,
      targetCol: null,
      errors,
    };
  }

  const baseCols = ['Month', 'Tab Name', 'Date'];
  let productListingCols: string[] = [];
  for (const frame of consolidatedFrames) {
    if (frame.tabName.toUpperCase() === 'PRODUCT_LISTING') {
      productListingCols = frame.columns.filter((c) => !baseCols.includes(c));
      break;
    }
  }

  const allColSet = new Set<string>(baseCols);
  productListingCols.forEach((c) => allColSet.add(c));
  for (const frame of consolidatedFrames) {
    frame.columns.forEach((c) => allColSet.add(c));
  }
  const remainingCols = Array.from(allColSet).filter(
    (c) => !baseCols.includes(c) && !productListingCols.includes(c)
  );
  const orderedColumns = [...baseCols, ...productListingCols, ...remainingCols];

  const finalDf: AdRow[] = [];
  for (const frame of consolidatedFrames) {
    for (const r of frame.rows) {
      finalDf.push(r as AdRow);
    }
  }

  let matchCol: string | null = orderedColumns.includes('Match Type') ? 'Match Type' : null;
  const targetCol: string | null = orderedColumns.includes('Targeting Type') ? 'Targeting Type' : null;

  if (matchCol) {
    for (const r of finalDf) {
      if (isNaString(r[matchCol])) {
        if (targetCol && !isNaString(r[targetCol])) {
          r[matchCol] = r[targetCol];
        } else {
          r[matchCol] = r['Tab Name'];
        }
      }
    }
  } else if (targetCol) {
    matchCol = 'Match Type';
    if (!orderedColumns.includes('Match Type')) orderedColumns.push('Match Type');
    for (const r of finalDf) {
      r['Match Type'] = !isNaString(r[targetCol]) ? r[targetCol] : r['Tab Name'];
    }
  }

  const firstExistingCol = (cols: string[], candidates: string[]) =>
    candidates.find((c) => cols.includes(c)) ?? null;

  const colImp = firstExistingCol(orderedColumns, ['Impressions']);
  const colDirAtc = firstExistingCol(orderedColumns, ['Direct ATC']);
  const colIndAtc = firstExistingCol(orderedColumns, ['Indirect ATC']);
  const colDirOrd = firstExistingCol(orderedColumns, ['Direct Quantities Sold', 'Direct Orders']);
  const colIndOrd = firstExistingCol(orderedColumns, ['Indirect Quantities Sold', 'Indirect Orders']);
  const colDirSales = firstExistingCol(orderedColumns, ['Direct Sales']);
  const colIndSales = firstExistingCol(orderedColumns, ['Indirect Sales']);
  const colSpend = firstExistingCol(orderedColumns, ['Estimated Budget Consumed', 'Budget Consumed', 'Spend']);
  const colPos = firstExistingCol(orderedColumns, [
    'Most Viewed Position',
    'Viewed Position',
    'Average Position',
    'Position',
  ]);
  const hasAsset = orderedColumns.includes('Asset');

  for (const r of finalDf) {
    r._impressions = colImp ? parseRobustNumeric(r[colImp]) : 0;
    r._direct_atc = colDirAtc ? parseRobustNumeric(r[colDirAtc]) : 0;
    r._indirect_atc = colIndAtc ? parseRobustNumeric(r[colIndAtc]) : 0;
    r._atc = r._direct_atc + r._indirect_atc;

    r._direct_orders = colDirOrd ? parseRobustNumeric(r[colDirOrd]) : 0;
    r._indirect_orders = colIndOrd ? parseRobustNumeric(r[colIndOrd]) : 0;
    r._orders = r._direct_orders + r._indirect_orders;

    r._direct_sales = colDirSales ? parseRobustNumeric(r[colDirSales]) : 0;
    r._indirect_sales = colIndSales ? parseRobustNumeric(r[colIndSales]) : 0;
    r._sales = r._direct_sales + r._indirect_sales;

    r._budget_consumed = colSpend ? parseRobustNumeric(r[colSpend]) : 0;
    r._most_viewed_position = colPos ? parseRobustNumeric(r[colPos]) : 0;

    if (hasAsset) {
      const cleaned =
        r.Asset === null || r.Asset === undefined ? 'Non-Recommendation' : String(r.Asset).trim();
      r.Asset_Clean = ['', 'nan', 'None', 'NA', 'N/A', '#-NA'].includes(cleaned)
        ? 'Non-Recommendation'
        : cleaned;
    } else {
      r.Asset_Clean = 'Non-Recommendation';
    }

    if (matchCol) {
      const rawMatch = r[matchCol] === null || r[matchCol] === undefined ? 'Other' : String(r[matchCol]);
      let combined = toTitleCase(rawMatch);
      if (
        ['product recommendation', 'other', 'nan'].includes(combined.toLowerCase()) &&
        r.Asset_Clean !== 'Non-Recommendation'
      ) {
        combined = r.Asset_Clean;
      }
      r['Ad Type Combined'] = combined;
    } else {
      r['Ad Type Combined'] = r.Asset_Clean !== 'Non-Recommendation' ? r.Asset_Clean : 'Other';
    }
  }

  return {
    finalDf,
    columns: orderedColumns,
    rawFilesDict,
    consolidatedRawTabs,
    matchCol,
    targetCol,
    errors,
  };
}
