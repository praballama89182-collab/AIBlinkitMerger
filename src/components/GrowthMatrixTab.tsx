import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Map as MapIcon, Sparkles, Target, TrendingUp } from 'lucide-react';
import type {
  AdRow,
  ParsedInventoryDataset,
  ParsedSalesDataset,
} from '../types/analytics';
import { formatMvpValue, getCalendarMonthsAsc } from '../utils/analytics';
import {
  buildGrowthMatrixAnalytics,
  type CampaignQuadrantPoint,
  type GeoGrowthPoint,
  INDIA_STATE_GRID,
} from '../utils/growthMatrixAnalytics';
import {
  captureSvgChartsInContainer,
  exportRichSectionWorkbook,
  triggerExcelDownload,
} from '../utils/excelExport';
import { ChartExpandWrapper } from './ChartExpandWrapper';
import { DataTable } from './DataTable';
import { RoasTrendIndicator } from './RoasTrendIndicator';

interface GrowthMatrixTabProps {
  adRows: AdRow[];
  adColumns: string[];
  salesData: ParsedSalesDataset;
  inventoryData: ParsedInventoryDataset | null;
  onRegisterExport?: (fn: (() => Promise<void>) | null) => void;
}

function formatCompactInr(val: number): string {
  if (val >= 10_000_000) return `₹${(val / 10_000_000).toFixed(2)}Cr`;
  if (val >= 100_000) return `₹${(val / 100_000).toFixed(1)}L`;
  if (val >= 1_000) return `₹${(val / 1_000).toFixed(1)}K`;
  return `₹${Math.round(val)}`;
}

export const GrowthMatrixTab: React.FC<GrowthMatrixTabProps> = ({
  adRows,
  adColumns,
  salesData,
  inventoryData,
  onRegisterExport,
}) => {
  const [hoveredHaloIdx, setHoveredHaloIdx] = useState<number | null>(null);
  const [selectedStateName, setSelectedStateName] = useState<string>('');
  const [hoveredCamp, setHoveredCamp] = useState<CampaignQuadrantPoint | null>(null);
  const [growthMonth, setGrowthMonth] = useState<string>('All Months');
  const rootRef = useRef<HTMLDivElement>(null);

  const growthAvailableMonths = useMemo(
    () =>
      getCalendarMonthsAsc(
        salesData.masterSalesDf.length > 0 ? [...adRows, ...salesData.masterSalesDf] : adRows
      ),
    [adRows, salesData.masterSalesDf]
  );
  const activeGrowthMonth =
    growthMonth === 'All Months' || growthAvailableMonths.includes(growthMonth)
      ? growthMonth
      : 'All Months';

  const analytics = useMemo(
    () =>
      buildGrowthMatrixAnalytics({
        adRows,
        adColumns,
        salesRows: salesData.masterSalesDf,
        salesColumns: salesData.columns,
        inventoryRows: inventoryData?.rows ?? [],
        selectedMonth: activeGrowthMonth,
      }),
    [adRows, adColumns, salesData.masterSalesDf, salesData.columns, inventoryData?.rows, activeGrowthMonth]
  );

  const activeGeoPoint: GeoGrowthPoint | null = useMemo(() => {
    if (analytics.geoPoints.length === 0) return null;
    const match = analytics.geoPoints.find((g) => g.state === selectedStateName);
    return match ?? analytics.geoPoints[0];
  }, [analytics.geoPoints, selectedStateName]);

  const handleRichExport = useCallback(async () => {
    const snapshots = await captureSvgChartsInContainer(rootRef.current);
    const geoSnap = snapshots.find((s) => s.title.includes('India Geo')) ?? null;
    const catSnap = snapshots.find((s) => s.title.includes('Category Growth')) ?? null;
    const funnelSnap = snapshots.find((s) => s.title.includes('Ad Funnel')) ?? null;
    const quadSnap = snapshots.find((s) => s.title.includes('Campaign Scale')) ?? null;
    const haloSnap = snapshots.find((s) => s.title.includes('Organic vs Ad')) ?? null;

    const bytes = await exportRichSectionWorkbook({
      title: `Growth Matrix — Geo Map, Category TACOS & Funnel Diagnostics (${activeGrowthMonth})`,
      subtitle: `Cross-dataset Brand Growth, State Whitespace Opportunities, Category TACOS Leverage, Ad Funnel Spread & Halo Lift (${activeGrowthMonth})`,
      kpis: [
        {
          label: 'Overall Sales (₹)',
          value: Math.round(analytics.overallSalesTotal),
          note: `Organic Share: ${analytics.organicSharePct.toFixed(2)}%`,
        },
        {
          label: 'Total Halo Multiplier',
          value: analytics.overallHaloMultiplier,
          note: `Blended ROAS: ${analytics.overallBlendedRoas.toFixed(2)}x`,
        },
        {
          label: 'Blended TACOS %',
          value: `${analytics.overallTacosPct.toFixed(2)}%`,
          note: `Net Funnel Spread (RPM - CPM): ₹${(analytics.overallRpm - analytics.overallCpm).toFixed(2)}`,
        },
        {
          label: 'Active States Mapped',
          value: analytics.geoPoints.length,
          note: `${analytics.categoryPoints.length} categories · ${analytics.campaignQuadrantPoints.length} campaigns`,
        },
      ],
      charts: [
        ...(analytics.geoTable.rows.length > 0
          ? [
              {
                sheetName: 'India_Geo_Growth_Map',
                title: 'India State Geo Growth & Whitespace Map',
                columns: analytics.geoTable.columns,
                rows: analytics.geoTable.rows,
                snapshot: geoSnap,
              },
            ]
          : []),
        ...(analytics.categoryMatrixTable.rows.length > 0
          ? [
              {
                sheetName: 'Category_TACOS_Leverage',
                title: 'Category Growth & TACOS Leverage Matrix',
                columns: analytics.categoryMatrixTable.columns,
                rows: analytics.categoryMatrixTable.rows,
                snapshot: catSnap,
              },
            ]
          : []),
        ...(analytics.funnelTable.rows.length > 0
          ? [
              {
                sheetName: 'Ad_Funnel_Spread',
                title: 'Ad Funnel Margin Spread (RPM vs CPM)',
                columns: analytics.funnelTable.columns,
                rows: analytics.funnelTable.rows,
                snapshot: funnelSnap,
              },
            ]
          : []),
        ...(analytics.campaignQuadrantTable.rows.length > 0
          ? [
              {
                sheetName: 'Campaign_Scale_Quadrant',
                title: 'Campaign Scale Quadrant Map',
                columns: analytics.campaignQuadrantTable.columns,
                rows: analytics.campaignQuadrantTable.rows,
                snapshot: quadSnap,
              },
            ]
          : []),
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
      ],
      tables: {
        India_Geo_Growth: analytics.geoTable.rows.length > 0 ? analytics.geoTable : null,
        Category_TACOS_Matrix:
          analytics.categoryMatrixTable.rows.length > 0 ? analytics.categoryMatrixTable : null,
        Ad_Funnel_Economics: analytics.funnelTable.rows.length > 0 ? analytics.funnelTable : null,
        Campaign_Scale_Quadrant:
          analytics.campaignQuadrantTable.rows.length > 0 ? analytics.campaignQuadrantTable : null,
        Organic_vs_Ad_Halo: analytics.haloTable.rows.length > 0 ? analytics.haloTable : null,
      },
    });

    triggerExcelDownload(
      bytes,
      `Growth_Matrix_Intelligence_${activeGrowthMonth.replace(/[^a-zA-Z0-9_-]+/g, '_')}.xlsx`
    );
  }, [analytics, activeGrowthMonth]);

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

  // Geometry 1: India State Topological Tile Map (7 cols x 6 rows)
  const geoByState = new Map<string, GeoGrowthPoint>();
  for (const g of analytics.geoPoints) {
    geoByState.set(g.state, g);
  }
  const maxGeoSales = Math.max(1, ...analytics.geoPoints.map((g) => g.grossSales));
  const tileW = 68;
  const tileH = 54;
  const tileGap = 8;
  const mapSvgW = 7 * (tileW + tileGap) + 12;
  const mapSvgH = 6 * (tileH + tileGap) + 16;

  // Geometry 2: Category TACOS Leverage Horizontal Chart
  const topCats = analytics.categoryPoints.slice(0, 10);
  const cRowH = 40;
  const cSvgW = 860;
  const cSvgH = Math.max(150, topCats.length * cRowH + 16);
  const cLblW = 195;
  const cStatW = 245;
  const cTrackW = cSvgW - cLblW - cStatW - 18;
  const maxCatVal = Math.max(
    1,
    ...topCats.map((c) => Math.max(c.overallSales, c.adSpends))
  );

  // Geometry 3: Ad Funnel RPM vs CPM Spread
  const funnelPts = analytics.funnelPoints;
  const fW = 540;
  const fH = 260;
  const fPadL = 56;
  const fPadR = 24;
  const fPadT = 26;
  const fPadB = 38;
  const fPlotW = fW - fPadL - fPadR;
  const fPlotH = fH - fPadT - fPadB;
  const maxRpmCpm = Math.max(50, ...funnelPts.map((p) => Math.max(p.rpm, p.cpm)));
  const fGroupW = funnelPts.length > 0 ? fPlotW / funnelPts.length : fPlotW;
  const fBarW = Math.min(26, Math.max(10, fGroupW * 0.28));

  // Geometry 4: Campaign Scale Quadrant Scatter Map
  const quadPts = analytics.campaignQuadrantPoints.slice(0, 45);
  const qW = 560;
  const qH = 260;
  const qPadL = 54;
  const qPadR = 24;
  const qPadT = 22;
  const qPadB = 36;
  const qPlotW = qW - qPadL - qPadR;
  const qPlotH = qH - qPadT - qPadB;
  const maxQuadSpend = Math.max(100, ...quadPts.map((c) => c.spends));
  const maxQuadRoas = Math.max(3, ...quadPts.map((c) => c.adRoas * 1.12));
  const medX = qPadL + (analytics.medianCampSpend / maxQuadSpend) * qPlotW;
  const medY = qPadT + qPlotH - (analytics.medianCampRoas / maxQuadRoas) * qPlotH;

  // Geometry 5: Organic vs Ad Sales + Halo Multiplier
  const haloPts = analytics.haloMonthlyPoints;
  const hW = 840;
  const hH = 280;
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

  return (
    <div ref={rootRef} className="tab-panel-animate space-y-6" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
      {/* Header & Local Period Filter */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-[#1D4ED8]" />
            <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
              Growth Matrix — Geo Whitespace Map, Category TACOS &amp; Funnel Leverage ({activeGrowthMonth})
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 mb-0">
            Cross-dataset growth intelligence linking State Demand &amp; Stock Cover, Category TACOS Efficiency, Ad Funnel Spread (RPM vs CPM), and Campaign Scale Quadrants.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2.5 shrink-0">
          {growthAvailableMonths.length > 0 && (
            <div className="w-44">
              <label className="form-label mb-1">Growth View Month</label>
              <select
                className="form-select"
                value={activeGrowthMonth}
                onChange={(e) => setGrowthMonth(e.target.value)}
              >
                <option value="All Months">All Months</option>
                {growthAvailableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button type="button" className="btn-primary shrink-0" onClick={handleRichExport}>
            <Download size={14} />
            <span>Download Growth Matrix (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Executive Brand Growth KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="kpi-card">
          <div className="kpi-label">Overall Revenue &amp; Organic Pull</div>
          <div className="kpi-value text-[#1E3A8A] tabular-nums inline-flex items-center">
            <span>₹{Math.round(analytics.overallSalesTotal).toLocaleString('en-US')}</span>
            <RoasTrendIndicator trend={analytics.overallSalesTrend} />
          </div>
          <div className="kpi-hint tabular-nums">
            Organic: ₹{Math.round(analytics.organicSalesTotal).toLocaleString('en-US')} ({analytics.organicSharePct.toFixed(1)}%)
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Halo Multiplier &amp; Blended ROAS</div>
          <div className="kpi-value text-[#1D4ED8] tabular-nums">
            {analytics.overallHaloMultiplier.toFixed(2)}x
          </div>
          <div className="kpi-hint tabular-nums">
            Blended ROAS: {analytics.overallBlendedRoas.toFixed(2)}x overall/ad spend
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Blended Brand TACOS</div>
          <div className="kpi-value text-[#0891B2] tabular-nums">
            {analytics.overallTacosPct.toFixed(2)}%
          </div>
          <div className="kpi-hint tabular-nums">
            Ad Funnel ATC Rate {analytics.overallAtcRatePct.toFixed(2)}% · ATC→Ord {analytics.overallCartToOrderPct.toFixed(1)}%
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Ad Yield Spread (RPM − CPM)</div>
          <div className="kpi-value text-[#0284C7] tabular-nums">
            ₹{(analytics.overallRpm - analytics.overallCpm).toFixed(2)}
          </div>
          <div className="kpi-hint tabular-nums">
            RPM ₹{analytics.overallRpm.toFixed(1)} vs CPM ₹{analytics.overallCpm.toFixed(1)} per 1K imp
          </div>
        </div>
      </div>

      {/* Section 1: Interactive India State Geo Growth & Whitespace Map */}
      {analytics.geoPoints.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7">
              <ChartExpandWrapper
                title="India Geo Demand & Whitespace Opportunity Map"
                subtitle="Click any state tile to inspect Sales Velocity, AOV, Warehouse Cover & Expansion Opportunity"
                headerRight={
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#1E3A8A]" /> Scale Hero
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#0284C7]" /> Whitespace
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#FFF7ED] border border-[#EA580C]" /> Stockout Risk
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#DBEAFE]" /> Emerging
                    </span>
                  </div>
                }
              >
                {({ isExpanded }) => (
                  <svg
                    viewBox={`0 0 ${mapSvgW} ${mapSvgH}`}
                    style={{
                      width: '100%',
                      maxWidth: isExpanded ? '820px' : '560px',
                      height: 'auto',
                      margin: '0 auto',
                      display: 'block',
                      fontFamily: 'Arial, Helvetica, sans-serif',
                    }}
                  >
                    {Object.entries(INDIA_STATE_GRID).map(([stName, pos]) => {
                      const pt = geoByState.get(stName);
                      const px = 6 + pos.x * (tileW + tileGap);
                      const py = 8 + pos.y * (tileH + tileGap);
                      const isSelected = activeGeoPoint?.state === stName;

                      let fill = '#F1F5F9';
                      let stroke = '#CBD5E1';
                      let codeColor = '#94A3B8';
                      let valColor = '#94A3B8';

                      if (pt) {
                        const intensity = pt.grossSales / maxGeoSales;
                        if (pt.opportunityStatus === 'Stockout Risk') {
                          fill = '#FFF7ED';
                          stroke = '#EA580C';
                          codeColor = '#9A3412';
                          valColor = '#C2410C';
                        } else if (pt.opportunityStatus === 'Scale Hero') {
                          fill = intensity > 0.5 ? '#1E3A8A' : '#1D4ED8';
                          stroke = '#1E3A8A';
                          codeColor = '#FFFFFF';
                          valColor = '#DBEAFE';
                        } else if (pt.opportunityStatus === 'Whitespace Opportunity') {
                          fill = '#0284C7';
                          stroke = '#0369A1';
                          codeColor = '#FFFFFF';
                          valColor = '#E0F2FE';
                        } else {
                          fill = '#DBEAFE';
                          stroke = '#93C5FD';
                          codeColor = '#1E3A8A';
                          valColor = '#1D4ED8';
                        }
                      }

                      return (
                        <g
                          key={stName}
                          onClick={() => pt && setSelectedStateName(pt.state)}
                          style={{ cursor: pt ? 'pointer' : 'default' }}
                        >
                          <title>
                            {pt
                              ? `${pt.state}: ₹${Math.round(pt.grossSales).toLocaleString('en-US')} (${pt.demandSharePct.toFixed(1)}%) · ${pt.opportunityStatus}`
                              : `${stName}: No activity`}
                          </title>
                          <rect
                            x={px}
                            y={py}
                            width={tileW}
                            height={tileH}
                            rx={8}
                            fill={fill}
                            stroke={isSelected ? '#0F172A' : stroke}
                            strokeWidth={isSelected ? 2.4 : 1.2}
                          />
                          <text
                            x={px + 8}
                            y={py + 19}
                            fill={codeColor}
                            fontSize="12"
                            fontWeight="700"
                          >
                            {pos.code}
                          </text>
                          <text
                            x={px + 8}
                            y={py + 35}
                            fill={valColor}
                            fontSize="10"
                            fontWeight="600"
                          >
                            {pt ? formatCompactInr(pt.grossSales) : '—'}
                          </text>
                          {pt && (
                            <text
                              x={px + tileW - 7}
                              y={py + 18}
                              textAnchor="end"
                              fill={valColor}
                              fontSize="9"
                              fontWeight="600"
                            >
                              {pt.demandSharePct.toFixed(0)}%
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                )}
              </ChartExpandWrapper>
            </div>

            {/* State Detail Inspector */}
            <div className="lg:col-span-5 surface-panel p-4 flex flex-col justify-between bg-[#F8FAFC]">
              {activeGeoPoint ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#0284C7] uppercase tracking-wider">
                        <MapIcon size={13} />
                        <span>State Growth Inspector</span>
                      </div>
                      <h4 className="font-display text-lg font-bold text-[#1E3A8A] mt-0.5 mb-0">
                        {activeGeoPoint.state}
                      </h4>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        activeGeoPoint.opportunityStatus === 'Stockout Risk'
                          ? 'text-orange-700'
                          : activeGeoPoint.opportunityStatus === 'Whitespace Opportunity'
                            ? 'text-[#0284C7]'
                            : 'text-[#1E3A8A]'
                      }`}
                    >
                      {activeGeoPoint.opportunityStatus}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-white border border-slate-200 rounded-lg p-3">
                      <div className="text-[11px] font-semibold text-slate-500">Gross Sales</div>
                      <div className="text-base font-bold text-[#1E3A8A] tabular-nums inline-flex items-center mt-0.5">
                        <span>₹{Math.round(activeGeoPoint.grossSales).toLocaleString('en-US')}</span>
                        <RoasTrendIndicator trend={activeGeoPoint.salesTrend} />
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                        {activeGeoPoint.demandSharePct.toFixed(2)}% of total demand
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-3">
                      <div className="text-[11px] font-semibold text-slate-500">Orders &amp; AOV</div>
                      <div className="text-base font-bold text-[#0891B2] tabular-nums mt-0.5">
                        ₹{activeGeoPoint.aov.toFixed(2)} AOV
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                        {activeGeoPoint.orders.toLocaleString('en-US')} orders · {activeGeoPoint.units.toLocaleString('en-US')} units
                      </div>
                    </div>

                    {analytics.hasInventoryData && (
                      <div className="bg-white border border-slate-200 rounded-lg p-3">
                        <div className="text-[11px] font-semibold text-slate-500">Local Sellable Stock</div>
                        <div className="text-base font-bold text-slate-800 tabular-nums mt-0.5">
                          {activeGeoPoint.sellable.toLocaleString('en-US')} units
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          Cover: {activeGeoPoint.regionalDoh !== null ? `${activeGeoPoint.regionalDoh.toFixed(1)} days` : '—'}
                        </div>
                      </div>
                    )}

                    {analytics.hasAdRegionSignal && (
                      <div className="bg-white border border-slate-200 rounded-lg p-3">
                        <div className="text-[11px] font-semibold text-slate-500">Regional Ad Spend &amp; ROAS</div>
                        <div className="text-base font-bold text-[#1D4ED8] tabular-nums mt-0.5">
                          {activeGeoPoint.adRoas.toFixed(2)}x ROAS
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          Spend: ₹{Math.round(activeGeoPoint.adSpends).toLocaleString('en-US')}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-600 leading-relaxed">
                    <strong className="text-[#1E3A8A]">Growth Play: </strong>
                    {activeGeoPoint.opportunityStatus === 'Stockout Risk'
                      ? 'Demand share outpaces local inventory cover. Prioritize hub replenishment before scaling ad bids here.'
                      : activeGeoPoint.opportunityStatus === 'Whitespace Opportunity'
                        ? 'Above-average basket AOV / rising MoM velocity with headroom to expand regional share.'
                        : activeGeoPoint.opportunityStatus === 'Scale Hero'
                          ? 'Core revenue anchor with strong market density — defend top-shelf visibility and steady replenishment.'
                          : 'Early seed state — test localized hero SKUs and track repeat velocity before locking inventory.'}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <DataTable table={analytics.geoTable} />
        </div>
      )}

      {/* Section 2: Cross-Dataset Category Growth x TACOS Leverage Matrix */}
      {analytics.categoryPoints.length > 0 && (
        <div className="space-y-4">
          <ChartExpandWrapper
            title="Category Growth & TACOS Leverage Matrix"
            subtitle="Cross-joins Total Category Sales with Category Ad Spend to expose Organic Engines vs Margin-Watch Categories"
            headerRight={
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8]" /> Overall Sales
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0891B2]" /> Ad Spend
                </span>
              </div>
            }
          >
            {({ isExpanded }) => (
              <svg
                viewBox={`0 0 ${cSvgW} ${cSvgH}`}
                style={{
                  width: '100%',
                  minWidth: '560px',
                  height: isExpanded
                    ? `${Math.max(320, topCats.length * 46)}px`
                    : `${Math.max(200, topCats.length * 38)}px`,
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                {topCats.map((cat, idx) => {
                  const yTop = 8 + idx * cRowH;
                  const sW = cat.overallSales > 0 ? Math.max(3, (cat.overallSales / maxCatVal) * cTrackW) : 0;
                  const aW = cat.adSpends > 0 ? Math.max(3, (cat.adSpends / maxCatVal) * cTrackW) : 0;
                  const playColor =
                    cat.strategyBucket === 'Margin Watch'
                      ? '#B91C1C'
                      : cat.strategyBucket === 'Organic Engine'
                        ? '#0891B2'
                        : '#1D4ED8';

                  return (
                    <g key={cat.category}>
                      <line
                        x1={0}
                        y1={yTop + cRowH - 2}
                        x2={cSvgW}
                        y2={yTop + cRowH - 2}
                        stroke="#E2E8F0"
                        strokeWidth={1}
                      />
                      <text x={4} y={yTop + 14} fill="#1E3A8A" fontSize="11" fontWeight="700">
                        {cat.category.length > 24 ? `${cat.category.slice(0, 22)}…` : cat.category}
                      </text>
                      <text x={4} y={yTop + 28} fill={playColor} fontSize="9.5" fontWeight="700">
                        {cat.strategyBucket}
                      </text>

                      <rect
                        x={cLblW}
                        y={yTop + 7}
                        width={cTrackW}
                        height={9}
                        rx={4.5}
                        fill="#EFF6FF"
                      />
                      {sW > 0 && (
                        <rect
                          x={cLblW}
                          y={yTop + 7}
                          width={sW}
                          height={9}
                          rx={4.5}
                          fill="#1D4ED8"
                        />
                      )}

                      <rect
                        x={cLblW}
                        y={yTop + 20}
                        width={cTrackW}
                        height={7}
                        rx={3.5}
                        fill="#ECFEFF"
                      />
                      {aW > 0 && (
                        <rect
                          x={cLblW}
                          y={yTop + 20}
                          width={aW}
                          height={7}
                          rx={3.5}
                          fill="#0891B2"
                        />
                      )}

                      <text
                        x={cSvgW - 4}
                        y={yTop + 15}
                        textAnchor="end"
                        fill="#0F172A"
                        fontSize="10.5"
                        fontWeight="700"
                      >
                        {formatCompactInr(cat.overallSales)} · TACOS {cat.tacosPct.toFixed(1)}%
                      </text>
                      <text
                        x={cSvgW - 4}
                        y={yTop + 29}
                        textAnchor="end"
                        fill="#64748B"
                        fontSize="9.5"
                      >
                        Org {cat.organicSharePct.toFixed(0)}% · ROAS {cat.adRoas.toFixed(2)}x · Halo {cat.haloRatio.toFixed(1)}x
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </ChartExpandWrapper>

          <DataTable table={analytics.categoryMatrixTable} />
        </div>
      )}

      {/* Section 3: Ad Funnel Spread & Campaign Scale Quadrant */}
      {analytics.hasAdData && (funnelPts.length > 0 || quadPts.length > 0) && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {funnelPts.length > 0 && (
              <ChartExpandWrapper
                title="Ad Funnel Margin Spread (RPM vs CPM per 1K Imp)"
                subtitle="Compares Revenue earned per 1,000 Impressions (RPM) against Cost per 1,000 Impressions (CPM)"
                headerRight={
                  <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-700">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#0891B2]" /> RPM ₹
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#94A3B8]" /> CPM ₹
                    </span>
                  </div>
                }
              >
                {({ isExpanded }) => (
                  <svg
                    viewBox={`0 0 ${fW} ${fH}`}
                    style={{
                      width: '100%',
                      height: isExpanded ? '360px' : '250px',
                      fontFamily: 'Arial, Helvetica, sans-serif',
                    }}
                  >
                    {[0, 0.33, 0.67, 1].map((t) => {
                      const y = fPadT + fPlotH - t * fPlotH;
                      return (
                        <g key={t}>
                          <line
                            x1={fPadL}
                            y1={y}
                            x2={fW - fPadR}
                            y2={y}
                            stroke="#E2E8F0"
                            strokeDasharray={t === 0 ? undefined : '3,3'}
                          />
                          <text
                            x={fPadL - 8}
                            y={y}
                            textAnchor="end"
                            dominantBaseline="middle"
                            fill="#64748B"
                            fontSize="9.5"
                          >
                            ₹{Math.round(maxRpmCpm * t)}
                          </text>
                        </g>
                      );
                    })}

                    {funnelPts.map((p, idx) => {
                      const cx = fPadL + idx * fGroupW + fGroupW / 2;
                      const rpmH = Math.max(2, (p.rpm / maxRpmCpm) * fPlotH);
                      const cpmH = Math.max(2, (p.cpm / maxRpmCpm) * fPlotH);
                      return (
                        <g key={p.month}>
                          <rect
                            x={cx - fBarW - 2}
                            y={fPadT + fPlotH - rpmH}
                            width={fBarW}
                            height={rpmH}
                            rx={3}
                            fill="#0891B2"
                          />
                          <rect
                            x={cx + 2}
                            y={fPadT + fPlotH - cpmH}
                            width={fBarW}
                            height={cpmH}
                            rx={3}
                            fill="#94A3B8"
                          />
                          <text
                            x={cx}
                            y={fPadT + fPlotH + 15}
                            textAnchor="middle"
                            fill="#475569"
                            fontSize="10"
                            fontWeight="600"
                          >
                            {p.month}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </ChartExpandWrapper>
            )}

            {quadPts.length > 0 && (
              <ChartExpandWrapper
                title="Campaign Scale Quadrant Map (Spend vs ROAS)"
                subtitle="Crosshairs mark median Campaign Spend & ROAS — spot Hidden Gems to fund & Margin Drains to optimize"
                footer={
                  hoveredCamp ? (
                    <div className="mt-2 px-3 py-1.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#1E3A8A] flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                      <strong>{hoveredCamp.campaign}</strong>
                      <span>[{hoveredCamp.quadrant}]</span>
                      <span>Spend: ₹{Math.round(hoveredCamp.spends).toLocaleString('en-US')}</span>
                      <span>Sales: ₹{Math.round(hoveredCamp.adSales).toLocaleString('en-US')}</span>
                      <span>ROAS: {hoveredCamp.adRoas.toFixed(2)}x</span>
                      <span>
                        MVP: {hoveredCamp.avgMvp !== null ? formatMvpValue(hoveredCamp.avgMvp) : '—'}
                      </span>
                    </div>
                  ) : (
                    <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5">
                      <Target size={12} className="text-[#1D4ED8]" />
                      <span>Hover any bubble to inspect Campaign Quadrant, ROAS &amp; Avg MVP</span>
                    </div>
                  )
                }
              >
                {({ isExpanded }) => (
                  <svg
                    viewBox={`0 0 ${qW} ${qH}`}
                    style={{
                      width: '100%',
                      height: isExpanded ? '360px' : '250px',
                      fontFamily: 'Arial, Helvetica, sans-serif',
                    }}
                  >
                    <rect
                      x={qPadL}
                      y={qPadT}
                      width={qPlotW}
                      height={qPlotH}
                      fill="#F8FAFC"
                      stroke="#E2E8F0"
                    />
                    {/* Median Crosshairs */}
                    <line
                      x1={medX}
                      y1={qPadT}
                      x2={medX}
                      y2={qPadT + qPlotH}
                      stroke="#94A3B8"
                      strokeDasharray="4,4"
                    />
                    <line
                      x1={qPadL}
                      y1={medY}
                      x2={qPadL + qPlotW}
                      y2={medY}
                      stroke="#94A3B8"
                      strokeDasharray="4,4"
                    />

                    {/* Quadrant Corner Labels */}
                    <text x={qPadL + 8} y={qPadT + 14} fill="#0284C7" fontSize="9.5" fontWeight="700">
                      Hidden Gems
                    </text>
                    <text
                      x={qPadL + qPlotW - 8}
                      y={qPadT + 14}
                      textAnchor="end"
                      fill="#1E3A8A"
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      Scale Stars
                    </text>
                    <text
                      x={qPadL + qPlotW - 8}
                      y={qPadT + qPlotH - 8}
                      textAnchor="end"
                      fill="#B91C1C"
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      Margin Drain
                    </text>

                    {/* Axis labels */}
                    <text x={qPadL - 6} y={qPadT + 8} textAnchor="end" fill="#64748B" fontSize="9">
                      {maxQuadRoas.toFixed(1)}x
                    </text>
                    <text x={qPadL - 6} y={qPadT + qPlotH} textAnchor="end" fill="#64748B" fontSize="9">
                      0x
                    </text>
                    <text
                      x={qPadL + qPlotW}
                      y={qPadT + qPlotH + 16}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="9.5"
                    >
                      Spend → {formatCompactInr(maxQuadSpend)}
                    </text>
                    <text x={qPadL} y={qPadT + qPlotH + 16} fill="#64748B" fontSize="9.5">
                      ₹0
                    </text>

                    {quadPts.map((pt) => {
                      const cx = qPadL + (pt.spends / maxQuadSpend) * qPlotW;
                      const cy = qPadT + qPlotH - (Math.min(pt.adRoas, maxQuadRoas) / maxQuadRoas) * qPlotH;
                      const fill =
                        pt.quadrant === 'Scale Star'
                          ? '#1E3A8A'
                          : pt.quadrant === 'Hidden Gem'
                            ? '#0284C7'
                            : pt.quadrant === 'Margin Drain'
                              ? '#DC2626'
                              : '#64748B';
                      const isHov = hoveredCamp?.campaign === pt.campaign;

                      return (
                        <circle
                          key={pt.campaign}
                          cx={cx}
                          cy={cy}
                          r={isHov ? 7 : 5}
                          fill={fill}
                          fillOpacity={0.85}
                          stroke="#FFFFFF"
                          strokeWidth={1.3}
                          onMouseEnter={() => setHoveredCamp(pt)}
                          onMouseLeave={() => setHoveredCamp(null)}
                          style={{ cursor: 'pointer' }}
                        />
                      );
                    })}
                  </svg>
                )}
              </ChartExpandWrapper>
            )}
          </div>

          {analytics.funnelTable.rows.length > 0 && <DataTable table={analytics.funnelTable} />}
          {analytics.campaignQuadrantTable.rows.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#1E3A8A] mb-2">
                <TrendingUp size={15} className="text-[#1D4ED8]" />
                <span>Campaign Quadrant Strategy Breakdown ({activeGrowthMonth})</span>
              </div>
              <DataTable table={analytics.campaignQuadrantTable} />
            </div>
          )}
        </div>
      )}

      {/* Section 4: Organic vs Ad Revenue Decomposition & Halo Multiplier */}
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
                  <span>TACOS: {hovHalo.tacosPct.toFixed(2)}%</span>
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
                  height: isExpanded ? '400px' : '275px',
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
                      <rect
                        x={gx}
                        y={hPadT + hPlotH - adH}
                        width={hBarW}
                        height={Math.max(1.5, adH)}
                        fill="#1D4ED8"
                        rx={2}
                      />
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
    </div>
  );
};
