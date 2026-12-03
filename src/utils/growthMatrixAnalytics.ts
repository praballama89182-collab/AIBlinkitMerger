import type {
  AdRow,
  DataRow,
  FlatTable,
  InventoryRow,
  SalesRow,
} from '../types/analytics';
import { getCalendarMonthsAsc, MONTH_ORDER_ASC, round2 } from './analytics';
import { normalizeIdString } from './parsers';

export type MatrixQuadrantKey =
  | 'ALL'
  | 'STOCKOUT_RISK'
  | 'SCALE_WINNER'
  | 'ORGANIC_OPPORTUNITY'
  | 'OVERSTOCK_PROMO'
  | 'OPTIMIZE';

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

export interface SkuMatrixEntry {
  quadrant: Exclude<MatrixQuadrantKey, 'ALL'>;
  row: DataRow;
}

export interface GrowthMatrixAnalytics {
  hasAdData: boolean;
  hasSalesData: boolean;
  hasInventoryData: boolean;
  adSpendAtRisk: number;
  atRiskSkuCount: number;
  organicSalesTotal: number;
  organicSharePct: number;
  overallHaloMultiplier: number;
  scaleWinnerCount: number;
  imbalancedRegionCount: number;
  haloMonthlyPoints: HaloMonthlyPoint[];
  haloTable: FlatTable;
  regionalGapPoints: RegionalGapPoint[];
  regionalGapTable: FlatTable;
  skuMatrixEntries: SkuMatrixEntry[];
  quadrantCounts: Record<MatrixQuadrantKey, number>;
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

function normalizeNameKey(name: string): string {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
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

function formatMrp(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '—';
  if (Math.abs(val % 1) < 1e-6) return `₹${Math.round(val).toLocaleString('en-US')}`;
  return `₹${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function buildGrowthMatrixAnalytics(params: {
  adRows: AdRow[];
  adColumns: string[];
  salesRows: SalesRow[];
  salesColumns: string[];
  inventoryRows: InventoryRow[];
  selectedMonth: string;
}): GrowthMatrixAnalytics {
  const { adRows, adColumns, salesRows, salesColumns, inventoryRows, selectedMonth } = params;

  const hasAdData = adRows.length > 0;
  const hasSalesData = salesRows.length > 0 && salesRows.some((r) => r._sales_dt !== null);
  const hasInventoryData = inventoryRows.length > 0;

  const filteredAds =
    selectedMonth === 'All Months'
      ? adRows
      : adRows.filter((r) => r.Month === selectedMonth);
  const filteredSales =
    selectedMonth === 'All Months'
      ? salesRows
      : salesRows.filter((r) => r.Month === selectedMonth);

  // ------------------------------------------------------------------
  // 1. Organic vs Ad Revenue Decomposition & Halo Multiplier (Monthly)
  // ------------------------------------------------------------------
  const monthSet = new Set<string>([
    ...getCalendarMonthsAsc(adRows),
    ...getCalendarMonthsAsc(salesRows),
  ]);
  const allMonths = Array.from(monthSet).sort(
    (a, b) => (MONTH_ORDER_ASC[a] ?? 99) - (MONTH_ORDER_ASC[b] ?? 99)
  );

  const haloMonthlyPoints: HaloMonthlyPoint[] = [];
  const haloTableRows: DataRow[] = [];

  for (const m of allMonths) {
    if (selectedMonth !== 'All Months' && m !== selectedMonth) continue;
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

    haloMonthlyPoints.push({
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
    });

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
    const totAdShare = totOverallSales > 0 ? round2(Math.min(100, (totAdSales / totOverallSales) * 100)) : 0;
    haloTableRows.push({
      MONTH: 'Grand Total',
      SPENDS: totAdSpends,
      'AD SALES': totAdSales,
      'ORGANIC SALES (₹)': organicSalesTotal,
      'OVERALL SALES': totOverallSales,
      'AD SHARE %': totAdShare,
      'ORGANIC SHARE %': totOverallSales > 0 ? round2(100 - totAdShare) : 0,
      'AD ROAS': totAdSpends > 0 ? round2(totAdSales / totAdSpends) : 0,
      'BLENDED ROAS': totAdSpends > 0 && totOverallSales > 0 ? round2(totOverallSales / totAdSpends) : 0,
      'HALO RATIO': overallHaloMultiplier,
    });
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
  };

  // ------------------------------------------------------------------
  // 2. Regional Demand vs Stock Allocation Gap
  // ------------------------------------------------------------------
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
  }

  const totalRegSellable = Array.from(regMap.values()).reduce((s, r) => s + r.sellable, 0);
  const totalRegSales = Array.from(regMap.values()).reduce((s, r) => s + r.salesGross, 0);

  const regionalGapPoints: RegionalGapPoint[] = Array.from(regMap.entries())
    .filter(([, v]) => v.sellable > 0 || v.salesGross > 0)
    .map(([region, v]) => {
      const stockSharePct = totalRegSellable > 0 ? round2((v.sellable / totalRegSellable) * 100) : 0;
      const demandSharePct = totalRegSales > 0 ? round2((v.salesGross / totalRegSales) * 100) : 0;
      const gapPct =
        totalRegSellable > 0 && totalRegSales > 0 ? round2(stockSharePct - demandSharePct) : 0;
      const drr =
        v.salesUnits > 0 ? round2(v.salesUnits / salesSpanDays) : round2(v.units30d / 30);
      const regionalDoh = drr > 0 ? round2(v.sellable / drr) : null;

      let action = '✅ Balanced Allocation';
      if (totalRegSellable > 0 && totalRegSales > 0) {
        if (gapPct <= -8) action = '⬆️ Replenish (Under-stocked vs Demand)';
        else if (gapPct >= 8) action = '⬇️ Over-allocated (Rebalance / Promo)';
      } else if (v.sellable === 0 && v.salesGross > 0) {
        action = '⚠️ Zero Local Warehouse Stock';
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

  const regionalGapRows: DataRow[] = regionalGapPoints.map((r) => ({
    REGION: r.region,
    'TOTAL SELLABLE': r.sellable,
    'STOCK SHARE %': r.stockSharePct,
    'SALES REVENUE (₹)': r.salesGross,
    'DEMAND SHARE %': r.demandSharePct,
    'ALLOCATION GAP %': r.gapPct,
    'LAST 30 DAYS SOLD': r.units30d,
    'REGIONAL DOH': r.regionalDoh ?? '—',
    'REBALANCE ACTION': r.action,
  }));

  if (regionalGapRows.length > 0) {
    regionalGapRows.push({
      REGION: `Grand Total (${regionalGapRows.length} Regions)`,
      'TOTAL SELLABLE': Math.round(totalRegSellable),
      'STOCK SHARE %': totalRegSellable > 0 ? 100 : 0,
      'SALES REVENUE (₹)': round2(totalRegSales),
      'DEMAND SHARE %': totalRegSales > 0 ? 100 : 0,
      'ALLOCATION GAP %': 0,
      'LAST 30 DAYS SOLD': regionalGapPoints.reduce((s, r) => s + r.units30d, 0),
      'REGIONAL DOH': '—',
      'REBALANCE ACTION': `${imbalancedRegionCount} Imbalanced Regions`,
    });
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
  };

  // ------------------------------------------------------------------
  // 3. Ad × Inventory SKU Growth Quadrant Matrix (No Item ID shown!)
  // ------------------------------------------------------------------
  const adProdCol = findColCI(adColumns, [
    'Product Name',
    'Item Name',
    'Product',
    'Title',
    'SKU Name',
  ]);
  const adItemIdCol = findColCI(adColumns, [
    'Item Id',
    'Item ID',
    'item_id',
    'SKU ID',
    'Product ID',
    'Product Id',
  ]);
  const salesItemIdCol = findColCI(salesColumns, [
    'Item Id',
    'Item ID',
    'item_id',
    'SKU ID',
    'Product ID',
    'Product Id',
  ]);
  const salesProdCol = findColCI(salesColumns, [
    'Product Name',
    'Item Name',
    'Product',
    'item_name',
    'Title',
  ]);
  const salesMrpCol = findColCI(salesColumns, [
    'MRP (Rs)',
    'MRP',
    'mrp',
    'Selling Price (Rs)',
    'Selling Price',
  ]);

  interface CombinedSkuBucket {
    key: string;
    itemId: string;
    name: string;
    mrps: Set<string>;
    sellable: number;
    invUnits30d: number;
    salesGross: number;
    salesUnits: number;
    adSpends: number;
    adSales: number;
  }

  const buckets = new Map<string, CombinedSkuBucket>();
  const idToKey = new Map<string, string>();
  const nameToKey = new Map<string, string>();

  const ensureBucket = (rawId: string, rawName: string, mrpLabel = ''): CombinedSkuBucket => {
    const cleanId = normalizeIdString(rawId);
    const cleanName = String(rawName || '').trim() || 'Unnamed Product';
    const normName = normalizeNameKey(cleanName);

    let key = '';
    if (cleanId && idToKey.has(cleanId)) {
      key = idToKey.get(cleanId)!;
    } else if (!cleanId && normName && nameToKey.has(normName)) {
      key = nameToKey.get(normName)!;
    } else if (cleanId) {
      key = `ID:${cleanId}`;
    } else {
      key = `NAME:${normName}::MRP:${mrpLabel || 'NA'}`;
    }

    if (!buckets.has(key)) {
      buckets.set(key, {
        key,
        itemId: cleanId,
        name: cleanName,
        mrps: new Set<string>(),
        sellable: 0,
        invUnits30d: 0,
        salesGross: 0,
        salesUnits: 0,
        adSpends: 0,
        adSales: 0,
      });
    }
    const bucket = buckets.get(key)!;
    if (cleanId && !idToKey.has(cleanId)) idToKey.set(cleanId, key);
    if (normName && !nameToKey.has(normName)) nameToKey.set(normName, key);
    if (mrpLabel && mrpLabel !== '—') bucket.mrps.add(mrpLabel);
    if (bucket.name === 'Unnamed Product' && cleanName !== 'Unnamed Product') {
      bucket.name = cleanName;
    }
    return bucket;
  };

  for (const inv of inventoryRows) {
    const b = ensureBucket(inv.itemId, inv.itemName);
    b.sellable += inv.totalSellable;
    b.invUnits30d += inv.unitsSold30d;
  }

  for (const sr of filteredSales) {
    const rawId = salesItemIdCol ? String(sr[salesItemIdCol] ?? '') : '';
    const rawName = salesProdCol ? String(sr[salesProdCol] ?? '') : '';
    if (!rawId && !rawName) continue;
    const rawMrp = salesMrpCol ? Number(sr[salesMrpCol]) : NaN;
    const mrpLabel = Number.isFinite(rawMrp) && rawMrp > 0 ? formatMrp(rawMrp) : '';
    const b = ensureBucket(rawId, rawName, mrpLabel);
    b.salesGross += sr._gross_amt;
    b.salesUnits += sr._qty;
  }

  for (const ar of filteredAds) {
    const rawId = adItemIdCol ? String(ar[adItemIdCol] ?? '') : '';
    const rawName = adProdCol ? String(ar[adProdCol] ?? '') : '';
    if (!rawId && !rawName) continue;
    if (ar._budget_consumed <= 0 && ar._sales <= 0) continue;
    const b = ensureBucket(rawId, rawName);
    b.adSpends += ar._budget_consumed;
    b.adSales += ar._sales;
  }

  const skuMatrixEntries: SkuMatrixEntry[] = [];
  const quadrantCounts: Record<MatrixQuadrantKey, number> = {
    ALL: 0,
    STOCKOUT_RISK: 0,
    SCALE_WINNER: 0,
    ORGANIC_OPPORTUNITY: 0,
    OVERSTOCK_PROMO: 0,
    OPTIMIZE: 0,
  };

  let adSpendAtRisk = 0;
  let atRiskSkuCount = 0;
  let scaleWinnerCount = 0;

  for (const b of buckets.values()) {
    const drr =
      b.salesUnits > 0
        ? round2(b.salesUnits / salesSpanDays)
        : round2(b.invUnits30d / 30);
    const doh = drr > 0 ? round2(b.sellable / drr) : null;
    const adSpends = round2(b.adSpends);
    const adSales = round2(b.adSales);
    const adRoas = adSpends > 0 ? round2(adSales / adSpends) : 0;
    const overallSales = round2(b.salesGross);
    const mrpDisplay =
      b.mrps.size > 0 ? Array.from(b.mrps).join(', ') : '—';

    let quadrant: Exclude<MatrixQuadrantKey, 'ALL'> = 'OPTIMIZE';
    let actionLabel = '⚖️ Optimize Bids & Monitor';

    if (hasInventoryData && adSpends > 0 && (b.sellable <= 0 || (doh !== null && doh < 7))) {
      quadrant = 'STOCKOUT_RISK';
      actionLabel = '🚨 Stockout Ad Risk (Cap/Pause Ads)';
      adSpendAtRisk += adSpends;
      atRiskSkuCount += 1;
    } else if (
      adSpends > 0 &&
      adRoas >= 2.5 &&
      (!hasInventoryData || doh === null || doh >= 15)
    ) {
      quadrant = 'SCALE_WINNER';
      actionLabel = '🚀 Scale Winner (Raise Budget)';
      scaleWinnerCount += 1;
    } else if (
      adSpends === 0 &&
      (overallSales > 0 || drr >= 0.5) &&
      (!hasInventoryData || doh === null || doh >= 15)
    ) {
      quadrant = 'ORGANIC_OPPORTUNITY';
      actionLabel = '💡 Organic Winner (Launch Ads)';
    } else if (hasInventoryData && doh !== null && doh > 45 && b.sellable > 0) {
      quadrant = 'OVERSTOCK_PROMO';
      actionLabel = '🏷️ Overstock Promo (Boost Visibility)';
    } else if (adSpends > 0 && adSales === 0) {
      actionLabel = '⚠️ Zero Ad Sales (Audit Keywords/Bids)';
    }

    quadrantCounts.ALL += 1;
    quadrantCounts[quadrant] += 1;

    skuMatrixEntries.push({
      quadrant,
      row: {
        'PRODUCT NAME': b.name,
        MRP: mrpDisplay,
        'TOTAL SELLABLE': Math.round(b.sellable),
        DRR: drr,
        'DOH (DAYS)': doh ?? '—',
        'AD SPENDS': adSpends,
        'AD SALES': adSales,
        'AD ROAS': adRoas,
        'OVERALL SALES (₹)': overallSales,
        'QUADRANT ACTION': actionLabel,
      },
    });
  }

  // Sort high-priority spends / overall sales first
  skuMatrixEntries.sort(
    (a, b) =>
      Number(b.row['AD SPENDS'] || 0) - Number(a.row['AD SPENDS'] || 0) ||
      Number(b.row['OVERALL SALES (₹)'] || 0) - Number(a.row['OVERALL SALES (₹)'] || 0) ||
      Number(b.row['TOTAL SELLABLE'] || 0) - Number(a.row['TOTAL SELLABLE'] || 0)
  );

  return {
    hasAdData,
    hasSalesData,
    hasInventoryData,
    adSpendAtRisk: round2(adSpendAtRisk),
    atRiskSkuCount,
    organicSalesTotal,
    organicSharePct,
    overallHaloMultiplier,
    scaleWinnerCount,
    imbalancedRegionCount,
    haloMonthlyPoints,
    haloTable,
    regionalGapPoints,
    regionalGapTable,
    skuMatrixEntries,
    quadrantCounts,
  };
}
