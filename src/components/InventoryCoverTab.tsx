import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Layers, Package, Upload } from 'lucide-react';
import type {
  FlatTable,
  ParsedInventoryDataset,
  ParsedSalesDataset,
} from '../types/analytics';
import { getCalendarMonthsAsc } from '../utils/analytics';
import {
  buildInventoryCoverAnalytics,
  type DrrBasis,
  type HierarchyViewMode,
  type RegionGroupingMode,
} from '../utils/inventoryAnalytics';
import {
  captureSvgChartsInContainer,
  exportRichSectionWorkbook,
  styleAndExportPivot,
  triggerExcelDownload,
} from '../utils/excelExport';
import { ChartExpandWrapper } from './ChartExpandWrapper';
import { DataTable } from './DataTable';
import { RoasTrendIndicator } from './RoasTrendIndicator';

interface InventoryCoverTabProps {
  inventoryData: ParsedInventoryDataset | null;
  salesData: ParsedSalesDataset;
  hasSalesData: boolean;
  onTriggerInventoryUpload: () => void;
  onRegisterExport?: (fn: (() => Promise<void>) | null) => void;
}

export const InventoryCoverTab: React.FC<InventoryCoverTabProps> = ({
  inventoryData,
  salesData,
  hasSalesData,
  onTriggerInventoryUpload,
  onRegisterExport,
}) => {
  const [invMonth, setInvMonth] = useState<string>('All Months');
  const [drrBasis, setDrrBasis] = useState<DrrBasis>('sales');
  const [regionMode, setRegionMode] = useState<RegionGroupingMode>('state');
  const [hierarchyMode, setHierarchyMode] = useState<HierarchyViewMode>('region_product');
  const [regionFilter, setRegionFilter] = useState<string>('All Regions');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [targetCoverDays, setTargetCoverDays] = useState<number>(30);
  const rootRef = useRef<HTMLDivElement>(null);

  const hasInv = Boolean(inventoryData && inventoryData.rows.length > 0);
  const salesMonths = useMemo(
    () => (hasSalesData ? getCalendarMonthsAsc(salesData.masterSalesDf) : []),
    [hasSalesData, salesData.masterSalesDf]
  );
  const activeInvMonth =
    invMonth === 'All Months' || salesMonths.includes(invMonth) ? invMonth : 'All Months';

  const analytics = useMemo(() => {
    if (!hasInv || !inventoryData) return null;
    const safeRegionFilter =
      regionFilter === 'All Regions' ? 'All Regions' : regionFilter;
    return buildInventoryCoverAnalytics({
      inventoryRows: inventoryData.rows,
      salesRows: salesData.masterSalesDf,
      salesColumns: salesData.columns,
      selectedMonth: activeInvMonth,
      drrBasis,
      regionMode,
      hierarchyMode,
      regionFilter: safeRegionFilter,
      searchQuery,
      targetCoverDays,
    });
  }, [
    hasInv,
    inventoryData,
    salesData.masterSalesDf,
    salesData.columns,
    activeInvMonth,
    drrBasis,
    regionMode,
    hierarchyMode,
    regionFilter,
    searchQuery,
    targetCoverDays,
  ]);

  const handleRichInventoryExport = useCallback(async () => {
    if (!analytics) return;
    const snapshots = await captureSvgChartsInContainer(rootRef.current);
    const regionChartRows = analytics.regionChart.map((r) => ({
      REGION: r.region,
      SELLABLE: Math.round(r.sellable),
      DARKSTORE: Math.round(r.darkstore),
      'WAREHOUSE + TRANSIT': Math.round(r.warehouseAndTransit),
      'INCOMING SCHEDULED': Math.round(r.incoming),
      DRR: r.drr,
      'DOH (DAYS)': r.doh ?? '—',
    }));

    const bytes = await exportRichSectionWorkbook({
      title: `Inventory & Stock Cover Report (${activeInvMonth})`,
      subtitle: `Region Mode: ${regionMode.toUpperCase()} · Filter: ${regionFilter} · Reorder Target: ${targetCoverDays}d`,
      kpis: [
        {
          label: 'Sellable Stock',
          value: analytics.totalSellable,
          note: `Incoming: ${analytics.totalIncoming.toLocaleString('en-US')} · Unsellable: ${analytics.totalUnsellable.toLocaleString('en-US')}`,
        },
        {
          label: 'Warehouse Stock',
          value: analytics.totalWarehouseStock,
          note: `In-Between: ${analytics.totalInBetween.toLocaleString('en-US')}`,
        },
        {
          label: 'Darkstore Stock',
          value: analytics.totalDarkstore,
          note: `${analytics.skuCount} SKUs · ${analytics.warehouseCount} Warehouses`,
        },
        {
          label: 'Sales Total Sold',
          value:
            hasSalesData
              ? Math.round(
                  analytics.totalSalesGross > 0
                    ? analytics.totalSalesGross
                    : analytics.overallReportSalesGross
                )
              : 'Upload Sales File',
          note: hasSalesData ? `${analytics.totalSalesOrders} Orders (${activeInvMonth})` : '',
        },
        {
          label: 'Units Total Sold',
          value:
            hasSalesData && analytics.totalSalesUnits > 0
              ? analytics.totalSalesUnits
              : analytics.totalInv30dSold,
          note: `Inv 30D: ${analytics.totalInv30dSold} · Inv 7D: ${analytics.totalInv7dSold}`,
        },
        {
          label: 'Overall DRR',
          value: analytics.overallDrr,
          note: `Overall DOH: ${analytics.overallDoh !== null ? `${analytics.overallDoh.toFixed(2)} days` : '—'}`,
        },
      ],
      charts: [
        ...(regionChartRows.length > 0
          ? [
              {
                sheetName: 'Region_Distribution_Chart',
                title: 'Regional Inventory Distribution & Cover Horizon',
                columns: [
                  'REGION',
                  'SELLABLE',
                  'DARKSTORE',
                  'WAREHOUSE + TRANSIT',
                  'INCOMING SCHEDULED',
                  'DRR',
                  'DOH (DAYS)',
                ],
                rows: regionChartRows,
                snapshot: snapshots[0] ?? null,
              },
            ]
          : []),
        ...(analytics.regionalGapTable.rows.length > 0
          ? [
              {
                sheetName: 'Regional_Allocation_Chart',
                title: 'Regional Demand Share % vs Stock Share % Gap',
                columns: analytics.regionalGapTable.columns,
                rows: analytics.regionalGapTable.rows,
                snapshot:
                  snapshots.find((s) => s.title.includes('Regional Demand Share')) ?? null,
              },
            ]
          : []),
      ],
      tables: {
        Region_Summary: analytics.regionSummaryTable,
        Regional_Allocation_Gap:
          analytics.regionalGapTable.rows.length > 0 ? analytics.regionalGapTable : null,
        Region_Product_Hierarchy: analytics.hierarchyTable,
        Region_Product_Flat: analytics.flatHierarchyExportTable,
        SKU_Cover_Mapping: analytics.skuMappingTable,
        Variant_MRP_Audit:
          analytics.variantAuditTable.rows.length > 0
            ? analytics.variantAuditTable
            : null,
      },
    });

    triggerExcelDownload(
      bytes,
      `Inventory_Cover_${activeInvMonth.replace(/[^a-zA-Z0-9_-]+/g, '_')}.xlsx`
    );
  }, [analytics, activeInvMonth, regionMode, regionFilter, hasSalesData, targetCoverDays]);

  useEffect(() => {
    if (!onRegisterExport) return;
    onRegisterExport(hasInv && analytics ? handleRichInventoryExport : null);
    return () => onRegisterExport(null);
  }, [onRegisterExport, hasInv, analytics, handleRichInventoryExport]);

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

  const visibleRegionBars = analytics.regionChart.slice(0, 12);
  const svgRowH = 38;
  const svgW = 860;
  const svgH = Math.max(150, visibleRegionBars.length * svgRowH + 16);
  const labelW = 200;
  const rightW = 145;
  const barTrackW = svgW - labelW - rightW - 24;

  const gapBars = analytics.regionalGapPoints.slice(0, 12);
  const gRowH = 38;
  const gSvgW = 860;
  const gSvgH = Math.max(150, gapBars.length * gRowH + 16);
  const gLblW = 165;
  const gStatW = 200;
  const gTrackW = gSvgW - gLblW - gStatW - 20;
  const gMaxPct = Math.max(
    20,
    ...gapBars.map((r) => Math.max(r.stockSharePct, r.demandSharePct))
  );

  const basisLabel =
    analytics.activeDrrBasis === 'sales'
      ? `Sales Report DRR (${analytics.salesSpanDays}d window)`
      : analytics.activeDrrBasis === 'inv7'
        ? 'Inventory Last 7D Velocity'
        : 'Inventory Last 30D Velocity';

  return (
    <div ref={rootRef} className="tab-panel-animate space-y-6">
      {/* Controls Bar */}
      <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-3">
        {salesMonths.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-200">
            <span className="text-xs font-bold text-[#1E3A8A]">
              Sales Velocity Month Filter (independent of Overall KPIs)
            </span>
            <div className="w-48">
              <select
                className="form-select"
                value={activeInvMonth}
                onChange={(e) => setInvMonth(e.target.value)}
              >
                <option value="All Months">All Months</option>
                {salesMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="form-label">DRR &amp; DOH Calculation Basis</label>
            <select
              className="form-select"
              value={analytics.activeDrrBasis}
              onChange={(e) => setDrrBasis(e.target.value as DrrBasis)}
            >
              <option value="sales" disabled={!hasSalesData}>
                {hasSalesData
                  ? `Sales Report DRR (${activeInvMonth})`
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
            <label className="form-label">Target Cover Window</label>
            <select
              className="form-select"
              value={targetCoverDays}
              onChange={(e) => setTargetCoverDays(Number(e.target.value))}
            >
              <option value={15}>15 Days (Lean Replenish)</option>
              <option value={30}>30 Days (Standard Cover)</option>
              <option value={45}>45 Days (Safety Buffer)</option>
              <option value={60}>60 Days (Peak Season)</option>
            </select>
          </div>

          <div>
            <label className="form-label">Search Product / MRP / Warehouse</label>
            <input
              type="text"
              className="form-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter product name, warehouse or MRP..."
            />
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-600">
          <span>
            Active DRR source: <strong className="text-[#1E3A8A]">{basisLabel}</strong> · Variant
            mapping preserves separate <strong className="text-[#1E3A8A]">SKU &amp; MRP</strong> rows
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
              ? ((analytics.totalWarehouseStock / analytics.totalSellable) * 100).toFixed(2)
              : '0.00'}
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
              ? ((analytics.totalDarkstore / analytics.totalSellable) * 100).toFixed(2)
              : '0.00'}
            % of Sellable · {analytics.skuCount} SKUs / {analytics.warehouseCount} WHs
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Sales Total Sold</div>
          <div
            className="kpi-value tabular-nums text-[#0284C7] inline-flex items-center"
            style={!hasSalesData ? { fontSize: '15px', color: '#64748B' } : undefined}
          >
            {hasSalesData ? (
              <>
                <span>
                  ₹
                  {Math.round(
                    analytics.totalSalesGross > 0
                      ? analytics.totalSalesGross
                      : analytics.overallReportSalesGross
                  ).toLocaleString('en-US')}
                </span>
                <RoasTrendIndicator trend={analytics.salesTotalTrend} />
              </>
            ) : (
              'Upload Sales File'
            )}
          </div>
          <div className="kpi-hint tabular-nums">
            {hasSalesData
              ? analytics.totalSalesGross > 0
                ? `${analytics.totalSalesOrders.toLocaleString('en-US')} Orders · ${activeInvMonth}`
                : `Full Sales Report (${activeInvMonth}) · 0 SKU matches`
              : 'Inventory .xlsx has units only (no ₹ column)'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Units Total Sold</div>
          <div className="kpi-value tabular-nums text-[#1E3A8A] inline-flex items-center">
            <span>
              {(hasSalesData && analytics.totalSalesUnits > 0
                ? analytics.totalSalesUnits
                : analytics.totalInv30dSold
              ).toLocaleString('en-US')}
            </span>
            {hasSalesData && <RoasTrendIndicator trend={analytics.unitsTotalTrend} />}
          </div>
          <div className="kpi-hint tabular-nums">
            {hasSalesData && analytics.totalSalesUnits > 0
              ? `Inv 30D: ${analytics.totalInv30dSold.toLocaleString('en-US')} · 7D: ${analytics.totalInv7dSold.toLocaleString('en-US')}`
              : `Inv 30D: ${analytics.totalInv30dSold.toLocaleString('en-US')} · 15D: ${analytics.totalInv15dSold.toLocaleString('en-US')} · 7D: ${analytics.totalInv7dSold.toLocaleString('en-US')}`}
          </div>
        </div>
      </div>

      {/* Expandable / Pinch-Zoomable Regional Stock vs Incoming SVG Visual Chart */}
      {visibleRegionBars.length > 0 && (
        <ChartExpandWrapper
          title="Regional Inventory Distribution & Cover Horizon"
          subtitle="Darkstore, Warehouse + In-Between, and Scheduled Incoming stock stacked by region"
          headerRight={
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
          }
        >
          {({ isExpanded }) => (
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              style={{
                width: '100%',
                minWidth: '560px',
                height: isExpanded
                  ? `${Math.max(360, visibleRegionBars.length * 44)}px`
                  : `${Math.max(220, visibleRegionBars.length * 36)}px`,
                fontFamily: 'Arial, Helvetica, sans-serif',
              }}
            >
              {visibleRegionBars.map((item, idx) => {
                const yTop = 8 + idx * svgRowH;
                const dsW = item.darkstore > 0 ? Math.max(3, (item.darkstore / maxChartStock) * barTrackW) : 0;
                const whW =
                  item.warehouseAndTransit > 0
                    ? Math.max(3, (item.warehouseAndTransit / maxChartStock) * barTrackW)
                    : 0;
                const incW = item.incoming > 0 ? Math.max(3, (item.incoming / maxChartStock) * barTrackW) : 0;
                const xStart = labelW;
                const dohTxt = item.doh !== null ? `${item.doh.toFixed(2)}d DOH` : 'No DRR';

                return (
                  <g key={item.region}>
                    <line
                      x1={0}
                      y1={yTop + svgRowH - 2}
                      x2={svgW}
                      y2={yTop + svgRowH - 2}
                      stroke="#E2E8F0"
                      strokeWidth={1}
                    />
                    <text x={4} y={yTop + 13} fill="#1E3A8A" fontSize="11" fontWeight="700">
                      {item.region.length > 24 ? `${item.region.slice(0, 22)}…` : item.region}
                    </text>
                    <text x={4} y={yTop + 26} fill="#64748B" fontSize="9.5">
                      DRR {item.drr.toFixed(2)}/d · {dohTxt}
                    </text>

                    <rect
                      x={xStart}
                      y={yTop + 11}
                      width={barTrackW}
                      height={14}
                      rx={7}
                      fill="#E2E8F0"
                    />
                    {dsW > 0 && (
                      <rect
                        x={xStart}
                        y={yTop + 11}
                        width={dsW}
                        height={14}
                        rx={3}
                        fill="#1D4ED8"
                      />
                    )}
                    {whW > 0 && (
                      <rect
                        x={xStart + dsW}
                        y={yTop + 11}
                        width={whW}
                        height={14}
                        rx={2}
                        fill="#0891B2"
                      />
                    )}
                    {incW > 0 && (
                      <rect
                        x={xStart + dsW + whW}
                        y={yTop + 11}
                        width={incW}
                        height={14}
                        rx={3}
                        fill="#7DD3FC"
                      />
                    )}

                    <text
                      x={svgW - 4}
                      y={yTop + 19}
                      textAnchor="end"
                      dominantBaseline="middle"
                      fill="#1E293B"
                      fontSize="11"
                      fontWeight="700"
                    >
                      {item.sellable.toLocaleString('en-US')} (+{item.incoming.toLocaleString('en-US')})
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </ChartExpandWrapper>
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
            onClick={handleRichInventoryExport}
          >
            <Download size={14} />
            <span>Download Complete Inventory Workbook (.xlsx)</span>
          </button>
        </div>

        <DataTable table={analytics.regionSummaryTable} />
      </div>

      {/* Regional Demand Share vs Stock Share Allocation Gap */}
      {gapBars.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
                Regional Demand Share % vs Stock Share % Gap
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 mb-0">
                Compare where Sales Demand originates vs. where Stock sits — spot under-stocked replenishment priorities vs. over-allocated regions ({analytics.imbalancedRegionCount} imbalanced regions &ge; 8% gap)
              </p>
            </div>
          </div>

          <ChartExpandWrapper
            title="Regional Demand Share % vs Stock Share % Gap"
            subtitle="Spot high-demand regions running below fair inventory share (Replenish priority) vs over-allocated regions"
            headerRight={
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0891B2]" /> Demand Share %
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8]" /> Stock Share %
                </span>
              </div>
            }
          >
            {({ isExpanded }) => (
              <svg
                viewBox={`0 0 ${gSvgW} ${gSvgH}`}
                style={{
                  width: '100%',
                  minWidth: '560px',
                  height: isExpanded
                    ? `${Math.max(360, gapBars.length * 44)}px`
                    : `${Math.max(220, gapBars.length * 36)}px`,
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                {gapBars.map((item, idx) => {
                  const yTop = 8 + idx * gRowH;
                  const demW = Math.max(2, (item.demandSharePct / gMaxPct) * gTrackW);
                  const stkW = Math.max(2, (item.stockSharePct / gMaxPct) * gTrackW);
                  const gapPrefix = item.gapPct > 0 ? '+' : '';
                  const gapColor =
                    item.gapPct <= -8 ? '#1D4ED8' : item.gapPct >= 8 ? '#0284C7' : '#475569';

                  return (
                    <g key={item.region}>
                      <line
                        x1={0}
                        y1={yTop + gRowH - 2}
                        x2={gSvgW}
                        y2={yTop + gRowH - 2}
                        stroke="#E2E8F0"
                        strokeWidth={1}
                      />
                      <text
                        x={4}
                        y={yTop + 19}
                        dominantBaseline="middle"
                        fill="#1E3A8A"
                        fontSize="11"
                        fontWeight="700"
                      >
                        {item.region.length > 20 ? `${item.region.slice(0, 18)}…` : item.region}
                      </text>

                      <rect
                        x={gLblW}
                        y={yTop + 6}
                        width={gTrackW}
                        height={8}
                        rx={4}
                        fill="#ECFEFF"
                      />
                      <rect
                        x={gLblW}
                        y={yTop + 6}
                        width={demW}
                        height={8}
                        rx={4}
                        fill="#0891B2"
                      />

                      <rect
                        x={gLblW}
                        y={yTop + 18}
                        width={gTrackW}
                        height={8}
                        rx={4}
                        fill="#EFF6FF"
                      />
                      <rect
                        x={gLblW}
                        y={yTop + 18}
                        width={stkW}
                        height={8}
                        rx={4}
                        fill="#1D4ED8"
                      />

                      <text
                        x={gSvgW - 4}
                        y={yTop + 19}
                        textAnchor="end"
                        dominantBaseline="middle"
                        fill={gapColor}
                        fontSize="10.5"
                        fontWeight="700"
                      >
                        Dem {item.demandSharePct.toFixed(2)}% · Stk {item.stockSharePct.toFixed(2)}% (
                        {gapPrefix}
                        {item.gapPct.toFixed(2)}%)
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </ChartExpandWrapper>

          <DataTable table={analytics.regionalGapTable} />
        </div>
      )}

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
            3. Product / SKU-Wise Inventory, DRR, DOH &amp; Cover Status
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-0">
            Joined cleanly per SKU &amp; MRP so products with identical names or multiple MRPs stay isolated — showing Net Cover (+Incoming) and Suggested Reorder Qty for a {targetCoverDays}-day cover target.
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
              `SKU_Inventory_DRR_Cover_${activeInvMonth.replace(/ /g, '_')}.xlsx`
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
              MRPs appeared under a product or multiple variants shared the same Item Name. Stock
              &amp; DOH remain isolated per distinct SKU &amp; MRP.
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
            Every product in the current filter has a unique SKU and single MRP mapping (no
            duplicate Item Names or split-MRP pricing detected).
          </p>
        )}
      </div>
    </div>
  );
};
