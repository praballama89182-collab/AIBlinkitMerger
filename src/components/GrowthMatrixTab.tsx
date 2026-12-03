import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Search, Sparkles, X } from 'lucide-react';
import type {
  AdRow,
  FlatTable,
  ParsedInventoryDataset,
  ParsedSalesDataset,
} from '../types/analytics';
import {
  buildGrowthMatrixAnalytics,
  type MatrixQuadrantKey,
} from '../utils/growthMatrixAnalytics';
import {
  captureSvgChartsInContainer,
  exportRichSectionWorkbook,
  triggerExcelDownload,
} from '../utils/excelExport';
import { ChartExpandWrapper } from './ChartExpandWrapper';
import { DataTable } from './DataTable';

interface GrowthMatrixTabProps {
  adRows: AdRow[];
  adColumns: string[];
  salesData: ParsedSalesDataset;
  inventoryData: ParsedInventoryDataset | null;
  selectedMonth: string;
  onRegisterExport?: (fn: (() => Promise<void>) | null) => void;
}

function formatCompactInr(val: number): string {
  if (val >= 1_000_000) return `₹${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `₹${(val / 1_000).toFixed(2)}K`;
  return `₹${Math.round(val)}`;
}

export const GrowthMatrixTab: React.FC<GrowthMatrixTabProps> = ({
  adRows,
  adColumns,
  salesData,
  inventoryData,
  selectedMonth,
  onRegisterExport,
}) => {
  const [quadrantFilter, setQuadrantFilter] = useState<MatrixQuadrantKey>('ALL');
  const [skuSearch, setSkuSearch] = useState<string>('');
  const [hoveredHaloIdx, setHoveredHaloIdx] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const analytics = useMemo(
    () =>
      buildGrowthMatrixAnalytics({
        adRows,
        adColumns,
        salesRows: salesData.masterSalesDf,
        salesColumns: salesData.columns,
        inventoryRows: inventoryData?.rows ?? [],
        selectedMonth,
      }),
    [adRows, adColumns, salesData.masterSalesDf, salesData.columns, inventoryData?.rows, selectedMonth]
  );

  const filteredSkuTable = useMemo<FlatTable>(() => {
    const q = skuSearch.trim().toLowerCase();
    const matched = analytics.skuMatrixEntries.filter((e) => {
      if (quadrantFilter !== 'ALL' && e.quadrant !== quadrantFilter) return false;
      if (q) {
        const name = String(e.row['PRODUCT NAME'] ?? '').toLowerCase();
        const mrp = String(e.row.MRP ?? '').toLowerCase();
        const action = String(e.row['QUADRANT ACTION'] ?? '').toLowerCase();
        if (!name.includes(q) && !mrp.includes(q) && !action.includes(q)) return false;
      }
      return true;
    });

    const rows = matched.map((e) => e.row);
    return {
      kind: 'flat',
      columns: [
        'PRODUCT NAME',
        'MRP',
        'TOTAL SELLABLE',
        'DRR',
        'DOH (DAYS)',
        'AD SPENDS',
        'AD SALES',
        'AD ROAS',
        'OVERALL SALES (₹)',
        'QUADRANT ACTION',
      ],
      rows,
    };
  }, [analytics.skuMatrixEntries, quadrantFilter, skuSearch]);

  const handleRichExport = useCallback(async () => {
    const snapshots = await captureSvgChartsInContainer(rootRef.current);
    const haloSnap =
      snapshots.find((s) => s.title.includes('Organic vs Ad')) ?? snapshots[0] ?? null;
    const gapSnap =
      snapshots.find((s) => s.title.includes('Regional Demand Share')) ?? null;

    const bytes = await exportRichSectionWorkbook({
      title: `Growth Matrix — Ad x Stock & Demand Intelligence (${selectedMonth})`,
      subtitle: `Quadrant Filter: ${quadrantFilter}${skuSearch ? ` · Search: "${skuSearch}"` : ''}`,
      kpis: [
        {
          label: 'Ad Spend at Stockout Risk',
          value: Math.round(analytics.adSpendAtRisk),
          note: `${analytics.atRiskSkuCount} SKUs with < 7d DOH or 0 stock while spending`,
        },
        {
          label: 'Organic Sales (₹)',
          value: Math.round(analytics.organicSalesTotal),
          note: `${analytics.organicSharePct.toFixed(2)}% of Overall Sales`,
        },
        {
          label: 'Total Halo Multiplier',
          value: analytics.overallHaloMultiplier,
          note: 'Overall Sales / Ad Sales ratio',
        },
        {
          label: 'Scale Winner SKUs',
          value: analytics.scaleWinnerCount,
          note: 'Healthy stock (>=15d DOH) & Ad ROAS >= 2.50x',
        },
        {
          label: 'Imbalanced Regions',
          value: analytics.imbalancedRegionCount,
          note: 'States with |Stock Share % - Demand Share %| >= 8.00%',
        },
      ],
      charts: [
        ...(analytics.haloTable.rows.length > 0
          ? [
              {
                sheetName: 'Halo_Decomposition_Chart',
                title: 'Organic vs Ad Sales Decomposition & Halo Multiplier',
                columns: analytics.haloTable.columns,
                rows: analytics.haloTable.rows,
                snapshot: haloSnap,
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
                snapshot: gapSnap,
              },
            ]
          : []),
      ],
      tables: {
        SKU_Growth_Quadrants: filteredSkuTable,
        Regional_Allocation_Gap: analytics.regionalGapTable,
        Organic_vs_Ad_Halo: analytics.haloTable,
      },
    });

    triggerExcelDownload(
      bytes,
      `Growth_Stock_Matrix_${selectedMonth.replace(/ /g, '_')}.xlsx`
    );
  }, [analytics, filteredSkuTable, quadrantFilter, skuSearch, selectedMonth]);

  useEffect(() => {
    if (!onRegisterExport) return;
    onRegisterExport(handleRichExport);
    return () => onRegisterExport(null);
  }, [onRegisterExport, handleRichExport]);

  const hasAnySignal =
    analytics.hasAdData || analytics.hasSalesData || analytics.hasInventoryData;

  if (!hasAnySignal) {
    return (
      <div className="notice-info">
        Upload Ad Campaign, Overall Sales, or Inventory files to generate cross-dataset Growth Matrix intelligence.
      </div>
    );
  }

  // Chart geometry 1: Organic vs Ad Sales + Halo Multiplier
  const haloPts = analytics.haloMonthlyPoints;
  const hW = 840;
  const hH = 290;
  const hPadL = 70;
  const hPadR = 56;
  const hPadT = 28;
  const hPadB = 42;
  const hPlotW = hW - hPadL - hPadR;
  const hPlotH = hH - hPadT - hPadB;
  const hMaxSales = Math.max(
    1,
    ...haloPts.map((p) => Math.max(p.overallSales, p.adSales + p.organicSales))
  );
  const hMaxHalo = Math.max(1.5, ...haloPts.map((p) => p.haloRatio));
  const hGroupW = haloPts.length > 0 ? hPlotW / haloPts.length : hPlotW;
  const hBarW = Math.min(40, Math.max(14, hGroupW * 0.42));
  const hTicks = [0, 0.33, 0.67, 1];
  const haloLinePts = haloPts
    .map((p, i) => {
      const cx = hPadL + i * hGroupW + hGroupW / 2;
      const cy = hPadT + hPlotH - (p.haloRatio / hMaxHalo) * hPlotH;
      return `${cx},${cy}`;
    })
    .join(' ');
  const hovHalo = hoveredHaloIdx !== null ? haloPts[hoveredHaloIdx] : null;

  // Chart geometry 2: Regional Demand Share % vs Stock Share %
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

  const quadrantButtons: Array<{ key: MatrixQuadrantKey; label: string }> = [
    { key: 'ALL', label: `All SKUs (${analytics.quadrantCounts.ALL})` },
    { key: 'STOCKOUT_RISK', label: `🚨 Stockout Ad Risk (${analytics.quadrantCounts.STOCKOUT_RISK})` },
    { key: 'SCALE_WINNER', label: `🚀 Scale Winners (${analytics.quadrantCounts.SCALE_WINNER})` },
    { key: 'ORGANIC_OPPORTUNITY', label: `💡 Organic Launch (${analytics.quadrantCounts.ORGANIC_OPPORTUNITY})` },
    { key: 'OVERSTOCK_PROMO', label: `🏷️ Overstock Promo (${analytics.quadrantCounts.OVERSTOCK_PROMO})` },
    { key: 'OPTIMIZE', label: `⚖️ Optimize (${analytics.quadrantCounts.OPTIMIZE})` },
  ];

  return (
    <div ref={rootRef} className="tab-panel-animate space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-[#1D4ED8]" />
            <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
              Growth Matrix — Cross-Dataset Ad, Halo &amp; Stock Intelligence ({selectedMonth})
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 mb-0">
            Synthesizes Ad Spend, Overall Store Revenue, and Warehouse/Darkstore Cover to surface stockout ad waste, organic halo lift, and regional rebalance opportunities.
          </p>
        </div>
        <button type="button" className="btn-primary shrink-0" onClick={handleRichExport}>
          <Download size={14} />
          <span>Download Growth Matrix Workbook (.xlsx)</span>
        </button>
      </div>

      {/* Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="kpi-card">
          <div className="kpi-label">Ad Spend at Stockout Risk</div>
          <div className="kpi-value text-[#1E3A8A] tabular-nums">
            ₹{Math.round(analytics.adSpendAtRisk).toLocaleString('en-US')}
          </div>
          <div className="kpi-hint tabular-nums">
            {analytics.atRiskSkuCount} SKUs with &lt; 7.00d DOH or 0 sellable stock
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Organic Revenue Share</div>
          <div className="kpi-value text-[#0891B2] tabular-nums">
            {analytics.organicSharePct.toFixed(2)}%
          </div>
          <div className="kpi-hint tabular-nums">
            Organic: ₹{Math.round(analytics.organicSalesTotal).toLocaleString('en-US')}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Total Halo Multiplier</div>
          <div className="kpi-value text-[#1D4ED8] tabular-nums">
            {analytics.overallHaloMultiplier.toFixed(2)}x
          </div>
          <div className="kpi-hint tabular-nums">
            Overall Revenue per ₹1.00 of Ad Revenue
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Imbalanced Regions / Winners</div>
          <div className="kpi-value text-[#0284C7] tabular-nums">
            {analytics.imbalancedRegionCount} / {analytics.scaleWinnerCount}
          </div>
          <div className="kpi-hint tabular-nums">
            Regions (&ge;8.00% gap) · Scale Winner SKUs
          </div>
        </div>
      </div>

      {/* Section 1: Organic vs Ad Halo Decomposition */}
      {haloPts.length > 0 && (
        <div className="space-y-4">
          <ChartExpandWrapper
            title="Organic vs Ad Sales Decomposition & Halo Multiplier"
            subtitle="Stacked monthly Organic Sales vs Ad-Attributed Sales overlaid with Total Halo Multiplier"
            headerRight={
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8]" /> Ad Sales
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#7DD3FC] border border-[#38BDF8]" /> Organic Sales
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#4F46E5]" /> Halo Ratio (x)
                </span>
              </div>
            }
            footer={
              hovHalo && (
                <div className="mt-2.5 px-3.5 py-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#1E3A8A] flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums">
                  <strong>{hovHalo.month}</strong>
                  <span>Ad Sales: ₹{Math.round(hovHalo.adSales).toLocaleString('en-US')}</span>
                  <span>Organic Sales: ₹{Math.round(hovHalo.organicSales).toLocaleString('en-US')}</span>
                  <span>Overall Sales: ₹{Math.round(hovHalo.overallSales).toLocaleString('en-US')}</span>
                  <span>Organic Share: {hovHalo.organicSharePct.toFixed(2)}%</span>
                  <span>Blended ROAS: {hovHalo.blendedRoas.toFixed(2)}x</span>
                  <span>Halo Ratio: {hovHalo.haloRatio.toFixed(2)}x</span>
                </div>
              )
            }
          >
            {({ isExpanded }) => (
              <svg
                viewBox={`0 0 ${hW} ${hH}`}
                style={{
                  width: '100%',
                  minWidth: '520px',
                  height: isExpanded ? '410px' : '285px',
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                {hTicks.map((t) => {
                  const y = hPadT + hPlotH - t * hPlotH;
                  return (
                    <g key={t}>
                      <line
                        x1={hPadL}
                        y1={y}
                        x2={hW - hPadR}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray={t === 0 ? undefined : '4,4'}
                      />
                      <text
                        x={hPadL - 10}
                        y={y}
                        textAnchor="end"
                        dominantBaseline="middle"
                        fill="#64748B"
                        fontSize="10"
                      >
                        {formatCompactInr(hMaxSales * t)}
                      </text>
                      <text
                        x={hW - hPadR + 10}
                        y={y}
                        textAnchor="start"
                        dominantBaseline="middle"
                        fill="#4338CA"
                        fontSize="10"
                      >
                        {(hMaxHalo * t).toFixed(2)}x
                      </text>
                    </g>
                  );
                })}

                {haloPts.map((p, i) => {
                  const gx = hPadL + i * hGroupW + (hGroupW - hBarW) / 2;
                  const adH = (p.adSales / hMaxSales) * hPlotH;
                  const orgH = (p.organicSales / hMaxSales) * hPlotH;
                  const isHov = hoveredHaloIdx === i;

                  return (
                    <g
                      key={p.month}
                      onMouseEnter={() => setHoveredHaloIdx(i)}
                      onMouseLeave={() => setHoveredHaloIdx(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      <rect
                        x={hPadL + i * hGroupW}
                        y={hPadT}
                        width={hGroupW}
                        height={hPlotH}
                        fill={isHov ? '#EFF6FF' : 'transparent'}
                        rx={4}
                      />
                      {/* Bottom stack: Ad Sales */}
                      <rect
                        x={gx}
                        y={hPadT + hPlotH - adH}
                        width={hBarW}
                        height={Math.max(1.5, adH)}
                        fill="#1D4ED8"
                        rx={2}
                      />
                      {/* Top stack: Organic Sales */}
                      {orgH > 0 && (
                        <rect
                          x={gx}
                          y={hPadT + hPlotH - adH - orgH}
                          width={hBarW}
                          height={Math.max(1.5, orgH)}
                          fill="#7DD3FC"
                          rx={2}
                        />
                      )}
                      <text
                        x={hPadL + i * hGroupW + hGroupW / 2}
                        y={hPadT + hPlotH + 18}
                        textAnchor="middle"
                        fill={isHov ? '#1D4ED8' : '#64748B'}
                        fontWeight={isHov ? '700' : '500'}
                        fontSize="10.5"
                      >
                        {p.month}
                      </text>
                    </g>
                  );
                })}

                {haloPts.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#4F46E5"
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                    points={haloLinePts}
                    pointerEvents="none"
                  />
                )}
                {haloPts.map((p, i) => {
                  const cx = hPadL + i * hGroupW + hGroupW / 2;
                  const cy = hPadT + hPlotH - (p.haloRatio / hMaxHalo) * hPlotH;
                  return (
                    <circle
                      key={`halo-pt-${p.month}`}
                      cx={cx}
                      cy={cy}
                      r={hoveredHaloIdx === i ? 5.5 : 3.5}
                      fill="#4F46E5"
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                      pointerEvents="none"
                    />
                  );
                })}
              </svg>
            )}
          </ChartExpandWrapper>

          <DataTable table={analytics.haloTable} />
        </div>
      )}

      {/* Section 2: Regional Demand Share vs Stock Share Gap */}
      {gapBars.length > 0 && (
        <div className="space-y-4">
          <ChartExpandWrapper
            title="Regional Demand Share % vs Stock Share % Gap"
            subtitle="Spot high-demand states running below fair inventory share (Replenish priority) vs over-allocated states"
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

                      {/* Bar 1: Demand Share % */}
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

                      {/* Bar 2: Stock Share % */}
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
                        Dem {item.demandSharePct.toFixed(2)}% · Stk {item.stockSharePct.toFixed(2)}% ({gapPrefix}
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

      {/* Section 3: Ad x Inventory SKU Growth Quadrant Matrix */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <h4 className="font-display text-base font-bold text-[#1E3A8A] m-0">
              SKU Growth Quadrant Matrix (Ad Spend × Stock Cover × Organic Demand)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5 mb-0">
              Identifies which products to pause due to stockout risk, scale with more budget, or launch into Ads from strong organic traction.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '32px', paddingRight: skuSearch ? '32px' : '12px' }}
              value={skuSearch}
              onChange={(e) => setSkuSearch(e.target.value)}
              placeholder="Filter product, MRP or action..."
            />
            {skuSearch && (
              <button
                type="button"
                onClick={() => setSkuSearch('')}
                aria-label="Clear SKU matrix search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#1E3A8A] bg-transparent border-0 p-0.5 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {quadrantButtons.map((btn) => {
            const active = quadrantFilter === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setQuadrantFilter(btn.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                    : 'bg-[#F8FAFC] text-slate-700 border-slate-200 hover:border-[#60A5FA] hover:text-[#1E3A8A]'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        {filteredSkuTable.rows.length > 0 ? (
          <DataTable table={filteredSkuTable} />
        ) : (
          <div className="notice-info">
            No SKUs match the selected Quadrant or Search filter.
          </div>
        )}
      </div>
    </div>
  );
};
