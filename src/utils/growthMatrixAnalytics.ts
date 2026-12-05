import type {
  AdRow,
  DataRow,
  FlatTable,
  InventoryRow,
  RoasTrendMeta,
  SalesRow,
} from '../types/analytics';
import {
  computeMoMRoasTrendForPair,
  computeValueTrend,
  countOrders,
  getCalendarMonthsAsc,
  getPriorRawMonth,
  round1,
  round2,
} from './analytics';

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
  tacosPct: number;
}

export interface GeoGrowthPoint {
  state: string;
  code: string;
  gridX: number;
  gridY: number;
  grossSales: number;
  orders: number;
  units: number;
  aov: number;
  demandSharePct: number;
  sellable: number;
  regionalDoh: number | null;
  adSpends: number;
  adSales: number;
  adRoas: number;
  salesTrend: RoasTrendMeta | null;
  opportunityStatus: 'Scale Hero' | 'Stockout Risk' | 'Whitespace Opportunity' | 'Seed / Emerging';
}

export interface CategoryLeveragePoint {
  category: string;
  overallSales: number;
  overallOrders: number;
  overallUnits: number;
  salesSharePct: number;
  adSpends: number;
  adSales: number;
  organicSales: number;
  adRoas: number;
  tacosPct: number;
  organicSharePct: number;
  haloRatio: number;
  strategyBucket: 'Organic Engine' | 'Scalable Winner' | 'Margin Watch' | 'Low-Ad Expansion';
}

export interface AdFunnelPoint {
  month: string;
  impressions: number;
  atc: number;
  adOrders: number;
  spends: number;
  adSales: number;
  atcRatePct: number;
  cartToOrderPct: number;
  impToOrderPct: number;
  cpm: number;
  rpm: number;
  netSpreadPer1k: number;
  avgMvp: number | null;
}

export interface CampaignQuadrantPoint {
  campaign: string;
  spends: number;
  adSales: number;
  adRoas: number;
  adOrders: number;
  cpm: number;
  avgMvp: number | null;
  quadrant: 'Scale Star' | 'Hidden Gem' | 'Margin Drain' | 'Long Tail';
}

export interface GrowthMatrixAnalytics {
  hasAdData: boolean;
  hasSalesData: boolean;
  hasInventoryData: boolean;
  overallSalesTotal: number;
  organicSalesTotal: number;
  organicSharePct: number;
  overallTacosPct: number;
  overallHaloMultiplier: number;
  overallBlendedRoas: number;
  overallSalesTrend: RoasTrendMeta | null;
  overallAtcRatePct: number;
  overallCartToOrderPct: number;
  overallRpm: number;
  overallCpm: number;
  hasAdRegionSignal: boolean;
  geoPoints: GeoGrowthPoint[];
  geoTable: FlatTable;
  categoryPoints: CategoryLeveragePoint[];
  categoryMatrixTable: FlatTable;
  funnelPoints: AdFunnelPoint[];
  funnelTable: FlatTable;
  campaignQuadrantPoints: CampaignQuadrantPoint[];
  medianCampSpend: number;
  medianCampRoas: number;
  campaignQuadrantTable: FlatTable;
  haloMonthlyPoints: HaloMonthlyPoint[];
  haloTable: FlatTable;
}

const STATE_ABBR_MAP: Record<string, string> = {
  HR: 'Haryana',
  DL: 'Delhi',
  'DELHI NCR': 'Delhi',
  NCR: 'Delhi',
  'NEW DELHI': 'Delhi',
  UP: 'Uttar Pradesh',
  PB: 'Punjab',
  CH: 'Chandigarh',
  RJ: 'Rajasthan',
  UK: 'Uttarakhand',
  UA: 'Uttarakhand',
  HP: 'Himachal Pradesh',
  JK: 'Jammu & Kashmir',
  'JAMMU AND KASHMIR': 'Jammu & Kashmir',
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
  ORISSA: 'Odisha',
  JH: 'Jharkhand',
  AS: 'Assam',
  MP: 'Madhya Pradesh',
  CG: 'Chhattisgarh',
  PY: 'Puducherry',
  TR: 'Tripura',
  MN: 'Manipur',
  ML: 'Meghalaya',
  SK: 'Sikkim',
  AR: 'Arunachal Pradesh',
  NL: 'Nagaland',
  MZ: 'Mizoram',
};

const CITY_TO_STATE: Record<string, string> = {
  DELHI: 'Delhi',
  'NEW DELHI': 'Delhi',
  GURGAON: 'Haryana',
  GURUGRAM: 'Haryana',
  FARIDABAD: 'Haryana',
  NOIDA: 'Uttar Pradesh',
  'GREATER NOIDA': 'Uttar Pradesh',
  GHAZIABAD: 'Uttar Pradesh',
  LUCKNOW: 'Uttar Pradesh',
  KANPUR: 'Uttar Pradesh',
  AGRA: 'Uttar Pradesh',
  VARANASI: 'Uttar Pradesh',
  PRAYAGRAJ: 'Uttar Pradesh',
  MEERUT: 'Uttar Pradesh',
  CHANDIGARH: 'Chandigarh',
  MOHALI: 'Punjab',
  ZIRAKPUR: 'Punjab',
  PANCHKULA: 'Haryana',
  SONIPAT: 'Haryana',
  PANIPAT: 'Haryana',
  AMBALA: 'Haryana',
  KARNAL: 'Haryana',
  ROHTAK: 'Haryana',
  LUDHIANA: 'Punjab',
  AMRITSAR: 'Punjab',
  JALANDHAR: 'Punjab',
  PATIALA: 'Punjab',
  BATHINDA: 'Punjab',
  DEHRADUN: 'Uttarakhand',
  HARIDWAR: 'Uttarakhand',
  HALDWANI: 'Uttarakhand',
  JAIPUR: 'Rajasthan',
  JODHPUR: 'Rajasthan',
  UDAIPUR: 'Rajasthan',
  KOTA: 'Rajasthan',
  MUMBAI: 'Maharashtra',
  'NAVI MUMBAI': 'Maharashtra',
  THANE: 'Maharashtra',
  PUNE: 'Maharashtra',
  NAGPUR: 'Maharashtra',
  NASHIK: 'Maharashtra',
  AHMEDABAD: 'Gujarat',
  SURAT: 'Gujarat',
  VADODARA: 'Gujarat',
  RAJKOT: 'Gujarat',
  BENGALURU: 'Karnataka',
  BANGALORE: 'Karnataka',
  MYSURU: 'Karnataka',
  MYSORE: 'Karnataka',
  MANGALURU: 'Karnataka',
  HYDERABAD: 'Telangana',
  SECUNDERABAD: 'Telangana',
  WARANGAL: 'Telangana',
  CHENNAI: 'Tamil Nadu',
  COIMBATORE: 'Tamil Nadu',
  MADURAI: 'Tamil Nadu',
  KOCHI: 'Kerala',
  ERNAKULAM: 'Kerala',
  THIRUVANANTHAPURAM: 'Kerala',
  KOZHIKODE: 'Kerala',
  VIJAYAWADA: 'Andhra Pradesh',
  VISAKHAPATNAM: 'Andhra Pradesh',
  KOLKATA: 'West Bengal',
  HOWRAH: 'West Bengal',
  SILIGURI: 'West Bengal',
  DURGAPUR: 'West Bengal',
  PATNA: 'Bihar',
  RANCHI: 'Jharkhand',
  JAMSHEDPUR: 'Jharkhand',
  BHUBANESWAR: 'Odisha',
  CUTTACK: 'Odisha',
  GUWAHATI: 'Assam',
  INDORE: 'Madhya Pradesh',
  BHOPAL: 'Madhya Pradesh',
  GWALIOR: 'Madhya Pradesh',
  JABALPUR: 'Madhya Pradesh',
  RAIPUR: 'Chhattisgarh',
  GOA: 'Goa',
  PANAJI: 'Goa',
  SRINAGAR: 'Jammu & Kashmir',
  JAMMU: 'Jammu & Kashmir',
  SHIMLA: 'Himachal Pradesh',
};

// Topological India 7x6 grid map layout (x: 0..6, y: 0..5)
export const INDIA_STATE_GRID: Record<string, { code: string; x: number; y: number }> = {
  'Jammu & Kashmir': { code: 'JK', x: 2, y: 0 },
  'Himachal Pradesh': { code: 'HP', x: 3, y: 0 },
  Punjab: { code: 'PB', x: 1, y: 1 },
  Chandigarh: { code: 'CH', x: 2, y: 1 },
  Uttarakhand: { code: 'UK', x: 3, y: 1 },
  Rajasthan: { code: 'RJ', x: 0, y: 2 },
  Haryana: { code: 'HR', x: 1, y: 2 },
  Delhi: { code: 'DL', x: 2, y: 2 },
  'Uttar Pradesh': { code: 'UP', x: 3, y: 2 },
  Bihar: { code: 'BR', x: 4, y: 2 },
  Assam: { code: 'AS', x: 5, y: 2 },
  Gujarat: { code: 'GJ', x: 0, y: 3 },
  'Madhya Pradesh': { code: 'MP', x: 1, y: 3 },
  Chhattisgarh: { code: 'CG', x: 2, y: 3 },
  Jharkhand: { code: 'JH', x: 3, y: 3 },
  'West Bengal': { code: 'WB', x: 4, y: 3 },
  Odisha: { code: 'OD', x: 5, y: 3 },
  Maharashtra: { code: 'MH', x: 0, y: 4 },
  Telangana: { code: 'TS', x: 2, y: 4 },
  'Andhra Pradesh': { code: 'AP', x: 3, y: 4 },
  Goa: { code: 'GA', x: 0, y: 5 },
  Karnataka: { code: 'KA', x: 1, y: 5 },
  Kerala: { code: 'KL', x: 2, y: 5 },
  'Tamil Nadu': { code: 'TN', x: 3, y: 5 },
  Puducherry: { code: 'PY', x: 4, y: 5 },
};

function normalizeStateLabel(raw: string): string {
  const clean = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Unspecified';
  const upper = clean.toUpperCase();
  if (STATE_ABBR_MAP[upper]) return STATE_ABBR_MAP[upper];
  if (CITY_TO_STATE[upper]) return CITY_TO_STATE[upper];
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

function normalizeCatKey(raw: unknown): string {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  const low = s.toLowerCase();
  if (low === '#na' || low === 'n/a' || low === 'na' || low === 'null' || low === '-') return '';
  return low;
}

function medianOf(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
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

  const rawAdMonthsAsc = getCalendarMonthsAsc(adRows);
  const rawSalesMonthsAsc = hasSalesData ? getCalendarMonthsAsc(salesRows) : [];
  const allMonths = getCalendarMonthsAsc(
    hasSalesData ? [...adRows, ...salesRows] : adRows
  );

  // 1. Organic vs Ad Revenue Decomposition & Halo Multiplier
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
    const tacosPct = overallSales > 0 && adSpends > 0 ? round2((adSpends / overallSales) * 100) : 0;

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
      tacosPct,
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
      'TACOS %': tacosPct,
      'AD ROAS': adRoas,
      'BLENDED ROAS': blendedRoas,
      'HALO RATIO': haloRatio,
    });
  }

  const totAdSpends = round2(haloMonthlyPoints.reduce((s, p) => s + p.adSpends, 0));
  const totAdSales = round2(haloMonthlyPoints.reduce((s, p) => s + p.adSales, 0));
  const overallSalesTotal = round2(haloMonthlyPoints.reduce((s, p) => s + p.overallSales, 0));
  const organicSalesTotal =
    overallSalesTotal > 0 ? round2(Math.max(0, overallSalesTotal - totAdSales)) : 0;
  const organicSharePct =
    overallSalesTotal > 0 ? round2((organicSalesTotal / overallSalesTotal) * 100) : 0;
  const overallTacosPct =
    overallSalesTotal > 0 && totAdSpends > 0 ? round2((totAdSpends / overallSalesTotal) * 100) : 0;
  const overallHaloMultiplier =
    totAdSales > 0 && overallSalesTotal > 0 ? round2(overallSalesTotal / totAdSales) : 0;
  const overallBlendedRoas =
    totAdSpends > 0 && overallSalesTotal > 0 ? round2(overallSalesTotal / totAdSpends) : 0;

  let overallSalesTrend: RoasTrendMeta | null = null;
  if (hasSalesData) {
    const ovCurrM =
      selectedMonth === 'All Months'
        ? rawSalesMonthsAsc[rawSalesMonthsAsc.length - 1] ?? ''
        : selectedMonth;
    const ovPrevM = ovCurrM ? getPriorRawMonth(rawSalesMonthsAsc, ovCurrM) : null;
    if (ovPrevM) {
      const pPt = allHaloByMonth.get(ovPrevM);
      const cPt = allHaloByMonth.get(ovCurrM);
      if (pPt && cPt) {
        overallSalesTrend = computeValueTrend(pPt.overallSales, cPt.overallSales, ovPrevM, ovCurrM);
      }
    }
  }

  if (haloTableRows.length > 1) {
    const totAdShare =
      overallSalesTotal > 0 ? round2(Math.min(100, (totAdSales / overallSalesTotal) * 100)) : 0;
    haloTableRows.push({
      MONTH: 'Grand Total',
      SPENDS: totAdSpends,
      'AD SALES': totAdSales,
      'ORGANIC SALES (₹)': organicSalesTotal,
      'OVERALL SALES': overallSalesTotal,
      'AD SHARE %': totAdShare,
      'ORGANIC SHARE %': overallSalesTotal > 0 ? round2(100 - totAdShare) : 0,
      'TACOS %': overallTacosPct,
      'AD ROAS': totAdSpends > 0 ? round2(totAdSales / totAdSpends) : 0,
      'BLENDED ROAS': overallBlendedRoas,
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
      'TACOS %',
      'AD ROAS',
      'BLENDED ROAS',
      'HALO RATIO',
    ],
    rows: haloTableRows,
    ...(Object.keys(haloRoasTrends).length > 0 ? { roasTrends: haloRoasTrends } : {}),
  };

  // 2. India State Geo Growth & Whitespace Map (Sales + Inventory + Ad City/State)
  const salesStateCol = findColCI(salesColumns, [
    'Supply State',
    'Region',
    'State',
    'Customer State',
    'Delivery State',
    'Warehouse State',
  ]);
  const salesOrderCol = findColCI(salesColumns, ['Order Id', 'Order ID', 'OrderId', 'order_id']);
  const adGeoCol = findColCI(adColumns, [
    'Supply State',
    'State',
    'Region',
    'City',
    'Supply City',
    'Location',
  ]);

  const validSalesMs = filteredSales
    .filter((r) => r._sales_dt !== null)
    .map((r) => r._sales_dt!.getTime());
  const salesSpanDays =
    validSalesMs.length > 0
      ? Math.max(1, Math.round((Math.max(...validSalesMs) - Math.min(...validSalesMs)) / 86400000) + 1)
      : 30;

  interface GeoBucket {
    grossSales: number;
    units: number;
    orderSet: Set<string>;
    rowCount: number;
    sellable: number;
    units30d: number;
    adSpends: number;
    adSales: number;
  }

  const geoBuckets = new Map<string, GeoBucket>();
  const ensureGeo = (st: string): GeoBucket => {
    if (!geoBuckets.has(st)) {
      geoBuckets.set(st, {
        grossSales: 0,
        units: 0,
        orderSet: new Set(),
        rowCount: 0,
        sellable: 0,
        units30d: 0,
        adSpends: 0,
        adSales: 0,
      });
    }
    return geoBuckets.get(st)!;
  };

  if (salesStateCol) {
    for (const sr of filteredSales) {
      const st = normalizeStateLabel(String(sr[salesStateCol] ?? ''));
      if (st === 'Unspecified') continue;
      const b = ensureGeo(st);
      b.grossSales += sr._gross_amt;
      b.units += sr._qty;
      b.rowCount += 1;
      if (salesOrderCol && sr[salesOrderCol] != null) {
        const oid = String(sr[salesOrderCol]).trim();
        if (oid) b.orderSet.add(oid);
      }
    }
  }

  for (const inv of inventoryRows) {
    const st = normalizeStateLabel(inv.region || '');
    if (st === 'Unspecified') continue;
    const b = ensureGeo(st);
    b.sellable += inv.totalSellable;
    b.units30d += inv.unitsSold30d;
  }

  let hasAdRegionSignal = false;
  if (adGeoCol) {
    for (const ar of filteredAds) {
      const rawGeo = ar[adGeoCol] != null ? String(ar[adGeoCol]).trim() : '';
      if (!rawGeo) continue;
      const st = normalizeStateLabel(rawGeo);
      if (st === 'Unspecified') continue;
      hasAdRegionSignal = true;
      const b = ensureGeo(st);
      b.adSpends += ar._budget_consumed;
      b.adSales += ar._sales;
    }
  }

  const geoCurrM =
    selectedMonth === 'All Months'
      ? rawSalesMonthsAsc[rawSalesMonthsAsc.length - 1] ?? ''
      : selectedMonth;
  const geoPrevM = geoCurrM ? getPriorRawMonth(rawSalesMonthsAsc, geoCurrM) : null;
  const geoMonthSales = new Map<string, { prev: number; curr: number }>();

  if (geoPrevM && salesStateCol) {
    for (const sr of salesRows) {
      if (sr.Month !== geoPrevM && sr.Month !== geoCurrM) continue;
      const st = normalizeStateLabel(String(sr[salesStateCol] ?? ''));
      if (st === 'Unspecified') continue;
      const acc = geoMonthSales.get(st) ?? { prev: 0, curr: 0 };
      if (sr.Month === geoPrevM) acc.prev += sr._gross_amt;
      else acc.curr += sr._gross_amt;
      geoMonthSales.set(st, acc);
    }
  }

  const totalGeoSales = Array.from(geoBuckets.values()).reduce((s, b) => s + b.grossSales, 0);
  const avgNationalAov = (() => {
    const totOrds = Array.from(geoBuckets.values()).reduce(
      (s, b) => s + (salesOrderCol ? b.orderSet.size : b.rowCount),
      0
    );
    return totOrds > 0 ? totalGeoSales / totOrds : 0;
  })();

  const rawGeoPoints: GeoGrowthPoint[] = Array.from(geoBuckets.entries())
    .filter(([, b]) => b.grossSales > 0 || b.sellable > 0 || b.adSpends > 0)
    .map(([state, b]) => {
      const grid = INDIA_STATE_GRID[state] ?? {
        code: state.slice(0, 2).toUpperCase(),
        x: -1,
        y: -1,
      };
      const orders = salesOrderCol ? b.orderSet.size : b.rowCount;
      const grossSales = round2(b.grossSales);
      const aov = orders > 0 ? round2(grossSales / orders) : 0;
      const demandSharePct = totalGeoSales > 0 ? round2((grossSales / totalGeoSales) * 100) : 0;
      const drr = b.units > 0 ? b.units / salesSpanDays : b.units30d / 30;
      const regionalDoh = drr > 0 ? round2(b.sellable / drr) : null;
      const adSpends = round2(b.adSpends);
      const adSales = round2(b.adSales);
      const adRoas = adSpends > 0 ? round2(adSales / adSpends) : 0;
      const pair = geoMonthSales.get(state);
      const salesTrend =
        geoPrevM && pair ? computeValueTrend(pair.prev, pair.curr, geoPrevM, geoCurrM) : null;

      let opportunityStatus: GeoGrowthPoint['opportunityStatus'] = 'Seed / Emerging';
      if (
        (hasInventoryData && grossSales > 0 && b.sellable === 0) ||
        (regionalDoh !== null && regionalDoh < 10 && demandSharePct >= 3)
      ) {
        opportunityStatus = 'Stockout Risk';
      } else if (demandSharePct >= 8) {
        opportunityStatus = 'Scale Hero';
      } else if (
        (aov >= avgNationalAov * 1.08 && orders >= 5) ||
        (salesTrend?.dir === 'up' && demandSharePct >= 2)
      ) {
        opportunityStatus = 'Whitespace Opportunity';
      }

      return {
        state,
        code: grid.code,
        gridX: grid.x,
        gridY: grid.y,
        grossSales,
        orders,
        units: Math.round(b.units),
        aov,
        demandSharePct,
        sellable: Math.round(b.sellable),
        regionalDoh,
        adSpends,
        adSales,
        adRoas,
        salesTrend,
        opportunityStatus,
      };
    })
    .sort((a, b) => b.grossSales - a.grossSales || b.sellable - a.sellable);

  const geoRoasTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  const geoRows: DataRow[] = rawGeoPoints.map((g) => {
    if (g.salesTrend) {
      geoRoasTrends[g.state] = { 'SALES (₹)': g.salesTrend };
    }
    return {
      STATE: g.state,
      'SALES (₹)': g.grossSales,
      'DEMAND %': g.demandSharePct,
      ORDERS: g.orders,
      UNITS: g.units,
      'AOV (₹)': g.aov,
      ...(hasInventoryData
        ? {
            'SELLABLE STOCK': g.sellable,
            'DOH (DAYS)': g.regionalDoh ?? '—',
          }
        : {}),
      ...(hasAdRegionSignal
        ? {
            'AD SPEND': g.adSpends,
            'AD ROAS': g.adRoas,
          }
        : {}),
      STAGE: g.opportunityStatus,
    };
  });

  const geoTable: FlatTable = {
    kind: 'flat',
    columns: [
      'STATE',
      'SALES (₹)',
      'DEMAND %',
      'ORDERS',
      'UNITS',
      'AOV (₹)',
      ...(hasInventoryData ? ['SELLABLE STOCK', 'DOH (DAYS)'] : []),
      ...(hasAdRegionSignal ? ['AD SPEND', 'AD ROAS'] : []),
      'STAGE',
    ],
    rows: geoRows,
    ...(Object.keys(geoRoasTrends).length > 0 ? { roasTrends: geoRoasTrends } : {}),
  };

  // 3. Cross-Dataset Category Growth & TACOS Leverage Matrix
  const salesCatCol = findColCI(salesColumns, [
    'Category',
    'category',
    'L1 Category',
    'Product Category',
    'Sub Category',
  ]);
  const adCatCol = findColCI(adColumns, [
    'Category',
    'category',
    'L1 Category',
    'Product Category',
    'Sub Category',
  ]);

  interface CatAcc {
    displayName: string;
    overallSales: number;
    overallUnits: number;
    orderSet: Set<string>;
    rowCount: number;
    adSpends: number;
    adSales: number;
  }

  const catMap = new Map<string, CatAcc>();
  const ensureCat = (key: string, label: string): CatAcc => {
    if (!catMap.has(key)) {
      catMap.set(key, {
        displayName: label,
        overallSales: 0,
        overallUnits: 0,
        orderSet: new Set(),
        rowCount: 0,
        adSpends: 0,
        adSales: 0,
      });
    }
    return catMap.get(key)!;
  };

  if (salesCatCol) {
    for (const sr of filteredSales) {
      const raw = String(sr[salesCatCol] ?? '').trim();
      const key = normalizeCatKey(raw);
      if (!key) continue;
      const b = ensureCat(key, raw);
      b.overallSales += sr._gross_amt;
      b.overallUnits += sr._qty;
      b.rowCount += 1;
      if (salesOrderCol && sr[salesOrderCol] != null) {
        const oid = String(sr[salesOrderCol]).trim();
        if (oid) b.orderSet.add(oid);
      }
    }
  }

  if (adCatCol) {
    for (const ar of filteredAds) {
      const raw = String(ar[adCatCol] ?? '').trim();
      const key = normalizeCatKey(raw);
      if (!key) continue;
      const b = ensureCat(key, raw);
      b.adSpends += ar._budget_consumed;
      b.adSales += ar._sales;
    }
  }

  const totalCatSales = Array.from(catMap.values()).reduce((s, c) => s + c.overallSales, 0);
  const categoryPoints: CategoryLeveragePoint[] = Array.from(catMap.values())
    .filter((c) => c.overallSales > 0 || c.adSpends > 0)
    .map((c) => {
      const overallSales = round2(c.overallSales);
      const overallOrders = salesOrderCol ? c.orderSet.size : c.rowCount;
      const adSpends = round2(c.adSpends);
      const adSales = round2(c.adSales);
      const organicSales = overallSales > 0 ? round2(Math.max(0, overallSales - adSales)) : 0;
      const salesSharePct = totalCatSales > 0 ? round2((overallSales / totalCatSales) * 100) : 0;
      const adRoas = adSpends > 0 ? round2(adSales / adSpends) : 0;
      const tacosPct = overallSales > 0 && adSpends > 0 ? round2((adSpends / overallSales) * 100) : 0;
      const organicSharePct =
        overallSales > 0 ? round2((organicSales / overallSales) * 100) : 0;
      const haloRatio = adSales > 0 && overallSales > 0 ? round2(overallSales / adSales) : 0;

      let strategyBucket: CategoryLeveragePoint['strategyBucket'] = 'Low-Ad Expansion';
      if (adSpends === 0 && overallSales > 0) {
        strategyBucket = 'Low-Ad Expansion';
      } else if (tacosPct > 18 || (adSpends > 0 && adRoas < 1.5)) {
        strategyBucket = 'Margin Watch';
      } else if (overallSales > 0 && tacosPct <= 8 && organicSharePct >= 65) {
        strategyBucket = 'Organic Engine';
      } else if (adRoas >= 2.5) {
        strategyBucket = 'Scalable Winner';
      }

      return {
        category: c.displayName,
        overallSales,
        overallOrders,
        overallUnits: Math.round(c.overallUnits),
        salesSharePct,
        adSpends,
        adSales,
        organicSales,
        adRoas,
        tacosPct,
        organicSharePct,
        haloRatio,
        strategyBucket,
      };
    })
    .sort((a, b) => b.overallSales - a.overallSales || b.adSpends - a.adSpends);

  const categoryMatrixTable: FlatTable = {
    kind: 'flat',
    columns: [
      'CATEGORY',
      'OVERALL SALES',
      'SHARE %',
      'SPENDS',
      'AD SALES',
      'ORGANIC SALES (₹)',
      'ORGANIC SHARE %',
      'TACOS %',
      'AD ROAS',
      'HALO RATIO',
      'LEVERAGE PLAY',
    ],
    rows: categoryPoints.map((c) => ({
      CATEGORY: c.category,
      'OVERALL SALES': c.overallSales,
      'SHARE %': c.salesSharePct,
      SPENDS: c.adSpends,
      'AD SALES': c.adSales,
      'ORGANIC SALES (₹)': c.organicSales,
      'ORGANIC SHARE %': c.organicSharePct,
      'TACOS %': c.tacosPct,
      'AD ROAS': c.adRoas,
      'HALO RATIO': c.haloRatio,
      'LEVERAGE PLAY': c.strategyBucket,
    })),
  };

  // 4. Ad Funnel Efficiency & Unit Economics (RPM vs CPM Spread)
  const funnelPoints: AdFunnelPoint[] = [];
  const funnelRows: DataRow[] = [];
  const funnelTrends: Record<string, Record<string, RoasTrendMeta>> = {};

  const funnelMonths =
    selectedMonth === 'All Months'
      ? rawAdMonthsAsc
      : rawAdMonthsAsc.filter((m) => m === selectedMonth);

  const allFunnelByMonth = new Map<string, AdFunnelPoint>();
  for (const m of rawAdMonthsAsc) {
    const mAds = adRows.filter((r) => r.Month === m);
    const impressions = Math.round(mAds.reduce((s, r) => s + r._impressions, 0));
    const atc = Math.round(mAds.reduce((s, r) => s + r._atc, 0));
    const adOrders = Math.round(mAds.reduce((s, r) => s + r._orders, 0));
    const spends = round2(mAds.reduce((s, r) => s + r._budget_consumed, 0));
    const adSales = round2(mAds.reduce((s, r) => s + r._sales, 0));
    const atcRatePct = impressions > 0 ? round2((atc / impressions) * 100) : 0;
    const cartToOrderPct = atc > 0 ? round2((adOrders / atc) * 100) : 0;
    const impToOrderPct = impressions > 0 ? round2((adOrders / impressions) * 100) : 0;
    const cpm = impressions > 0 ? round2((spends / impressions) * 1000) : 0;
    const rpm = impressions > 0 ? round2((adSales / impressions) * 1000) : 0;
    const netSpreadPer1k = round2(rpm - cpm);
    const mvpRows = mAds.filter((r) => r._most_viewed_position > 0);
    const avgMvp =
      mvpRows.length > 0
        ? round1(mvpRows.reduce((s, r) => s + r._most_viewed_position, 0) / mvpRows.length)
        : null;

    allFunnelByMonth.set(m, {
      month: m,
      impressions,
      atc,
      adOrders,
      spends,
      adSales,
      atcRatePct,
      cartToOrderPct,
      impToOrderPct,
      cpm,
      rpm,
      netSpreadPer1k,
      avgMvp,
    });
  }

  for (const m of funnelMonths) {
    const fp = allFunnelByMonth.get(m);
    if (!fp) continue;
    funnelPoints.push(fp);
    funnelRows.push({
      MONTH: fp.month,
      IMPRESSIONS: fp.impressions,
      ATC: fp.atc,
      'ATC RATE %': fp.atcRatePct,
      'AD ORDERS': fp.adOrders,
      'CART → ORDER %': fp.cartToOrderPct,
      'IMP → ORDER %': fp.impToOrderPct,
      CPM: fp.cpm,
      'RPM (₹/1K IMP)': fp.rpm,
      'NET SPREAD (RPM-CPM)': fp.netSpreadPer1k,
      'AVG MVP': fp.avgMvp ?? '—',
    });

    const prevM = getPriorRawMonth(rawAdMonthsAsc, m);
    const prevFp = prevM ? allFunnelByMonth.get(prevM) : undefined;
    if (prevM && prevFp) {
      const tMap: Record<string, RoasTrendMeta> = {};
      const ordT = computeValueTrend(prevFp.adOrders, fp.adOrders, prevM, m, true);
      if (ordT) tMap['AD ORDERS'] = ordT;
      const spreadT = computeValueTrend(prevFp.rpm, fp.rpm, prevM, m);
      if (spreadT) tMap['RPM (₹/1K IMP)'] = spreadT;
      if (Object.keys(tMap).length > 0) funnelTrends[m] = tMap;
    }
  }

  const totFunImp = funnelPoints.reduce((s, p) => s + p.impressions, 0);
  const totFunAtc = funnelPoints.reduce((s, p) => s + p.atc, 0);
  const totFunOrd = funnelPoints.reduce((s, p) => s + p.adOrders, 0);
  const totFunSpend = round2(funnelPoints.reduce((s, p) => s + p.spends, 0));
  const totFunSales = round2(funnelPoints.reduce((s, p) => s + p.adSales, 0));
  const overallAtcRatePct = totFunImp > 0 ? round2((totFunAtc / totFunImp) * 100) : 0;
  const overallCartToOrderPct = totFunAtc > 0 ? round2((totFunOrd / totFunAtc) * 100) : 0;
  const overallCpm = totFunImp > 0 ? round2((totFunSpend / totFunImp) * 1000) : 0;
  const overallRpm = totFunImp > 0 ? round2((totFunSales / totFunImp) * 1000) : 0;

  if (funnelRows.length > 1) {
    funnelRows.push({
      MONTH: 'Grand Total',
      IMPRESSIONS: totFunImp,
      ATC: totFunAtc,
      'ATC RATE %': overallAtcRatePct,
      'AD ORDERS': totFunOrd,
      'CART → ORDER %': overallCartToOrderPct,
      'IMP → ORDER %': totFunImp > 0 ? round2((totFunOrd / totFunImp) * 100) : 0,
      CPM: overallCpm,
      'RPM (₹/1K IMP)': overallRpm,
      'NET SPREAD (RPM-CPM)': round2(overallRpm - overallCpm),
      'AVG MVP': '—',
    });
  }

  const funnelTable: FlatTable = {
    kind: 'flat',
    columns: [
      'MONTH',
      'IMPRESSIONS',
      'ATC',
      'ATC RATE %',
      'AD ORDERS',
      'CART → ORDER %',
      'IMP → ORDER %',
      'CPM',
      'RPM (₹/1K IMP)',
      'NET SPREAD (RPM-CPM)',
      'AVG MVP',
    ],
    rows: funnelRows,
    ...(Object.keys(funnelTrends).length > 0 ? { roasTrends: funnelTrends } : {}),
  };

  // 5. Campaign Scale & Efficiency Quadrant Map
  const campCol = findColCI(adColumns, [
    'Campaign Name',
    'Campaign',
    'CampaignId',
    'Campaign ID',
    'campaign_name',
  ]);
  const campAggMap = new Map<
    string,
    { spends: number; sales: number; orders: number; imp: number; mvpSum: number; mvpCount: number }
  >();

  if (campCol) {
    for (const r of filteredAds) {
      const cName = r[campCol] != null ? String(r[campCol]).trim() : '';
      if (!cName) continue;
      const b = campAggMap.get(cName) ?? {
        spends: 0,
        sales: 0,
        orders: 0,
        imp: 0,
        mvpSum: 0,
        mvpCount: 0,
      };
      b.spends += r._budget_consumed;
      b.sales += r._sales;
      b.orders += r._orders;
      b.imp += r._impressions;
      if (r._most_viewed_position > 0) {
        b.mvpSum += r._most_viewed_position;
        b.mvpCount += 1;
      }
      campAggMap.set(cName, b);
    }
  }

  const activeCampRaw = Array.from(campAggMap.entries())
    .filter(([, b]) => b.spends > 0)
    .map(([campaign, b]) => {
      const spends = round2(b.spends);
      const adSales = round2(b.sales);
      const adRoas = spends > 0 ? round2(adSales / spends) : 0;
      const cpm = b.imp > 0 ? round2((spends / b.imp) * 1000) : 0;
      const avgMvp = b.mvpCount > 0 ? round1(b.mvpSum / b.mvpCount) : null;
      return {
        campaign,
        spends,
        adSales,
        adRoas,
        adOrders: Math.round(b.orders),
        cpm,
        avgMvp,
      };
    })
    .sort((a, b) => b.spends - a.spends);

  const medianCampSpend = round2(medianOf(activeCampRaw.map((c) => c.spends)));
  const medianCampRoas = round2(medianOf(activeCampRaw.map((c) => c.adRoas)));

  const campaignQuadrantPoints: CampaignQuadrantPoint[] = activeCampRaw.map((c) => {
    let quadrant: CampaignQuadrantPoint['quadrant'] = 'Long Tail';
    if (c.spends >= medianCampSpend && c.adRoas >= medianCampRoas) quadrant = 'Scale Star';
    else if (c.spends < medianCampSpend && c.adRoas >= medianCampRoas) quadrant = 'Hidden Gem';
    else if (c.spends >= medianCampSpend && c.adRoas < medianCampRoas) quadrant = 'Margin Drain';
    return { ...c, quadrant };
  });

  const campQuadMonthsCurr =
    selectedMonth === 'All Months'
      ? rawAdMonthsAsc[rawAdMonthsAsc.length - 1] ?? ''
      : selectedMonth;
  const campQuadPrevM = campQuadMonthsCurr ? getPriorRawMonth(rawAdMonthsAsc, campQuadMonthsCurr) : null;
  const campPairStats = new Map<
    string,
    { prev: { spends: number; sales: number }; curr: { spends: number; sales: number } }
  >();
  if (campQuadPrevM && campCol) {
    for (const r of adRows) {
      if (r.Month !== campQuadPrevM && r.Month !== campQuadMonthsCurr) continue;
      const cName = r[campCol] != null ? String(r[campCol]).trim() : '';
      if (!cName) continue;
      const entry = campPairStats.get(cName) ?? {
        prev: { spends: 0, sales: 0 },
        curr: { spends: 0, sales: 0 },
      };
      if (r.Month === campQuadPrevM) {
        entry.prev.spends += r._budget_consumed;
        entry.prev.sales += r._sales;
      } else {
        entry.curr.spends += r._budget_consumed;
        entry.curr.sales += r._sales;
      }
      campPairStats.set(cName, entry);
    }
  }

  const campQuadTrends: Record<string, Record<string, RoasTrendMeta>> = {};
  const campQuadRows: DataRow[] = campaignQuadrantPoints.slice(0, 60).map((c) => {
    if (campQuadPrevM) {
      const p = campPairStats.get(c.campaign);
      if (p) {
        const t = computeMoMRoasTrendForPair(p.prev, p.curr, campQuadPrevM, campQuadMonthsCurr);
        if (t) campQuadTrends[c.campaign] = { 'AD ROAS': t };
      }
    }
    return {
      'CAMPAIGN NAME': c.campaign,
      QUADRANT: c.quadrant,
      SPENDS: c.spends,
      'AD SALES': c.adSales,
      'AD ROAS': c.adRoas,
      'AD ORDERS': c.adOrders,
      CPM: c.cpm,
      'AVG MVP': c.avgMvp ?? '—',
    };
  });

  const campaignQuadrantTable: FlatTable = {
    kind: 'flat',
    columns: [
      'CAMPAIGN NAME',
      'QUADRANT',
      'SPENDS',
      'AD SALES',
      'AD ROAS',
      'AD ORDERS',
      'CPM',
      'AVG MVP',
    ],
    rows: campQuadRows,
    ...(Object.keys(campQuadTrends).length > 0 ? { roasTrends: campQuadTrends } : {}),
  };

  void countOrders;

  return {
    hasAdData,
    hasSalesData,
    hasInventoryData,
    overallSalesTotal,
    organicSalesTotal,
    organicSharePct,
    overallTacosPct,
    overallHaloMultiplier,
    overallBlendedRoas,
    overallSalesTrend,
    overallAtcRatePct,
    overallCartToOrderPct,
    overallRpm,
    overallCpm,
    hasAdRegionSignal,
    geoPoints: rawGeoPoints,
    geoTable,
    categoryPoints,
    categoryMatrixTable,
    funnelPoints,
    funnelTable,
    campaignQuadrantPoints,
    medianCampSpend,
    medianCampRoas,
    campaignQuadrantTable,
    haloMonthlyPoints,
    haloTable,
  };
}
