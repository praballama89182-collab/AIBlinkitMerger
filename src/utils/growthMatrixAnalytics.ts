import type {
  AdRow,
  DataRow,
  FlatTable,
  InventoryRow,
  RoasTrendMeta,
  SalesRow,
} from '../types/analytics';
import { computeValueTrend, getCalendarMonthsAsc, getPriorRawMonth, round2 } from './analytics';

export interface HaloMonthlyPoint {
  month: string;
  adSpends: number;
  adSales: number;
  organicSales: number;
  overallSales: number;
  adSharePct: number;
  organicSharePct: number;
  adRoas: number;
  blendedRoas: number;
  haloRatio: number;
}

export interface RegionalGapPoint {
  region: string;
  sellable: number;
  stockSharePct: number;
  salesGross: number;
  demandSharePct: number;
  gapPct: number;
  units30d: number;
  regionalDoh: number | null;
  action: string;
}

export interface GrowthMatrixAnalytics {
  hasAdData: boolean;
  hasSalesData: boolean;
  hasInventoryData: boolean;
  organicSalesTotal: number;
  organicSharePct: number;
  overallHaloMultiplier: number;
  imbalancedRegionCount: number;
  haloMonthlyPoints: HaloMonthlyPoint[];
  haloTable: FlatTable;
  regionalGapPoints: RegionalGapPoint[];
  regionalGapTable: FlatTable;
}

const STATE_ABBR_MAP: Record<string, string> = {
  HR: 'Haryana',
  DL: 'Delhi',
  'DELHI NCR': 'Delhi',
  NCR: 'Delhi',
  UP: 'Uttar Pradesh',
  PB: 'Punjab',
  CH: 'Chandigarh',
  RJ: 'Rajasthan',
  UK: 'Uttarakhand',
  HP: 'Himachal Pradesh',
  JK: 'Jammu & Kashmir',
  TS: 'Telangana',
  TG: 'Telangana',
  KA: 'Karnataka',
  TN: 'Tamil Nadu',
  KL: 'Kerala',
  AP: 'Andhra Pradesh',
  MH: 'Maharashtra',
  GJ: 'Gujarat',
  GA: 'Goa',
  WB: 'West Bengal',
  BR: 'Bihar',
  OD: 'Odisha',
  OR: 'Odisha',
  JH: 'Jharkhand',
  AS: 'Assam',
  MP: 'Madhya Pradesh',
  CG: 'Chhattisgarh',
};

function normalizeStateLabel(raw: string): string {
  const clean = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Unspecified';
  const upper = clean.toUpperCase();
  if (STATE_ABBR_MAP[upper]) return STATE_ABBR_MAP[upper];
  return clean.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function findColCI(cols: string[], candidates: string[]): string | null {
  for (const cand of candidates) {
    const exact = cols.find((c) => c.trim() === cand);
    if (exact) return exact;
  }
  for (const cand of candidates) {
    const ci = cols.find((c) => c.trim().toLowerCase() === cand.toLowerCase());
    if (ci) return ci;
  }
  return null;
}

export function buildGrowthMatrixAnalytics(params: {
  adRows: AdRow[];
  salesRows: SalesRow[];
  salesColumns: string[];
  inventoryRows: InventoryRow[];
  selectedMonth: string;
}): GrowthMatrixAnalytics {
  const { adRows, salesRows, salesColumns, inventoryRows, selectedMonth } = params;

  const hasAdData = adRows.length > 0;
  const hasSalesData = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  const hasInventoryData = inventoryRows.length > 0;

  const filteredSales =
    selectedMonth === 'All Months'
      ? salesRows
      : salesRows.filter((r) => r.Month === selectedMonth);

  // 1. Organic vs Ad Revenue Decomposition & Halo Multiplier (Monthly)
  const rawAdMonthsAsc = getCalendarMonthsAsc(adRows);
  const rawSalesMonthsAsc = hasSalesData ? getCalendarMonthsAsc(salesRows) : [];
  const allMonths = getCalendarMonthsAsc(
    hasSalesData ? [...adRows, ...salesRows] : adRows
  );

  const allHaloByMonth = new Map<string, HaloMonthlyPoint>();
  const haloMonthlyPoints: HaloMonthlyPoint[] = [];
  const haloTableRows: DataRow[] = [];

  for (const m of allMonths) {
    const mAds = adRows.filter((r) => r.Month === m);
    const mSales = salesRows.filter((r) => r.Month === m);

    const adSpends = round2(mAds.reduce((s, r) => s + r._budget_consumed, 0));
    const adSales = round2(mAds.reduce((s, r) => s + r._sales, 0));
    const overallSales = round2(mSales.reduce((s, r) => s + r._gross_amt, 0));
    const organicSales = overallSales > 0 ? round2(Math.max(0, overallSales - adSales)) : 0;
    const denom = overallSales > 0 ? overallSales : adSales;

    const adSharePct = denom > 0 ? round2(Math.min(100, (adSales / denom) * 100)) : 0;
    const organicSharePct = overallSales > 0 ? round2(Math.max(0, 100 - adSharePct)) : 0;
    const adRoas = adSpends > 0 ? round2(adSales / adSpends) : 0;
    const blendedRoas = adSpends > 0 && overallSales > 0 ? round2(overallSales / adSpends) : 0;
    const haloRatio = adSales > 0 && overallSales > 0 ? round2(overallSales / adSales) : 0;

    const point: HaloMonthlyPoint = {
      month: m,
      adSpends,
      adSales,
      organicSales,
      overallSales,
      adSharePct,
      organicSharePct,
      adRoas,
      blendedRoas,
      haloRatio,
    };
    allHaloByMonth.set(m, point);

    if (selectedMonth !== 'All Months' && m !== selectedMonth) continue;

    haloMonthlyPoints.push(point);

    haloTableRows.push({
      MONTH: m,
      SPENDS: adSpends,
      'AD SALES': adSales,
      'ORGANIC SALES (₹)': organicSales,
      'OVERALL SALES': overallSales,
      'AD SHARE %': adSharePct,
      'ORGANIC SHARE %': organicSharePct,
      'AD ROAS': adRoas,
      'BLENDED ROAS': blendedRoas,
      'HALO RATIO': haloRatio,
    });
  }

  const totAdSpends = round2(haloMonthlyPoints.reduce((s, p) => s + p.adSpends, 0));
  const totAdSales = round2(haloMonthlyPoints.reduce((s, p) => s + p.adSales, 0));
  const totOverallSales = round2(haloMonthlyPoints.reduce((s, p) => s + p.overallSales, 0));
  const organicSalesTotal =
    totOverallSales > 0 ? round2(Math.max(0, totOverallSales - totAdSales)) : 0;
  const organicSharePct =
    totOverallSales > 0 ? round2((organicSalesTotal / totOverallSales) * 100) : 0;
  const overallHaloMultiplier =
    totAdSales > 0 && totOverallSales > 0 ? round2(totOverallSales / totAdSales) : 0;

  if (haloTableRows.length > 1) {
    const totAdShare =
      totOverallSales > 0 ? round2(Math.min(100, (totAdSales / totOverallSales) * 100)) : 0;
    haloTableRows.push({
      MONTH: 'Grand Total',
      SPENDS: totAdSpends,
      'AD SALES': totAdSales,
      'ORGANIC SALES (₹)': organicSalesTotal,
      'OVERALL SALES': totOverallSales,
      'AD SHARE %': totAdShare,
      'ORGANIC SHARE %': totOverallSales > 0 ? round2(100 - totAdShare) : 0,
      'AD ROAS': totAdSpends > 0 ? round2(totAdSales / totAdSpends) : 0,
      'BLENDED ROAS':
        totAdSpends > 0 && totOverallSales > 0 ? round2(totOverallSales / totAdSpends) : 0,
      'HALO RATIO': overallHaloMultiplier,
    });
  }

  const haloRoasTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  for (const curr of haloMonthlyPoints) {
    const cellTrends: Record<string, RoasTrendMeta> = {};

    const prevAdMonth = getPriorRawMonth(rawAdMonthsAsc, curr.month);
    const prevAdPoint = prevAdMonth ? allHaloByMonth.get(prevAdMonth) : undefined;
    if (prevAdMonth && prevAdPoint) {
      const adSalesT = computeValueTrend(prevAdPoint.adSales, curr.adSales, prevAdMonth, curr.month);
      if (adSalesT) cellTrends['AD SALES'] = adSalesT;
      if (prevAdPoint.adSpends > 0 && curr.adSpends > 0) {
        const dAd = round2(curr.adRoas - prevAdPoint.adRoas);
        if (dAd !== 0) {
          cellTrends['AD ROAS'] = {
            dir: dAd > 0 ? 'up' : 'down',
            prevRoas: prevAdPoint.adRoas,
            currRoas: curr.adRoas,
            delta: dAd,
            prevMonth: prevAdMonth,
            currMonth: curr.month,
            pctChange:
              prevAdPoint.adRoas > 0
                ? round2(((curr.adRoas - prevAdPoint.adRoas) / prevAdPoint.adRoas) * 100)
                : null,
          };
        }
      }
    }

    if (hasSalesData) {
      const prevSalesMonth = getPriorRawMonth(rawSalesMonthsAsc, curr.month);
      const prevSalesPoint = prevSalesMonth ? allHaloByMonth.get(prevSalesMonth) : undefined;
      if (prevSalesMonth && prevSalesPoint) {
        const ovSalesT = computeValueTrend(
          prevSalesPoint.overallSales,
          curr.overallSales,
          prevSalesMonth,
          curr.month
        );
        if (ovSalesT) cellTrends['OVERALL SALES'] = ovSalesT;
        if (
          prevAdMonth &&
          prevAdMonth === prevSalesMonth &&
          prevSalesPoint.adSpends > 0 &&
          curr.adSpends > 0 &&
          prevSalesPoint.overallSales > 0 &&
          curr.overallSales > 0
        ) {
          const dBl = round2(curr.blendedRoas - prevSalesPoint.blendedRoas);
          if (dBl !== 0) {
            cellTrends['BLENDED ROAS'] = {
              dir: dBl > 0 ? 'up' : 'down',
              prevRoas: prevSalesPoint.blendedRoas,
              currRoas: curr.blendedRoas,
              delta: dBl,
              prevMonth: prevSalesMonth,
              currMonth: curr.month,
              pctChange:
                prevSalesPoint.blendedRoas > 0
                  ? round2(((curr.blendedRoas - prevSalesPoint.blendedRoas) / prevSalesPoint.blendedRoas) * 100)
                  : null,
            };
          }
        }
      }
    }

    if (Object.keys(cellTrends).length > 0) {
      haloRoasTrends[curr.month] = cellTrends;
    }
  }

  const haloTable: FlatTable = {
    kind: 'flat',
    columns: [
      'MONTH',
      'SPENDS',
      'AD SALES',
      'ORGANIC SALES (₹)',
      'OVERALL SALES',
      'AD SHARE %',
      'ORGANIC SHARE %',
      'AD ROAS',
      'BLENDED ROAS',
      'HALO RATIO',
    ],
    rows: haloTableRows,
    ...(Object.keys(haloRoasTrends).length > 0 ? { roasTrends: haloRoasTrends } : {}),
  };

  // 2. Regional Demand vs Stock Allocation Gap
  const stateCol = findColCI(salesColumns, [
    'Supply State',
    'Region',
    'State',
    'Customer State',
    'Delivery State',
    'Warehouse State',
  ]);
  const validMs = filteredSales
    .filter((r) => r._sales_dt !== null)
    .map((r) => r._sales_dt!.getTime());
  const salesSpanDays =
    validMs.length > 0
      ? Math.max(1, Math.round((Math.max(...validMs) - Math.min(...validMs)) / 86400000) + 1)
      : 30;

  const regMap = new Map<
    string,
    { sellable: number; units30d: number; salesGross: number; salesUnits: number }
  >();

  for (const inv of inventoryRows) {
    const reg = inv.region || 'Unspecified';
    if (!regMap.has(reg)) {
      regMap.set(reg, { sellable: 0, units30d: 0, salesGross: 0, salesUnits: 0 });
    }
    const b = regMap.get(reg)!;
    b.sellable += inv.totalSellable;
    b.units30d += inv.unitsSold30d;
  }

  const regCurrM =
    selectedMonth === 'All Months'
      ? rawSalesMonthsAsc[rawSalesMonthsAsc.length - 1] ?? ''
      : selectedMonth;
  const regPrevM = regCurrM ? getPriorRawMonth(rawSalesMonthsAsc, regCurrM) : null;
  const hasRegMultiMonth = regPrevM !== null && Boolean(stateCol);
  const regMonthPairs = new Map<
    string,
    { prevSales: number; currSales: number; prevUnits: number; currUnits: number }
  >();
  let regGtPrevSales = 0;
  let regGtCurrSales = 0;
  let regGtPrevUnits = 0;
  let regGtCurrUnits = 0;

  if (stateCol) {
    for (const sr of filteredSales) {
      const reg = normalizeStateLabel(String(sr[stateCol] ?? ''));
      if (!regMap.has(reg)) {
        regMap.set(reg, { sellable: 0, units30d: 0, salesGross: 0, salesUnits: 0 });
      }
      const b = regMap.get(reg)!;
      b.salesGross += sr._gross_amt;
      b.salesUnits += sr._qty;
    }

    if (hasRegMultiMonth && regPrevM) {
      for (const sr of salesRows) {
        if (sr.Month !== regPrevM && sr.Month !== regCurrM) continue;
        const reg = normalizeStateLabel(String(sr[stateCol] ?? ''));
        const p = regMonthPairs.get(reg) ?? {
          prevSales: 0,
          currSales: 0,
          prevUnits: 0,
          currUnits: 0,
        };
        if (sr.Month === regPrevM) {
          p.prevSales += sr._gross_amt;
          p.prevUnits += sr._qty;
          regGtPrevSales += sr._gross_amt;
          regGtPrevUnits += sr._qty;
        } else {
          p.currSales += sr._gross_amt;
          p.currUnits += sr._qty;
          regGtCurrSales += sr._gross_amt;
          regGtCurrUnits += sr._qty;
        }
        regMonthPairs.set(reg, p);
      }
    }
  }

  const totalRegSellable = Array.from(regMap.values()).reduce((s, r) => s + r.sellable, 0);
  const totalRegSales = Array.from(regMap.values()).reduce((s, r) => s + r.salesGross, 0);

  const regionalGapPoints: RegionalGapPoint[] = Array.from(regMap.entries())
    .filter(([, v]) => v.sellable > 0 || v.salesGross > 0)
    .map(([region, v]) => {
      const stockSharePct =
        totalRegSellable > 0 ? round2((v.sellable / totalRegSellable) * 100) : 0;
      const demandSharePct =
        totalRegSales > 0 ? round2((v.salesGross / totalRegSales) * 100) : 0;
      const gapPct =
        totalRegSellable > 0 && totalRegSales > 0 ? round2(stockSharePct - demandSharePct) : 0;
      const drr =
        v.salesUnits > 0 ? round2(v.salesUnits / salesSpanDays) : round2(v.units30d / 30);
      const regionalDoh = drr > 0 ? round2(v.sellable / drr) : null;

      let action = 'Balanced Allocation';
      if (totalRegSellable > 0 && totalRegSales > 0) {
        if (gapPct <= -8) action = 'Replenish (Under-stocked vs Demand)';
        else if (gapPct >= 8) action = 'Over-allocated (Rebalance / Promo)';
      } else if (v.sellable === 0 && v.salesGross > 0) {
        action = 'Zero Local Warehouse Stock';
      }

      return {
        region,
        sellable: Math.round(v.sellable),
        stockSharePct,
        salesGross: round2(v.salesGross),
        demandSharePct,
        gapPct,
        units30d: Math.round(v.units30d > 0 ? v.units30d : v.salesUnits),
        regionalDoh,
        action,
      };
    })
    .sort((a, b) => b.salesGross - a.salesGross || b.sellable - a.sellable);

  const imbalancedRegionCount = regionalGapPoints.filter(
    (r) => Math.abs(r.gapPct) >= 8
  ).length;

  const regionalGapTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  const regionalGapRows: DataRow[] = regionalGapPoints.map((r) => {
    if (hasRegMultiMonth && regPrevM) {
      const pair = regMonthPairs.get(r.region);
      if (pair) {
        const tMap: Record<string, RoasTrendMeta> = {};
        const sT = computeValueTrend(pair.prevSales, pair.currSales, regPrevM, regCurrM);
        if (sT) tMap['SALES REVENUE (₹)'] = sT;
        const uT = computeValueTrend(pair.prevUnits, pair.currUnits, regPrevM, regCurrM, true);
        if (uT) tMap['LAST 30 DAYS SOLD'] = uT;
        if (Object.keys(tMap).length > 0) regionalGapTrends[r.region] = tMap;
      }
    }
    return {
      REGION: r.region,
      'TOTAL SELLABLE': r.sellable,
      'STOCK SHARE %': r.stockSharePct,
      'SALES REVENUE (₹)': r.salesGross,
      'DEMAND SHARE %': r.demandSharePct,
      'ALLOCATION GAP %': r.gapPct,
      'LAST 30 DAYS SOLD': r.units30d,
      'REGIONAL DOH': r.regionalDoh ?? '—',
      'REBALANCE ACTION': r.action,
    };
  });

  if (regionalGapRows.length > 0) {
    const gtLabel = `Grand Total (${regionalGapRows.length} Regions)`;
    regionalGapRows.push({
      REGION: gtLabel,
      'TOTAL SELLABLE': Math.round(totalRegSellable),
      'STOCK SHARE %': totalRegSellable > 0 ? 100 : 0,
      'SALES REVENUE (₹)': round2(totalRegSales),
      'DEMAND SHARE %': totalRegSales > 0 ? 100 : 0,
      'ALLOCATION GAP %': 0,
      'LAST 30 DAYS SOLD': regionalGapPoints.reduce((s, r) => s + r.units30d, 0),
      'REGIONAL DOH': '—',
      'REBALANCE ACTION': `${imbalancedRegionCount} Imbalanced Regions`,
    });
    if (hasRegMultiMonth && regPrevM) {
      const gtT: Record<string, RoasTrendMeta> = {};
      const gtS = computeValueTrend(regGtPrevSales, regGtCurrSales, regPrevM, regCurrM);
      if (gtS) gtT['SALES REVENUE (₹)'] = gtS;
      const gtU = computeValueTrend(regGtPrevUnits, regGtCurrUnits, regPrevM, regCurrM, true);
      if (gtU) gtT['LAST 30 DAYS SOLD'] = gtU;
      if (Object.keys(gtT).length > 0) regionalGapTrends[gtLabel] = gtT;
    }
  }

  const regionalGapTable: FlatTable = {
    kind: 'flat',
    columns: [
      'REGION',
      'TOTAL SELLABLE',
      'STOCK SHARE %',
      'SALES REVENUE (₹)',
      'DEMAND SHARE %',
      'ALLOCATION GAP %',
      'LAST 30 DAYS SOLD',
      'REGIONAL DOH',
      'REBALANCE ACTION',
    ],
    rows: regionalGapRows,
    ...(Object.keys(regionalGapTrends).length > 0 ? { roasTrends: regionalGapTrends } : {}),
  };

  return {
    hasAdData,
    hasSalesData,
    hasInventoryData,
    organicSalesTotal,
    organicSharePct,
    overallHaloMultiplier,
    imbalancedRegionCount,
    haloMonthlyPoints,
    haloTable,
    regionalGapPoints,
    regionalGapTable,
  };
}
