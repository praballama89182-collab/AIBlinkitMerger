import React, { useMemo, useState } from 'react';
import { Download, Layers, Package, Upload } from 'lucide-react';
import type {
  FlatTable,
  ParsedInventoryDataset,
  ParsedSalesDataset,
} from '../types/analytics';
import {
  buildInventoryCoverAnalytics,
  type DrrBasis,
  type HierarchyViewMode,
  type RegionGroupingMode,
} from '../utils/inventoryAnalytics';
import {
  exportCompactMomWorkbook,
  styleAndExportPivot,
  triggerExcelDownload,
} from '../utils/excelExport';
import { DataTable } from './DataTable';

interface InventoryCoverTabProps {
  inventoryData: ParsedInventoryDataset | null;
  salesData: ParsedSalesDataset;
  selectedMonth: string;
  hasSalesData: boolean;
  onTriggerInventoryUpload: () => void;
}

export const InventoryCoverTab: React.FC<InventoryCoverTabProps> = ({
  inventoryData,
  salesData,
  selectedMonth,
  hasSalesData,
  onTriggerInventoryUpload,
}) => {
  const [drrBasis, setDrrBasis] = useState<DrrBasis>('sales');
  const [regionMode, setRegionMode] = useState<RegionGroupingMode>('state');
  const [hierarchyMode, setHierarchyMode] = useState<HierarchyViewMode>('region_product');
  const [regionFilter, setRegionFilter] = useState<string>('All Regions');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const hasInv = Boolean(inventoryData && inventoryData.rows.length > 0);

  const analytics = useMemo(() => {
    if (!hasInv || !inventoryData) return null;
    const safeRegionFilter =
      regionFilter === 'All Regions' ? 'All Regions' : regionFilter;
    return buildInventoryCoverAnalytics({
      inventoryRows: inventoryData.rows,
      salesRows: salesData.masterSalesDf,
      salesColumns: salesData.columns,
      selectedMonth,
      drrBasis,
      regionMode,
      hierarchyMode,
      regionFilter: safeRegionFilter,
      searchQuery,
    });
  }, [
    hasInv,
    inventoryData,
    salesData.masterSalesDf,
    salesData.columns,
    selectedMonth,
    drrBasis,
    regionMode,
    hierarchyMode,
    regionFilter,
    searchQuery,
  ]);

  if (!hasInv || !analytics) {
    return (
      <div className="tab-panel-animate bg-[#F8FAFC] border border-slate-200 rounded-xl p-7 text-center flex flex-col items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8]">
          <Package size={22} />
        </div>
        <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
          Upload an Inventory Snapshot (.xlsx) to Map Stock Cover &amp; DRR
        </h3>
        <p className="text-sm text-slate-600 max-w-xl m-0">
          Upload your Blinkit warehouse &amp; darkstore inventory sheet to generate Region-wise
          stock hierarchies, Daily Run Rate (DRR), Order Rate, Days on Hand (DOH), Estimated Date
          of Cover, Fast/Slow velocity status, and Multi-MRP SKU checks.
        </p>
        <button
          type="button"
          className="btn-primary mt-1"
          onClick={onTriggerInventoryUpload}
        >
          <Upload size={14} />
          <span>Upload Inventory (.xlsx)</span>
        </button>
      </div>
    );
  }

  const maxChartStock = Math.max(
    1,
    ...analytics.regionChart.map((r) => r.sellable + r.incoming)
  );

  const basisLabel =
    analytics.activeDrrBasis === 'sales'
      ? `Sales Report DRR (${analytics.salesSpanDays}d window)`
      : analytics.activeDrrBasis === 'inv7'
        ? 'Inventory Last 7D Velocity'
        : 'Inventory Last 30D Velocity';

  return (
    <div className="tab-panel-animate space-y-6">
      {/* Controls Bar */}
      <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="form-label">DRR &amp; DOH Calculation Basis</label>
            <select
              className="form-select"
              value={analytics.activeDrrBasis}
              onChange={(e) => setDrrBasis(e.target.value as DrrBasis)}
            >
              <option value="sales" disabled={!hasSalesData}>
                {hasSalesData
                  ? `Sales Report DRR (${selectedMonth})`
                  : 'Sales Report DRR (Upload Sales first)'}
              </option>
              <option value="inv30">Inventory 30D Sold / 30</option>
              <option value="inv7">Inventory 7D Sold / 7</option>
            </select>
          </div>

          <div>
            <label className="form-label">Region Grouping Mode</label>
            <select
              className="form-select"
              value={regionMode}
              onChange={(e) => {
                setRegionMode(e.target.value as RegionGroupingMode);
                setRegionFilter('All Regions');
              }}
            >
              <option value="state">Warehouse State (Matches Supply State)</option>
              <option value="zone">Macro Zone (North / South / West / East)</option>
            </select>
          </div>

          <div>
            <label className="form-label">Filter by Region</label>
            <select
              className="form-select"
              value={
                analytics.filterRegions.includes(regionFilter)
                  ? regionFilter
                  : 'All Regions'
              }
              onChange={(e) => setRegionFilter(e.target.value)}
            >
              {analytics.filterRegions.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="form-label">Search Product / Item ID / MRP</label>
            <input
              type="text"
              className="form-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter name, ID, UPC or MRP..."
            />
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-600">
          <span>
            Active DRR source: <strong className="text-[#1E3A8A]">{basisLabel}</strong> · Mapping
            key: <strong className="text-[#1E3A8A]">Item ID</strong> (keeps different MRPs/variants
            separate)
          </span>
          {!hasSalesData && (
            <span className="text-[#0284C7] font-semibold">
              Tip: Upload Sales Reports to attach Sales DRR, Order Rate/Day &amp; exact MRPs
            </span>
          )}
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="kpi-card">
          <div className="kpi-label">Sellable Stock</div>
          <div className="kpi-value tabular-nums">
            {analytics.totalSellable.toLocaleString('en-US')}
          </div>
          <div className="kpi-hint tabular-nums">
            Incoming: {analytics.totalIncoming.toLocaleString('en-US')} · Unsellable:{' '}
            {analytics.totalUnsellable.toLocaleString('en-US')}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Warehouse Stock</div>
          <div className="kpi-value tabular-nums text-[#0891B2]">
            {analytics.totalWarehouseStock.toLocaleString('en-US')}
          </div>
          <div className="kpi-hint tabular-nums">
            In-Between: {analytics.totalInBetween.toLocaleString('en-US')} ·{' '}
            {analytics.totalSellable > 0
              ? ((analytics.totalWarehouseStock / analytics.totalSellable) * 100).toFixed(1)
              : '0.0'}
            % of Sellable
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Darkstore Stock</div>
          <div className="kpi-value tabular-nums text-[#1D4ED8]">
            {analytics.totalDarkstore.toLocaleString('en-US')}
          </div>
          <div className="kpi-hint tabular-nums">
            {analytics.totalSellable > 0
              ? ((analytics.totalDarkstore / analytics.totalSellable) * 100).toFixed(1)
              : '0.0'}
            % of Sellable · {analytics.skuCount} SKUs / {analytics.warehouseCount} WHs
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Sales Total Sold</div>
          <div
            className="kpi-value tabular-nums text-[#0284C7]"
            style={!hasSalesData ? { fontSize: '15px', color: '#64748B' } : undefined}
          >
            {hasSalesData
              ? `₹${Math.round(
                  analytics.totalSalesGross > 0
                    ? analytics.totalSalesGross
                    : analytics.overallReportSalesGross
                ).toLocaleString('en-US')}`
              : 'Upload Sales File'}
          </div>
          <div className="kpi-hint tabular-nums">
            {hasSalesData
              ? analytics.totalSalesGross > 0
                ? `${analytics.totalSalesOrders.toLocaleString('en-US')} Orders · ${selectedMonth}`
                : `Full Sales Report (${selectedMonth}) · 0 SKU ID matches`
              : 'Inventory .xlsx has units only (no ₹ column)'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Units Total Sold</div>
          <div className="kpi-value tabular-nums text-[#1E3A8A]">
            {(hasSalesData && analytics.totalSalesUnits > 0
              ? analytics.totalSalesUnits
              : analytics.totalInv30dSold
            ).toLocaleString('en-US')}
          </div>
          <div className="kpi-hint tabular-nums">
            {hasSalesData && analytics.totalSalesUnits > 0
              ? `Inv 30D: ${analytics.totalInv30dSold.toLocaleString('en-US')} · 7D: ${analytics.totalInv7dSold.toLocaleString('en-US')}`
              : `Inv 30D: ${analytics.totalInv30dSold.toLocaleString('en-US')} · 15D: ${analytics.totalInv15dSold.toLocaleString('en-US')} · 7D: ${analytics.totalInv7dSold.toLocaleString('en-US')}`}
          </div>
        </div>
      </div>

      {/* Regional Stock vs Incoming Visual Chart */}
      {analytics.regionChart.length > 0 && (
        <div className="surface-panel p-4 bg-[#F8FAFC]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-[#1E3A8A] m-0">
                Regional Inventory Distribution &amp; Cover Horizon
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 mb-0">
                Darkstore, Warehouse + In-Between, and Scheduled Incoming stock stacked by region
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8]" /> Darkstore
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0891B2]" /> Warehouse + Transit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#7DD3FC]" /> Incoming Scheduled
              </span>
            </div>
          </div>

          <div className="divide-y divide-slate-200/80">
            {analytics.regionChart.slice(0, 10).map((item) => {
              const dsPct = (item.darkstore / maxChartStock) * 100;
              const whPct = (item.warehouseAndTransit / maxChartStock) * 100;
              const incPct = (item.incoming / maxChartStock) * 100;
              return (
                <div
                  key={item.region}
                  className="py-2.5 first:pt-1 last:pb-1 grid grid-cols-1 md:grid-cols-12 items-center gap-2"
                >
                  <div className="md:col-span-3 flex items-center justify-between md:block">
                    <div className="text-xs font-bold text-[#1E3A8A]">{item.region}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      DRR {item.drr.toFixed(2)}/d ·{' '}
                      <span className="font-semibold text-[#0284C7]">
                        {item.doh !== null ? `${item.doh.toFixed(1)}d DOH` : 'No DRR'}
                      </span>
                    </div>
                  </div>
                  <div className="md:col-span-7">
                    <div className="w-full h-3.5 rounded-full bg-slate-200/70 overflow-hidden flex">
                      {dsPct > 0 && (
                        <div
                          className="h-full bg-[#1D4ED8]"
                          style={{ width: `${Math.max(1.5, dsPct)}%` }}
                          title={`Darkstore: ${item.darkstore.toLocaleString('en-US')}`}
                        />
                      )}
                      {whPct > 0 && (
                        <div
                          className="h-full bg-[#0891B2]"
                          style={{ width: `${Math.max(1.5, whPct)}%` }}
                          title={`Warehouse + Transit: ${item.warehouseAndTransit.toLocaleString('en-US')}`}
                        />
                      )}
                      {incPct > 0 && (
                        <div
                          className="h-full bg-[#7DD3FC]"
                          style={{ width: `${Math.max(1.5, incPct)}%` }}
                          title={`Incoming: ${item.incoming.toLocaleString('en-US')}`}
                        />
                      )}
                    </div>
                  </div>
                  <div className="md:col-span-2 text-right text-xs font-bold text-slate-800 tabular-nums">
                    {item.sellable.toLocaleString('en-US')}{' '}
                    <span className="text-[11px] font-normal text-[#0284C7]">
                      (+{item.incoming.toLocaleString('en-US')})
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Region-Wise Summary Table */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
              1. Region-Wise Inventory &amp; Stock Cover Summary
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-0">
              Maps regional warehouse + darkstore stock against regional Sales DRR &amp; Order Rate
            </p>
          </div>
          <button
            type="button"
            className="btn-primary shrink-0"
            onClick={async () => {
              const bytes = await exportCompactMomWorkbook({
                SKU_Cover_Mapping: analytics.skuMappingTable,
                Region_Summary: analytics.regionSummaryTable,
                Region_Product_Flat: analytics.flatHierarchyExportTable,
                Variant_MRP_Audit:
                  analytics.variantAuditTable.rows.length > 0
                    ? analytics.variantAuditTable
                    : null,
              });
              triggerExcelDownload(
                bytes,
                `Blinkit_Inventory_DRR_DOH_Report_${selectedMonth.replace(/ /g, '_')}.xlsx`
              );
            }}
          >
            <Download size={14} />
            <span>Download Complete Inventory Workbook (.xlsx)</span>
          </button>
        </div>

        <DataTable table={analytics.regionSummaryTable} />
      </div>

      {/* Hierarchical Region <-> Product Table */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
              2. {hierarchyMode === 'region_product'
                ? 'Region → Warehouse → Product Stock & Cover Hierarchy'
                : 'Product → Region → Warehouse Stock & Cover Hierarchy'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-0">
              Switch hierarchy direction to inspect either regional warehouse depth or per-product regional allocation
            </p>
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setHierarchyMode('region_product')}
              className={`px-3 py-1 rounded-md text-xs font-bold border-0 cursor-pointer transition-colors ${
                hierarchyMode === 'region_product'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-transparent text-slate-600 hover:text-[#1E3A8A]'
              }`}
            >
              Region → Product
            </button>
            <button
              type="button"
              onClick={() => setHierarchyMode('product_region')}
              className={`px-3 py-1 rounded-md text-xs font-bold border-0 cursor-pointer transition-colors ${
                hierarchyMode === 'product_region'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-transparent text-slate-600 hover:text-[#1E3A8A]'
              }`}
            >
              Product → Region
            </button>
          </div>
        </div>

        <DataTable table={analytics.hierarchyTable} highlightRegionRows />

        {analytics.flatHierarchyExportTable.rows.length > 0 && (
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              const bytes = await styleAndExportPivot(
                analytics.flatHierarchyExportTable,
                'Region_Product_Inv'
              );
              triggerExcelDownload(
                bytes,
                `Region_Product_Inventory_${hierarchyMode}.xlsx`
              );
            }}
          >
            <Download size={14} />
            <span>Download Flat Region-Product Inventory (.xlsx)</span>
          </button>
        )}
      </div>

      <hr className="border-slate-200" />

      {/* Below: Detailed Product / SKU-Wise INV & DRR Mapping Table */}
      <div>
        <div className="mb-2">
          <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
            3. Product / SKU-Wise Inventory, DRR, DOH &amp; Velocity Mapping
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-0">
            Joined cleanly by Item ID so products with identical names or multiple MRPs never merge. Includes 30D sales, daily DRR, order rate, current &amp; incoming stock, DOH, stockout date, depletion status, and Fast/Slow velocity tier.
          </p>
        </div>

        <DataTable table={analytics.skuMappingTable} />

        <button
          type="button"
          className="btn-primary"
          onClick={async () => {
            const bytes = await styleAndExportPivot(
              analytics.skuMappingTable,
              'SKU_Inv_DRR_Cover'
            );
            triggerExcelDownload(
              bytes,
              `SKU_Inventory_DRR_Cover_${selectedMonth.replace(/ /g, '_')}.xlsx`
            );
          }}
        >
          <Download size={14} />
          <span>Download SKU-Wise Inventory &amp; Cover Table (.xlsx)</span>
        </button>
      </div>

      {/* Section 4: Same Product Name / Multi-MRP Variant Verification */}
      <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4">
        <div className="flex items-center gap-2 mb-1">
          <Layers size={15} className="text-[#1D4ED8]" />
          <h4 className="text-sm font-bold text-[#1E3A8A] m-0">
            4. Multi-MRP &amp; Same-Name Variant Mapping Check
          </h4>
        </div>
        {analytics.variantAuditTable.rows.length > 0 ? (
          <>
            <p className="text-xs text-slate-600 mb-3">
              Detected {analytics.variantAuditTable.rows.length} variant rows where either multiple
              MRPs appeared under an Item ID in Sales or multiple Item IDs shared the same Item Name.
              Stock &amp; DOH remain isolated by exact Item ID.
            </p>
            <DataTable table={analytics.variantAuditTable} />
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                const table: FlatTable = analytics.variantAuditTable;
                const bytes = await styleAndExportPivot(table, 'Multi_MRP_Variants');
                triggerExcelDownload(bytes, 'Multi_MRP_Variant_Check.xlsx');
              }}
            >
              <Download size={14} />
              <span>Download Variant Audit (.xlsx)</span>
            </button>
          </>
        ) : (
          <p className="text-xs text-slate-600 m-0">
            Every product in the current filter has a unique Item ID and single MRP mapping (no
            duplicate Item Names or split-MRP pricing detected).
          </p>
        )}
      </div>
    </div>
  );
};
