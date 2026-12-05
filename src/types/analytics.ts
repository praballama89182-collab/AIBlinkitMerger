export type DataRow = Record<string, any>;

export interface AdRow extends DataRow {
  Month: string;
  'Tab Name': string;
  Date: string | null;
  _date_dt: Date | null;
  _impressions: number;
  _direct_atc: number;
  _indirect_atc: number;
  _atc: number;
  _direct_orders: number;
  _indirect_orders: number;
  _orders: number;
  _direct_sales: number;
  _indirect_sales: number;
  _sales: number;
  _budget_consumed: number;
  _most_viewed_position: number;
  Asset_Clean: string;
  'Ad Type Combined': string;
}

export interface SalesRow extends DataRow {
  _sales_dt: Date | null;
  Month: string;
  Date_str: string;
  Day: number | null;
  _gross_amt: number;
  _qty: number;
}

export interface ParsedAdDataset {
  finalDf: AdRow[];
  columns: string[];
  rawFilesDict: Record<string, Record<string, { columns: string[]; rows: DataRow[] }>>;
  consolidatedRawTabs: Record<string, { columns: string[]; rows: DataRow[] }>;
  matchCol: string | null;
  targetCol: string | null;
  errors: string[];
}

export interface ParsedSalesDataset {
  masterSalesDf: SalesRow[];
  columns: string[];
  errors: string[];
}

export interface MultiIndexColumn {
  month: string;
  metric: string;
  key: string;
}

export interface MultiIndexPivotTable {
  kind: 'multi';
  indexName: string;
  months: string[];
  metricsOrder: string[];
  columns: MultiIndexColumn[];
  rows: Array<{
    indexValue: string;
    values: Record<string, number | string>;
  }>;
  cellTrends?: Record<string, Record<string, RoasTrendMeta>>;
}

export interface RoasTrendMeta {
  dir: 'up' | 'down';
  prevRoas: number;
  currRoas: number;
  delta: number;
  prevMonth: string;
  currMonth: string;
  pctChange?: number | null;
  isIntegerMetric?: boolean;
  isOneDecimalMetric?: boolean;
  isInverseRank?: boolean;
}

export interface FlatTable {
  kind: 'flat';
  columns: string[];
  rows: DataRow[];
  roasTrends?: Record<string, Record<string, RoasTrendMeta>>;
}

export type AnyTable = FlatTable | MultiIndexPivotTable;

export interface PieDatum {
  label: string;
  value: number;
  orders: number;
  units?: number;
  aov: number;
  percent: number;
}

export interface InventoryRow extends DataRow {
  itemId: string;
  itemName: string;
  brandName: string;
  upc: string;
  uom: string;
  warehouseId: string;
  warehouseName: string;
  warehouseCity: string;
  region: string;
  zone: string;
  netScheduled: number;
  incomingScheduled: number;
  recalledInventory: number;
  totalSellable: number;
  warehouseStock: number;
  inBetweenStock: number;
  darkstoreStock: number;
  totalUnsellable: number;
  damaged: number;
  lost: number;
  expired: number;
  nearExpiry: number;
  unitsSold7d: number;
  unitsSold15d: number;
  unitsSold30d: number;
  remarks: string;
}

export interface ParsedInventoryDataset {
  rows: InventoryRow[];
  columns: string[];
  fileName: string;
  sheetName: string;
  errors: string[];
}
