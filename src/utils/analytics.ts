import type {
  AdRow,
  AnyTable,
  DataRow,
  FlatTable,
  MultiIndexColumn,
  MultiIndexPivotTable,
  PieDatum,
  RoasTrendMeta,
  SalesRow,
} from '../types/analytics';
import { isInvalidKeywordValue } from './keywordCannibalization';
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

export function round1(val: number): number {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}

export function formatMvpValue(val: number): string {
  const r = round1(val);
  return Math.abs(r - Math.round(r)) < 1e-6 ? String(Math.round(r)) : r.toFixed(1);
}

export function computeMoMMvpTrend(
  prevMvp: number | null | undefined,
  currMvp: number | null | undefined,
  prevMonth: string,
  currMonth: string
): RoasTrendMeta | null {
  if (
    prevMvp === null ||
    prevMvp === undefined ||
    currMvp === null ||
    currMvp === undefined ||
    !(prevMvp > 0 && currMvp > 0)
  ) {
    return null;
  }
  const prevRounded = round1(prevMvp);
  const currRounded = round1(currMvp);
  const delta = round1(currRounded - prevRounded);
  if (delta === 0) return null;
  return {
    dir: currRounded < prevRounded ? 'up' : 'down',
    prevRoas: prevRounded,
    currRoas: currRounded,
    delta,
    prevMonth,
    currMonth,
    isOneDecimalMetric: true,
    isInverseRank: true,
  };
}

export function computeValueTrend(
  prevVal: number,
  currVal: number,
  prevMonth: string,
  currMonth: string,
  isIntegerMetric = false
): RoasTrendMeta | null {
  if (!(prevVal > 0 && currVal > 0)) return null;
  const prevRounded = isIntegerMetric ? Math.round(prevVal) : round2(prevVal);
  const currRounded = isIntegerMetric ? Math.round(currVal) : round2(currVal);
  const delta = isIntegerMetric ? currRounded - prevRounded : round2(currRounded - prevRounded);
  if (delta === 0) return null;
  const pctChange = round2(((currVal - prevVal) / prevVal) * 100);
  return {
    dir: delta > 0 ? 'up' : 'down',
    prevRoas: prevRounded,
    currRoas: currRounded,
    delta,
    prevMonth,
    currMonth,
    pctChange,
    isIntegerMetric,
  };
}

export function computeMoMRoasTrendForPair(
  prev: { spends: number; sales: number } | undefined,
  curr: { spends: number; sales: number } | undefined,
  prevMonth: string,
  currMonth: string
): RoasTrendMeta | null {
  if (!prev || !curr || prev.spends <= 0 || curr.spends <= 0) return null;
  const prevRoas = round2(prev.sales / prev.spends);
  const currRoas = round2(curr.sales / curr.spends);
  const delta = round2(currRoas - prevRoas);
  if (delta === 0) return null;
  const pctChange = prevRoas > 0 ? round2(((currRoas - prevRoas) / prevRoas) * 100) : null;
  return {
    dir: delta > 0 ? 'up' : 'down',
    prevRoas,
    currRoas,
    delta,
    prevMonth,
    currMonth,
    pctChange,
  };
}

export function computeMoMRoasTrend(
  monthStats: Map<string, { spends: number; sales: number }>,
  monthsAsc: string[]
): RoasTrendMeta | null {
  if (monthsAsc.length < 2) return null;
  const currMonth = monthsAsc[monthsAsc.length - 1];
  const prevMonth = monthsAsc[monthsAsc.length - 2];
  return computeMoMRoasTrendForPair(
    monthStats.get(prevMonth),
    monthStats.get(currMonth),
    prevMonth,
    currMonth
  );
}

export function getCalendarMonthsAsc(
  rows: Array<{ Month?: string | null; _date_dt?: Date | null; _sales_dt?: Date | null }>
): string[] {
  const rankMap = new Map<string, number>();
  for (const r of rows) {
    if (r.Month === null || r.Month === undefined || String(r.Month).trim() === '') continue;
    const m = String(r.Month).trim().toUpperCase();
    const dt = r._date_dt ?? r._sales_dt ?? null;
    const ymRank =
      dt && !Number.isNaN(dt.getTime())
        ? dt.getFullYear() * 100 + (dt.getMonth() + 1)
        : 999900 + (MONTH_ORDER_ASC[m] ?? 99);
    const prev = rankMap.get(m);
    if (prev === undefined || ymRank < prev) {
      rankMap.set(m, ymRank);
    }
  }
  return Array.from(rankMap.entries())
    .sort((a, b) => a[1] - b[1] || (MONTH_ORDER_ASC[a[0]] ?? 99) - (MONTH_ORDER_ASC[b[0]] ?? 99))
    .map(([m]) => m);
}

export function getPriorRawMonth(rawMonthsAsc: string[], targetMonth: string): string | null {
  if (!targetMonth) return null;
  const idx = rawMonthsAsc.indexOf(targetMonth);
  return idx >= 1 ? rawMonthsAsc[idx - 1] : null;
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

  const isExplicitDecimalMetric = [
    'ROAS',
    'AD ROAS',
    'DIRECT ROAS',
    'TOTAL ROAS',
    'TROAS',
    'AOV',
    'AOV (₹)',
    'CPA',
    'CPA (₹)',
    'CPM',
    'DRR',
    'DRR (UNITS/DAY)',
    'SALES DRR',
    'INV 30D DRR',
    'ACTIVE DRR',
    'MRP DRR',
    'ORDER RATE/DAY',
    'MRP ORDER RATE/DAY',
    'DOH (DAYS)',
    'TOTAL DOH (+INC)',
    'REGIONAL DOH',
    'HALO RATIO',
  ].includes(col);

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (col === 'AVG MVP' || col === 'MOST VIEWED POSITION') {
      return value > 0 ? formatMvpValue(value) : '0';
    }
    const rounded = round2(value);
    if (isPercentage) {
      return `${rounded.toFixed(2)}%`;
    }
    if (
      [
        'SPEND',
        'SPENDS',
        'SALES',
        'AD SALES',
        'TOTAL SALES',
        'OVERALL SALES',
        'OV SALES',
        'ORGANIC SALES (₹)',
        'GROSS SALES (₹)',
        'SALES REVENUE (₹)',
        'MRP SALES (₹)',
      ].includes(col)
    ) {
      return Math.abs(rounded - Math.round(rounded)) < 1e-6
        ? Math.round(rounded).toLocaleString('en-US')
        : rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (isExplicitDecimalMetric) {
      return rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (Math.abs(rounded - Math.round(rounded)) < 1e-6) {
      return Math.round(rounded).toLocaleString('en-US');
    }
    return rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // Also round numeric percentage strings if needed (e.g. "12.3456%")
  const str = String(value);
  if (str.endsWith('%')) {
    const num = Number(str.slice(0, -1).replace(/,/g, '').trim());
    if (Number.isFinite(num)) {
      return `${round2(num).toFixed(2)}%`;
    }
  }
  return str;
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
  const allMonths = getCalendarMonthsAsc(hasSales ? [...working, ...salesRows] : working);

  const columns = hasSales
    ? [
        'Month',
        'Impressions',
        'CPM',
        'ATC',
        'Spends',
        'Ad Sales',
        'Overall Sales',
        'Overall Units',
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
      const ovUnits = Math.round(mSales.reduce((s, r) => s + r._qty, 0));
      const ovOrders = countOrders(mSales);
      const tacos = ovSales > 0 ? round2((spends / ovSales) * 100) : 0.0;
      const troas = spends > 0 ? round2(ovSales / spends) : 0.0;

      row['Overall Sales'] = ovSales;
      row['Overall Units'] = ovUnits;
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

  const roasTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  if (rows.length >= 2) {
    for (let i = 1; i < rows.length; i++) {
      const prev = rows[i - 1];
      const curr = rows[i];
      const prevM = String(prev.Month ?? '');
      const currM = String(curr.Month ?? '');
      const cellTrends: Record<string, RoasTrendMeta> = {};

      if (Number(prev.Spends) > 0 && Number(curr.Spends) > 0) {
        const tAdSales = computeValueTrend(
          Number(prev['Ad Sales'] ?? 0),
          Number(curr['Ad Sales'] ?? 0),
          prevM,
          currM
        );
        if (tAdSales) cellTrends['Ad Sales'] = tAdSales;

        const tAdRoas = computeValueTrend(
          Number(prev['Ad ROAS'] ?? 0),
          Number(curr['Ad ROAS'] ?? 0),
          prevM,
          currM
        );
        if (tAdRoas) cellTrends['Ad ROAS'] = tAdRoas;

        if (hasSales) {
          const tTroas = computeValueTrend(
            Number(prev.TROAS ?? 0),
            Number(curr.TROAS ?? 0),
            prevM,
            currM
          );
          if (tTroas) cellTrends.TROAS = tTroas;
        }
      }

      if (hasSales) {
        const tOvSales = computeValueTrend(
          Number(prev['Overall Sales'] ?? 0),
          Number(curr['Overall Sales'] ?? 0),
          prevM,
          currM
        );
        if (tOvSales) cellTrends['Overall Sales'] = tOvSales;

        const tOvUnits = computeValueTrend(
          Number(prev['Overall Units'] ?? 0),
          Number(curr['Overall Units'] ?? 0),
          prevM,
          currM,
          true
        );
        if (tOvUnits) cellTrends['Overall Units'] = tOvUnits;
      }

      if (Object.keys(cellTrends).length > 0) {
        roasTrends[currM] = cellTrends;
      }
    }
  }

  return {
    kind: 'flat',
    columns,
    rows,
    ...(Object.keys(roasTrends).length > 0 ? { roasTrends } : {}),
  };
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
  selectedMonths?: string[],
  rawAdRows?: AdRow[],
  disableTrends = false
): MultiIndexPivotTable | null {
  if (!entityCol) return null;
  const hasEntity = adRows.some((r) => Object.prototype.hasOwnProperty.call(r, entityCol));
  if (!hasEntity) return null;

  const isKeywordEntity = ['keyword', 'search term', 'targeting value', 'search_term'].includes(
    entityCol.trim().toLowerCase()
  );

  let working = adRows.filter(
    (r) =>
      r[entityCol] !== null &&
      r[entityCol] !== undefined &&
      String(r[entityCol]).trim() !== '' &&
      (!isKeywordEntity || !isInvalidKeywordValue(r[entityCol])) &&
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
    'Most Viewed Position',
    'Sales',
    'ROAS',
    'ACOS',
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
    if (r._most_viewed_position > 0) {
      agg.posSum += r._most_viewed_position;
      agg.posCount += 1;
    }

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
        const meanPos = agg.posCount > 0 ? round1(agg.posSum / agg.posCount) : 0;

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
    const posRows = mRows.filter((r) => r._most_viewed_position > 0);
    const meanPos =
      posRows.length > 0
        ? round1(posRows.reduce((s, r) => s + r._most_viewed_position, 0) / posRows.length)
        : 0;

    gtValues[`${month}__Impressions`] = totalImp;
    gtValues[`${month}__CPM`] = totalImp > 0 ? round2((totalSpends / totalImp) * 1000) : 0.0;
    gtValues[`${month}__ATC`] = totalAtc;
    gtValues[`${month}__Orders`] = totalOrders;
    gtValues[`${month}__Spends`] = round2(totalSpends);
    gtValues[`${month}__Sales`] = round2(totalSales);
    gtValues[`${month}__ROAS`] = totalSpends > 0 ? round2(totalSales / totalSpends) : 0.0;
    gtValues[`${month}__ACOS`] = totalSales > 0 ? round2((totalSpends / totalSales) * 100) : 0.0;
    gtValues[`${month}__Most Viewed Position`] = meanPos;
  }
  rows.push({ indexValue: 'Grand Total', values: gtValues });

  const cellTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  if (!disableTrends) {
    const rawSource = rawAdRows ?? adRows;
    const rawMonthsAsc = getCalendarMonthsAsc(rawSource);
    const priorMonthsNeeded = new Set<string>();
    const monthPrevMap = new Map<string, string>();
    for (const m of months) {
      const prevM = getPriorRawMonth(rawMonthsAsc, m);
      if (prevM) {
        priorMonthsNeeded.add(prevM);
        monthPrevMap.set(m, prevM);
      }
    }

    if (monthPrevMap.size > 0) {
      type TrendStats = {
        spends: number;
        sales: number;
        orders: number;
        posSum: number;
        posCount: number;
      };
      const rawEntityStats = new Map<string, Map<string, TrendStats>>();
      const rawGtStats = new Map<string, TrendStats>();

      for (const r of rawSource) {
        if (!r.Month || !priorMonthsNeeded.has(r.Month)) continue;
        if (r[entityCol] === null || r[entityCol] === undefined || String(r[entityCol]).trim() === '') {
          continue;
        }
        if (isKeywordEntity && isInvalidKeywordValue(r[entityCol])) continue;
        const entity = String(r[entityCol]);
        if (!rawEntityStats.has(entity)) rawEntityStats.set(entity, new Map());
        const mMap = rawEntityStats.get(entity)!;
        const eAcc = mMap.get(r.Month) ?? {
          spends: 0,
          sales: 0,
          orders: 0,
          posSum: 0,
          posCount: 0,
        };
        eAcc.spends += r._budget_consumed;
        eAcc.sales += r._sales;
        eAcc.orders += r._orders;
        if (r._most_viewed_position > 0) {
          eAcc.posSum += r._most_viewed_position;
          eAcc.posCount += 1;
        }
        mMap.set(r.Month, eAcc);

        const gAcc = rawGtStats.get(r.Month) ?? {
          spends: 0,
          sales: 0,
          orders: 0,
          posSum: 0,
          posCount: 0,
        };
        gAcc.spends += r._budget_consumed;
        gAcc.sales += r._sales;
        gAcc.orders += r._orders;
        if (r._most_viewed_position > 0) {
          gAcc.posSum += r._most_viewed_position;
          gAcc.posCount += 1;
        }
        rawGtStats.set(r.Month, gAcc);
      }

      const computeCellSet = (
        rowKey: string,
        getCurr: (m: string) => TrendStats | undefined,
        getPrev: (m: string) => TrendStats | undefined
      ) => {
        const rec: Record<string, RoasTrendMeta> = {};
        for (const m of months) {
          const prevM = monthPrevMap.get(m);
          if (!prevM) continue;
          const prevSt = getPrev(prevM);
          const currSt = getCurr(m);
          if (!prevSt || !currSt) continue;
          const roasT = computeMoMRoasTrendForPair(prevSt, currSt, prevM, m);
          if (roasT) rec[`${m}__ROAS`] = roasT;
          const salesT = computeValueTrend(prevSt.sales, currSt.sales, prevM, m);
          if (salesT) rec[`${m}__Sales`] = salesT;
          const ordersT = computeValueTrend(prevSt.orders, currSt.orders, prevM, m, true);
          if (ordersT) rec[`${m}__Orders`] = ordersT;
          const prevMvp = prevSt.posCount > 0 ? prevSt.posSum / prevSt.posCount : null;
          const currMvp = currSt.posCount > 0 ? currSt.posSum / currSt.posCount : null;
          const mvpT = computeMoMMvpTrend(prevMvp, currMvp, prevM, m);
          if (mvpT) rec[`${m}__Most Viewed Position`] = mvpT;
        }
        if (Object.keys(rec).length > 0) {
          cellTrends[rowKey] = rec;
        }
      };

      for (const entity of sortedEntities) {
        const eWorkingMap = byEntityMonth.get(entity);
        const eRawMap = rawEntityStats.get(entity);
        computeCellSet(
          entity,
          (m) => {
            const w = eWorkingMap?.get(m);
            return w
              ? {
                  spends: w.spends,
                  sales: w.sales,
                  orders: w.orders,
                  posSum: w.posSum,
                  posCount: w.posCount,
                }
              : undefined;
          },
          (pm) => {
            const w = eWorkingMap?.get(pm);
            if (w) {
              return {
                spends: w.spends,
                sales: w.sales,
                orders: w.orders,
                posSum: w.posSum,
                posCount: w.posCount,
              };
            }
            return eRawMap?.get(pm);
          }
        );
      }

      computeCellSet(
        'Grand Total',
        (m) => {
          const sp = Number(gtValues[`${m}__Spends`] ?? 0);
          const sa = Number(gtValues[`${m}__Sales`] ?? 0);
          const or = Number(gtValues[`${m}__Orders`] ?? 0);
          const mv = Number(gtValues[`${m}__Most Viewed Position`] ?? 0);
          return sp > 0 || sa > 0
            ? {
                spends: sp,
                sales: sa,
                orders: or,
                posSum: mv > 0 ? mv : 0,
                posCount: mv > 0 ? 1 : 0,
              }
            : undefined;
        },
        (pm) => {
          if (gtValues[`${pm}__Spends`] !== undefined) {
            const mv = Number(gtValues[`${pm}__Most Viewed Position`] ?? 0);
            return {
              spends: Number(gtValues[`${pm}__Spends`] ?? 0),
              sales: Number(gtValues[`${pm}__Sales`] ?? 0),
              orders: Number(gtValues[`${pm}__Orders`] ?? 0),
              posSum: mv > 0 ? mv : 0,
              posCount: mv > 0 ? 1 : 0,
            };
          }
          return rawGtStats.get(pm);
        }
      );
    }
  }

  return {
    kind: 'multi',
    indexName: entityCol.toUpperCase(),
    months,
    metricsOrder,
    columns,
    rows,
    cellTrends,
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
    ? ['Week', 'Impressions', 'CPM', 'Spends', 'Ad Sales', 'Overall Sales', 'Overall Units', 'Ad ROAS', 'TROAS', 'Ad Orders', 'Overall Orders', 'TACOS']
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
      const ovUnits = Math.round(wSales.reduce((s, r) => s + r._qty, 0));
      const ovOrders = countOrders(wSales);
      const tacos = ovSales > 0 ? round2((spends / ovSales) * 100) : 0.0;
      const troas = spends > 0 ? round2(ovSales / spends) : 0.0;

      rowData['Overall Sales'] = ovSales;
      rowData['Overall Units'] = ovUnits;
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
      const totOvUnits = rows.reduce((s, r) => s + Number(r['Overall Units']), 0);
      const totOvOrders = rows.reduce((s, r) => s + Number(r['Overall Orders']), 0);
      summary['Overall Sales'] = totOvSales;
      summary['Overall Units'] = totOvUnits;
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

export interface AdPerfTrendContext {
  rawAdRows: AdRow[];
  disableTrends?: boolean;
  filterPredicate?: (r: AdRow) => boolean;
}

export function computeAdPerfRows(
  rowsSub: AdRow[],
  groupCol: string,
  labelCol = 'ITEM',
  trendContext?: AdPerfTrendContext
): FlatTable {
  if (rowsSub.length === 0) return { kind: 'flat', columns: [], rows: [] };
  const hasCol = rowsSub.some((r) => Object.prototype.hasOwnProperty.call(r, groupCol));
  if (!hasCol) return { kind: 'flat', columns: [], rows: [] };

  const isKeywordGroup = ['keyword', 'search term', 'targeting value', 'search_term'].includes(
    groupCol.trim().toLowerCase()
  );

  const groups = new Map<string, AdRow[]>();
  for (const r of rowsSub) {
    const raw = r[groupCol];
    if (isKeywordGroup && isInvalidKeywordValue(raw)) continue;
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
    'ATC %',
    'Spends',
    ...(isKeywordGroup ? ['Avg MVP'] : []),
    'Ad Sales',
    'Ad ROAS',
    'Ad Orders',
    'CPA (₹)',
    'ACOS',
  ];

  const distinctMonths = getCalendarMonthsAsc(rowsSub);
  const rawSource = trendContext?.rawAdRows ?? rowsSub;
  const rawMonthsAsc = getCalendarMonthsAsc(rawSource);
  const currM =
    !trendContext?.disableTrends && distinctMonths.length > 0
      ? distinctMonths[distinctMonths.length - 1]
      : '';
  const prevM = currM ? getPriorRawMonth(rawMonthsAsc, currM) : null;
  const hasTrendPair = prevM !== null;

  const roasTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  type TrendAgg = {
    spends: number;
    sales: number;
    orders: number;
    posSum: number;
    posCount: number;
  };
  const rawMonthEntityMap = new Map<string, Map<string, TrendAgg>>();
  const grandMonthStats = new Map<string, TrendAgg>();

  if (hasTrendPair && prevM) {
    for (const r of rawSource) {
      if (r.Month !== prevM && r.Month !== currM) continue;
      if (trendContext?.filterPredicate && !trendContext.filterPredicate(r)) continue;
      const raw = r[groupCol];
      if (isKeywordGroup && isInvalidKeywordValue(raw)) continue;
      const lbl =
        raw !== null && raw !== undefined && String(raw).trim() !== ''
          ? String(raw).trim()
          : 'Unspecified';
      if (!rawMonthEntityMap.has(lbl)) rawMonthEntityMap.set(lbl, new Map());
      const eMap = rawMonthEntityMap.get(lbl)!;
      const eAcc = eMap.get(r.Month) ?? {
        spends: 0,
        sales: 0,
        orders: 0,
        posSum: 0,
        posCount: 0,
      };
      eAcc.spends += r._budget_consumed;
      eAcc.sales += r._sales;
      eAcc.orders += r._orders;
      if (r._most_viewed_position > 0) {
        eAcc.posSum += r._most_viewed_position;
        eAcc.posCount += 1;
      }
      eMap.set(r.Month, eAcc);

      const gtAcc = grandMonthStats.get(r.Month) ?? {
        spends: 0,
        sales: 0,
        orders: 0,
        posSum: 0,
        posCount: 0,
      };
      gtAcc.spends += r._budget_consumed;
      gtAcc.sales += r._sales;
      gtAcc.orders += r._orders;
      if (r._most_viewed_position > 0) {
        gtAcc.posSum += r._most_viewed_position;
        gtAcc.posCount += 1;
      }
      grandMonthStats.set(r.Month, gtAcc);
    }
  }

  let totPosSum = 0;
  let totPosCount = 0;

  const out: DataRow[] = [];
  for (const [lbl, g] of groups.entries()) {
    const imp = g.reduce((s, r) => s + r._impressions, 0);
    const atc = g.reduce((s, r) => s + r._atc, 0);
    const ords = Math.round(g.reduce((s, r) => s + r._orders, 0));
    const spends = round2(g.reduce((s, r) => s + r._budget_consumed, 0));
    const sales = round2(g.reduce((s, r) => s + r._sales, 0));
    const cpm = imp > 0 ? round2((spends / imp) * 1000) : 0.0;
    const atcRate = imp > 0 ? round2((atc / imp) * 100) : 0.0;
    const roas = spends > 0 ? round2(sales / spends) : 0.0;
    const cpa = ords > 0 ? round2(spends / ords) : 0.0;
    const acos = sales > 0 ? round2((spends / sales) * 100) : 0.0;
    const posRows = g.filter((r) => r._most_viewed_position > 0);
    const posSum = posRows.reduce((s, r) => s + r._most_viewed_position, 0);
    totPosSum += posSum;
    totPosCount += posRows.length;
    const avgMvp = posRows.length > 0 ? round1(posSum / posRows.length) : '—';

    if (hasTrendPair && prevM) {
      const mStats = rawMonthEntityMap.get(lbl);
      const prevBucket = mStats?.get(prevM);
      const currBucket = mStats?.get(currM);
      const rowTrendMap: Record<string, RoasTrendMeta> = {};
      const roasT = computeMoMRoasTrendForPair(prevBucket, currBucket, prevM, currM);
      if (roasT) rowTrendMap['Ad ROAS'] = roasT;
      if (prevBucket && currBucket) {
        const salesT = computeValueTrend(prevBucket.sales, currBucket.sales, prevM, currM);
        if (salesT) rowTrendMap['Ad Sales'] = salesT;
        const ordersT = computeValueTrend(
          prevBucket.orders,
          currBucket.orders,
          prevM,
          currM,
          true
        );
        if (ordersT) rowTrendMap['Ad Orders'] = ordersT;
        if (isKeywordGroup) {
          const prevMvp =
            prevBucket.posCount > 0 ? prevBucket.posSum / prevBucket.posCount : null;
          const currMvp =
            currBucket.posCount > 0 ? currBucket.posSum / currBucket.posCount : null;
          const mvpT = computeMoMMvpTrend(prevMvp, currMvp, prevM, currM);
          if (mvpT) rowTrendMap['Avg MVP'] = mvpT;
        }
      }
      if (Object.keys(rowTrendMap).length > 0) {
        roasTrends[lbl] = rowTrendMap;
      }
    }

    const rowObj: DataRow = {
      [labelCol]: lbl,
      Impressions: Math.round(imp),
      CPM: cpm,
      ATC: Math.round(atc),
      'ATC %': `${atcRate.toFixed(2)}%`,
      Spends: spends,
      'Ad Sales': sales,
      'Ad ROAS': roas,
      'Ad Orders': ords,
      'CPA (₹)': cpa,
      ACOS: `${acos.toFixed(2)}%`,
    };
    if (isKeywordGroup) {
      rowObj['Avg MVP'] = avgMvp;
    }
    out.push(rowObj);
  }

  out.sort((a, b) => Number(b.Spends) - Number(a.Spends));

  if (out.length > 0) {
    const totImp = out.reduce((s, r) => s + Number(r.Impressions), 0);
    const totAtc = out.reduce((s, r) => s + Number(r.ATC), 0);
    const totOrds = out.reduce((s, r) => s + Number(r['Ad Orders']), 0);
    const totSpends = round2(out.reduce((s, r) => s + Number(r.Spends), 0));
    const totSales = round2(out.reduce((s, r) => s + Number(r['Ad Sales']), 0));
    const totalRow: DataRow = {
      [labelCol]: 'Grand Total',
      Impressions: totImp,
      CPM: totImp > 0 ? round2((totSpends / totImp) * 1000) : 0.0,
      ATC: totAtc,
      'ATC %': `${(totImp > 0 ? round2((totAtc / totImp) * 100) : 0.0).toFixed(2)}%`,
      Spends: totSpends,
      'Ad Sales': totSales,
      'Ad ROAS': totSpends > 0 ? round2(totSales / totSpends) : 0.0,
      'Ad Orders': totOrds,
      'CPA (₹)': totOrds > 0 ? round2(totSpends / totOrds) : 0.0,
      ACOS: `${(totSales > 0 ? round2((totSpends / totSales) * 100) : 0.0).toFixed(2)}%`,
    };
    if (isKeywordGroup) {
      totalRow['Avg MVP'] = totPosCount > 0 ? round1(totPosSum / totPosCount) : '—';
    }
    if (hasTrendPair && prevM) {
      const prevGt = grandMonthStats.get(prevM);
      const currGt = grandMonthStats.get(currM);
      const gtMap: Record<string, RoasTrendMeta> = {};
      const gtTrend = computeMoMRoasTrendForPair(prevGt, currGt, prevM, currM);
      if (gtTrend) gtMap['Ad ROAS'] = gtTrend;
      if (prevGt && currGt) {
        const gtSalesT = computeValueTrend(prevGt.sales, currGt.sales, prevM, currM);
        if (gtSalesT) gtMap['Ad Sales'] = gtSalesT;
        const gtOrdsT = computeValueTrend(prevGt.orders, currGt.orders, prevM, currM, true);
        if (gtOrdsT) gtMap['Ad Orders'] = gtOrdsT;
        if (isKeywordGroup) {
          const prevMvp = prevGt.posCount > 0 ? prevGt.posSum / prevGt.posCount : null;
          const currMvp = currGt.posCount > 0 ? currGt.posSum / currGt.posCount : null;
          const gtMvpT = computeMoMMvpTrend(prevMvp, currMvp, prevM, currM);
          if (gtMvpT) gtMap['Avg MVP'] = gtMvpT;
        }
      }
      if (Object.keys(gtMap).length > 0) {
        roasTrends['Grand Total'] = gtMap;
      }
    }
    out.push(totalRow);
  }

  return {
    kind: 'flat',
    columns,
    rows: out,
    ...(Object.keys(roasTrends).length > 0 ? { roasTrends } : {}),
  };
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
  ovGeoSalesTrend?: RoasTrendMeta | null;
  ovGeoUnitsTrend?: RoasTrendMeta | null;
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

  const rawSalesMonthsAsc = getCalendarMonthsAsc(masterSalesDf);
  const geoCurrM =
    selCityMonth === 'All Months'
      ? rawSalesMonthsAsc[rawSalesMonthsAsc.length - 1] ?? ''
      : selCityMonth;
  const geoPrevM = geoCurrM ? getPriorRawMonth(rawSalesMonthsAsc, geoCurrM) : null;
  const hasGeoMultiMonth = geoPrevM !== null;

  type GeoMonthPair = { prevSales: number; currSales: number; prevUnits: number; currUnits: number };
  const addGeoMonthSample = (
    map: Map<string, GeoMonthPair>,
    key: string,
    month: string | null | undefined,
    sales: number,
    qty: number
  ) => {
    if (!hasGeoMultiMonth || !geoPrevM || !month) return;
    if (month !== geoPrevM && month !== geoCurrM) return;
    const acc = map.get(key) ?? { prevSales: 0, currSales: 0, prevUnits: 0, currUnits: 0 };
    if (month === geoPrevM) {
      acc.prevSales += sales;
      acc.prevUnits += qty;
    } else {
      acc.currSales += sales;
      acc.currUnits += qty;
    }
    map.set(key, acc);
  };

  let ovGeoPrevSales = 0;
  let ovGeoCurrSales = 0;
  let ovGeoPrevUnits = 0;
  let ovGeoCurrUnits = 0;
  const regMonthMap = new Map<string, GeoMonthPair>();
  const cityMonthMap = new Map<string, GeoMonthPair>();
  const prodMonthMap = new Map<string, GeoMonthPair>();
  const mrpMonthMap = new Map<string, GeoMonthPair>();

  if (hasGeoMultiMonth && geoPrevM) {
    for (const r of masterSalesDf) {
      const m = r.Month;
      if (m !== geoPrevM && m !== geoCurrM) continue;
      const region = stateCol
        ? toTitle(String(r[stateCol] ?? 'Unspecified').trim() || 'Unspecified')
        : 'All Regions';
      if (selState !== 'All Regions' && region !== selState) continue;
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
      let mrpLabel = 'N/A';
      if (mrpCol) {
        const parsed = Number(r[mrpCol]);
        mrpLabel = formatMrpLabel(Number.isFinite(parsed) ? parsed : 0);
      }

      if (m === geoPrevM) {
        ovGeoPrevSales += r._gross_amt;
        ovGeoPrevUnits += r._qty;
      } else if (m === geoCurrM) {
        ovGeoCurrSales += r._gross_amt;
        ovGeoCurrUnits += r._qty;
      }
      addGeoMonthSample(regMonthMap, region, m, r._gross_amt, r._qty);
      addGeoMonthSample(cityMonthMap, `${region}|||${city}`, m, r._gross_amt, r._qty);
      addGeoMonthSample(prodMonthMap, `${region}|||${city}|||${product}`, m, r._gross_amt, r._qty);
      addGeoMonthSample(
        mrpMonthMap,
        `${region}|||${city}|||${product}|||${mrpLabel}`,
        m,
        r._gross_amt,
        r._qty
      );
    }
  }

  const ovGeoSalesTrend = hasGeoMultiMonth
    ? computeValueTrend(ovGeoPrevSales, ovGeoCurrSales, geoPrevM, geoCurrM)
    : null;
  const ovGeoUnitsTrend = hasGeoMultiMonth
    ? computeValueTrend(ovGeoPrevUnits, ovGeoCurrUnits, geoPrevM, geoCurrM, true)
    : null;

  const buildGeoRowTrendEntry = (pair: GeoMonthPair | undefined): Record<string, RoasTrendMeta> | null => {
    if (!hasGeoMultiMonth || !pair) return null;
    const rec: Record<string, RoasTrendMeta> = {};
    const sT = computeValueTrend(pair.prevSales, pair.currSales, geoPrevM, geoCurrM);
    if (sT) rec['SALES (₹)'] = sT;
    const uT = computeValueTrend(pair.prevUnits, pair.currUnits, geoPrevM, geoCurrM, true);
    if (uT) rec['UNITS'] = uT;
    return Object.keys(rec).length > 0 ? rec : null;
  };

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

  const regSummaryTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  const regRows: DataRow[] = Array.from(scopedRegMap.entries())
    .map(([regName, a]) => {
      const ords = orderCol ? a.ordersSet.size : a.count;
      const tEntry = buildGeoRowTrendEntry(regMonthMap.get(regName));
      if (tEntry) regSummaryTrends[regName] = tEntry;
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
  if (hasGeoMultiMonth) {
    const gtEntry = buildGeoRowTrendEntry({
      prevSales: ovGeoPrevSales,
      currSales: ovGeoCurrSales,
      prevUnits: ovGeoPrevUnits,
      currUnits: ovGeoCurrUnits,
    });
    if (gtEntry) regSummaryTrends['Grand Total'] = gtEntry;
  }

  const regionSummaryTable: FlatTable = {
    kind: 'flat',
    columns: ['REGION', 'ORDERS', 'UNITS', 'SALES (₹)', 'AOV (₹)', 'SHARE %'],
    rows: regRows,
    ...(Object.keys(regSummaryTrends).length > 0 ? { roasTrends: regSummaryTrends } : {}),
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
  const stackedTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  const flatExportRows: DataRow[] = [];

  for (const regName of sumBy(pmList, (g) => g.region)) {
    const rSub = pmList.filter((g) => g.region === regName);
    const rSales = round2(rSub.reduce((s, x) => s + x.sales, 0));
    const rOrders = rSub.reduce((s, x) => s + x.orders, 0);
    const rUnits = rSub.reduce((s, x) => s + x.units, 0);
    const regTrendKey = `reg::${regName}`;
    const regT = buildGeoRowTrendEntry(regMonthMap.get(regName));
    if (regT) stackedTrends[regTrendKey] = regT;
    stackedRows.push({
      __trendKey: regTrendKey,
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
      const cityTrendKey = `city::${regName}|||${cityName}`;
      const cityT = buildGeoRowTrendEntry(cityMonthMap.get(`${regName}|||${cityName}`));
      if (cityT) stackedTrends[cityTrendKey] = cityT;
      stackedRows.push({
        __trendKey: cityTrendKey,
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
        const prodTrendKey = `prod::${regName}|||${cityName}|||${prodName}`;
        const prodT = buildGeoRowTrendEntry(
          prodMonthMap.get(`${regName}|||${cityName}|||${prodName}`)
        );
        if (prodT) stackedTrends[prodTrendKey] = prodT;
        stackedRows.push({
          __trendKey: prodTrendKey,
          'REGION / CITY / PRODUCT / MRP': `     ▸ ${prodName}`,
          ORDERS: pOrders,
          UNITS: pUnits,
          'SALES (₹)': pSales,
          'AOV (₹)': pOrders > 0 ? round2(pSales / pOrders) : 0.0,
        });

        for (const mRow of pSub) {
          const mSales = round2(mRow.sales);
          const mAov = round2(mRow.aov);
          const mrpTrendKey = `mrp::${regName}|||${cityName}|||${prodName}|||${mRow.mrpLabel}`;
          const mrpT = buildGeoRowTrendEntry(
            mrpMonthMap.get(`${regName}|||${cityName}|||${prodName}|||${mRow.mrpLabel}`)
          );
          if (mrpT) stackedTrends[mrpTrendKey] = mrpT;
          stackedRows.push({
            __trendKey: mrpTrendKey,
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
    __trendKey: 'Grand Total',
    'REGION / CITY / PRODUCT / MRP': 'Grand Total',
    ORDERS: scopedOrdTot,
    UNITS: scopedUnitTot,
    'SALES (₹)': scopedSalesTot,
    'AOV (₹)': scoped.length > 0 ? round2(scopedSalesTot / Math.max(scopedOrdTot, 1)) : 0.0,
  });
  if (hasGeoMultiMonth) {
    const gtStackedT = buildGeoRowTrendEntry({
      prevSales: ovGeoPrevSales,
      currSales: ovGeoCurrSales,
      prevUnits: ovGeoPrevUnits,
      currUnits: ovGeoCurrUnits,
    });
    if (gtStackedT) stackedTrends['Grand Total'] = gtStackedT;
  }

  const stackedTable: FlatTable = {
    kind: 'flat',
    columns: ['REGION / CITY / PRODUCT / MRP', 'ORDERS', 'UNITS', 'SALES (₹)', 'AOV (₹)'],
    rows: stackedRows,
    ...(Object.keys(stackedTrends).length > 0 ? { roasTrends: stackedTrends } : {}),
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
    ovGeoSalesTrend,
    ovGeoUnitsTrend,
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

  const sortedYms = Array.from(ymSet.entries()).sort(
    (a, b) => a[1].year - b[1].year || a[1].month - b[1].month
  );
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

  const sheets: Array<{ sheetName: string; columns: string[]; rows: DataRow[] }> = [];
  const included = new Set<string>();

  if (finalDf.length > 0) {
    sheets.push(
      { sheetName: 'Consolidated_Master', columns: cleanMasterCols, rows: cleanMasterRows },
      { sheetName: 'ADs Dump', columns: adsDumpCols, rows: finalAdsDumpRows }
    );
    included.add('Consolidated_Master');
    included.add('ADs Dump');
  }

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

export function tableToTSV(table: AnyTable): string {
  if (!table || table.rows.length === 0) return '';
  if (table.kind === 'multi') {
    const header1 = ['', ...table.columns.map((c) => c.month)].join('\t');
    const header2 = [table.indexName, ...table.columns.map((c) => c.metric)].join('\t');
    const body = table.rows.map((r) => {
      const cells = [
        r.indexValue,
        ...table.columns.map((c) => formatDashboardValue(r.values[c.key], c.metric)),
      ];
      return cells.join('\t');
    });
    return [header1, header2, ...body].join('\n');
  }

  const header = table.columns.join('\t');
  const body = table.rows.map((r) =>
    table.columns.map((c) => formatDashboardValue(r[c], c)).join('\t')
  );
  return [header, ...body].join('\n');
}

export interface TrendPoint {
  label: string;
  spends: number;
  adSales: number;
  overallSales: number;
  adRoas: number;
  acos: number;
  tacos: number;
  troas: number;
  impressions: number;
  orders: number;
}

export function createMonthlyTrendSeries(
  adRows: AdRow[],
  salesRows: SalesRow[]
): TrendPoint[] {
  const hasSales = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  const months = getCalendarMonthsAsc(hasSales ? [...adRows, ...salesRows] : adRows);

  return months.map((m) => {
    const mAd = adRows.filter((r) => r.Month === m);
    const spends = round2(mAd.reduce((s, r) => s + r._budget_consumed, 0));
    const adSales = round2(mAd.reduce((s, r) => s + r._sales, 0));
    const impressions = Math.round(mAd.reduce((s, r) => s + r._impressions, 0));
    const orders = Math.round(mAd.reduce((s, r) => s + r._orders, 0));
    const mSales = hasSales ? salesRows.filter((r) => r.Month === m) : [];
    const overallSales = hasSales ? round2(mSales.reduce((s, r) => s + r._gross_amt, 0)) : 0;

    return {
      label: m.slice(0, 3),
      spends,
      adSales,
      overallSales,
      adRoas: spends > 0 ? round2(adSales / spends) : 0,
      acos: adSales > 0 ? round2((spends / adSales) * 100) : 0,
      tacos: overallSales > 0 ? round2((spends / overallSales) * 100) : 0,
      troas: spends > 0 ? round2(overallSales / spends) : 0,
      impressions,
      orders,
    };
  });
}

export function createDailyTrendSeries(
  adRows: AdRow[],
  salesRows: SalesRow[],
  selectedMonth: string
): TrendPoint[] {
  const hasSales = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  const mAd = adRows.filter((r) => r.Month === selectedMonth);
  const mSales = hasSales ? salesRows.filter((r) => r.Month === selectedMonth) : [];

  const points: TrendPoint[] = [];
  for (let dayI = 1; dayI <= 31; dayI++) {
    const dAd = mAd.filter((r) => r._date_dt && r._date_dt.getDate() === dayI);
    const dSales = mSales.filter((r) => r.Day === dayI);
    const spends = round2(dAd.reduce((s, r) => s + r._budget_consumed, 0));
    const adSales = round2(dAd.reduce((s, r) => s + r._sales, 0));
    const overallSales = round2(dSales.reduce((s, r) => s + r._gross_amt, 0));
    const impressions = Math.round(dAd.reduce((s, r) => s + r._impressions, 0));
    const orders = Math.round(dAd.reduce((s, r) => s + r._orders, 0));

    if (spends === 0 && adSales === 0 && overallSales === 0 && impressions === 0) continue;

    points.push({
      label: `D${dayI}`,
      spends,
      adSales,
      overallSales,
      adRoas: spends > 0 ? round2(adSales / spends) : 0,
      acos: adSales > 0 ? round2((spends / adSales) * 100) : 0,
      tacos: overallSales > 0 ? round2((spends / overallSales) * 100) : 0,
      troas: spends > 0 ? round2(overallSales / spends) : 0,
      impressions,
      orders,
    });
  }
  return points;
}

export interface RankedEntityBar {
  label: string;
  spends: number;
  sales: number;
  roas: number;
  acos: number;
  orders: number;
  impressions: number;
  avgMvp: number | null;
}

export function createTopEntitiesBarData(
  adRows: AdRow[],
  colName: string | null,
  limit = 10
): RankedEntityBar[] {
  if (!colName || adRows.length === 0) return [];
  if (!adRows.some((r) => Object.prototype.hasOwnProperty.call(r, colName))) return [];

  const isKeywordEntity = ['keyword', 'search term', 'targeting value', 'search_term'].includes(
    colName.trim().toLowerCase()
  );

  const map = new Map<
    string,
    { spends: number; sales: number; orders: number; imp: number; posSum: number; posCount: number }
  >();
  for (const r of adRows) {
    const raw = r[colName];
    if (raw === null || raw === undefined || String(raw).trim() === '') continue;
    if (isKeywordEntity && isInvalidKeywordValue(raw)) continue;
    const key = String(raw).trim();
    if (!map.has(key)) map.set(key, { spends: 0, sales: 0, orders: 0, imp: 0, posSum: 0, posCount: 0 });
    const g = map.get(key)!;
    g.spends += r._budget_consumed;
    g.sales += r._sales;
    g.orders += r._orders;
    g.imp += r._impressions;
    if (isKeywordEntity && r._most_viewed_position > 0) {
      g.posSum += r._most_viewed_position;
      g.posCount += 1;
    }
  }

  return Array.from(map.entries())
    .map(([label, g]) => {
      const spends = round2(g.spends);
      const sales = round2(g.sales);
      return {
        label,
        spends,
        sales,
        roas: spends > 0 ? round2(sales / spends) : 0,
        acos: sales > 0 ? round2((spends / sales) * 100) : 0,
        orders: Math.round(g.orders),
        impressions: Math.round(g.imp),
        avgMvp: isKeywordEntity && g.posCount > 0 ? round1(g.posSum / g.posCount) : null,
      };
    })
    .filter((x) => x.spends > 0 || x.sales > 0)
    .sort((a, b) => b.spends - a.spends)
    .slice(0, limit);
}

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function createDayOfWeekAnalysisTable(
  adRows: AdRow[],
  salesRows: SalesRow[],
  selectedMonth: string
): { table: FlatTable; chartPoints: TrendPoint[] } {
  const fAd =
    selectedMonth === 'All Months' ? adRows : adRows.filter((r) => r.Month === selectedMonth);
  const hasSales = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  const fSales = hasSales
    ? selectedMonth === 'All Months'
      ? salesRows
      : salesRows.filter((r) => r.Month === selectedMonth)
    : [];

  const getWeekdayIdx = (dt: Date) => (dt.getDay() + 6) % 7; // 0=Mon .. 6=Sun

  const columns = hasSales
    ? [
        'Day of Week',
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
    : ['Day of Week', 'Impressions', 'CPM', 'ATC', 'Spends', 'Ad Sales', 'Ad ROAS', 'Ad Orders', 'ACOS'];

  const rows: DataRow[] = [];
  const chartPoints: TrendPoint[] = [];

  for (let i = 0; i < 7; i++) {
    const dayAd = fAd.filter((r) => r._date_dt && getWeekdayIdx(r._date_dt) === i);
    const imp = Math.round(dayAd.reduce((s, r) => s + r._impressions, 0));
    const atc = Math.round(dayAd.reduce((s, r) => s + r._atc, 0));
    const ords = Math.round(dayAd.reduce((s, r) => s + r._orders, 0));
    const spends = round2(dayAd.reduce((s, r) => s + r._budget_consumed, 0));
    const adSales = round2(dayAd.reduce((s, r) => s + r._sales, 0));
    const cpm = imp > 0 ? round2((spends / imp) * 1000) : 0;
    const roas = spends > 0 ? round2(adSales / spends) : 0;
    const acos = adSales > 0 ? round2((spends / adSales) * 100) : 0;

    const row: DataRow = {
      'Day of Week': WEEKDAY_NAMES[i],
      Impressions: imp,
      CPM: cpm,
      ATC: atc,
      Spends: spends,
      'Ad Sales': adSales,
    };

    let ovSales = 0;
    let tacos = 0;
    let troas = 0;
    if (hasSales) {
      const daySales = fSales.filter((r) => r._sales_dt && getWeekdayIdx(r._sales_dt) === i);
      ovSales = round2(daySales.reduce((s, r) => s + r._gross_amt, 0));
      const ovOrds = countOrders(daySales);
      tacos = ovSales > 0 ? round2((spends / ovSales) * 100) : 0;
      troas = spends > 0 ? round2(ovSales / spends) : 0;

      row['Overall Sales'] = ovSales;
      row['Ad ROAS'] = roas;
      row.TROAS = troas;
      row['Ad Orders'] = ords;
      row['Overall Orders'] = ovOrds;
      row.TACOS = `${tacos.toFixed(2)}%`;
    } else {
      row['Ad ROAS'] = roas;
      row['Ad Orders'] = ords;
    }
    row.ACOS = `${acos.toFixed(2)}%`;
    rows.push(row);

    chartPoints.push({
      label: WEEKDAY_NAMES[i].slice(0, 3),
      spends,
      adSales,
      overallSales: ovSales,
      adRoas: roas,
      acos,
      tacos,
      troas,
      impressions: imp,
      orders: ords,
    });
  }

  const totImp = rows.reduce((s, r) => s + Number(r.Impressions), 0);
  const totAtc = rows.reduce((s, r) => s + Number(r.ATC), 0);
  const totSpends = round2(rows.reduce((s, r) => s + Number(r.Spends), 0));
  const totAdSales = round2(rows.reduce((s, r) => s + Number(r['Ad Sales']), 0));
  const totAdOrders = rows.reduce((s, r) => s + Number(r['Ad Orders']), 0);

  const totalRow: DataRow = {
    'Day of Week': 'Grand Total',
    Impressions: totImp,
    CPM: totImp > 0 ? round2((totSpends / totImp) * 1000) : 0,
    ATC: totAtc,
    Spends: totSpends,
    'Ad Sales': totAdSales,
  };
  if (hasSales) {
    const totOvSales = round2(rows.reduce((s, r) => s + Number(r['Overall Sales']), 0));
    const totOvOrders = rows.reduce((s, r) => s + Number(r['Overall Orders']), 0);
    totalRow['Overall Sales'] = totOvSales;
    totalRow['Ad ROAS'] = totSpends > 0 ? round2(totAdSales / totSpends) : 0;
    totalRow.TROAS = totSpends > 0 ? round2(totOvSales / totSpends) : 0;
    totalRow['Ad Orders'] = totAdOrders;
    totalRow['Overall Orders'] = totOvOrders;
    totalRow.TACOS = `${(totOvSales > 0 ? round2((totSpends / totOvSales) * 100) : 0).toFixed(2)}%`;
  } else {
    totalRow['Ad ROAS'] = totSpends > 0 ? round2(totAdSales / totSpends) : 0;
    totalRow['Ad Orders'] = totAdOrders;
  }
  totalRow.ACOS = `${(totAdSales > 0 ? round2((totSpends / totAdSales) * 100) : 0).toFixed(2)}%`;
  rows.push(totalRow);

  return { table: { kind: 'flat', columns, rows }, chartPoints };
}

export function createSkuPerformanceTable(
  salesRows: SalesRow[],
  salesColumns: string[],
  selectedMonth: string,
  searchQuery = ''
): FlatTable {
  if (salesRows.length === 0) return { kind: 'flat', columns: [], rows: [] };
  const filtered =
    selectedMonth === 'All Months'
      ? salesRows
      : salesRows.filter((r) => r.Month === selectedMonth);
  if (filtered.length === 0) return { kind: 'flat', columns: [], rows: [] };

  const prodCol =
    ['Product Name', 'Item Name', 'Product', 'item_name'].find((c) => salesColumns.includes(c)) ??
    null;
  const itemIdCol =
    ['Item Id', 'Item ID', 'item_id', 'SKU ID', 'Product ID'].find((c) =>
      salesColumns.includes(c)
    ) ?? null;
  const orderCol =
    ['Order Id', 'Order ID', 'OrderId', 'order_id'].find((c) => salesColumns.includes(c)) ?? null;
  const mrpCol = ['MRP (Rs)', 'MRP', 'mrp'].find((c) => salesColumns.includes(c)) ?? null;

  if (!prodCol) return { kind: 'flat', columns: [], rows: [] };

  const rawSalesMonthsAsc = getCalendarMonthsAsc(salesRows);
  const skuCurrM =
    selectedMonth === 'All Months'
      ? rawSalesMonthsAsc[rawSalesMonthsAsc.length - 1] ?? ''
      : selectedMonth;
  const skuPrevM = skuCurrM ? getPriorRawMonth(rawSalesMonthsAsc, skuCurrM) : null;
  const hasSkuMultiMonth = skuPrevM !== null;

  const q = searchQuery.trim().toLowerCase();
  const bySku = new Map<
    string,
    {
      key: string;
      product: string;
      itemId: string;
      mrp: string;
      ordersSet: Set<string>;
      count: number;
      units: number;
      sales: number;
    }
  >();

  let totalGrossSales = 0;
  for (const r of filtered) {
    const product =
      r[prodCol] != null && String(r[prodCol]).trim() !== '' ? String(r[prodCol]).trim() : 'Unknown';
    const itemId =
      itemIdCol && r[itemIdCol] != null && String(r[itemIdCol]).trim() !== ''
        ? String(r[itemIdCol]).trim()
        : '—';
    if (q && !product.toLowerCase().includes(q) && !itemId.toLowerCase().includes(q)) continue;

    let mrpLabel = 'N/A';
    if (mrpCol && r[mrpCol] != null && r[mrpCol] !== '') {
      const mNum = Number(r[mrpCol]);
      mrpLabel = Number.isFinite(mNum) ? formatMrpLabel(mNum) : String(r[mrpCol]);
    }
    const key = `${product}|||${itemId}|||${mrpLabel}`;
    if (!bySku.has(key)) {
      bySku.set(key, {
        key,
        product,
        itemId,
        mrp: mrpLabel,
        ordersSet: new Set(),
        count: 0,
        units: 0,
        sales: 0,
      });
    }
    const g = bySku.get(key)!;
    if (orderCol && r[orderCol] != null && String(r[orderCol]).trim() !== '') {
      g.ordersSet.add(String(r[orderCol]));
    }
    g.count += 1;
    g.units += r._qty;
    g.sales += r._gross_amt;
    totalGrossSales += r._gross_amt;
  }

  const skuMonthPairMap = new Map<
    string,
    { prevSales: number; currSales: number; prevUnits: number; currUnits: number }
  >();
  let totPrevSales = 0;
  let totCurrSales = 0;
  let totPrevUnits = 0;
  let totCurrUnits = 0;
  if (hasSkuMultiMonth && skuPrevM) {
    for (const r of salesRows) {
      if (r.Month !== skuPrevM && r.Month !== skuCurrM) continue;
      const product =
        r[prodCol] != null && String(r[prodCol]).trim() !== '' ? String(r[prodCol]).trim() : 'Unknown';
      const itemId =
        itemIdCol && r[itemIdCol] != null && String(r[itemIdCol]).trim() !== ''
          ? String(r[itemIdCol]).trim()
          : '—';
      if (q && !product.toLowerCase().includes(q) && !itemId.toLowerCase().includes(q)) continue;
      let mrpLabel = 'N/A';
      if (mrpCol && r[mrpCol] != null && r[mrpCol] !== '') {
        const mNum = Number(r[mrpCol]);
        mrpLabel = Number.isFinite(mNum) ? formatMrpLabel(mNum) : String(r[mrpCol]);
      }
      const key = `${product}|||${itemId}|||${mrpLabel}`;
      const pair = skuMonthPairMap.get(key) ?? {
        prevSales: 0,
        currSales: 0,
        prevUnits: 0,
        currUnits: 0,
      };
      if (r.Month === skuPrevM) {
        pair.prevSales += r._gross_amt;
        pair.prevUnits += r._qty;
        totPrevSales += r._gross_amt;
        totPrevUnits += r._qty;
      } else {
        pair.currSales += r._gross_amt;
        pair.currUnits += r._qty;
        totCurrSales += r._gross_amt;
        totCurrUnits += r._qty;
      }
      skuMonthPairMap.set(key, pair);
    }
  }

  const skuTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  const rows: DataRow[] = Array.from(bySku.values())
    .map((g) => {
      const orders = orderCol ? g.ordersSet.size : g.count;
      const sales = round2(g.sales);
      if (hasSkuMultiMonth && skuPrevM) {
        const pair = skuMonthPairMap.get(g.key);
        if (pair) {
          const tMap: Record<string, RoasTrendMeta> = {};
          const sT = computeValueTrend(pair.prevSales, pair.currSales, skuPrevM, skuCurrM);
          if (sT) tMap['GROSS SALES (₹)'] = sT;
          const uT = computeValueTrend(pair.prevUnits, pair.currUnits, skuPrevM, skuCurrM, true);
          if (uT) tMap['UNITS SOLD'] = uT;
          if (Object.keys(tMap).length > 0) skuTrends[g.key] = tMap;
        }
      }
      return {
        __trendKey: g.key,
        'PRODUCT NAME': g.product,
        MRP: g.mrp,
        ORDERS: orders,
        'UNITS SOLD': Math.round(g.units),
        'GROSS SALES (₹)': sales,
        'AOV (₹)': orders > 0 ? round2(sales / orders) : 0,
        'SHARE %': totalGrossSales > 0 ? round2((sales / totalGrossSales) * 100) : 0,
      };
    })
    .sort((a, b) => Number(b['GROSS SALES (₹)']) - Number(a['GROSS SALES (₹)']));

  if (rows.length > 0) {
    const totOrders = rows.reduce((s, r) => s + Number(r.ORDERS), 0);
    const totUnits = rows.reduce((s, r) => s + Number(r['UNITS SOLD']), 0);
    const totSales = round2(rows.reduce((s, r) => s + Number(r['GROSS SALES (₹)']), 0));
    const gtLbl = `Grand Total (${rows.length} SKUs)`;
    rows.push({
      __trendKey: gtLbl,
      'PRODUCT NAME': gtLbl,
      MRP: '—',
      ORDERS: totOrders,
      'UNITS SOLD': totUnits,
      'GROSS SALES (₹)': totSales,
      'AOV (₹)': totOrders > 0 ? round2(totSales / totOrders) : 0,
      'SHARE %': round2(rows.reduce((s, r) => s + Number(r['SHARE %']), 0)),
    });
    if (hasSkuMultiMonth) {
      const gtT: Record<string, RoasTrendMeta> = {};
      const gtS = computeValueTrend(totPrevSales, totCurrSales, skuPrevM, skuCurrM);
      if (gtS) gtT['GROSS SALES (₹)'] = gtS;
      const gtU = computeValueTrend(totPrevUnits, totCurrUnits, skuPrevM, skuCurrM, true);
      if (gtU) gtT['UNITS SOLD'] = gtU;
      if (Object.keys(gtT).length > 0) skuTrends[gtLbl] = gtT;
    }
  }

  return {
    kind: 'flat',
    columns: ['PRODUCT NAME', 'MRP', 'ORDERS', 'UNITS SOLD', 'GROSS SALES (₹)', 'AOV (₹)', 'SHARE %'],
    rows,
    ...(Object.keys(skuTrends).length > 0 ? { roasTrends: skuTrends } : {}),
  };
}

export function createCategoryPerformanceTables(
  adRows: AdRow[],
  adColumns: string[],
  salesRows: SalesRow[],
  salesColumns: string[],
  selectedMonth: string
): { adCategoryTable: FlatTable; salesCategoryTable: FlatTable } {
  const fAd =
    selectedMonth === 'All Months' ? adRows : adRows.filter((r) => r.Month === selectedMonth);
  const fSales =
    selectedMonth === 'All Months' ? salesRows : salesRows.filter((r) => r.Month === selectedMonth);

  // Ad Category + Sub Category table
  const adCatCol = ['Category', 'category'].find((c) => adColumns.includes(c)) ?? null;
  const adSubCol = ['Sub Category', 'Subcategory'].find((c) => adColumns.includes(c)) ?? null;
  let adCategoryTable: FlatTable = { kind: 'flat', columns: [], rows: [] };

  if (adCatCol) {
    const rawAdMonthsAsc = getCalendarMonthsAsc(adRows);
    const adCurrM =
      selectedMonth === 'All Months'
        ? rawAdMonthsAsc[rawAdMonthsAsc.length - 1] ?? ''
        : selectedMonth;
    const adPrevM = adCurrM ? getPriorRawMonth(rawAdMonthsAsc, adCurrM) : null;
    const hasAdMultiMonth = adPrevM !== null;
    const adCatTrends: Record<string, Record<string, RoasTrendMeta>> = {};
    const rawMonthStatsMap = new Map<string, Map<string, { spends: number; sales: number; orders: number }>>();
    const gtMonthStats = new Map<string, { spends: number; sales: number; orders: number }>();

    if (hasAdMultiMonth && adPrevM) {
      for (const r of adRows) {
        if (r.Month !== adPrevM && r.Month !== adCurrM) continue;
        const cat =
          r[adCatCol] != null && String(r[adCatCol]).trim() !== ''
            ? String(r[adCatCol]).trim()
            : 'Unspecified';
        const sub =
          adSubCol && r[adSubCol] != null && String(r[adSubCol]).trim() !== ''
            ? String(r[adSubCol]).trim()
            : '—';
        const k = `${cat}|||${sub}`;
        if (!rawMonthStatsMap.has(k)) rawMonthStatsMap.set(k, new Map());
        const kMap = rawMonthStatsMap.get(k)!;
        const mAcc = kMap.get(r.Month) ?? { spends: 0, sales: 0, orders: 0 };
        mAcc.spends += r._budget_consumed;
        mAcc.sales += r._sales;
        mAcc.orders += r._orders;
        kMap.set(r.Month, mAcc);

        const gtAcc = gtMonthStats.get(r.Month) ?? { spends: 0, sales: 0, orders: 0 };
        gtAcc.spends += r._budget_consumed;
        gtAcc.sales += r._sales;
        gtAcc.orders += r._orders;
        gtMonthStats.set(r.Month, gtAcc);
      }
    }

    const catMap = new Map<
      string,
      {
        k: string;
        cat: string;
        sub: string;
        imp: number;
        atc: number;
        orders: number;
        spends: number;
        sales: number;
      }
    >();
    for (const r of fAd) {
      const cat =
        r[adCatCol] != null && String(r[adCatCol]).trim() !== ''
          ? String(r[adCatCol]).trim()
          : 'Unspecified';
      const sub =
        adSubCol && r[adSubCol] != null && String(r[adSubCol]).trim() !== ''
          ? String(r[adSubCol]).trim()
          : '—';
      const k = `${cat}|||${sub}`;
      if (!catMap.has(k)) {
        catMap.set(k, {
          k,
          cat,
          sub,
          imp: 0,
          atc: 0,
          orders: 0,
          spends: 0,
          sales: 0,
        });
      }
      const g = catMap.get(k)!;
      g.imp += r._impressions;
      g.atc += r._atc;
      g.orders += r._orders;
      g.spends += r._budget_consumed;
      g.sales += r._sales;
    }

    const rows: DataRow[] = Array.from(catMap.values())
      .map((g) => {
        const spends = round2(g.spends);
        const sales = round2(g.sales);
        if (hasAdMultiMonth && adPrevM) {
          const mStats = rawMonthStatsMap.get(g.k);
          const prevB = mStats?.get(adPrevM);
          const currB = mStats?.get(adCurrM);
          const tMap: Record<string, RoasTrendMeta> = {};
          const rT = computeMoMRoasTrendForPair(prevB, currB, adPrevM, adCurrM);
          if (rT) tMap['Ad ROAS'] = rT;
          if (prevB && currB) {
            const sT = computeValueTrend(prevB.sales, currB.sales, adPrevM, adCurrM);
            if (sT) tMap['Ad Sales'] = sT;
            const oT = computeValueTrend(prevB.orders, currB.orders, adPrevM, adCurrM, true);
            if (oT) tMap['Ad Orders'] = oT;
          }
          if (Object.keys(tMap).length > 0) adCatTrends[g.k] = tMap;
        }
        return {
          __trendKey: g.k,
          CATEGORY: g.cat,
          'SUB CATEGORY': g.sub,
          Impressions: Math.round(g.imp),
          CPM: g.imp > 0 ? round2((spends / g.imp) * 1000) : 0,
          ATC: Math.round(g.atc),
          Spends: spends,
          'Ad Sales': sales,
          'Ad ROAS': spends > 0 ? round2(sales / spends) : 0,
          'Ad Orders': Math.round(g.orders),
          ACOS: `${(sales > 0 ? round2((spends / sales) * 100) : 0).toFixed(2)}%`,
        };
      })
      .sort((a, b) => Number(b.Spends) - Number(a.Spends));

    if (rows.length > 0) {
      const totImp = rows.reduce((s, r) => s + Number(r.Impressions), 0);
      const totAtc = rows.reduce((s, r) => s + Number(r.ATC), 0);
      const totSpends = round2(rows.reduce((s, r) => s + Number(r.Spends), 0));
      const totSales = round2(rows.reduce((s, r) => s + Number(r['Ad Sales']), 0));
      const totOrders = rows.reduce((s, r) => s + Number(r['Ad Orders']), 0);
      rows.push({
        __trendKey: 'Grand Total',
        CATEGORY: 'Grand Total',
        'SUB CATEGORY': '—',
        Impressions: totImp,
        CPM: totImp > 0 ? round2((totSpends / totImp) * 1000) : 0,
        ATC: totAtc,
        Spends: totSpends,
        'Ad Sales': totSales,
        'Ad ROAS': totSpends > 0 ? round2(totSales / totSpends) : 0,
        'Ad Orders': totOrders,
        ACOS: `${(totSales > 0 ? round2((totSpends / totSales) * 100) : 0).toFixed(2)}%`,
      });
      if (hasAdMultiMonth && adPrevM) {
        const gtMap: Record<string, RoasTrendMeta> = {};
        const prevG = gtMonthStats.get(adPrevM);
        const currG = gtMonthStats.get(adCurrM);
        const gtR = computeMoMRoasTrendForPair(prevG, currG, adPrevM, adCurrM);
        if (gtR) gtMap['Ad ROAS'] = gtR;
        if (prevG && currG) {
          const gtS = computeValueTrend(prevG.sales, currG.sales, adPrevM, adCurrM);
          if (gtS) gtMap['Ad Sales'] = gtS;
          const gtO = computeValueTrend(prevG.orders, currG.orders, adPrevM, adCurrM, true);
          if (gtO) gtMap['Ad Orders'] = gtO;
        }
        if (Object.keys(gtMap).length > 0) adCatTrends['Grand Total'] = gtMap;
      }
    }

    adCategoryTable = {
      kind: 'flat',
      columns: [
        'CATEGORY',
        'SUB CATEGORY',
        'Impressions',
        'CPM',
        'ATC',
        'Spends',
        'Ad Sales',
        'Ad ROAS',
        'Ad Orders',
        'ACOS',
      ],
      rows,
      ...(Object.keys(adCatTrends).length > 0 ? { roasTrends: adCatTrends } : {}),
    };
  }

  // Sales Category table
  const salesCatCol =
    ['category', 'Category', 'Business Category'].find((c) => salesColumns.includes(c)) ?? null;
  const orderCol =
    ['Order Id', 'Order ID', 'OrderId', 'order_id'].find((c) => salesColumns.includes(c)) ?? null;
  let salesCategoryTable: FlatTable = { kind: 'flat', columns: [], rows: [] };

  if (salesCatCol && fSales.length > 0) {
    const rawSalesMonthsAsc = getCalendarMonthsAsc(salesRows);
    const sCurrM =
      selectedMonth === 'All Months'
        ? rawSalesMonthsAsc[rawSalesMonthsAsc.length - 1] ?? ''
        : selectedMonth;
    const sPrevM = sCurrM ? getPriorRawMonth(rawSalesMonthsAsc, sCurrM) : null;
    const hasSalesMultiMonth = sPrevM !== null;
    const salesCatTrends: Record<string, Record<string, RoasTrendMeta>> = {};

    const sMap = new Map<
      string,
      {
        ordersSet: Set<string>;
        count: number;
        units: number;
        sales: number;
      }
    >();
    let totalSales = 0;
    for (const r of fSales) {
      const cat =
        r[salesCatCol] != null && String(r[salesCatCol]).trim() !== ''
          ? String(r[salesCatCol]).trim()
          : 'Unspecified';
      if (!sMap.has(cat)) {
        sMap.set(cat, {
          ordersSet: new Set(),
          count: 0,
          units: 0,
          sales: 0,
        });
      }
      const g = sMap.get(cat)!;
      if (orderCol && r[orderCol] != null && String(r[orderCol]).trim() !== '') {
        g.ordersSet.add(String(r[orderCol]));
      }
      g.count += 1;
      g.units += r._qty;
      g.sales += r._gross_amt;
      totalSales += r._gross_amt;
    }

    const salesCatPairMap = new Map<
      string,
      { prevSales: number; currSales: number; prevUnits: number; currUnits: number }
    >();
    let totPrevSales = 0;
    let totCurrSales = 0;
    let totPrevUnits = 0;
    let totCurrUnits = 0;
    if (hasSalesMultiMonth && sPrevM) {
      for (const r of salesRows) {
        if (r.Month !== sPrevM && r.Month !== sCurrM) continue;
        const cat =
          r[salesCatCol] != null && String(r[salesCatCol]).trim() !== ''
            ? String(r[salesCatCol]).trim()
            : 'Unspecified';
        const pair = salesCatPairMap.get(cat) ?? {
          prevSales: 0,
          currSales: 0,
          prevUnits: 0,
          currUnits: 0,
        };
        if (r.Month === sPrevM) {
          pair.prevSales += r._gross_amt;
          pair.prevUnits += r._qty;
          totPrevSales += r._gross_amt;
          totPrevUnits += r._qty;
        } else {
          pair.currSales += r._gross_amt;
          pair.currUnits += r._qty;
          totCurrSales += r._gross_amt;
          totCurrUnits += r._qty;
        }
        salesCatPairMap.set(cat, pair);
      }
    }

    const sRows: DataRow[] = Array.from(sMap.entries())
      .map(([cat, g]) => {
        const orders = orderCol ? g.ordersSet.size : g.count;
        const sales = round2(g.sales);
        if (hasSalesMultiMonth && sPrevM) {
          const pair = salesCatPairMap.get(cat);
          if (pair) {
            const cMap: Record<string, RoasTrendMeta> = {};
            const sT = computeValueTrend(pair.prevSales, pair.currSales, sPrevM, sCurrM);
            if (sT) cMap['GROSS SALES (₹)'] = sT;
            const uT = computeValueTrend(pair.prevUnits, pair.currUnits, sPrevM, sCurrM, true);
            if (uT) cMap['UNITS SOLD'] = uT;
            if (Object.keys(cMap).length > 0) salesCatTrends[cat] = cMap;
          }
        }
        return {
          CATEGORY: cat,
          ORDERS: orders,
          'UNITS SOLD': Math.round(g.units),
          'GROSS SALES (₹)': sales,
          'AOV (₹)': orders > 0 ? round2(sales / orders) : 0,
          'SHARE %': totalSales > 0 ? round2((sales / totalSales) * 100) : 0,
        };
      })
      .sort((a, b) => Number(b['GROSS SALES (₹)']) - Number(a['GROSS SALES (₹)']));

    if (sRows.length > 0) {
      const totOrds = sRows.reduce((s, r) => s + Number(r.ORDERS), 0);
      const totUnits = sRows.reduce((s, r) => s + Number(r['UNITS SOLD']), 0);
      const totGross = round2(sRows.reduce((s, r) => s + Number(r['GROSS SALES (₹)']), 0));
      sRows.push({
        CATEGORY: 'Grand Total',
        ORDERS: totOrds,
        'UNITS SOLD': totUnits,
        'GROSS SALES (₹)': totGross,
        'AOV (₹)': totOrds > 0 ? round2(totGross / totOrds) : 0,
        'SHARE %': round2(sRows.reduce((s, r) => s + Number(r['SHARE %']), 0)),
      });
      if (hasSalesMultiMonth && sPrevM) {
        const gtMap: Record<string, RoasTrendMeta> = {};
        const gtS = computeValueTrend(totPrevSales, totCurrSales, sPrevM, sCurrM);
        if (gtS) gtMap['GROSS SALES (₹)'] = gtS;
        const gtU = computeValueTrend(totPrevUnits, totCurrUnits, sPrevM, sCurrM, true);
        if (gtU) gtMap['UNITS SOLD'] = gtU;
        if (Object.keys(gtMap).length > 0) salesCatTrends['Grand Total'] = gtMap;
      }
    }

    salesCategoryTable = {
      kind: 'flat',
      columns: ['CATEGORY', 'ORDERS', 'UNITS SOLD', 'GROSS SALES (₹)', 'AOV (₹)', 'SHARE %'],
      rows: sRows,
      ...(Object.keys(salesCatTrends).length > 0 ? { roasTrends: salesCatTrends } : {}),
    };
  }

  return { adCategoryTable, salesCategoryTable };
}

export function createEfficiencyDiagnosticsTables(
  adRows: AdRow[],
  adColumns: string[],
  selectedMonth: string,
  trendContext?: { rawAdRows: AdRow[]; disableTrends?: boolean }
): {
  wasteTable: FlatTable;
  winnersTable: FlatTable;
  totalWastedSpend: number;
  wasteRatioPct: number;
} {
  const fAd =
    selectedMonth === 'All Months' ? adRows : adRows.filter((r) => r.Month === selectedMonth);
  const kwCol = ['Search Term', 'Keyword', 'Targeting Value'].find((c) => adColumns.includes(c)) ?? null;
  const campCol =
    ['Campaign Name', 'Campaign', 'CampaignId', 'Campaign ID'].find((c) =>
      adColumns.includes(c)
    ) ?? null;

  const targetEntityCol = kwCol || campCol;
  if (!targetEntityCol || fAd.length === 0) {
    return {
      wasteTable: { kind: 'flat', columns: [], rows: [] },
      winnersTable: { kind: 'flat', columns: [], rows: [] },
      totalWastedSpend: 0,
      wasteRatioPct: 0,
    };
  }

  const distinctMonths = getCalendarMonthsAsc(fAd);
  const rawSource = trendContext?.rawAdRows ?? adRows;
  const rawMonthsAsc = getCalendarMonthsAsc(rawSource);
  const effCurrM =
    !trendContext?.disableTrends && distinctMonths.length > 0
      ? distinctMonths[distinctMonths.length - 1]
      : '';
  const effPrevM = effCurrM ? getPriorRawMonth(rawMonthsAsc, effCurrM) : null;
  const hasTrendPair = effPrevM !== null;

  const winnerTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  const wasteTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  type EffAgg = { spends: number; sales: number; posSum: number; posCount: number };
  const rawEntityMonthStats = new Map<string, Map<string, EffAgg>>();
  if (hasTrendPair && effPrevM) {
    for (const r of rawSource) {
      if (r.Month !== effPrevM && r.Month !== effCurrM) continue;
      const raw = r[targetEntityCol];
      if (raw === null || raw === undefined || String(raw).trim() === '') continue;
      if (kwCol && isInvalidKeywordValue(raw)) continue;
      const key = String(raw).trim();
      if (!rawEntityMonthStats.has(key)) rawEntityMonthStats.set(key, new Map());
      const eMap = rawEntityMonthStats.get(key)!;
      const mAcc = eMap.get(r.Month) ?? { spends: 0, sales: 0, posSum: 0, posCount: 0 };
      mAcc.spends += r._budget_consumed;
      mAcc.sales += r._sales;
      if (r._most_viewed_position > 0) {
        mAcc.posSum += r._most_viewed_position;
        mAcc.posCount += 1;
      }
      eMap.set(r.Month, mAcc);
    }
  }

  const map = new Map<
    string,
    {
      adType: string;
      imp: number;
      atc: number;
      spends: number;
      sales: number;
      orders: number;
      posSum: number;
      posCount: number;
    }
  >();
  let totalSpendAll = 0;

  for (const r of fAd) {
    totalSpendAll += r._budget_consumed;
    const raw = r[targetEntityCol];
    if (raw === null || raw === undefined || String(raw).trim() === '') continue;
    if (kwCol && isInvalidKeywordValue(raw)) continue;
    const key = String(raw).trim();
    if (!map.has(key)) {
      map.set(key, {
        adType: r['Ad Type Combined'] || 'Other',
        imp: 0,
        atc: 0,
        spends: 0,
        sales: 0,
        orders: 0,
        posSum: 0,
        posCount: 0,
      });
    }
    const g = map.get(key)!;
    g.imp += r._impressions;
    g.atc += r._atc;
    g.spends += r._budget_consumed;
    g.sales += r._sales;
    g.orders += r._orders;
    if (r._most_viewed_position > 0) {
      g.posSum += r._most_viewed_position;
      g.posCount += 1;
    }
  }

  const entityHeader = kwCol ? 'KEYWORD / TARGET' : 'CAMPAIGN';
  const includeMvp = Boolean(kwCol);
  const wasteRows: DataRow[] = [];
  const winnerRows: DataRow[] = [];
  let totalWastedSpend = 0;
  let wastePosSum = 0;
  let wastePosCount = 0;

  for (const [entity, g] of map.entries()) {
    const spends = round2(g.spends);
    const sales = round2(g.sales);
    const avgMvp = g.posCount > 0 ? round1(g.posSum / g.posCount) : '—';
    const eStats = hasTrendPair && effPrevM ? rawEntityMonthStats.get(entity) : undefined;
    const prevSt = eStats?.get(effPrevM ?? '');
    const currSt = eStats?.get(effCurrM);
    const mvpT =
      includeMvp && hasTrendPair && effPrevM && prevSt && currSt
        ? computeMoMMvpTrend(
            prevSt.posCount > 0 ? prevSt.posSum / prevSt.posCount : null,
            currSt.posCount > 0 ? currSt.posSum / currSt.posCount : null,
            effPrevM,
            effCurrM
          )
        : null;

    if (spends > 0 && sales === 0) {
      totalWastedSpend += spends;
      wastePosSum += g.posSum;
      wastePosCount += g.posCount;
      const wRow: DataRow = {
        [entityHeader]: entity,
        'AD TYPE': g.adType,
        Impressions: Math.round(g.imp),
        CPM: g.imp > 0 ? round2((spends / g.imp) * 1000) : 0,
        ATC: Math.round(g.atc),
        Spends: spends,
        'Ad Sales': 0,
      };
      if (includeMvp) wRow['Avg MVP'] = avgMvp;
      if (mvpT) wasteTrends[entity] = { 'Avg MVP': mvpT };
      wasteRows.push(wRow);
    } else if (spends > 0 && sales > 0) {
      const roas = round2(sales / spends);
      const acos = round2((spends / sales) * 100);
      const winRow: DataRow = {
        [entityHeader]: entity,
        'AD TYPE': g.adType,
        Impressions: Math.round(g.imp),
        Spends: spends,
        'Ad Sales': sales,
        'Ad ROAS': roas,
        'Ad Orders': Math.round(g.orders),
        ACOS: `${acos.toFixed(2)}%`,
      };
      if (includeMvp) winRow['Avg MVP'] = avgMvp;
      if (hasTrendPair && effPrevM) {
        const trend = computeMoMRoasTrendForPair(prevSt, currSt, effPrevM, effCurrM);
        const rowT: Record<string, RoasTrendMeta> = {};
        if (trend) rowT['Ad ROAS'] = trend;
        if (mvpT) rowT['Avg MVP'] = mvpT;
        if (Object.keys(rowT).length > 0) {
          winnerTrends[entity] = rowT;
        }
      }
      winnerRows.push(winRow);
    }
  }

  wasteRows.sort((a, b) => Number(b.Spends) - Number(a.Spends));
  winnerRows.sort((a, b) => Number(b['Ad ROAS']) - Number(a['Ad ROAS']));

  const totalWastedRounded = round2(totalWastedSpend);
  const wasteRatioPct = totalSpendAll > 0 ? round2((totalWastedRounded / totalSpendAll) * 100) : 0;

  if (wasteRows.length > 0) {
    const totImp = wasteRows.reduce((s, r) => s + Number(r.Impressions), 0);
    const totAtc = wasteRows.reduce((s, r) => s + Number(r.ATC), 0);
    const gtRow: DataRow = {
      [entityHeader]: `Grand Total (${wasteRows.length} items)`,
      'AD TYPE': '—',
      Impressions: totImp,
      CPM: totImp > 0 ? round2((totalWastedRounded / totImp) * 1000) : 0,
      ATC: totAtc,
      Spends: totalWastedRounded,
      'Ad Sales': 0,
    };
    if (includeMvp) {
      gtRow['Avg MVP'] = wastePosCount > 0 ? round1(wastePosSum / wastePosCount) : '—';
    }
    wasteRows.push(gtRow);
  }

  return {
    wasteTable: {
      kind: 'flat',
      columns: [
        entityHeader,
        'AD TYPE',
        'Impressions',
        'CPM',
        'ATC',
        'Spends',
        ...(includeMvp ? ['Avg MVP'] : []),
        'Ad Sales',
      ],
      rows: wasteRows,
      ...(Object.keys(wasteTrends).length > 0 ? { roasTrends: wasteTrends } : {}),
    },
    winnersTable: {
      kind: 'flat',
      columns: [
        entityHeader,
        'AD TYPE',
        'Impressions',
        'Spends',
        ...(includeMvp ? ['Avg MVP'] : []),
        'Ad Sales',
        'Ad ROAS',
        'Ad Orders',
        'ACOS',
      ],
      rows: winnerRows.slice(0, 50),
      ...(Object.keys(winnerTrends).length > 0 ? { roasTrends: winnerTrends } : {}),
    },
    totalWastedSpend: totalWastedRounded,
    wasteRatioPct,
  };
}

