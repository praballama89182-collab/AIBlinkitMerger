import * as XLSX from 'xlsx';
import type {
  AdRow,
  DataRow,
  InventoryRow,
  ParsedAdDataset,
  ParsedInventoryDataset,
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
  const findSalesCol = (candidates: string[]): string | null => {
    for (const cand of candidates) {
      const exact = cols.find((c) => c.trim() === cand);
      if (exact) return exact;
    }
    for (const cand of candidates) {
      const ci = cols.find((c) => c.trim().toLowerCase() === cand.toLowerCase());
      if (ci) return ci;
    }
    return null;
  };

  const dateCand = findSalesCol(['Order Date', 'Order_Date', 'date', 'Date', 'ORDER_DATE', 'Sales Date', 'Day']);
  const grossCand = findSalesCol([
    'Total Gross Bill Amount',
    'Gross Bill Amount',
    'Gross Amount',
    'Total Amount',
    'Bill Amount',
    'Gross Sales',
    'Total Sales',
    'Sales Amount',
    'Net Amount',
    'Revenue',
  ]);
  const priceCand = findSalesCol(['Selling Price (Rs)', 'Selling Price', 'MRP (Rs)', 'MRP', 'Price']);
  const qtyCand = findSalesCol(['Quantity', 'Qty', 'Units', 'Units Sold', 'Item Quantity', 'Total Quantity']);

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

    row._qty = qtyCand ? parseRobustNumeric(row[qtyCand]) : 1.0;
    if (grossCand) {
      row._gross_amt = parseRobustNumeric(row[grossCand]);
    } else if (priceCand) {
      row._gross_amt = parseRobustNumeric(row[priceCand]) * row._qty;
    } else {
      row._gross_amt = 0.0;
    }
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

  const firstExistingCol = (cols: string[], candidates: string[]) => {
    for (const cand of candidates) {
      const exact = cols.find((c) => c.trim() === cand);
      if (exact) return exact;
    }
    for (const cand of candidates) {
      const ci = cols.find((c) => c.trim().toLowerCase() === cand.toLowerCase());
      if (ci) return ci;
    }
    return null;
  };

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
    'Most Viewed Pos',
    'Viewed Position',
    'Average Position',
    'Avg Position',
    'Position',
    'MVP',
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

const WAREHOUSE_HUB_LOOKUP: Array<{
  keywords: string[];
  city: string;
  region: string;
  zone: string;
}> = [
  { keywords: ['kundli'], city: 'Kundli', region: 'Haryana', zone: 'North' },
  { keywords: ['faridabad'], city: 'Faridabad', region: 'Haryana', zone: 'North' },
  { keywords: ['gurugram', 'gurgaon'], city: 'Gurugram', region: 'Haryana', zone: 'North' },
  { keywords: ['manesar', 'sonipat', 'panipat', 'ambala', 'panchkula', 'rohtak', 'hisar'], city: 'Haryana Hub', region: 'Haryana', zone: 'North' },
  { keywords: ['new delhi', 'delhi', 'okhla', 'dwarka', 'rohini', 'narela', 'bawana', 'patparganj'], city: 'Delhi', region: 'Delhi', zone: 'North' },
  { keywords: ['greater noida', 'noida'], city: 'Noida', region: 'Uttar Pradesh', zone: 'North' },
  { keywords: ['ghaziabad'], city: 'Ghaziabad', region: 'Uttar Pradesh', zone: 'North' },
  { keywords: ['lucknow'], city: 'Lucknow', region: 'Uttar Pradesh', zone: 'North' },
  { keywords: ['kanpur', 'agra', 'varanasi', 'meerut', 'prayagraj'], city: 'UP Hub', region: 'Uttar Pradesh', zone: 'North' },
  { keywords: ['chandigarh'], city: 'Chandigarh', region: 'Chandigarh', zone: 'North' },
  { keywords: ['zirakpur', 'mohali', 'ludhiana', 'jalandhar', 'amritsar', 'patiala'], city: 'Punjab Hub', region: 'Punjab', zone: 'North' },
  { keywords: ['jaipur', 'jodhpur', 'udaipur', 'kota', 'bhiwadi'], city: 'Jaipur', region: 'Rajasthan', zone: 'North' },
  { keywords: ['dehradun', 'haridwar'], city: 'Dehradun', region: 'Uttarakhand', zone: 'North' },
  { keywords: ['hyderabad', 'secunderabad', 'shamshabad', 'medchal', 'patancheru'], city: 'Hyderabad', region: 'Telangana', zone: 'South' },
  { keywords: ['bengaluru', 'bangalore', 'hoskote', 'nelamangala', 'whitefield'], city: 'Bengaluru', region: 'Karnataka', zone: 'South' },
  { keywords: ['mysuru', 'mysore', 'mangaluru'], city: 'Karnataka Hub', region: 'Karnataka', zone: 'South' },
  { keywords: ['chennai', 'sriperumbudur', 'coimbatore', 'madurai', 'hosur'], city: 'Chennai', region: 'Tamil Nadu', zone: 'South' },
  { keywords: ['kochi', 'ernakulam', 'thiruvananthapuram', 'kozhikode'], city: 'Kochi', region: 'Kerala', zone: 'South' },
  { keywords: ['vijayawada', 'visakhapatnam', 'tirupati'], city: 'Andhra Hub', region: 'Andhra Pradesh', zone: 'South' },
  { keywords: ['pune', 'chakan', 'talegaon', 'ranjangaon'], city: 'Pune', region: 'Maharashtra', zone: 'West' },
  { keywords: ['navi mumbai', 'mumbai', 'bhiwandi', 'thane', 'taloja'], city: 'Mumbai', region: 'Maharashtra', zone: 'West' },
  { keywords: ['nagpur', 'nashik', 'aurangabad'], city: 'Maharashtra Hub', region: 'Maharashtra', zone: 'West' },
  { keywords: ['ahmedabad', 'sanand'], city: 'Ahmedabad', region: 'Gujarat', zone: 'West' },
  { keywords: ['surat', 'vadodara', 'rajkot'], city: 'Gujarat Hub', region: 'Gujarat', zone: 'West' },
  { keywords: ['goa', 'panaji'], city: 'Goa', region: 'Goa', zone: 'West' },
  { keywords: ['indore', 'bhopal'], city: 'Indore', region: 'Madhya Pradesh', zone: 'Central' },
  { keywords: ['raipur'], city: 'Raipur', region: 'Chhattisgarh', zone: 'Central' },
  { keywords: ['kolkata', 'howrah', 'dankuni', 'uluberia'], city: 'Kolkata', region: 'West Bengal', zone: 'East' },
  { keywords: ['siliguri'], city: 'Siliguri', region: 'West Bengal', zone: 'East' },
  { keywords: ['patna'], city: 'Patna', region: 'Bihar', zone: 'East' },
  { keywords: ['bhubaneswar', 'cuttack'], city: 'Bhubaneswar', region: 'Odisha', zone: 'East' },
  { keywords: ['ranchi', 'jamshedpur'], city: 'Ranchi', region: 'Jharkhand', zone: 'East' },
  { keywords: ['guwahati'], city: 'Guwahati', region: 'Assam', zone: 'East' },
];

export function resolveWarehouseLocation(warehouseName: string): {
  warehouseCity: string;
  region: string;
  zone: string;
} {
  const clean = String(warehouseName || '').trim();
  if (!clean) {
    return { warehouseCity: 'Unspecified', region: 'Unspecified', zone: 'Other' };
  }
  const low = clean.toLowerCase();
  for (const entry of WAREHOUSE_HUB_LOOKUP) {
    for (const kw of entry.keywords) {
      if (low.includes(kw)) {
        const matchedCity =
          entry.city.endsWith('Hub') ? toTitleCase(kw) : entry.city;
        return {
          warehouseCity: matchedCity,
          region: entry.region,
          zone: entry.zone,
        };
      }
    }
  }
  const fallbackCity = clean
    .replace(/\s*-\s*feeder(\s*warehouse)?/gi, '')
    .replace(/\s+feeder(\s*warehouse)?/gi, '')
    .replace(/\s+[a-z]\d+$/i, '')
    .trim() || clean;
  return {
    warehouseCity: toTitleCase(fallbackCity),
    region: toTitleCase(fallbackCity),
    zone: 'Other',
  };
}

export function normalizeIdString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '';
    return Math.abs(val % 1) < 1e-9 ? val.toFixed(0) : String(val);
  }
  const s = String(val).trim();
  if (!s) return '';
  if (/^\d+\.0+$/.test(s)) {
    return s.replace(/\.0+$/, '');
  }
  return s;
}

export async function parseInventoryFile(file: File): Promise<ParsedInventoryDataset> {
  const errors: string[] = [];
  const rowsOut: InventoryRow[] = [];
  let chosenSheet = '';
  let chosenColumns: string[] = [];

  try {
    const wb = await readWorkbookFromFile(file);
    const sheetsToCheck = file.name.toLowerCase().endsWith('.csv')
      ? [wb.SheetNames[0]].filter(Boolean)
      : wb.SheetNames;

    for (const sName of sheetsToCheck) {
      const ws = wb.Sheets[sName];
      if (!ws) continue;

      const aoa = XLSX.utils.sheet_to_json<any[]>(ws, {
        header: 1,
        defval: null,
        raw: true,
      });
      if (aoa.length === 0) continue;

      // Scan top 10 rows to locate the actual column header row (handles 2-row merged headers)
      let headerRowIdx = -1;
      for (let rIdx = 0; rIdx < Math.min(10, aoa.length); rIdx++) {
        const rowCells = (aoa[rIdx] || []).map((c) =>
          c !== null && c !== undefined ? String(c).trim().toLowerCase() : ''
        );
        const hits = [
          'item id',
          'item_id',
          'item name',
          'product name',
          'warehouse facility name',
          'warehouse facility id',
          'total sellable',
          'darkstore',
        ].filter((marker) => rowCells.some((cell) => cell === marker || cell.includes(marker)));
        if (hits.length >= 2) {
          headerRowIdx = rIdx;
          break;
        }
      }

      if (headerRowIdx === -1) continue;

      const rawHeaders = (aoa[headerRowIdx] || []).map((c, idx) =>
        c !== null && c !== undefined && String(c).trim() !== ''
          ? String(c).trim()
          : `Column_${idx + 1}`
      );

      // Deduplicate column header names if any appear twice
      const seenHeaders = new Map<string, number>();
      const headers = rawHeaders.map((h) => {
        const count = seenHeaders.get(h) ?? 0;
        seenHeaders.set(h, count + 1);
        return count === 0 ? h : `${h} (${count + 1})`;
      });

      const findHeader = (candidates: string[]) => {
        for (const cand of candidates) {
          const exact = headers.find((h) => h.toLowerCase() === cand.toLowerCase());
          if (exact) return exact;
        }
        for (const cand of candidates) {
          const partial = headers.find((h) => h.toLowerCase().includes(cand.toLowerCase()));
          if (partial) return partial;
        }
        return null;
      };

      const colItemId = findHeader(['Item ID', 'Item Id', 'item_id', 'SKU ID', 'Product ID']);
      const colItemName = findHeader(['Item Name', 'Product Name', 'item_name', 'Product']);
      const colBrand = findHeader(['Brand Name', 'Brand', 'Franchise']);
      const colUpc = findHeader(['UPC', 'EAN', 'Barcode']);
      const colUom = findHeader(['UoM', 'UOM', 'Unit']);
      const colWhId = findHeader(['Warehouse Facility ID', 'Facility ID', 'Warehouse ID']);
      const colWhName = findHeader([
        'Warehouse Facility Name',
        'Facility Name',
        'Warehouse Name',
        'Feeder Name',
      ]);
      const colNetSched = findHeader(['Net scheduled inventory', 'Net scheduled']);
      const colIncSched = findHeader(['Incoming scheduled inventory', 'Incoming scheduled', 'Incoming']);
      const colRecalled = findHeader(['Recalled inventory', 'Recalled']);
      const colTotalSell = findHeader(['Total sellable', 'Sellable inventory', 'Total Sellable']);
      const colWhStock =
        headers.find((h) => ['warehouse', 'warehouse stock', 'wh stock'].includes(h.toLowerCase())) ??
        null;
      const colInBetween = findHeader(['In-between', 'In Between', 'In-transit', 'Transit']);
      const colDarkstore = findHeader(['Darkstore', 'Dark store', 'Darkstore Stock']);
      const colTotalUnsell = findHeader(['Total unsellable', 'Unsellable inventory']);
      const colDamaged = findHeader(['Damaged']);
      const colLost = findHeader(['Lost']);
      const colExpired = findHeader(['Expired']);
      const colNearExpiry = findHeader(['Near Expiry', 'Near-Expiry']);
      const colSold7 = findHeader(['Last 7 days', 'Last 7 Days', '7 days']);
      const colSold15 = findHeader(['Last 15 days', 'Last 15 Days', '15 days']);
      const colSold30 = findHeader(['Last 30 days', 'Last 30 Days', '30 days']);
      const colRemarks = findHeader(['Remarks', 'Remark']);

      chosenSheet = sName;
      chosenColumns = headers;

      for (let rIdx = headerRowIdx + 1; rIdx < aoa.length; rIdx++) {
        const arr = aoa[rIdx] || [];
        const hasAnyValue = arr.some(
          (v) => v !== null && v !== undefined && String(v).trim() !== ''
        );
        if (!hasAnyValue) continue;

        const rawObj: DataRow = {};
        headers.forEach((h, idx) => {
          rawObj[h] = arr[idx] ?? null;
        });

        const itemId = colItemId ? normalizeIdString(rawObj[colItemId]) : '';
        const itemName =
          colItemName && rawObj[colItemName] != null
            ? String(rawObj[colItemName]).trim()
            : '';

        if (!itemId && !itemName) continue;
        if (itemId.toLowerCase() === 'total' || itemName.toLowerCase() === 'grand total') {
          continue;
        }

        const warehouseName =
          colWhName && rawObj[colWhName] != null ? String(rawObj[colWhName]).trim() : 'Unspecified';
        const loc = resolveWarehouseLocation(warehouseName);

        const warehouseStock = colWhStock ? parseRobustNumeric(rawObj[colWhStock]) : 0;
        const inBetweenStock = colInBetween ? parseRobustNumeric(rawObj[colInBetween]) : 0;
        const darkstoreStock = colDarkstore ? parseRobustNumeric(rawObj[colDarkstore]) : 0;
        const totalSellableRaw = colTotalSell ? parseRobustNumeric(rawObj[colTotalSell]) : 0;
        const totalSellable =
          colTotalSell ? totalSellableRaw : warehouseStock + inBetweenStock + darkstoreStock;

        const damaged = colDamaged ? parseRobustNumeric(rawObj[colDamaged]) : 0;
        const lost = colLost ? parseRobustNumeric(rawObj[colLost]) : 0;
        const expired = colExpired ? parseRobustNumeric(rawObj[colExpired]) : 0;
        const nearExpiry = colNearExpiry ? parseRobustNumeric(rawObj[colNearExpiry]) : 0;
        const totalUnsellableRaw = colTotalUnsell
          ? parseRobustNumeric(rawObj[colTotalUnsell])
          : damaged + lost + expired + nearExpiry;

        const netScheduled = colNetSched ? parseRobustNumeric(rawObj[colNetSched]) : 0;
        const incomingScheduled = colIncSched ? parseRobustNumeric(rawObj[colIncSched]) : 0;
        const recalledInventory = colRecalled ? parseRobustNumeric(rawObj[colRecalled]) : 0;

        rowsOut.push({
          ...rawObj,
          itemId: itemId || itemName,
          itemName: itemName || itemId,
          brandName: colBrand && rawObj[colBrand] != null ? String(rawObj[colBrand]).trim() : '',
          upc: colUpc ? normalizeIdString(rawObj[colUpc]) : '',
          uom: colUom && rawObj[colUom] != null ? String(rawObj[colUom]).trim() : '',
          warehouseId: colWhId ? normalizeIdString(rawObj[colWhId]) : '',
          warehouseName,
          warehouseCity: loc.warehouseCity,
          region: loc.region,
          zone: loc.zone,
          netScheduled,
          incomingScheduled,
          recalledInventory,
          totalSellable,
          warehouseStock,
          inBetweenStock,
          darkstoreStock,
          totalUnsellable: totalUnsellableRaw,
          damaged,
          lost,
          expired,
          nearExpiry,
          unitsSold7d: colSold7 ? parseRobustNumeric(rawObj[colSold7]) : 0,
          unitsSold15d: colSold15 ? parseRobustNumeric(rawObj[colSold15]) : 0,
          unitsSold30d: colSold30 ? parseRobustNumeric(rawObj[colSold30]) : 0,
          remarks:
            colRemarks && rawObj[colRemarks] != null ? String(rawObj[colRemarks]).trim() : '--',
        });
      }

      if (rowsOut.length > 0) break;
    }

    if (rowsOut.length === 0) {
      errors.push(
        `No valid Inventory rows detected in ${file.name}. Ensure the sheet includes Item ID, Item Name, Warehouse Facility Name, and Sellable inventory columns.`
      );
    }
  } catch (err: any) {
    errors.push(`Error reading inventory file ${file.name}: ${err?.message || String(err)}`);
  }

  return {
    rows: rowsOut,
    columns: chosenColumns,
    fileName: file.name,
    sheetName: chosenSheet,
    errors,
  };
}

