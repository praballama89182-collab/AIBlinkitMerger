import type {
  DataRow,
  FlatTable,
  InventoryRow,
  SalesRow,
} from '../types/analytics';
import { round2 } from './analytics';
import { normalizeIdString } from './parsers';

export type DrrBasis = 'sales' | 'inv30' | 'inv7';
export type RegionGroupingMode = 'state' | 'zone';
export type HierarchyViewMode = 'region_product' | 'product_region';

export interface InventoryRegionChartPoint {
  region: string;
  sellable: number;
  darkstore: number;
  warehouseAndTransit: number;
  incoming: number;
  unsellable: number;
  drr: number;
  doh: number | null;
}

export interface InventoryCoverSummary {
  totalSellable: number;
  totalDarkstore: number;
  totalWarehouseStock: number;
  totalInBetween: number;
  totalIncoming: number;
  totalUnsellable: number;
  totalNearExpiryAndDamaged: number;
  totalInv7dSold: number;
  totalInv15dSold: number;
  totalInv30dSold: number;
  totalSalesGross: number;
  totalSalesUnits: number;
  totalSalesOrders: number;
  overallReportSalesGross: number;
  overallReportSalesUnits: number;
  salesSpanDays: number;
  overallDrr: number;
  overallOrderRate: number;
  overallDoh: number | null;
  overallEstCoverDate: string;
  skuCount: number;
  warehouseCount: number;
  regionCount: number;
  criticalOrStockoutSkus: number;
  fastMovingSkus: number;
  slowMovingSkus: number;
  multiMrpOrNameSkus: number;
  activeDrrBasis: DrrBasis;
  filterRegions: string[];
  regionChart: InventoryRegionChartPoint[];
  regionSummaryTable: FlatTable;
  hierarchyTable: FlatTable;
  flatHierarchyExportTable: FlatTable;
  skuMappingTable: FlatTable;
  variantAuditTable: FlatTable;
}

const STATE_TO_ZONE: Record<string, string> = {
  HARYANA: 'North',
  DELHI: 'North',
  'UTTAR PRADESH': 'North',
  UP: 'North',
  PUNJAB: 'North',
  CHANDIGARH: 'North',
  RAJASTHAN: 'North',
  UTTARAKHAND: 'North',
  'HIMACHAL PRADESH': 'North',
  'JAMMU & KASHMIR': 'North',
  'JAMMU AND KASHMIR': 'North',
  TELANGANA: 'South',
  KARNATAKA: 'South',
  'TAMIL NADU': 'South',
  KERALA: 'South',
  'ANDHRA PRADESH': 'South',
  PUDUCHERRY: 'South',
  MAHARASHTRA: 'West',
  GUJARAT: 'West',
  GOA: 'West',
  'WEST BENGAL': 'East',
  BIHAR: 'East',
  ODISHA: 'East',
  ORISSA: 'East',
  JHARKHAND: 'East',
  ASSAM: 'East',
  'MADHYA PRADESH': 'Central',
  CHHATTISGARH: 'Central',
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

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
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
  return toTitleCase(clean);
}

function mapStateToZone(stateRaw: string): string {
  const key = String(stateRaw || '').trim().toUpperCase();
  if (!key) return 'Other';
  return STATE_TO_ZONE[key] || 'Other';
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

function normalizeNameKey(name: string): string {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function formatMrpNumber(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return 'N/A';
  if (Math.abs(val % 1) < 1e-6) {
    return `₹${Math.round(val).toLocaleString('en-US')}`;
  }
  return `₹${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatCoverDate(dohDays: number | null, sellable: number, drr: number): string {
  if (sellable <= 0 && drr > 0) return 'Out of Stock';
  if (sellable <= 0 && drr <= 0) return 'No Stock';
  if (drr <= 0 || dohDays === null) return 'No Sales DRR';
  if (dohDays > 365) return '365+ Days';
  const target = new Date();
  target.setHours(0, 0, 0, 0);
  target.setDate(target.getDate() + Math.max(0, Math.round(dohDays)));
  const day = String(target.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS[target.getMonth()];
  const yr = target.getFullYear();
  return `${day} ${mon} ${yr}`;
}

function classifyDepletionStatus(doh: number | null, sellable: number, drr: number): string {
  if (sellable <= 0 && drr > 0) return 'Stockout (0d)';
  if (sellable <= 0) return 'Zero Stock';
  if (drr <= 0 || doh === null) return 'No Recent Sales';
  if (doh < 7) return 'Critical (< 7d)';
  if (doh < 15) return 'Reorder Soon (7–15d)';
  if (doh <= 45) return 'Healthy (15–45d)';
  return 'Overstocked (> 45d)';
}

function classifyVelocityTrend(sold7d: number, sold30d: number): string {
  const d7 = sold7d / 7;
  const d30 = sold30d / 30;
  if (d7 === 0 && d30 === 0) return 'Flat / Zero';
  if (d30 === 0 && d7 > 0) return 'New Spike ↑';
  const ratio = d7 / d30;
  if (ratio >= 1.2) return 'Accelerating ↑';
  if (ratio <= 0.75) return 'Cooling ↓';
  return 'Steady →';
}

export function buildInventoryCoverAnalytics(params: {
  inventoryRows: InventoryRow[];
  salesRows: SalesRow[];
  salesColumns: string[];
  selectedMonth: string;
  drrBasis: DrrBasis;
  regionMode: RegionGroupingMode;
  hierarchyMode: HierarchyViewMode;
  regionFilter: string;
  searchQuery: string;
}): InventoryCoverSummary {
  const {
    inventoryRows,
    salesRows,
    salesColumns,
    selectedMonth,
    drrBasis,
    regionMode,
    hierarchyMode,
    regionFilter,
    searchQuery,
  } = params;

  const regionKeyFn = (r: { region: string; zone: string }) =>
    regionMode === 'zone' ? r.zone : r.region;

  // All regions available in inventory for dropdown
  const allInvRegions = Array.from(
    new Set(inventoryRows.map((r) => regionKeyFn(r)).filter(Boolean))
  ).sort();

  const invScoped =
    regionFilter === 'All Regions'
      ? inventoryRows
      : inventoryRows.filter((r) => regionKeyFn(r) === regionFilter);

  // Sales aggregation (filtered by month if selected)
  const hasSalesData = salesRows.length > 0;
  const filteredSales = hasSalesData
    ? selectedMonth === 'All Months'
      ? salesRows
      : salesRows.filter((r) => r.Month === selectedMonth)
    : [];

  // Determine exact calendar span (days) of filtered Sales dataset
  let salesSpanDays = 30;
  if (filteredSales.length > 0) {
    const validMs = filteredSales
      .filter((r) => r._sales_dt !== null)
      .map((r) => r._sales_dt!.getTime());
    if (validMs.length > 0) {
      const minMs = Math.min(...validMs);
      const maxMs = Math.max(...validMs);
      salesSpanDays = Math.max(1, Math.round((maxMs - minMs) / 86400000) + 1);
    }
  }

  const effectiveBasis: DrrBasis =
    drrBasis === 'sales' && (!hasSalesData || filteredSales.length === 0) ? 'inv30' : drrBasis;

  // Identify Sales columns (case-insensitive trimmed matching)
  const itemIdCol = findColCI(salesColumns, [
    'Item Id',
    'Item ID',
    'Item_Id',
    'item_id',
    'SKU ID',
    'SKU Id',
    'SKU',
    'Product ID',
    'Product Id',
  ]);
  const prodCol = findColCI(salesColumns, [
    'Product Name',
    'Item Name',
    'Product',
    'item_name',
    'Title',
  ]);
  const mrpCol = findColCI(salesColumns, [
    'MRP (Rs)',
    'MRP',
    'mrp',
    'Selling Price (Rs)',
    'Selling Price',
  ]);
  const orderCol = findColCI(salesColumns, [
    'Order Id',
    'Order ID',
    'OrderId',
    'order_id',
  ]);
  const stateCol = findColCI(salesColumns, [
    'Supply State',
    'Region',
    'State',
    'Customer State',
    'Delivery State',
    'Warehouse State',
  ]);

  interface SalesSkuAgg {
    units: number;
    grossSales: number;
    ordersSet: Set<string>;
    rowCount: number;
    mrpStats: Map<string, { mrpNum: number; units: number; sales: number; ordersSet: Set<string>; count: number }>;
    byRegion: Map<string, { units: number; grossSales: number; ordersSet: Set<string>; count: number }>;
  }

  const salesByItemId = new Map<string, SalesSkuAgg>();
  const salesByNormName = new Map<string, SalesSkuAgg>();

  const ensureAgg = (map: Map<string, SalesSkuAgg>, key: string): SalesSkuAgg => {
    if (!map.has(key)) {
      map.set(key, {
        units: 0,
        grossSales: 0,
        ordersSet: new Set(),
        rowCount: 0,
        mrpStats: new Map(),
        byRegion: new Map(),
      });
    }
    return map.get(key)!;
  };

  for (const r of filteredSales) {
    const sItemId = itemIdCol ? normalizeIdString(r[itemIdCol]) : '';
    const sProdName =
      prodCol && r[prodCol] != null ? String(r[prodCol]).trim() : '';
    const normName = normalizeNameKey(sProdName);

    const rawMrp = mrpCol ? Number(r[mrpCol]) : NaN;
    const mrpNum = Number.isFinite(rawMrp) && rawMrp > 0 ? rawMrp : 0;
    const mrpLbl = formatMrpNumber(mrpNum);

    const rawState =
      stateCol && r[stateCol] != null && String(r[stateCol]).trim() !== ''
        ? normalizeStateLabel(String(r[stateCol]))
        : 'Unspecified';
    const regKey = regionMode === 'zone' ? mapStateToZone(rawState) : rawState;

    const orderKey =
      orderCol && r[orderCol] != null && String(r[orderCol]).trim() !== ''
        ? String(r[orderCol]).trim()
        : null;

    const recordInto = (agg: SalesSkuAgg) => {
      agg.units += r._qty;
      agg.grossSales += r._gross_amt;
      agg.rowCount += 1;
      if (orderKey) agg.ordersSet.add(orderKey);

      if (mrpNum > 0) {
        if (!agg.mrpStats.has(mrpLbl)) {
          agg.mrpStats.set(mrpLbl, {
            mrpNum,
            units: 0,
            sales: 0,
            ordersSet: new Set(),
            count: 0,
          });
        }
        const ms = agg.mrpStats.get(mrpLbl)!;
        ms.units += r._qty;
        ms.sales += r._gross_amt;
        ms.count += 1;
        if (orderKey) ms.ordersSet.add(orderKey);
      }

      if (!agg.byRegion.has(regKey)) {
        agg.byRegion.set(regKey, { units: 0, grossSales: 0, ordersSet: new Set(), count: 0 });
      }
      const rg = agg.byRegion.get(regKey)!;
      rg.units += r._qty;
      rg.grossSales += r._gross_amt;
      rg.count += 1;
      if (orderKey) rg.ordersSet.add(orderKey);
    };

    if (sItemId) recordInto(ensureAgg(salesByItemId, sItemId));
    if (normName) recordInto(ensureAgg(salesByNormName, normName));
  }

  // Group inventory by normalized itemName to detect same product name with multiple SKU IDs
  const itemIdsByNormName = new Map<string, Set<string>>();
  for (const r of inventoryRows) {
    const nName = r.itemName.trim().toLowerCase();
    if (!itemIdsByNormName.has(nName)) itemIdsByNormName.set(nName, new Set());
    itemIdsByNormName.get(nName)!.add(r.itemId);
  }

  // Aggregate SKU-level metrics across invScoped
  interface SkuBucket {
    itemId: string;
    itemName: string;
    brandName: string;
    upc: string;
    uom: string;
    warehousesAll: Set<string>;
    warehousesStocked: Set<string>;
    regions: Set<string>;
    totalSellable: number;
    warehouseStock: number;
    inBetweenStock: number;
    darkstoreStock: number;
    incoming: number;
    totalUnsellable: number;
    damaged: number;
    lost: number;
    expired: number;
    nearExpiry: number;
    unitsSold7d: number;
    unitsSold15d: number;
    unitsSold30d: number;
  }

  const skuMap = new Map<string, SkuBucket>();
  for (const r of invScoped) {
    if (!skuMap.has(r.itemId)) {
      skuMap.set(r.itemId, {
        itemId: r.itemId,
        itemName: r.itemName,
        brandName: r.brandName,
        upc: r.upc,
        uom: r.uom,
        warehousesAll: new Set(),
        warehousesStocked: new Set(),
        regions: new Set(),
        totalSellable: 0,
        warehouseStock: 0,
        inBetweenStock: 0,
        darkstoreStock: 0,
        incoming: 0,
        totalUnsellable: 0,
        damaged: 0,
        lost: 0,
        expired: 0,
        nearExpiry: 0,
        unitsSold7d: 0,
        unitsSold15d: 0,
        unitsSold30d: 0,
      });
    }
    const b = skuMap.get(r.itemId)!;
    b.warehousesAll.add(r.warehouseName);
    if (r.totalSellable > 0) b.warehousesStocked.add(r.warehouseName);
    b.regions.add(regionKeyFn(r));
    b.totalSellable += r.totalSellable;
    b.warehouseStock += r.warehouseStock;
    b.inBetweenStock += r.inBetweenStock;
    b.darkstoreStock += r.darkstoreStock;
    b.incoming += r.netScheduled > 0 ? r.netScheduled : r.incomingScheduled;
    b.totalUnsellable += r.totalUnsellable;
    b.damaged += r.damaged;
    b.lost += r.lost;
    b.expired += r.expired;
    b.nearExpiry += r.nearExpiry;
    b.unitsSold7d += r.unitsSold7d;
    b.unitsSold15d += r.unitsSold15d;
    b.unitsSold30d += r.unitsSold30d;
  }

  const getSalesMatch = (itemId: string, itemName: string): { agg: SalesSkuAgg | null; matchedBy: string } => {
    const byId = salesByItemId.get(itemId);
    if (byId) return { agg: byId, matchedBy: 'Item ID' };
    const byName = salesByNormName.get(normalizeNameKey(itemName));
    if (byName) return { agg: byName, matchedBy: 'Item Name' };
    return { agg: null, matchedBy: 'Unmapped' };
  };

  const getRegionSalesStats = (agg: SalesSkuAgg | null, regKey: string) => {
    if (!agg) return { units: 0, orders: 0, sales: 0 };
    if (regKey === 'All Regions') {
      const orders = orderCol ? agg.ordersSet.size : agg.rowCount;
      return { units: agg.units, orders, sales: agg.grossSales };
    }
    const rg = agg.byRegion.get(regKey);
    if (!rg) return { units: 0, orders: 0, sales: 0 };
    const orders = orderCol ? rg.ordersSet.size : rg.count;
    return { units: rg.units, orders, sales: rg.grossSales };
  };

  interface ComputedSkuInfo {
    bucket: SkuBucket;
    mrpDisplay: string;
    variantNote: string;
    isMultiVariant: boolean;
    salesUnits: number;
    salesOrders: number;
    salesGross: number;
    salesDrr: number;
    orderRate: number;
    inv30Drr: number;
    inv7Drr: number;
    activeDrr: number;
    doh: number | null;
    totalDohWithIncoming: number | null;
    estCoverDate: string;
    depletionStatus: string;
    velocityClass: string;
    trend7vs30: string;
    salesAgg: SalesSkuAgg | null;
  }

  const rawComputedSkus: Omit<ComputedSkuInfo, 'velocityClass'>[] = [];

  for (const b of skuMap.values()) {
    const { agg: salesAgg } = getSalesMatch(b.itemId, b.itemName);
    const sameNameSkuCount = itemIdsByNormName.get(b.itemName.trim().toLowerCase())?.size ?? 1;

    // MRP labels sorted by highest sales
    const mrpEntries = salesAgg
      ? Array.from(salesAgg.mrpStats.entries()).sort((a, c) => c[1].sales - a[1].sales)
      : [];
    const mrpDisplay =
      mrpEntries.length === 0
        ? '—'
        : mrpEntries.length === 1
          ? mrpEntries[0][0]
          : mrpEntries.map(([lbl]) => lbl).join(' / ');

    const isMultiVariant = sameNameSkuCount > 1 || mrpEntries.length > 1;
    let variantNote = 'Single SKU';
    if (sameNameSkuCount > 1 && mrpEntries.length > 1) {
      variantNote = `${sameNameSkuCount} SKUs same name · ${mrpEntries.length} MRPs`;
    } else if (sameNameSkuCount > 1) {
      variantNote = `${sameNameSkuCount} SKUs share Item Name`;
    } else if (mrpEntries.length > 1) {
      variantNote = `${mrpEntries.length} MRPs in Sales`;
    }

    const rStats = getRegionSalesStats(salesAgg, regionFilter);
    const salesUnits = Math.round(rStats.units);
    const salesOrders = rStats.orders;
    const salesGross = round2(rStats.sales);
    const salesDrr = round2(rStats.units / salesSpanDays);
    const orderRate = round2(rStats.orders / salesSpanDays);
    const inv30Drr = round2(b.unitsSold30d / 30);
    const inv7Drr = round2(b.unitsSold7d / 7);

    let activeDrr = inv30Drr;
    if (effectiveBasis === 'sales') {
      activeDrr = salesDrr;
    } else if (effectiveBasis === 'inv7') {
      activeDrr = inv7Drr;
    }

    const doh = activeDrr > 0 ? round2(b.totalSellable / activeDrr) : null;
    const effectiveStock = b.totalSellable + b.incoming;
    const totalDohWithIncoming = activeDrr > 0 ? round2(effectiveStock / activeDrr) : null;
    const estCoverDate = formatCoverDate(doh, b.totalSellable, activeDrr);
    const depletionStatus = classifyDepletionStatus(doh, b.totalSellable, activeDrr);
    const trend7vs30 = classifyVelocityTrend(b.unitsSold7d, b.unitsSold30d);

    rawComputedSkus.push({
      bucket: b,
      mrpDisplay,
      variantNote,
      isMultiVariant,
      salesUnits,
      salesOrders,
      salesGross,
      salesDrr,
      orderRate,
      inv30Drr,
      inv7Drr,
      activeDrr,
      doh,
      totalDohWithIncoming,
      estCoverDate,
      depletionStatus,
      trend7vs30,
      salesAgg,
    });
  }

  // Compute dynamic thresholds for Fast / Medium / Slow Moving across active SKUs
  const nonZeroDrrs = rawComputedSkus
    .map((x) => x.activeDrr)
    .filter((d) => d > 0)
    .sort((a, b) => a - b);

  const p30Threshold =
    nonZeroDrrs.length > 0 ? nonZeroDrrs[Math.floor(nonZeroDrrs.length * 0.3)] : 0.25;
  const p65Threshold =
    nonZeroDrrs.length > 0 ? nonZeroDrrs[Math.floor(nonZeroDrrs.length * 0.65)] : 1.0;

  const computedSkus: ComputedSkuInfo[] = rawComputedSkus.map((item) => {
    let velocityClass = 'Non-Moving';
    if (item.activeDrr > 0) {
      if (item.activeDrr >= Math.max(p65Threshold, 0.75)) {
        velocityClass = 'Fast Moving';
      } else if (item.activeDrr >= Math.max(p30Threshold, 0.2)) {
        velocityClass = 'Medium Moving';
      } else {
        velocityClass = 'Slow Moving';
      }
    }
    return { ...item, velocityClass };
  });

  // Apply search query to SKU mapping list & audit
  const q = searchQuery.trim().toLowerCase();
  const filteredSkus = q
    ? computedSkus.filter(
        (s) =>
          s.bucket.itemName.toLowerCase().includes(q) ||
          s.bucket.itemId.toLowerCase().includes(q) ||
          s.bucket.upc.toLowerCase().includes(q) ||
          s.mrpDisplay.toLowerCase().includes(q)
      )
    : computedSkus;

  filteredSkus.sort((a, b) => {
    if (b.activeDrr !== a.activeDrr) return b.activeDrr - a.activeDrr;
    return b.bucket.totalSellable - a.bucket.totalSellable;
  });

  // Top-level KPIs across scoped inventory
  const totalSellable = Math.round(invScoped.reduce((s, r) => s + r.totalSellable, 0));
  const totalDarkstore = Math.round(invScoped.reduce((s, r) => s + r.darkstoreStock, 0));
  const totalWarehouseStock = Math.round(invScoped.reduce((s, r) => s + r.warehouseStock, 0));
  const totalInBetween = Math.round(invScoped.reduce((s, r) => s + r.inBetweenStock, 0));
  const totalIncoming = Math.round(
    invScoped.reduce((s, r) => s + (r.netScheduled > 0 ? r.netScheduled : r.incomingScheduled), 0)
  );
  const totalUnsellable = Math.round(invScoped.reduce((s, r) => s + r.totalUnsellable, 0));
  const totalNearExpiryAndDamaged = Math.round(
    invScoped.reduce((s, r) => s + r.damaged + r.expired + r.nearExpiry, 0)
  );
  const totalInv7dSold = Math.round(invScoped.reduce((s, r) => s + r.unitsSold7d, 0));
  const totalInv15dSold = Math.round(invScoped.reduce((s, r) => s + r.unitsSold15d, 0));
  const totalInv30dSold = Math.round(invScoped.reduce((s, r) => s + r.unitsSold30d, 0));
  const totalSalesGross = round2(computedSkus.reduce((s, x) => s + x.salesGross, 0));
  const totalSalesUnits = computedSkus.reduce((s, x) => s + x.salesUnits, 0);
  const totalSalesOrders = computedSkus.reduce((s, x) => s + x.salesOrders, 0);
  const overallReportSalesGross = round2(filteredSales.reduce((s, r) => s + (r._gross_amt || 0), 0));
  const overallReportSalesUnits = Math.round(filteredSales.reduce((s, r) => s + (r._qty || 0), 0));
  const overallDrr = round2(computedSkus.reduce((s, x) => s + x.activeDrr, 0));
  const overallOrderRate = round2(totalSalesOrders / salesSpanDays);
  const overallDoh = overallDrr > 0 ? round2(totalSellable / overallDrr) : null;
  const overallEstCoverDate = formatCoverDate(overallDoh, totalSellable, overallDrr);

  const criticalOrStockoutSkus = computedSkus.filter(
    (x) => x.depletionStatus.startsWith('Critical') || x.depletionStatus.startsWith('Stockout')
  ).length;
  const fastMovingSkus = computedSkus.filter((x) => x.velocityClass === 'Fast Moving').length;
  const slowMovingSkus = computedSkus.filter(
    (x) => x.velocityClass === 'Slow Moving' || x.velocityClass === 'Non-Moving'
  ).length;
  const multiMrpOrNameSkus = computedSkus.filter((x) => x.isMultiVariant).length;

  const warehouseSet = new Set(invScoped.map((r) => r.warehouseName));
  const regionSet = new Set(invScoped.map((r) => regionKeyFn(r)));

  // Lookup map by itemId for hierarchy use
  const skuInfoById = new Map<string, ComputedSkuInfo>();
  for (const s of computedSkus) {
    skuInfoById.set(s.bucket.itemId, s);
  }

  // 1. Region Summary Table & Chart
  const regGroups = new Map<string, InventoryRow[]>();
  for (const r of invScoped) {
    const rk = regionKeyFn(r);
    if (!regGroups.has(rk)) regGroups.set(rk, []);
    regGroups.get(rk)!.push(r);
  }

  const regionChart: InventoryRegionChartPoint[] = [];
  const regSummaryRows: DataRow[] = [];

  for (const [regName, rows] of regGroups.entries()) {
    const whs = new Set(rows.map((r) => r.warehouseName));
    const skus = new Set(rows.map((r) => r.itemId));
    const sell = Math.round(rows.reduce((s, r) => s + r.totalSellable, 0));
    const ds = Math.round(rows.reduce((s, r) => s + r.darkstoreStock, 0));
    const wh = Math.round(rows.reduce((s, r) => s + r.warehouseStock, 0));
    const ib = Math.round(rows.reduce((s, r) => s + r.inBetweenStock, 0));
    const inc = Math.round(
      rows.reduce((s, r) => s + (r.netScheduled > 0 ? r.netScheduled : r.incomingScheduled), 0)
    );
    const unsell = Math.round(rows.reduce((s, r) => s + r.totalUnsellable, 0));
    const inv30 = Math.round(rows.reduce((s, r) => s + r.unitsSold30d, 0));
    const inv7 = Math.round(rows.reduce((s, r) => s + r.unitsSold7d, 0));

    let regSalesUnits = 0;
    let regOrders = 0;
    for (const skuId of skus) {
      const sInfo = skuInfoById.get(skuId);
      const rs = getRegionSalesStats(sInfo?.salesAgg ?? null, regName);
      regSalesUnits += rs.units;
      regOrders += rs.orders;
    }

    const regSalesDrr = round2(regSalesUnits / salesSpanDays);
    const regInv30Drr = round2(inv30 / 30);
    const regInv7Drr = round2(inv7 / 7);
    const regActiveDrr =
      effectiveBasis === 'sales'
        ? regSalesDrr
        : effectiveBasis === 'inv7'
          ? regInv7Drr
          : regInv30Drr;
    const regDoh = regActiveDrr > 0 ? round2(sell / regActiveDrr) : null;

    regionChart.push({
      region: regName,
      sellable: sell,
      darkstore: ds,
      warehouseAndTransit: wh + ib,
      incoming: inc,
      unsellable: unsell,
      drr: regActiveDrr,
      doh: regDoh,
    });

    regSummaryRows.push({
      REGION: regName,
      WAREHOUSES: whs.size,
      'ACTIVE SKUs': skus.size,
      'SELLABLE STOCK': sell,
      DARKSTORE: ds,
      WAREHOUSE: wh,
      'IN-BETWEEN': ib,
      INCOMING: inc,
      UNSELLABLE: unsell,
      '30D SOLD (INV)': inv30,
      'SALES UNITS': Math.round(regSalesUnits),
      'ORDER RATE/DAY': round2(regOrders / salesSpanDays),
      'DRR (UNITS/DAY)': regActiveDrr,
      'DOH (DAYS)': regDoh ?? '—',
      'EST. STOCKOUT DATE': formatCoverDate(regDoh, sell, regActiveDrr),
      STATUS: classifyDepletionStatus(regDoh, sell, regActiveDrr),
    });
  }

  regSummaryRows.sort((a, b) => Number(b['SELLABLE STOCK']) - Number(a['SELLABLE STOCK']));
  regionChart.sort((a, b) => b.sellable - a.sellable);

  if (regSummaryRows.length > 0) {
    regSummaryRows.push({
      REGION: 'Grand Total',
      WAREHOUSES: warehouseSet.size,
      'ACTIVE SKUs': skuMap.size,
      'SELLABLE STOCK': totalSellable,
      DARKSTORE: totalDarkstore,
      WAREHOUSE: totalWarehouseStock,
      'IN-BETWEEN': totalInBetween,
      INCOMING: totalIncoming,
      UNSELLABLE: totalUnsellable,
      '30D SOLD (INV)': totalInv30dSold,
      'SALES UNITS': totalSalesUnits,
      'ORDER RATE/DAY': overallOrderRate,
      'DRR (UNITS/DAY)': overallDrr,
      'DOH (DAYS)': overallDoh ?? '—',
      'EST. STOCKOUT DATE': overallEstCoverDate,
      STATUS: classifyDepletionStatus(overallDoh, totalSellable, overallDrr),
    });
  }

  const regionSummaryTable: FlatTable = {
    kind: 'flat',
    columns: [
      'REGION',
      'WAREHOUSES',
      'ACTIVE SKUs',
      'SELLABLE STOCK',
      'DARKSTORE',
      'WAREHOUSE',
      'IN-BETWEEN',
      'INCOMING',
      'UNSELLABLE',
      '30D SOLD (INV)',
      'SALES UNITS',
      'ORDER RATE/DAY',
      'DRR (UNITS/DAY)',
      'DOH (DAYS)',
      'EST. STOCKOUT DATE',
      'STATUS',
    ],
    rows: regSummaryRows,
  };

  // 2. Hierarchical Region <-> Product Breakdown
  const invFilteredForHierarchy = q
    ? invScoped.filter(
        (r) =>
          r.itemName.toLowerCase().includes(q) ||
          r.itemId.toLowerCase().includes(q) ||
          r.warehouseName.toLowerCase().includes(q) ||
          (skuInfoById.get(r.itemId)?.mrpDisplay.toLowerCase().includes(q) ?? false)
      )
    : invScoped;

  const hierarchyRows: DataRow[] = [];
  const flatHierarchyRows: DataRow[] = [];

  if (hierarchyMode === 'region_product') {
    const regNamesSorted = Array.from(
      new Set(invFilteredForHierarchy.map((r) => regionKeyFn(r)))
    ).sort((a, b) => {
      const aSum = invFilteredForHierarchy
        .filter((r) => regionKeyFn(r) === a)
        .reduce((s, r) => s + r.totalSellable, 0);
      const bSum = invFilteredForHierarchy
        .filter((r) => regionKeyFn(r) === b)
        .reduce((s, r) => s + r.totalSellable, 0);
      return bSum - aSum;
    });

    for (const regName of regNamesSorted) {
      const rRows = invFilteredForHierarchy.filter((r) => regionKeyFn(r) === regName);
      const rSell = Math.round(rRows.reduce((s, r) => s + r.totalSellable, 0));
      const rDs = Math.round(rRows.reduce((s, r) => s + r.darkstoreStock, 0));
      const rWh = Math.round(rRows.reduce((s, r) => s + r.warehouseStock, 0));
      const rInc = Math.round(
        rRows.reduce((s, r) => s + (r.netScheduled > 0 ? r.netScheduled : r.incomingScheduled), 0)
      );
      const rUnsell = Math.round(rRows.reduce((s, r) => s + r.totalUnsellable, 0));
      const rInv30 = Math.round(rRows.reduce((s, r) => s + r.unitsSold30d, 0));
      const rInv7 = Math.round(rRows.reduce((s, r) => s + r.unitsSold7d, 0));

      const rSkuIds = new Set(rRows.map((r) => r.itemId));
      let rSalesUnits = 0;
      for (const sid of rSkuIds) {
        rSalesUnits += getRegionSalesStats(skuInfoById.get(sid)?.salesAgg ?? null, regName).units;
      }
      const rDrr =
        effectiveBasis === 'sales'
          ? round2(rSalesUnits / salesSpanDays)
          : effectiveBasis === 'inv7'
            ? round2(rInv7 / 7)
            : round2(rInv30 / 30);
      const rDoh = rDrr > 0 ? round2(rSell / rDrr) : null;

      hierarchyRows.push({
        'REGION / WAREHOUSE / PRODUCT': `📍 ${regName}`,
        'ITEM ID / CODE': `${rSkuIds.size} SKUs`,
        MRP: '—',
        'SELLABLE STOCK': rSell,
        DARKSTORE: rDs,
        WAREHOUSE: rWh,
        INCOMING: rInc,
        UNSELLABLE: rUnsell,
        '30D SOLD (INV)': rInv30,
        'DRR (UNITS/DAY)': rDrr,
        'DOH (DAYS)': rDoh ?? '—',
        'EST. STOCKOUT DATE': formatCoverDate(rDoh, rSell, rDrr),
        STATUS: classifyDepletionStatus(rDoh, rSell, rDrr),
      });

      const whNamesSorted = Array.from(new Set(rRows.map((r) => r.warehouseName))).sort((a, b) => {
        const aSum = rRows.filter((x) => x.warehouseName === a).reduce((s, x) => s + x.totalSellable, 0);
        const bSum = rRows.filter((x) => x.warehouseName === b).reduce((s, x) => s + x.totalSellable, 0);
        return bSum - aSum;
      });

      for (const whName of whNamesSorted) {
        const wRows = rRows.filter((r) => r.warehouseName === whName);
        const wSell = Math.round(wRows.reduce((s, r) => s + r.totalSellable, 0));
        const wDs = Math.round(wRows.reduce((s, r) => s + r.darkstoreStock, 0));
        const wWh = Math.round(wRows.reduce((s, r) => s + r.warehouseStock, 0));
        const wInc = Math.round(
          wRows.reduce((s, r) => s + (r.netScheduled > 0 ? r.netScheduled : r.incomingScheduled), 0)
        );
        const wUnsell = Math.round(wRows.reduce((s, r) => s + r.totalUnsellable, 0));
        const wInv30 = Math.round(wRows.reduce((s, r) => s + r.unitsSold30d, 0));
        const wInv7 = Math.round(wRows.reduce((s, r) => s + r.unitsSold7d, 0));
        const wDrr = effectiveBasis === 'inv7' ? round2(wInv7 / 7) : round2(wInv30 / 30);
        const wDoh = wDrr > 0 ? round2(wSell / wDrr) : null;
        const wId = wRows[0]?.warehouseId || '';

        hierarchyRows.push({
          'REGION / WAREHOUSE / PRODUCT': `  🏙️ ${whName}`,
          'ITEM ID / CODE': wId ? `WH #${wId}` : '—',
          MRP: '—',
          'SELLABLE STOCK': wSell,
          DARKSTORE: wDs,
          WAREHOUSE: wWh,
          INCOMING: wInc,
          UNSELLABLE: wUnsell,
          '30D SOLD (INV)': wInv30,
          'DRR (UNITS/DAY)': wDrr,
          'DOH (DAYS)': wDoh ?? '—',
          'EST. STOCKOUT DATE': formatCoverDate(wDoh, wSell, wDrr),
          STATUS: classifyDepletionStatus(wDoh, wSell, wDrr),
        });

        const sortedItems = [...wRows].sort(
          (a, b) => b.totalSellable - a.totalSellable || b.unitsSold30d - a.unitsSold30d
        );
        for (const item of sortedItems) {
          const sInfo = skuInfoById.get(item.itemId);
          const itemInc = item.netScheduled > 0 ? item.netScheduled : item.incomingScheduled;
          const itemDrr =
            effectiveBasis === 'inv7'
              ? round2(item.unitsSold7d / 7)
              : round2(item.unitsSold30d / 30);
          const itemDoh = itemDrr > 0 ? round2(item.totalSellable / itemDrr) : null;
          const status = classifyDepletionStatus(itemDoh, item.totalSellable, itemDrr);
          const coverDate = formatCoverDate(itemDoh, item.totalSellable, itemDrr);

          hierarchyRows.push({
            'REGION / WAREHOUSE / PRODUCT': `     ▸ ${item.itemName}`,
            'ITEM ID / CODE': item.itemId,
            MRP: sInfo?.mrpDisplay || '—',
            'SELLABLE STOCK': Math.round(item.totalSellable),
            DARKSTORE: Math.round(item.darkstoreStock),
            WAREHOUSE: Math.round(item.warehouseStock),
            INCOMING: Math.round(itemInc),
            UNSELLABLE: Math.round(item.totalUnsellable),
            '30D SOLD (INV)': Math.round(item.unitsSold30d),
            'DRR (UNITS/DAY)': itemDrr,
            'DOH (DAYS)': itemDoh ?? '—',
            'EST. STOCKOUT DATE': coverDate,
            STATUS: status,
          });

          flatHierarchyRows.push({
            REGION: regName,
            WAREHOUSE: whName,
            'WAREHOUSE ID': item.warehouseId,
            'ITEM ID': item.itemId,
            'ITEM NAME': item.itemName,
            MRP: sInfo?.mrpDisplay || '—',
            'SELLABLE STOCK': Math.round(item.totalSellable),
            DARKSTORE: Math.round(item.darkstoreStock),
            WAREHOUSE_STOCK: Math.round(item.warehouseStock),
            INCOMING: Math.round(itemInc),
            UNSELLABLE: Math.round(item.totalUnsellable),
            '30D SOLD (INV)': Math.round(item.unitsSold30d),
            'DRR (UNITS/DAY)': itemDrr,
            'DOH (DAYS)': itemDoh ?? '—',
            'EST. STOCKOUT DATE': coverDate,
            STATUS: status,
          });
        }
      }
    }
  } else {
    // Product -> Region/Warehouse View
    for (const sInfo of filteredSkus) {
      const pRows = invFilteredForHierarchy.filter((r) => r.itemId === sInfo.bucket.itemId);
      if (pRows.length === 0) continue;

      hierarchyRows.push({
        'REGION / WAREHOUSE / PRODUCT': `📍 ${sInfo.bucket.itemName}`,
        'ITEM ID / CODE': sInfo.bucket.itemId,
        MRP: sInfo.mrpDisplay,
        'SELLABLE STOCK': Math.round(sInfo.bucket.totalSellable),
        DARKSTORE: Math.round(sInfo.bucket.darkstoreStock),
        WAREHOUSE: Math.round(sInfo.bucket.warehouseStock),
        INCOMING: Math.round(sInfo.bucket.incoming),
        UNSELLABLE: Math.round(sInfo.bucket.totalUnsellable),
        '30D SOLD (INV)': Math.round(sInfo.bucket.unitsSold30d),
        'DRR (UNITS/DAY)': sInfo.activeDrr,
        'DOH (DAYS)': sInfo.doh ?? '—',
        'EST. STOCKOUT DATE': sInfo.estCoverDate,
        STATUS: sInfo.depletionStatus,
      });

      const byReg = new Map<string, InventoryRow[]>();
      for (const r of pRows) {
        const rk = regionKeyFn(r);
        if (!byReg.has(rk)) byReg.set(rk, []);
        byReg.get(rk)!.push(r);
      }

      for (const [regName, rRows] of byReg.entries()) {
        const rSell = Math.round(rRows.reduce((s, r) => s + r.totalSellable, 0));
        const rDs = Math.round(rRows.reduce((s, r) => s + r.darkstoreStock, 0));
        const rWh = Math.round(rRows.reduce((s, r) => s + r.warehouseStock, 0));
        const rInc = Math.round(
          rRows.reduce((s, r) => s + (r.netScheduled > 0 ? r.netScheduled : r.incomingScheduled), 0)
        );
        const rUnsell = Math.round(rRows.reduce((s, r) => s + r.totalUnsellable, 0));
        const rInv30 = Math.round(rRows.reduce((s, r) => s + r.unitsSold30d, 0));
        const rInv7 = Math.round(rRows.reduce((s, r) => s + r.unitsSold7d, 0));
        const rSalesStats = getRegionSalesStats(sInfo.salesAgg, regName);
        const rDrr =
          effectiveBasis === 'sales'
            ? round2(rSalesStats.units / salesSpanDays)
            : effectiveBasis === 'inv7'
              ? round2(rInv7 / 7)
              : round2(rInv30 / 30);
        const rDoh = rDrr > 0 ? round2(rSell / rDrr) : null;

        hierarchyRows.push({
          'REGION / WAREHOUSE / PRODUCT': `  🏙️ ${regName} (${rRows.map((x) => x.warehouseCity).filter((v, i, a) => a.indexOf(v) === i).join(', ')})`,
          'ITEM ID / CODE': `${rRows.length} wh`,
          MRP: sInfo.mrpDisplay,
          'SELLABLE STOCK': rSell,
          DARKSTORE: rDs,
          WAREHOUSE: rWh,
          INCOMING: rInc,
          UNSELLABLE: rUnsell,
          '30D SOLD (INV)': rInv30,
          'DRR (UNITS/DAY)': rDrr,
          'DOH (DAYS)': rDoh ?? '—',
          'EST. STOCKOUT DATE': formatCoverDate(rDoh, rSell, rDrr),
          STATUS: classifyDepletionStatus(rDoh, rSell, rDrr),
        });

        for (const item of rRows) {
          const itemInc = item.netScheduled > 0 ? item.netScheduled : item.incomingScheduled;
          const itemDrr =
            effectiveBasis === 'inv7'
              ? round2(item.unitsSold7d / 7)
              : round2(item.unitsSold30d / 30);
          const itemDoh = itemDrr > 0 ? round2(item.totalSellable / itemDrr) : null;
          const status = classifyDepletionStatus(itemDoh, item.totalSellable, itemDrr);
          const coverDate = formatCoverDate(itemDoh, item.totalSellable, itemDrr);

          hierarchyRows.push({
            'REGION / WAREHOUSE / PRODUCT': `     ▸ ${item.warehouseName}`,
            'ITEM ID / CODE': item.warehouseId ? `WH #${item.warehouseId}` : '—',
            MRP: sInfo.mrpDisplay,
            'SELLABLE STOCK': Math.round(item.totalSellable),
            DARKSTORE: Math.round(item.darkstoreStock),
            WAREHOUSE: Math.round(item.warehouseStock),
            INCOMING: Math.round(itemInc),
            UNSELLABLE: Math.round(item.totalUnsellable),
            '30D SOLD (INV)': Math.round(item.unitsSold30d),
            'DRR (UNITS/DAY)': itemDrr,
            'DOH (DAYS)': itemDoh ?? '—',
            'EST. STOCKOUT DATE': coverDate,
            STATUS: status,
          });

          flatHierarchyRows.push({
            'ITEM ID': sInfo.bucket.itemId,
            'ITEM NAME': sInfo.bucket.itemName,
            MRP: sInfo.mrpDisplay,
            REGION: regName,
            WAREHOUSE: item.warehouseName,
            'SELLABLE STOCK': Math.round(item.totalSellable),
            DARKSTORE: Math.round(item.darkstoreStock),
            WAREHOUSE_STOCK: Math.round(item.warehouseStock),
            INCOMING: Math.round(itemInc),
            UNSELLABLE: Math.round(item.totalUnsellable),
            '30D SOLD (INV)': Math.round(item.unitsSold30d),
            'DRR (UNITS/DAY)': itemDrr,
            'DOH (DAYS)': itemDoh ?? '—',
            'EST. STOCKOUT DATE': coverDate,
            STATUS: status,
          });
        }
      }
    }
  }

  const hierarchyCols = [
    'REGION / WAREHOUSE / PRODUCT',
    'ITEM ID / CODE',
    'MRP',
    'SELLABLE STOCK',
    'DARKSTORE',
    'WAREHOUSE',
    'INCOMING',
    'UNSELLABLE',
    '30D SOLD (INV)',
    'DRR (UNITS/DAY)',
    'DOH (DAYS)',
    'EST. STOCKOUT DATE',
    'STATUS',
  ];

  const hierarchyTable: FlatTable = {
    kind: 'flat',
    columns: hierarchyCols,
    rows: hierarchyRows,
  };

  const flatHierarchyExportTable: FlatTable = {
    kind: 'flat',
    columns: flatHierarchyRows.length > 0 ? Object.keys(flatHierarchyRows[0]) : [],
    rows: flatHierarchyRows,
  };

  // 3. Detailed SKU-Wise Inventory & Sales DRR Mapping Table
  const skuMappingRows: DataRow[] = filteredSkus.map((s) => {
    const b = s.bucket;
    return {
      'ITEM ID': b.itemId,
      'ITEM NAME': b.itemName,
      MRP: s.mrpDisplay,
      'VARIANT CHECK': s.variantNote,
      UPC: b.upc || '—',
      'STOCKED WHs': `${b.warehousesStocked.size}/${b.warehousesAll.size}`,
      'CURRENT STOCK': Math.round(b.totalSellable),
      DARKSTORE: Math.round(b.darkstoreStock),
      WAREHOUSE: Math.round(b.warehouseStock),
      'IN-BETWEEN': Math.round(b.inBetweenStock),
      INCOMING: Math.round(b.incoming),
      'EFFECTIVE STOCK': Math.round(b.totalSellable + b.incoming),
      UNSELLABLE: Math.round(b.totalUnsellable),
      'EXPIRY / DMG RISK': Math.round(b.damaged + b.expired + b.nearExpiry),
      'INV 7D SOLD': Math.round(b.unitsSold7d),
      'INV 30D SOLD': Math.round(b.unitsSold30d),
      'SALES UNITS': s.salesUnits,
      'SALES DRR': s.salesDrr,
      'INV 30D DRR': s.inv30Drr,
      'ORDER RATE/DAY': s.orderRate,
      'ACTIVE DRR': s.activeDrr,
      'DOH (DAYS)': s.doh ?? '—',
      'TOTAL DOH (+INC)': s.totalDohWithIncoming ?? '—',
      'EST. STOCKOUT DATE': s.estCoverDate,
      'DEPLETION STATUS': s.depletionStatus,
      'VELOCITY CLASS': s.velocityClass,
      '7D vs 30D TREND': s.trend7vs30,
    };
  });

  if (skuMappingRows.length > 0) {
    const sumNum = (col: string) =>
      skuMappingRows.reduce((acc, row) => acc + (Number(row[col]) || 0), 0);
    const fSell = sumNum('CURRENT STOCK');
    const fInc = sumNum('INCOMING');
    const fActiveDrr = round2(sumNum('ACTIVE DRR'));
    const fDoh = fActiveDrr > 0 ? round2(fSell / fActiveDrr) : null;
    const fTotDoh = fActiveDrr > 0 ? round2((fSell + fInc) / fActiveDrr) : null;

    skuMappingRows.push({
      'ITEM ID': `Grand Total (${skuMappingRows.length} SKUs)`,
      'ITEM NAME': 'All Filtered Products',
      MRP: '—',
      'VARIANT CHECK': `${filteredSkus.filter((x) => x.isMultiVariant).length} variants`,
      UPC: '—',
      'STOCKED WHs': `${warehouseSet.size} WHs`,
      'CURRENT STOCK': fSell,
      DARKSTORE: sumNum('DARKSTORE'),
      WAREHOUSE: sumNum('WAREHOUSE'),
      'IN-BETWEEN': sumNum('IN-BETWEEN'),
      INCOMING: fInc,
      'EFFECTIVE STOCK': sumNum('EFFECTIVE STOCK'),
      UNSELLABLE: sumNum('UNSELLABLE'),
      'EXPIRY / DMG RISK': sumNum('EXPIRY / DMG RISK'),
      'INV 7D SOLD': sumNum('INV 7D SOLD'),
      'INV 30D SOLD': sumNum('INV 30D SOLD'),
      'SALES UNITS': sumNum('SALES UNITS'),
      'SALES DRR': round2(sumNum('SALES DRR')),
      'INV 30D DRR': round2(sumNum('INV 30D DRR')),
      'ORDER RATE/DAY': round2(sumNum('ORDER RATE/DAY')),
      'ACTIVE DRR': fActiveDrr,
      'DOH (DAYS)': fDoh ?? '—',
      'TOTAL DOH (+INC)': fTotDoh ?? '—',
      'EST. STOCKOUT DATE': formatCoverDate(fDoh, fSell, fActiveDrr),
      'DEPLETION STATUS': classifyDepletionStatus(fDoh, fSell, fActiveDrr),
      'VELOCITY CLASS': '—',
      '7D vs 30D TREND': '—',
    });
  }

  const skuMappingTable: FlatTable = {
    kind: 'flat',
    columns: [
      'ITEM ID',
      'ITEM NAME',
      'MRP',
      'VARIANT CHECK',
      'UPC',
      'STOCKED WHs',
      'CURRENT STOCK',
      'DARKSTORE',
      'WAREHOUSE',
      'IN-BETWEEN',
      'INCOMING',
      'EFFECTIVE STOCK',
      'UNSELLABLE',
      'EXPIRY / DMG RISK',
      'INV 7D SOLD',
      'INV 30D SOLD',
      'SALES UNITS',
      'SALES DRR',
      'INV 30D DRR',
      'ORDER RATE/DAY',
      'ACTIVE DRR',
      'DOH (DAYS)',
      'TOTAL DOH (+INC)',
      'EST. STOCKOUT DATE',
      'DEPLETION STATUS',
      'VELOCITY CLASS',
      '7D vs 30D TREND',
    ],
    rows: skuMappingRows,
  };

  // 4. Multi-MRP / Same-Name Variant Audit Table
  const variantAuditRows: DataRow[] = [];
  for (const s of filteredSkus) {
    if (!s.isMultiVariant) continue;
    const mrpEntries = s.salesAgg
      ? Array.from(s.salesAgg.mrpStats.entries()).sort((a, b) => b[1].sales - a[1].sales)
      : [];

    if (mrpEntries.length > 1) {
      for (const [mrpLbl, mStat] of mrpEntries) {
        const mOrders = orderCol ? mStat.ordersSet.size : mStat.count;
        const mDrr = round2(mStat.units / salesSpanDays);
        variantAuditRows.push({
          'ITEM NAME': s.bucket.itemName,
          'ITEM ID': s.bucket.itemId,
          UPC: s.bucket.upc || '—',
          'VARIANT REASON': 'Multiple MRPs under same Item ID',
          MRP: mrpLbl,
          'CURRENT STOCK (ITEM ID)': Math.round(s.bucket.totalSellable),
          'MRP SALES UNITS': Math.round(mStat.units),
          'MRP SALES (₹)': round2(mStat.sales),
          'MRP DRR': mDrr,
          'MRP ORDER RATE/DAY': round2(mOrders / salesSpanDays),
        });
      }
    } else {
      variantAuditRows.push({
        'ITEM NAME': s.bucket.itemName,
        'ITEM ID': s.bucket.itemId,
        UPC: s.bucket.upc || '—',
        'VARIANT REASON': s.variantNote,
        MRP: s.mrpDisplay,
        'CURRENT STOCK (ITEM ID)': Math.round(s.bucket.totalSellable),
        'MRP SALES UNITS': s.salesUnits,
        'MRP SALES (₹)': s.salesGross,
        'MRP DRR': s.salesDrr,
        'MRP ORDER RATE/DAY': s.orderRate,
      });
    }
  }

  const variantAuditTable: FlatTable = {
    kind: 'flat',
    columns: [
      'ITEM NAME',
      'ITEM ID',
      'UPC',
      'VARIANT REASON',
      'MRP',
      'CURRENT STOCK (ITEM ID)',
      'MRP SALES UNITS',
      'MRP SALES (₹)',
      'MRP DRR',
      'MRP ORDER RATE/DAY',
    ],
    rows: variantAuditRows,
  };

  return {
    totalSellable,
    totalDarkstore,
    totalWarehouseStock,
    totalInBetween,
    totalIncoming,
    totalUnsellable,
    totalNearExpiryAndDamaged,
    totalInv7dSold,
    totalInv15dSold,
    totalInv30dSold,
    totalSalesGross,
    totalSalesUnits,
    totalSalesOrders,
    overallReportSalesGross,
    overallReportSalesUnits,
    salesSpanDays,
    overallDrr,
    overallOrderRate,
    overallDoh,
    overallEstCoverDate,
    skuCount: skuMap.size,
    warehouseCount: warehouseSet.size,
    regionCount: regionSet.size,
    criticalOrStockoutSkus,
    fastMovingSkus,
    slowMovingSkus,
    multiMrpOrNameSkus,
    activeDrrBasis: effectiveBasis,
    filterRegions: ['All Regions', ...allInvRegions],
    regionChart,
    regionSummaryTable,
    hierarchyTable,
    flatHierarchyExportTable,
    skuMappingTable,
    variantAuditTable,
  };
}
