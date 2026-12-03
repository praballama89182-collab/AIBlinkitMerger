import type {
  AdRow,
  DataRow,
  FlatTable,
  MultiIndexColumn,
  MultiIndexPivotTable,
  PieDatum,
  SalesRow,
} from '../types/analytics';
import { formatDateSlash, formatDateYmd } from './parsers';

export const MONTH_ORDER_ASC: Record<string, number> = {
  JANUARY: 1,
  FEBRUARY: 2,
  MARCH: 3,
  APRIL: 4,
  MAY: 5,
  JUNE: 6,
  JULY: 7,
  AUGUST: 8,
  SEPTEMBER: 9,
  OCTOBER: 10,
  NOVEMBER: 11,
  DECEMBER: 12,
};

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getCalendarMonthsAsc(rows: Array<{ Month?: string | null }>): string[] {
  const set = new Set<string>();
  for (const r of rows) {
    if (r.Month !== null && r.Month !== undefined && String(r.Month).trim() !== '') {
      set.add(String(r.Month).trim().toUpperCase());
    }
  }
  return Array.from(set).sort(
    (a, b) => (MONTH_ORDER_ASC[a] ?? 99) - (MONTH_ORDER_ASC[b] ?? 99)
  );
}

export function countOrders(rows: DataRow[]): number {
  if (rows.length === 0) return 0;
  const orderCol = ['Order Id', 'Order ID', 'OrderId', 'order_id'].find((c) =>
    Object.prototype.hasOwnProperty.call(rows[0], c)
  );
  if (!orderCol) return rows.length;
  const uniq = new Set<string>();
  for (const r of rows) {
    const v = r[orderCol];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      uniq.add(String(v));
    }
  }
  return uniq.size;
}

function getIsoWeekInfo(dt: Date): { isoYear: number; isoWeek: number; weekStart: Date; weekEnd: Date } {
  const d = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const day = d.getDay() || 7; // 1=Mon .. 7=Sun
  const weekStart = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (day - 1));
  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);

  const thu = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (4 - day));
  const isoYear = thu.getFullYear();
  const yearStart = new Date(isoYear, 0, 1);
  const isoWeek = Math.ceil(((thu.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { isoYear, isoWeek, weekStart, weekEnd };
}

function formatMonDay(dt: Date): string {
  const m = SHORT_MONTHS[dt.getMonth()];
  const d = String(dt.getDate()).padStart(2, '0');
  return `${m} ${d}`;
}

export function assignWeekFormattedDashboard(dt: Date | null): string | null {
  if (!dt || Number.isNaN(dt.getTime())) return null;
  const { isoWeek, weekStart, weekEnd } = getIsoWeekInfo(dt);
  return `Week ${isoWeek} (${formatMonDay(weekStart)} to ${formatMonDay(weekEnd)})`;
}

export function formatDashboardValue(value: unknown, columnName = ''): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' && Number.isNaN(value)) return '';
  const col = String(columnName).trim().toUpperCase();
  const isPercentage =
    col.includes('%') || col.includes('ACOS') || col.includes('TACOS') || col.includes('T-ACOS');

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (isPercentage) {
      return `${value.toFixed(2)}%`;
    }
    if (
      ['SPEND', 'SPENDS', 'SALES', 'AD SALES', 'TOTAL SALES', 'OVERALL SALES', 'OV SALES'].includes(col)
    ) {
      return Math.round(value).toLocaleString('en-US');
    }
    if (col === 'AOV') {
      return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (Number.isInteger(value)) {
      return value.toLocaleString('en-US');
    }
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return String(value);
}

export function createMonthlySummaryTable(
  adRows: AdRow[],
  salesRows: SalesRow[],
  selectedMonths?: string[]
): FlatTable {
  let working = adRows.filter((r) => r.Month && r.Month.trim() !== '');
  if (selectedMonths && selectedMonths.length > 0) {
    working = working.filter((r) => selectedMonths.includes(r.Month));
  }
  if (working.length === 0) {
    return { kind: 'flat', columns: [], rows: [] };
  }

  const hasSales = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  const monthSet = new Set<string>(getCalendarMonthsAsc(working));
  if (hasSales) {
    for (const sr of salesRows) {
      if (sr.Month && sr.Month.trim() !== '') {
        monthSet.add(sr.Month.trim().toUpperCase());
      }
    }
  }
  const allMonths = Array.from(monthSet).sort(
    (a, b) => (MONTH_ORDER_ASC[a] ?? 99) - (MONTH_ORDER_ASC[b] ?? 99)
  );

  const columns = hasSales
    ? [
        'Month',
        'Impressions',
        'CPM',
        'ATC',
        'Spends',
        'Ad Sales',
        'Overall Sales',
        'Ad ROAS',
        'TROAS',
        'Ad Orders',
        'Overall Orders',
        'TACOS',
        'ACOS',
      ]
    : ['Month', 'Impressions', 'CPM', 'ATC', 'Spends', 'Ad Sales', 'Ad ROAS', 'Ad Orders', 'ACOS'];

  const rows: DataRow[] = [];
  for (const m of allMonths) {
    const mAd = working.filter((r) => r.Month === m);
    const imp = mAd.reduce((s, r) => s + r._impressions, 0);
    const atc = mAd.reduce((s, r) => s + r._atc, 0);
    const ords = mAd.reduce((s, r) => s + r._orders, 0);
    const spends = round2(mAd.reduce((s, r) => s + r._budget_consumed, 0));
    const sales = round2(mAd.reduce((s, r) => s + r._sales, 0));
    const cpm = imp > 0 ? round2((spends / imp) * 1000) : 0.0;
    const roas = spends > 0 ? round2(sales / spends) : 0.0;
    const acos = sales > 0 ? round2((spends / sales) * 100) : 0.0;

    const row: DataRow = {
      Month: m,
      Impressions: imp,
      CPM: cpm,
      ATC: atc,
      Spends: spends,
      'Ad Sales': sales,
    };

    if (hasSales) {
      const mSales = salesRows.filter((r) => r.Month === m);
      const ovSales = round2(mSales.reduce((s, r) => s + r._gross_amt, 0));
      const ovOrders = countOrders(mSales);
      const tacos = ovSales > 0 ? round2((spends / ovSales) * 100) : 0.0;
      const troas = spends > 0 ? round2(ovSales / spends) : 0.0;

      row['Overall Sales'] = ovSales;
      row['Ad ROAS'] = roas;
      row['TROAS'] = troas;
      row['Ad Orders'] = ords;
      row['Overall Orders'] = ovOrders;
      row['TACOS'] = `${tacos.toFixed(2)}%`;
    } else {
      row['Ad ROAS'] = roas;
      row['Ad Orders'] = ords;
    }
    row['ACOS'] = `${acos.toFixed(2)}%`;
    rows.push(row);
  }

  return { kind: 'flat', columns, rows };
}

export function createMonthlySummaryDaywiseTable(
  adRows: AdRow[],
  salesRows: SalesRow[],
  selectedMonth: string
): FlatTable {
  const hasSales = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  if (!hasSales) return { kind: 'flat', columns: [], rows: [] };

  const mSales = salesRows.filter((r) => r.Month === selectedMonth);
  if (mSales.length === 0) return { kind: 'flat', columns: [], rows: [] };

  const mAd = adRows.filter((r) => r.Month === selectedMonth);
  const columns = [
    'Month',
    'Impressions',
    'CPM',
    'ATC',
    'Spends',
    'Ad Sales',
    'Overall Sales',
    'Ad ROAS',
    'TROAS',
    'Ad Orders',
    'Overall Orders',
    'TACOS',
    'ACOS',
  ];

  const rows: DataRow[] = [];
  for (let dayI = 1; dayI <= 31; dayI++) {
    const daySales = mSales.filter((r) => r.Day === dayI);
    const ovSales = round2(daySales.reduce((s, r) => s + r._gross_amt, 0));
    const ovOrders = countOrders(daySales);

    const matchedAd = mAd.filter((r) => r._date_dt && r._date_dt.getDate() === dayI);
    const daySpends = round2(matchedAd.reduce((s, r) => s + r._budget_consumed, 0));
    const dayImp = matchedAd.reduce((s, r) => s + r._impressions, 0);
    const dayAtc = matchedAd.reduce((s, r) => s + r._atc, 0);
    const dayAdSales = round2(matchedAd.reduce((s, r) => s + r._sales, 0));
    const dayAdOrders = Math.round(matchedAd.reduce((s, r) => s + r._orders, 0));

    const cpm = dayImp > 0 ? round2((daySpends / dayImp) * 1000) : 0.0;
    const roas = daySpends > 0 ? round2(dayAdSales / daySpends) : 0.0;
    const acos = dayAdSales > 0 ? round2((daySpends / dayAdSales) * 100) : 0.0;
    const tacos = ovSales > 0 ? round2((daySpends / ovSales) * 100) : 0.0;
    const troas = daySpends > 0 ? round2(ovSales / daySpends) : 0.0;

    rows.push({
      Month: `Day ${dayI}`,
      Impressions: Math.round(dayImp),
      CPM: cpm,
      ATC: Math.round(dayAtc),
      Spends: daySpends,
      'Ad Sales': dayAdSales,
      'Overall Sales': ovSales,
      'Ad ROAS': roas,
      TROAS: troas,
      'Ad Orders': dayAdOrders,
      'Overall Orders': ovOrders,
      TACOS: `${tacos.toFixed(2)}%`,
      ACOS: `${acos.toFixed(2)}%`,
    });
  }

  const totOvSales = rows.reduce((s, r) => s + Number(r['Overall Sales']), 0);
  const totOvOrders = rows.reduce((s, r) => s + Number(r['Overall Orders']), 0);
  const totSpends = rows.reduce((s, r) => s + Number(r.Spends), 0);
  const totAdSales = rows.reduce((s, r) => s + Number(r['Ad Sales']), 0);
  const totAdOrders = rows.reduce((s, r) => s + Number(r['Ad Orders']), 0);
  const totAtc = rows.reduce((s, r) => s + Number(r.ATC), 0);
  const totImp = rows.reduce((s, r) => s + Number(r.Impressions), 0);

  rows.push({
    Month: 'Aggregate / Average',
    Impressions: totImp,
    CPM: totImp > 0 ? round2((totSpends / totImp) * 1000) : 0.0,
    ATC: totAtc,
    Spends: totSpends,
    'Ad Sales': totAdSales,
    'Overall Sales': totOvSales,
    'Ad ROAS': totSpends > 0 ? round2(totAdSales / totSpends) : 0.0,
    TROAS: totSpends > 0 ? round2(totOvSales / totSpends) : 0.0,
    'Ad Orders': totAdOrders,
    'Overall Orders': totOvOrders,
    TACOS: `${(totOvSales > 0 ? round2((totSpends / totOvSales) * 100) : 0.0).toFixed(2)}%`,
    ACOS: `${(totAdSales > 0 ? round2((totSpends / totAdSales) * 100) : 0.0).toFixed(2)}%`,
  });

  return { kind: 'flat', columns, rows };
}

export function createMomComparisonTable(
  adRows: AdRow[],
  entityCol: string | null,
  selectedMonths?: string[]
): MultiIndexPivotTable | null {
  if (!entityCol) return null;
  const hasEntity = adRows.some((r) => Object.prototype.hasOwnProperty.call(r, entityCol));
  if (!hasEntity) return null;

  let working = adRows.filter(
    (r) =>
      r[entityCol] !== null &&
      r[entityCol] !== undefined &&
      String(r[entityCol]).trim() !== '' &&
      r.Month &&
      r.Month.trim() !== ''
  );
  if (selectedMonths && selectedMonths.length > 0) {
    working = working.filter((r) => selectedMonths.includes(r.Month));
  }
  if (working.length === 0) return null;

  const metricsOrder = [
    'Impressions',
    'CPM',
    'ATC',
    'Orders',
    'Spends',
    'Sales',
    'ROAS',
    'ACOS',
    'Most Viewed Position',
  ];
  const months = getCalendarMonthsAsc(working);

  type Agg = {
    imp: number;
    atc: number;
    orders: number;
    spends: number;
    sales: number;
    posSum: number;
    posCount: number;
  };

  const byEntityMonth = new Map<string, Map<string, Agg>>();
  const totalSpendsByEntity = new Map<string, number>();

  for (const r of working) {
    const entity = String(r[entityCol]);
    const month = r.Month;
    if (!byEntityMonth.has(entity)) {
      byEntityMonth.set(entity, new Map());
      totalSpendsByEntity.set(entity, 0);
    }
    const mMap = byEntityMonth.get(entity)!;
    if (!mMap.has(month)) {
      mMap.set(month, { imp: 0, atc: 0, orders: 0, spends: 0, sales: 0, posSum: 0, posCount: 0 });
    }
    const agg = mMap.get(month)!;
    agg.imp += r._impressions;
    agg.atc += r._atc;
    agg.orders += r._orders;
    agg.spends += r._budget_consumed;
    agg.sales += r._sales;
    agg.posSum += r._most_viewed_position;
    agg.posCount += 1;

    totalSpendsByEntity.set(entity, (totalSpendsByEntity.get(entity) ?? 0) + r._budget_consumed);
  }

  const sortedEntities = Array.from(totalSpendsByEntity.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([ent]) => ent);

  const columns: MultiIndexColumn[] = [];
  for (const month of months) {
    for (const metric of metricsOrder) {
      columns.push({ month, metric, key: `${month}__${metric}` });
    }
  }

  const rows: MultiIndexPivotTable['rows'] = sortedEntities.map((entity) => {
    const values: Record<string, number | string> = {};
    const mMap = byEntityMonth.get(entity)!;

    for (const month of months) {
      const agg = mMap.get(month);
      if (!agg) {
        for (const metric of metricsOrder) {
          values[`${month}__${metric}`] = 0;
        }
      } else {
        const cpm = agg.imp > 0 ? round2((agg.spends / agg.imp) * 1000) : 0.0;
        const roas = agg.spends > 0 ? round2(agg.sales / agg.spends) : 0.0;
        const acos = agg.sales > 0 ? round2((agg.spends / agg.sales) * 100) : 0.0;
        const meanPos = agg.posCount > 0 ? Math.round(agg.posSum / agg.posCount) : 0;

        values[`${month}__Impressions`] = agg.imp;
        values[`${month}__CPM`] = cpm;
        values[`${month}__ATC`] = agg.atc;
        values[`${month}__Orders`] = agg.orders;
        values[`${month}__Spends`] = round2(agg.spends);
        values[`${month}__Sales`] = round2(agg.sales);
        values[`${month}__ROAS`] = roas;
        values[`${month}__ACOS`] = acos;
        values[`${month}__Most Viewed Position`] = meanPos;
      }
    }
    return { indexValue: entity, values };
  });

  // Grand Total row
  const gtValues: Record<string, number | string> = {};
  for (const month of months) {
    const mRows = working.filter((r) => r.Month === month);
    const totalImp = mRows.reduce((s, r) => s + r._impressions, 0);
    const totalAtc = mRows.reduce((s, r) => s + r._atc, 0);
    const totalOrders = mRows.reduce((s, r) => s + r._orders, 0);
    const totalSpends = mRows.reduce((s, r) => s + r._budget_consumed, 0);
    const totalSales = mRows.reduce((s, r) => s + r._sales, 0);
    const meanPos =
      totalImp > 0
        ? mRows.reduce((s, r) => s + r._most_viewed_position * r._impressions, 0) / totalImp
        : mRows.length > 0
          ? mRows.reduce((s, r) => s + r._most_viewed_position, 0) / mRows.length
          : 0;

    gtValues[`${month}__Impressions`] = totalImp;
    gtValues[`${month}__CPM`] = totalImp > 0 ? round2((totalSpends / totalImp) * 1000) : 0.0;
    gtValues[`${month}__ATC`] = totalAtc;
    gtValues[`${month}__Orders`] = totalOrders;
    gtValues[`${month}__Spends`] = round2(totalSpends);
    gtValues[`${month}__Sales`] = round2(totalSales);
    gtValues[`${month}__ROAS`] = totalSpends > 0 ? round2(totalSales / totalSpends) : 0.0;
    gtValues[`${month}__ACOS`] = totalSales > 0 ? round2((totalSpends / totalSales) * 100) : 0.0;
    gtValues[`${month}__Most Viewed Position`] = Math.round(meanPos);
  }
  rows.push({ indexValue: 'Grand Total', values: gtValues });

  return {
    kind: 'multi',
    indexName: entityCol.toUpperCase(),
    months,
    metricsOrder,
    columns,
    rows,
  };
}

export function createWeeklyComparisonTableWithSales(
  adRows: AdRow[],
  salesRows: SalesRow[],
  selectedMonths?: string[]
): FlatTable {
  let working = adRows
    .filter((r) => r._date_dt !== null && r.Month && r.Month.trim() !== '')
    .map((r) => ({
      row: r,
      week: assignWeekFormattedDashboard(r._date_dt)!,
      dtMs: r._date_dt!.getTime(),
    }));

  if (selectedMonths && selectedMonths.length > 0) {
    working = working.filter((x) => selectedMonths.includes(x.row.Month));
  }
  if (working.length === 0) return { kind: 'flat', columns: [], rows: [] };

  const weekMeta = new Map<string, { minDt: Date; rows: AdRow[] }>();
  for (const item of working) {
    if (!weekMeta.has(item.week)) {
      weekMeta.set(item.week, { minDt: item.row._date_dt!, rows: [] });
    }
    const entry = weekMeta.get(item.week)!;
    if (item.row._date_dt! < entry.minDt) {
      entry.minDt = item.row._date_dt!;
    }
    entry.rows.push(item.row);
  }

  const weeksList = Array.from(weekMeta.entries())
    .sort((a, b) => a[1].minDt.getTime() - b[1].minDt.getTime())
    .map(([w]) => w);

  const hasSales = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  const columns = hasSales
    ? ['Week', 'Impressions', 'CPM', 'Spends', 'Ad Sales', 'Overall Sales', 'Ad ROAS', 'TROAS', 'Ad Orders', 'Overall Orders', 'TACOS']
    : ['Week', 'Impressions', 'CPM', 'Spends', 'Ad Sales', 'Ad ROAS', 'Ad Orders'];

  const rows: DataRow[] = [];
  for (const w of weeksList) {
    const meta = weekMeta.get(w)!;
    const wRows = meta.rows;
    const imp = wRows.reduce((s, r) => s + r._impressions, 0);
    const spends = round2(wRows.reduce((s, r) => s + r._budget_consumed, 0));
    const sales = round2(wRows.reduce((s, r) => s + r._sales, 0));
    const orders = Math.round(wRows.reduce((s, r) => s + r._orders, 0));
    const cpm = imp > 0 ? round2((spends / imp) * 1000) : 0.0;
    const adRoas = spends > 0 ? round2(sales / spends) : 0.0;

    const rowData: DataRow = {
      Week: w,
      Impressions: imp,
      CPM: cpm,
      Spends: spends,
      'Ad Sales': sales,
    };

    if (hasSales) {
      const { weekStart, weekEnd } = getIsoWeekInfo(meta.minDt);
      const startStr = formatDateYmd(weekStart)!;
      const endStr = formatDateYmd(weekEnd)!;
      const wSales = salesRows.filter(
        (sr) => sr.Date_str && sr.Date_str >= startStr && sr.Date_str <= endStr
      );
      const ovSales = round2(wSales.reduce((s, r) => s + r._gross_amt, 0));
      const ovOrders = countOrders(wSales);
      const tacos = ovSales > 0 ? round2((spends / ovSales) * 100) : 0.0;
      const troas = spends > 0 ? round2(ovSales / spends) : 0.0;

      rowData['Overall Sales'] = ovSales;
      rowData['Ad ROAS'] = adRoas;
      rowData['TROAS'] = troas;
      rowData['Ad Orders'] = orders;
      rowData['Overall Orders'] = ovOrders;
      rowData['TACOS'] = `${tacos.toFixed(2)}%`;
    } else {
      rowData['Ad ROAS'] = adRoas;
      rowData['Ad Orders'] = orders;
    }
    rows.push(rowData);
  }

  if (rows.length > 0) {
    const nWeeks = weeksList.length;
    const totImp = rows.reduce((s, r) => s + Number(r.Impressions), 0);
    const totSpends = round2(rows.reduce((s, r) => s + Number(r.Spends), 0));
    const totAdSales = round2(rows.reduce((s, r) => s + Number(r['Ad Sales']), 0));
    const totAdOrders = rows.reduce((s, r) => s + Number(r['Ad Orders']), 0);

    const summary: DataRow = {
      Week: `Aggregate / Average (${nWeeks} Wks)`,
      Impressions: totImp,
      CPM: totImp > 0 ? round2((totSpends / totImp) * 1000) : 0.0,
      Spends: totSpends,
      'Ad Sales': totAdSales,
    };

    if (hasSales) {
      const totOvSales = round2(rows.reduce((s, r) => s + Number(r['Overall Sales']), 0));
      const totOvOrders = rows.reduce((s, r) => s + Number(r['Overall Orders']), 0);
      summary['Overall Sales'] = totOvSales;
      summary['Ad ROAS'] = totSpends > 0 ? round2(totAdSales / totSpends) : 0.0;
      summary['TROAS'] = totSpends > 0 ? round2(totOvSales / totSpends) : 0.0;
      summary['Ad Orders'] = totAdOrders;
      summary['Overall Orders'] = totOvOrders;
      summary['TACOS'] = `${(totOvSales > 0 ? round2((totSpends / totOvSales) * 100) : 0.0).toFixed(2)}%`;
    } else {
      summary['Ad ROAS'] = totSpends > 0 ? round2(totAdSales / totSpends) : 0.0;
      summary['Ad Orders'] = totAdOrders;
    }
    rows.push(summary);
  }

  return { kind: 'flat', columns, rows };
}

export function createDailyTrackerTable(
  adRows: AdRow[],
  salesRows: SalesRow[],
  selectedMonth: string
): FlatTable {
  const hasSales = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  if (!hasSales) return { kind: 'flat', columns: [], rows: [] };

  const mSales = salesRows.filter((r) => r.Month === selectedMonth);
  if (mSales.length === 0) return { kind: 'flat', columns: [], rows: [] };

  const mAd = adRows.filter((r) => r.Month === selectedMonth);
  const columns = [
    'Date',
    'Spend',
    'Orders',
    'Sales',
    'ACOS',
    'ROAS',
    'Qty Sold',
    'OV Sales',
    'T-ACOS',
    'AOV',
    'Impressions',
    'CPM',
    'ATC',
    'Total Orders',
    'TROAS',
  ];

  const rows: DataRow[] = [];
  for (let dayI = 1; dayI <= 31; dayI++) {
    const daySales = mSales.filter((r) => r.Day === dayI);
    const ovSales = round2(daySales.reduce((s, r) => s + r._gross_amt, 0));
    const ovOrders = countOrders(daySales);
    const ovQty = Math.round(daySales.reduce((s, r) => s + r._qty, 0));
    const aov = ovOrders > 0 ? round2(ovSales / ovOrders) : 0.0;

    const matchedAd = mAd.filter((r) => r._date_dt && r._date_dt.getDate() === dayI);
    const daySpends = round2(matchedAd.reduce((s, r) => s + r._budget_consumed, 0));
    const dayImp = matchedAd.reduce((s, r) => s + r._impressions, 0);
    const dayAtc = matchedAd.reduce((s, r) => s + r._atc, 0);
    const dayAdSales = round2(matchedAd.reduce((s, r) => s + r._sales, 0));
    const dayAdOrders = Math.round(matchedAd.reduce((s, r) => s + r._orders, 0));

    const cpm = dayImp > 0 ? round2((daySpends / dayImp) * 1000) : 0.0;
    const roas = daySpends > 0 ? round2(dayAdSales / daySpends) : 0.0;
    const acos = dayAdSales > 0 ? round2((daySpends / dayAdSales) * 100) : 0.0;
    const tacos = ovSales > 0 ? round2((daySpends / ovSales) * 100) : 0.0;
    const troas = daySpends > 0 ? round2(ovSales / daySpends) : 0.0;

    rows.push({
      Date: `Day ${dayI}`,
      Spend: daySpends,
      Orders: dayAdOrders,
      Sales: dayAdSales,
      ACOS: acos,
      ROAS: roas,
      'Qty Sold': ovQty,
      'OV Sales': ovSales,
      'T-ACOS': tacos,
      AOV: aov,
      Impressions: Math.round(dayImp),
      CPM: cpm,
      ATC: Math.round(dayAtc),
      'Total Orders': ovOrders,
      TROAS: troas,
    });
  }

  const totSales = rows.reduce((s, r) => s + Number(r.Sales), 0);
  const totOrders = rows.reduce((s, r) => s + Number(r.Orders), 0);
  const totSpend = rows.reduce((s, r) => s + Number(r.Spend), 0);
  const totOvSales = rows.reduce((s, r) => s + Number(r['OV Sales']), 0);
  const totQty = rows.reduce((s, r) => s + Number(r['Qty Sold']), 0);
  const totTotOrders = rows.reduce((s, r) => s + Number(r['Total Orders']), 0);
  const totAtc = rows.reduce((s, r) => s + Number(r.ATC), 0);
  const totImp = rows.reduce((s, r) => s + Number(r.Impressions), 0);

  rows.push({
    Date: 'Aggregate / Average',
    Spend: totSpend,
    Orders: totOrders,
    Sales: totSales,
    ACOS: totSales > 0 ? round2((totSpend / totSales) * 100) : 0.0,
    ROAS: totSpend > 0 ? round2(totSales / totSpend) : 0.0,
    'Qty Sold': totQty,
    'OV Sales': totOvSales,
    'T-ACOS': totOvSales > 0 ? round2((totSpend / totOvSales) * 100) : 0.0,
    AOV: totTotOrders > 0 ? round2(totOvSales / totTotOrders) : 0.0,
    Impressions: totImp,
    CPM: totImp > 0 ? round2((totSpend / totImp) * 1000) : 0.0,
    ATC: totAtc,
    'Total Orders': totTotOrders,
    TROAS: totSpend > 0 ? round2(totOvSales / totSpend) : 0.0,
  });

  return { kind: 'flat', columns, rows };
}

export function computeAdPerfRows(
  rowsSub: AdRow[],
  groupCol: string,
  labelCol = 'ITEM'
): FlatTable {
  if (rowsSub.length === 0) return { kind: 'flat', columns: [], rows: [] };
  const hasCol = rowsSub.some((r) => Object.prototype.hasOwnProperty.call(r, groupCol));
  if (!hasCol) return { kind: 'flat', columns: [], rows: [] };

  const groups = new Map<string, AdRow[]>();
  for (const r of rowsSub) {
    const raw = r[groupCol];
    const lbl =
      raw !== null && raw !== undefined && String(raw).trim() !== ''
        ? String(raw).trim()
        : 'Unspecified';
    if (!groups.has(lbl)) groups.set(lbl, []);
    groups.get(lbl)!.push(r);
  }

  const columns = [
    labelCol,
    'Impressions',
    'CPM',
    'ATC',
    'Spends',
    'Ad Sales',
    'Ad ROAS',
    'Ad Orders',
    'ACOS',
  ];

  const out: DataRow[] = [];
  for (const [lbl, g] of groups.entries()) {
    const imp = g.reduce((s, r) => s + r._impressions, 0);
    const atc = g.reduce((s, r) => s + r._atc, 0);
    const ords = Math.round(g.reduce((s, r) => s + r._orders, 0));
    const spends = round2(g.reduce((s, r) => s + r._budget_consumed, 0));
    const sales = round2(g.reduce((s, r) => s + r._sales, 0));
    const cpm = imp > 0 ? round2((spends / imp) * 1000) : 0.0;
    const roas = spends > 0 ? round2(sales / spends) : 0.0;
    const acos = sales > 0 ? round2((spends / sales) * 100) : 0.0;

    out.push({
      [labelCol]: lbl,
      Impressions: Math.round(imp),
      CPM: cpm,
      ATC: Math.round(atc),
      Spends: spends,
      'Ad Sales': sales,
      'Ad ROAS': roas,
      'Ad Orders': ords,
      ACOS: `${acos.toFixed(2)}%`,
    });
  }

  out.sort((a, b) => Number(b.Spends) - Number(a.Spends));

  if (out.length > 0) {
    const totImp = out.reduce((s, r) => s + Number(r.Impressions), 0);
    const totAtc = out.reduce((s, r) => s + Number(r.ATC), 0);
    const totOrds = out.reduce((s, r) => s + Number(r['Ad Orders']), 0);
    const totSpends = round2(out.reduce((s, r) => s + Number(r.Spends), 0));
    const totSales = round2(out.reduce((s, r) => s + Number(r['Ad Sales']), 0));
    out.push({
      [labelCol]: 'Grand Total',
      Impressions: totImp,
      CPM: totImp > 0 ? round2((totSpends / totImp) * 1000) : 0.0,
      ATC: totAtc,
      Spends: totSpends,
      'Ad Sales': totSales,
      'Ad ROAS': totSpends > 0 ? round2(totSales / totSpends) : 0.0,
      'Ad Orders': totOrds,
      ACOS: `${(totSales > 0 ? round2((totSpends / totSales) * 100) : 0.0).toFixed(2)}%`,
    });
  }

  return { kind: 'flat', columns, rows: out };
}

export function classifyAdBucket(
  row: AdRow,
  matchCol: string | null,
  targetCol: string | null
): string {
  const mt = matchCol && row[matchCol] != null ? String(row[matchCol]).trim() : '';
  const tt = targetCol && row[targetCol] != null ? String(row[targetCol]).trim() : '';
  const tb = row['Tab Name'] != null ? String(row['Tab Name']).trim() : '';

  const mLow = mt.toLowerCase();
  const tLow = tt.toLowerCase();
  const bLow = tb.toLowerCase();
  const assetVal = row.Asset_Clean || 'Non-Recommendation';

  if (
    mLow.includes('manual') ||
    tLow.includes('manual') ||
    bLow.includes('keyword') ||
    bLow.includes('product_listing')
  ) {
    return 'Manual Ads';
  }
  if (
    mLow.includes('recommend') ||
    tLow.includes('recommend') ||
    assetVal !== 'Non-Recommendation'
  ) {
    return 'Recommendation Ads';
  }
  return mt ? mt.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : 'Other Ads';
}

export interface RegionCityAnalyticsResult {
  ovGeoSales: number;
  ovGeoOrders: number;
  ovGeoUnits: number;
  ovGeoAov: number;
  ovGeoRegions: number;
  stateOptions: Array<{ label: string; value: string }>;
  regionSummaryTable: FlatTable;
  stackedTable: FlatTable;
  flatExportTable: FlatTable;
  mainVarPie: PieDatum[];
  cityPie: PieDatum[];
  top3RegionsPies: Array<{ region: string; data: PieDatum[] }>;
}

function toTitle(str: string): string {
  return str.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatMrpLabel(num: number): string {
  if (Number.isInteger(num)) return `₹${Math.round(num).toLocaleString('en-US')}`;
  return `₹${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function buildRegionCityAnalytics(
  masterSalesDf: SalesRow[],
  salesColumns: string[],
  selCityMonth: string,
  selState: string
): RegionCityAnalyticsResult {
  const monthFiltered =
    selCityMonth === 'All Months'
      ? masterSalesDf
      : masterSalesDf.filter((r) => r.Month === selCityMonth);

  const stateCol = salesColumns.includes('Supply State')
    ? 'Supply State'
    : salesColumns.includes('Region')
      ? 'Region'
      : null;
  const cityCol = salesColumns.includes('Supply City')
    ? 'Supply City'
    : salesColumns.includes('City')
      ? 'City'
      : null;
  const orderCol =
    ['Order Id', 'Order ID', 'OrderId', 'order_id'].find((c) => salesColumns.includes(c)) ?? null;
  const prodCol =
    ['Product Name', 'Item Name', 'Product', 'item_name'].find((c) => salesColumns.includes(c)) ??
    null;
  const itemIdCol =
    ['Item Id', 'Item ID', 'item_id', 'SKU ID'].find((c) => salesColumns.includes(c)) ?? null;
  const mrpCol = ['MRP (Rs)', 'MRP', 'mrp'].find((c) => salesColumns.includes(c)) ?? null;

  // Build canonical product map per Item ID
  const idFreqMap = new Map<string, Map<string, number>>();
  if (prodCol && itemIdCol) {
    for (const r of monthFiltered) {
      const idStr = r[itemIdCol] != null ? String(r[itemIdCol]).trim() : '';
      const rawP = r[prodCol] != null && String(r[prodCol]).trim() !== '' ? String(r[prodCol]).trim() : 'Unknown';
      if (idStr) {
        if (!idFreqMap.has(idStr)) idFreqMap.set(idStr, new Map());
        const m = idFreqMap.get(idStr)!;
        m.set(rawP, (m.get(rawP) ?? 0) + 1);
      }
    }
  }
  const canonMap = new Map<string, string>();
  for (const [idStr, freq] of idFreqMap.entries()) {
    let bestName = '';
    let bestCount = -1;
    for (const [pName, cnt] of freq.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestName = pName;
      }
    }
    canonMap.set(idStr, bestName);
  }

  type EnrichedSales = {
    row: SalesRow;
    region: string;
    city: string;
    product: string;
    mrpNum: number;
    mrpLabel: string;
    orderKey: string | null;
    sales: number;
    qty: number;
  };

  const enriched: EnrichedSales[] = monthFiltered.map((r) => {
    const region = stateCol
      ? toTitle(String(r[stateCol] ?? 'Unspecified').trim() || 'Unspecified')
      : 'All Regions';
    const city = cityCol
      ? toTitle(String(r[cityCol] ?? 'Unspecified').trim() || 'Unspecified')
      : 'All Cities';
    let product = 'Unknown';
    if (prodCol) {
      const rawP =
        r[prodCol] != null && String(r[prodCol]).trim() !== '' ? String(r[prodCol]).trim() : 'Unknown';
      const idStr = itemIdCol && r[itemIdCol] != null ? String(r[itemIdCol]).trim() : '';
      product = (idStr && canonMap.get(idStr)) || rawP;
    }
    let mrpNum = 0;
    let mrpLabel = 'N/A';
    if (mrpCol) {
      const parsed = Number(r[mrpCol]);
      mrpNum = Number.isFinite(parsed) ? parsed : 0;
      mrpLabel = formatMrpLabel(mrpNum);
    }
    const orderKey =
      orderCol && r[orderCol] != null && String(r[orderCol]).trim() !== ''
        ? String(r[orderCol])
        : null;

    return {
      row: r,
      region,
      city,
      product,
      mrpNum,
      mrpLabel,
      orderKey,
      sales: r._gross_amt,
      qty: r._qty,
    };
  });

  const ovGeoSales = enriched.reduce((s, x) => s + x.sales, 0);
  const ovGeoOrders = orderCol
    ? new Set(enriched.map((x) => x.orderKey).filter((k): k is string => k !== null)).size
    : enriched.length;
  const ovGeoUnits = Math.round(enriched.reduce((s, x) => s + x.qty, 0));
  const ovGeoAov = ovGeoOrders > 0 ? round2(ovGeoSales / ovGeoOrders) : 0.0;
  const regionSet = new Set(enriched.map((x) => x.region));
  const ovGeoRegions = regionSet.size;

  // Region dropdown options
  const regAggMap = new Map<string, { sales: number; ordersSet: Set<string>; count: number; units: number }>();
  for (const x of enriched) {
    if (!regAggMap.has(x.region)) {
      regAggMap.set(x.region, { sales: 0, ordersSet: new Set(), count: 0, units: 0 });
    }
    const a = regAggMap.get(x.region)!;
    a.sales += x.sales;
    if (x.orderKey !== null) a.ordersSet.add(x.orderKey);
    a.count += 1;
    a.units += x.qty;
  }

  const stateOptions: Array<{ label: string; value: string }> = [
    {
      label: `🌐 All Regions · ₹${Math.round(ovGeoSales).toLocaleString('en-US')} · ${ovGeoOrders.toLocaleString('en-US')} Orders`,
      value: 'All Regions',
    },
  ];
  const sortedRegs = Array.from(regAggMap.entries()).sort((a, b) => b[1].sales - a[1].sales);
  for (const [regName, a] of sortedRegs) {
    const ords = orderCol ? a.ordersSet.size : a.count;
    stateOptions.push({
      label: `📍 ${regName} · ₹${Math.round(a.sales).toLocaleString('en-US')} · ${ords.toLocaleString('en-US')} Orders`,
      value: regName,
    });
  }

  const scoped = selState === 'All Regions' ? enriched : enriched.filter((x) => x.region === selState);

  // 1. Region-wise summary table
  const scopedRegMap = new Map<string, { ordersSet: Set<string>; count: number; units: number; sales: number }>();
  for (const x of scoped) {
    if (!scopedRegMap.has(x.region)) {
      scopedRegMap.set(x.region, { ordersSet: new Set(), count: 0, units: 0, sales: 0 });
    }
    const a = scopedRegMap.get(x.region)!;
    if (x.orderKey !== null) a.ordersSet.add(x.orderKey);
    a.count += 1;
    a.units += x.qty;
    a.sales += x.sales;
  }

  const regRows: DataRow[] = Array.from(scopedRegMap.entries())
    .map(([regName, a]) => {
      const ords = orderCol ? a.ordersSet.size : a.count;
      return {
        REGION: regName,
        ORDERS: ords,
        UNITS: Math.round(a.units),
        'SALES (₹)': round2(a.sales),
        'AOV (₹)': ords > 0 ? round2(a.sales / ords) : 0.0,
        'SHARE %': ovGeoSales > 0 ? round2((a.sales / ovGeoSales) * 100) : 0.0,
      };
    })
    .sort((a, b) => Number(b['SALES (₹)']) - Number(a['SALES (₹)']));

  const totRegOrders = regRows.reduce((s, r) => s + Number(r.ORDERS), 0);
  const totRegUnits = regRows.reduce((s, r) => s + Number(r.UNITS), 0);
  const totRegSales = round2(regRows.reduce((s, r) => s + Number(r['SALES (₹)']), 0));
  const totRegShare = round2(regRows.reduce((s, r) => s + Number(r['SHARE %']), 0));
  regRows.push({
    REGION: 'Grand Total',
    ORDERS: totRegOrders,
    UNITS: totRegUnits,
    'SALES (₹)': totRegSales,
    'AOV (₹)': totRegOrders > 0 ? round2(totRegSales / totRegOrders) : 0.0,
    'SHARE %': totRegShare,
  });

  const regionSummaryTable: FlatTable = {
    kind: 'flat',
    columns: ['REGION', 'ORDERS', 'UNITS', 'SALES (₹)', 'AOV (₹)', 'SHARE %'],
    rows: regRows,
  };

  // 2. Hierarchical Region -> City -> Product -> MRP Breakdown
  type GroupNode = {
    region: string;
    city: string;
    product: string;
    mrpLabel: string;
    mrpNum: number;
    orders: number;
    units: number;
    sales: number;
    aov: number;
  };
  const pmMap = new Map<string, { region: string; city: string; product: string; mrpLabel: string; mrpNum: number; ordersSet: Set<string>; count: number; units: number; sales: number }>();
  for (const x of scoped) {
    const key = `${x.region}|||${x.city}|||${x.product}|||${x.mrpLabel}|||${x.mrpNum}`;
    if (!pmMap.has(key)) {
      pmMap.set(key, {
        region: x.region,
        city: x.city,
        product: x.product,
        mrpLabel: x.mrpLabel,
        mrpNum: x.mrpNum,
        ordersSet: new Set(),
        count: 0,
        units: 0,
        sales: 0,
      });
    }
    const g = pmMap.get(key)!;
    if (x.orderKey !== null) g.ordersSet.add(x.orderKey);
    g.count += 1;
    g.units += x.qty;
    g.sales += x.sales;
  }

  const pmList: GroupNode[] = Array.from(pmMap.values()).map((g) => {
    const orders = orderCol ? g.ordersSet.size : g.count;
    return {
      region: g.region,
      city: g.city,
      product: g.product,
      mrpLabel: g.mrpLabel,
      mrpNum: g.mrpNum,
      orders,
      units: Math.round(g.units),
      sales: g.sales,
      aov: orders > 0 ? round2(g.sales / orders) : 0.0,
    };
  });

  const sumBy = (items: GroupNode[], keyFn: (g: GroupNode) => string): string[] => {
    const sums = new Map<string, number>();
    for (const item of items) {
      const k = keyFn(item);
      sums.set(k, (sums.get(k) ?? 0) + item.sales);
    }
    return Array.from(sums.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
  };

  const stackedRows: DataRow[] = [];
  const flatExportRows: DataRow[] = [];

  for (const regName of sumBy(pmList, (g) => g.region)) {
    const rSub = pmList.filter((g) => g.region === regName);
    const rSales = round2(rSub.reduce((s, x) => s + x.sales, 0));
    const rOrders = rSub.reduce((s, x) => s + x.orders, 0);
    const rUnits = rSub.reduce((s, x) => s + x.units, 0);
    stackedRows.push({
      'REGION / CITY / PRODUCT / MRP': `📍 ${regName}`,
      ORDERS: rOrders,
      UNITS: rUnits,
      'SALES (₹)': rSales,
      'AOV (₹)': rOrders > 0 ? round2(rSales / rOrders) : 0.0,
    });

    for (const cityName of sumBy(rSub, (g) => g.city)) {
      const cSub = rSub.filter((g) => g.city === cityName);
      const cSales = round2(cSub.reduce((s, x) => s + x.sales, 0));
      const cOrders = cSub.reduce((s, x) => s + x.orders, 0);
      const cUnits = cSub.reduce((s, x) => s + x.units, 0);
      stackedRows.push({
        'REGION / CITY / PRODUCT / MRP': `  🏙️ ${cityName}`,
        ORDERS: cOrders,
        UNITS: cUnits,
        'SALES (₹)': cSales,
        'AOV (₹)': cOrders > 0 ? round2(cSales / cOrders) : 0.0,
      });

      for (const prodName of sumBy(cSub, (g) => g.product)) {
        const pSub = cSub
          .filter((g) => g.product === prodName)
          .sort((a, b) => (b.sales !== a.sales ? b.sales - a.sales : a.mrpNum - b.mrpNum));
        const pSales = round2(pSub.reduce((s, x) => s + x.sales, 0));
        const pOrders = pSub.reduce((s, x) => s + x.orders, 0);
        const pUnits = pSub.reduce((s, x) => s + x.units, 0);
        stackedRows.push({
          'REGION / CITY / PRODUCT / MRP': `     ▸ ${prodName}`,
          ORDERS: pOrders,
          UNITS: pUnits,
          'SALES (₹)': pSales,
          'AOV (₹)': pOrders > 0 ? round2(pSales / pOrders) : 0.0,
        });

        for (const mRow of pSub) {
          const mSales = round2(mRow.sales);
          const mAov = round2(mRow.aov);
          stackedRows.push({
            'REGION / CITY / PRODUCT / MRP': `         • MRP: ${mRow.mrpLabel}`,
            ORDERS: mRow.orders,
            UNITS: mRow.units,
            'SALES (₹)': mSales,
            'AOV (₹)': mAov,
          });

          flatExportRows.push({
            REGION: regName,
            CITY: cityName,
            'PRODUCT NAME': prodName,
            MRP: mRow.mrpLabel,
            ORDERS: mRow.orders,
            UNITS: mRow.units,
            'SALES (₹)': mSales,
            'AOV (₹)': mAov,
          });
        }
      }
    }
  }

  const scopedOrdTot = orderCol
    ? new Set(scoped.map((x) => x.orderKey).filter((k): k is string => k !== null)).size
    : scoped.length;
  const scopedUnitTot = Math.round(scoped.reduce((s, x) => s + x.qty, 0));
  const scopedSalesTot = round2(scoped.reduce((s, x) => s + x.sales, 0));
  stackedRows.push({
    'REGION / CITY / PRODUCT / MRP': 'Grand Total',
    ORDERS: scopedOrdTot,
    UNITS: scopedUnitTot,
    'SALES (₹)': scopedSalesTot,
    'AOV (₹)': scoped.length > 0 ? round2(scopedSalesTot / Math.max(scopedOrdTot, 1)) : 0.0,
  });

  const stackedTable: FlatTable = {
    kind: 'flat',
    columns: ['REGION / CITY / PRODUCT / MRP', 'ORDERS', 'UNITS', 'SALES (₹)', 'AOV (₹)'],
    rows: stackedRows,
  };

  const flatExportTable: FlatTable = {
    kind: 'flat',
    columns: ['REGION', 'CITY', 'PRODUCT NAME', 'MRP', 'ORDERS', 'UNITS', 'SALES (₹)', 'AOV (₹)'],
    rows: flatExportRows,
  };

  // 3. Pie data builders
  const buildVariationPie = (slice: EnrichedSales[]): PieDatum[] => {
    const vMap = new Map<string, { sales: number; ordersSet: Set<string>; count: number; units: number }>();
    for (const x of slice) {
      const lbl = `${x.product} (${x.mrpLabel})`;
      if (!vMap.has(lbl)) {
        vMap.set(lbl, { sales: 0, ordersSet: new Set(), count: 0, units: 0 });
      }
      const g = vMap.get(lbl)!;
      g.sales += x.sales;
      if (x.orderKey !== null) g.ordersSet.add(x.orderKey);
      g.count += 1;
      g.units += x.qty;
    }
    const items = Array.from(vMap.entries())
      .map(([label, g]) => {
        const orders = orderCol ? g.ordersSet.size : g.count;
        return {
          label,
          value: g.sales,
          orders,
          units: Math.round(g.units),
          aov: orders > 0 ? round2(g.sales / orders) : 0.0,
        };
      })
      .filter((i) => i.value > 0)
      .sort((a, b) => b.value - a.value);

    const total = items.reduce((s, x) => s + x.value, 0);
    return items.map((x) => ({
      ...x,
      percent: total > 0 ? (x.value / total) * 100 : 0,
    }));
  };

  const mainVarPie = buildVariationPie(scoped);

  let cityPie: PieDatum[] = [];
  if (cityCol && enriched.length > 0) {
    const cMap = new Map<string, { sales: number; ordersSet: Set<string>; count: number }>();
    for (const x of enriched) {
      if (!cMap.has(x.city)) {
        cMap.set(x.city, { sales: 0, ordersSet: new Set(), count: 0 });
      }
      const g = cMap.get(x.city)!;
      g.sales += x.sales;
      if (x.orderKey !== null) g.ordersSet.add(x.orderKey);
      g.count += 1;
    }
    const top5 = Array.from(cMap.entries())
      .map(([label, g]) => {
        const orders = orderCol ? g.ordersSet.size : g.count;
        return {
          label,
          value: g.sales,
          orders,
          aov: orders > 0 ? round2(g.sales / orders) : 0.0,
        };
      })
      .filter((i) => i.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
    const total = top5.reduce((s, x) => s + x.value, 0);
    cityPie = top5.map((x) => ({
      ...x,
      percent: total > 0 ? (x.value / total) * 100 : 0,
    }));
  }

  const top3RegionNames = sortedRegs.slice(0, 3).map(([r]) => r);
  const top3RegionsPies = top3RegionNames.map((reg) => ({
    region: reg,
    data: buildVariationPie(enriched.filter((x) => x.region === reg)),
  }));

  return {
    ovGeoSales,
    ovGeoOrders,
    ovGeoUnits,
    ovGeoAov,
    ovGeoRegions,
    stateOptions,
    regionSummaryTable,
    stackedTable,
    flatExportTable,
    mainVarPie,
    cityPie,
    top3RegionsPies,
  };
}

export function buildMasterWorkbookSheets(
  finalDf: AdRow[],
  finalColumns: string[],
  masterSalesDf: SalesRow[],
  consolidatedRawTabs: Record<string, { columns: string[]; rows: DataRow[] }>
): Array<{ sheetName: string; columns: string[]; rows: DataRow[] }> {
  const ymSet = new Map<string, { year: number; month: number }>();
  const registerDate = (dt: Date | null) => {
    if (!dt) return;
    const ymKey = `${dt.getFullYear()}-${dt.getMonth() + 1}`;
    if (!ymSet.has(ymKey)) {
      ymSet.set(ymKey, { year: dt.getFullYear(), month: dt.getMonth() + 1 });
    }
  };
  finalDf.forEach((r) => registerDate(r._date_dt));
  masterSalesDf.forEach((r) => registerDate(r._sales_dt));

  const sortedYms = Array.from(ymSet.entries()).sort((a, b) => a[1].month - b[1].month);
  const relativeMonthMap = new Map<string, string>();
  sortedYms.forEach(([ymKey, { year, month }], idx) => {
    const mShort = SHORT_MONTHS[month - 1];
    const yTwo = String(year).slice(-2);
    relativeMonthMap.set(ymKey, `${idx + 1}. ${mShort}'${yTwo}`);
  });

  const getDurMonth = (dt: Date | null): string | null => {
    if (!dt) return null;
    return relativeMonthMap.get(`${dt.getFullYear()}-${dt.getMonth() + 1}`) ?? null;
  };

  const safeGet = (row: DataRow, names: string[]): any => {
    for (const n of names) {
      if (Object.prototype.hasOwnProperty.call(row, n) && row[n] !== undefined) {
        return row[n];
      }
    }
    return null;
  };

  const adsDumpCols = [
    'Duration (Month)',
    'Duration (Week)',
    'Manufacturer',
    'date_ist',
    'Campaign ID',
    'Campaign Name',
    'Subcampaign ID',
    'City',
    'Ad type',
    'Asset',
    'Targeting Type',
    'Franchise',
    'Category',
    'Sub Category',
    'Keyword',
    'Most Viewed Position',
    'Match Type',
    'Pacing Type',
    'CPM',
    'Total Budget',
    'Impressions',
    'Direct ATC',
    'Indirect ATC',
    'New Users',
    'Direct Sales',
    'Indirect Sales',
    'Direct Quantities Sold',
    'Indirect Quantities Sold',
    'Estimated Budget Consumed',
    'Direct RoAS',
    'Total RoAS',
    'latest on hold timestamp',
  ];

  const finalAdsDumpRows: DataRow[] = finalDf.map((r) => ({
    'Duration (Month)': getDurMonth(r._date_dt),
    'Duration (Week)': assignWeekFormattedDashboard(r._date_dt),
    Manufacturer: safeGet(r, ['Manufacturer', 'Manufacturer Name', 'manufacturer_name']),
    date_ist: formatDateSlash(r._date_dt),
    'Campaign ID': safeGet(r, ['Campaign ID', 'CampaignId']),
    'Campaign Name': safeGet(r, ['Campaign Name', 'Campaign']),
    'Subcampaign ID': safeGet(r, ['Subcampaign ID']),
    City: safeGet(r, ['City', 'Supply City', 'city_name']),
    'Ad type': safeGet(r, ['Ad type', 'Ad Type', 'Match Type', 'Ad Type Combined']),
    Asset: safeGet(r, ['Asset']),
    'Targeting Type': safeGet(r, ['Targeting Type', 'Targeting']),
    Franchise: safeGet(r, ['Franchise', 'Brand']),
    Category: safeGet(r, ['Category', 'category']),
    'Sub Category': safeGet(r, ['Sub Category', 'Subcategory']),
    Keyword: safeGet(r, ['Keyword', 'Search Term', 'Targeting Value']),
    'Most Viewed Position': r._most_viewed_position,
    'Match Type': safeGet(r, ['Match Type', 'Targeting Type']),
    'Pacing Type': safeGet(r, ['Pacing Type']),
    CPM: safeGet(r, ['CPM']),
    'Total Budget': safeGet(r, ['Total Budget', 'Budget']),
    Impressions: r._impressions,
    'Direct ATC': r._direct_atc,
    'Indirect ATC': r._indirect_atc,
    'New Users': safeGet(r, ['New Users']),
    'Direct Sales': r._direct_sales,
    'Indirect Sales': r._indirect_sales,
    'Direct Quantities Sold': r._direct_orders,
    'Indirect Quantities Sold': r._indirect_orders,
    'Estimated Budget Consumed': r._budget_consumed,
    'Direct RoAS': safeGet(r, ['Direct RoAS', 'Direct ROAS']),
    'Total RoAS': safeGet(r, ['Total RoAS', 'Total ROAS', 'ROAS']),
    'latest on hold timestamp': safeGet(r, ['latest on hold timestamp']),
  }));

  const overallDumpCols = [
    'item_id',
    'item_name',
    'Oum',
    'Franchise',
    'manufacturer_id',
    'manufacturer_name',
    'city_id',
    'city_name',
    'category',
    'date',
    'Duration (Month)',
    'Duration (Week)',
    'qty_sold',
    'mrp',
    'gross_sales',
    'Region',
  ];

  const finalOverallDumpRows: DataRow[] = masterSalesDf.map((r) => ({
    item_id: safeGet(r, ['item_id', 'Item Id', 'Item ID', 'SKU ID', 'Product ID']),
    item_name: safeGet(r, ['item_name', 'Item Name', 'Product Name', 'Product']),
    Oum: safeGet(r, ['Oum', 'UOM', 'uom', 'Unit']),
    Franchise: safeGet(r, ['Franchise', 'Brand', 'Brand Name']),
    manufacturer_id: safeGet(r, ['manufacturer_id', 'Manufacturer ID']),
    manufacturer_name: safeGet(r, ['manufacturer_name', 'Manufacturer', 'Manufacturer Name']),
    city_id: safeGet(r, ['city_id', 'City ID']),
    city_name: safeGet(r, ['city_name', 'City', 'Supply City']),
    category: safeGet(r, ['category', 'Category', 'Business Category']),
    date: formatDateSlash(r._sales_dt),
    'Duration (Month)': getDurMonth(r._sales_dt),
    'Duration (Week)': assignWeekFormattedDashboard(r._sales_dt),
    qty_sold: r._qty,
    mrp: safeGet(r, ['mrp', 'MRP', 'MRP (Rs)', 'Selling Price (Rs)']),
    gross_sales: r._gross_amt,
    Region: safeGet(r, ['Region', 'Supply State', 'State']),
  }));

  const cleanMasterCols = finalColumns.filter(
    (c) => !c.startsWith('_') && c !== 'Ad Type Combined' && c !== 'Asset_Clean'
  );
  const cleanMasterRows: DataRow[] = finalDf.map((r) => {
    const obj: DataRow = {};
    for (const c of cleanMasterCols) obj[c] = r[c] ?? null;
    return obj;
  });

  const recAdsRows: DataRow[] = [];
  const manAdsRows: DataRow[] = [];
  for (const r of finalAdsDumpRows) {
    const mt = String(r['Match Type'] ?? '').toLowerCase();
    const tt = String(r['Targeting Type'] ?? '').toLowerCase();
    const at = String(r['Ad type'] ?? '').toLowerCase();
    const asStr = String(r.Asset ?? '').trim();
    const hasAsset = !['', 'nan', 'None', 'NA', 'N/A', '#-NA', 'Non-Recommendation'].includes(asStr);
    const isRec =
      mt.includes('recommend') || tt.includes('recommend') || at.includes('recommend') || hasAsset;
    const isMan =
      (mt.includes('manual') ||
        tt.includes('manual') ||
        at.includes('manual') ||
        at.includes('keyword') ||
        at.includes('product_listing')) &&
      !isRec;
    if (isRec) recAdsRows.push(r);
    if (isMan) manAdsRows.push(r);
  }

  // Category Dump
  const categoryRows: DataRow[] = [];
  const catColSet = new Set<string>();
  const salesCatMap = new Map<string, { dur: any; reg: any; cat: any; units: number; gross: number }>();
  for (const r of finalOverallDumpRows) {
    if (r.category !== null && r.category !== undefined && String(r.category).trim() !== '') {
      const k = `${r['Duration (Month)'] ?? ''}|||${r.Region ?? ''}|||${r.category}`;
      if (!salesCatMap.has(k)) {
        salesCatMap.set(k, {
          dur: r['Duration (Month)'] ?? null,
          reg: r.Region ?? null,
          cat: r.category,
          units: 0,
          gross: 0,
        });
      }
      const g = salesCatMap.get(k)!;
      g.units += Number(r.qty_sold) || 0;
      g.gross += Number(r.gross_sales) || 0;
    }
  }
  for (const g of salesCatMap.values()) {
    const row: DataRow = {
      'Duration (Month)': g.dur,
      Region: g.reg,
      category: g.cat,
      Units_Sold: g.units,
      Gross_Sales: g.gross,
      Source: 'Sales',
    };
    Object.keys(row).forEach((k) => catColSet.add(k));
    categoryRows.push(row);
  }

  const adsCatMap = new Map<string, DataRow>();
  for (const r of finalAdsDumpRows) {
    if (r.Category !== null && r.Category !== undefined && String(r.Category).trim() !== '') {
      const k = `${r['Duration (Month)'] ?? ''}|||${r.Category}|||${r['Sub Category'] ?? ''}`;
      if (!adsCatMap.has(k)) {
        adsCatMap.set(k, {
          'Duration (Month)': r['Duration (Month)'] ?? null,
          Category: r.Category,
          'Sub Category': r['Sub Category'] ?? null,
          Impressions: 0,
          Direct_ATC: 0,
          Indirect_ATC: 0,
          Spends: 0,
          Direct_Sales: 0,
          Indirect_Sales: 0,
          Direct_Orders: 0,
          Indirect_Orders: 0,
          Total_Ad_Sales: 0,
          Total_Ad_Orders: 0,
          Source: 'Ads',
        });
      }
      const g = adsCatMap.get(k)!;
      g.Impressions += Number(r.Impressions) || 0;
      g.Direct_ATC += Number(r['Direct ATC']) || 0;
      g.Indirect_ATC += Number(r['Indirect ATC']) || 0;
      g.Spends += Number(r['Estimated Budget Consumed']) || 0;
      g.Direct_Sales += Number(r['Direct Sales']) || 0;
      g.Indirect_Sales += Number(r['Indirect Sales']) || 0;
      g.Direct_Orders += Number(r['Direct Quantities Sold']) || 0;
      g.Indirect_Orders += Number(r['Indirect Quantities Sold']) || 0;
      g.Total_Ad_Sales = g.Direct_Sales + g.Indirect_Sales;
      g.Total_Ad_Orders = g.Direct_Orders + g.Indirect_Orders;
    }
  }
  for (const row of adsCatMap.values()) {
    Object.keys(row).forEach((k) => catColSet.add(k));
    categoryRows.push(row);
  }

  const sheets: Array<{ sheetName: string; columns: string[]; rows: DataRow[] }> = [
    { sheetName: 'Consolidated_Master', columns: cleanMasterCols, rows: cleanMasterRows },
    { sheetName: 'ADs Dump', columns: adsDumpCols, rows: finalAdsDumpRows },
  ];
  const included = new Set<string>(['Consolidated_Master', 'ADs Dump']);

  if (recAdsRows.length > 0) {
    sheets.push({ sheetName: 'Recommendation Ads Dump', columns: adsDumpCols, rows: recAdsRows });
    included.add('Recommendation Ads Dump');
  }
  if (manAdsRows.length > 0) {
    sheets.push({ sheetName: 'Manual Ads Dump', columns: adsDumpCols, rows: manAdsRows });
    included.add('Manual Ads Dump');
  }
  if (finalOverallDumpRows.length > 0) {
    sheets.push({ sheetName: 'Overall Dump', columns: overallDumpCols, rows: finalOverallDumpRows });
    included.add('Overall Dump');
  }
  if (categoryRows.length > 0) {
    sheets.push({ sheetName: 'Category Dump', columns: Array.from(catColSet), rows: categoryRows });
    included.add('Category Dump');
  }

  for (const [rawTabName, tabData] of Object.entries(consolidatedRawTabs)) {
    const cleanName = rawTabName.slice(0, 31);
    if (!included.has(cleanName)) {
      const cols = tabData.columns.filter((c) => !c.startsWith('_'));
      const cleanRows = tabData.rows.map((r) => {
        const o: DataRow = {};
        for (const c of cols) o[c] = r[c] ?? null;
        return o;
      });
      sheets.push({ sheetName: cleanName, columns: cols, rows: cleanRows });
      included.add(cleanName);
    }
  }

  return sheets;
}
