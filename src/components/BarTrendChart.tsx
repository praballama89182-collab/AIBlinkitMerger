import React, { useMemo, useState } from 'react';
import type { RankedEntityBar, TrendPoint } from '../utils/analytics';
import { ChartExpandWrapper } from './ChartExpandWrapper';

function formatCompactInr(val: number): string {
  if (val >= 1_000_000) return `₹${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `₹${(val / 1_000).toFixed(2)}K`;
  return `₹${Math.round(val)}`;
}

function formatCompactCount(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(2)}K`;
  return `${Math.round(val)}`;
}

// Cool-Base Color Wheel Palette (Sapphire -> Cyan-Teal -> Sky Periwinkle -> Indigo)
const COLOR_SPENDS = '#1D4ED8'; // Cobalt / Sapphire Blue
const COLOR_AD_SALES = '#0891B2'; // Ocean Cyan-Teal
const COLOR_OV_SALES = '#7DD3FC'; // Airy Ice-Sky Blue
const COLOR_ROAS_LINE = '#4F46E5'; // Crisp Cool Indigo
const COLOR_MA_LINE = '#0284C7'; // Cerulean Moving Avg
const COLOR_ACOS = '#2563EB';
const COLOR_TACOS = '#0EA5E9';

type TrendViewMode = 'revenue' | 'efficiency' | 'volume';

interface TrendComboChartProps {
  title: string;
  subtitle?: string;
  data: TrendPoint[];
  showOverallSales?: boolean;
}

export const TrendComboChart: React.FC<TrendComboChartProps> = ({
  title,
  subtitle,
  data,
  showOverallSales = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<TrendViewMode>('revenue');

  const avgRoas = useMemo(() => {
    if (!data || data.length === 0) return 0;
    const totalSpends = data.reduce((s, d) => s + d.spends, 0);
    const totalSales = data.reduce((s, d) => s + d.adSales, 0);
    return totalSpends > 0 ? totalSales / totalSpends : 0;
  }, [data]);

  const movingAvgRoas = useMemo(() => {
    return data.map((_, idx) => {
      const start = Math.max(0, idx - 2);
      const slice = data.slice(start, idx + 1);
      const sum = slice.reduce((acc, pt) => acc + pt.adRoas, 0);
      return slice.length > 0 ? sum / slice.length : 0;
    });
  }, [data]);

  if (!data || data.length === 0) {
    return null;
  }

  const width = 880;
  const height = 310;
  const padLeft = 72;
  const padRight = 58;
  const padTop = 28;
  const padBottom = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const hasOv = showOverallSales && data.some((d) => d.overallSales > 0);
  const maxMoney = Math.max(
    1,
    ...data.map((d) => Math.max(d.spends, d.adSales, hasOv ? d.overallSales : 0))
  );
  const maxRoas = Math.max(1, ...data.map((d) => d.adRoas), avgRoas);
  const maxPct = Math.max(
    5,
    ...data.map((d) => Math.max(d.acos, hasOv ? d.tacos : 0))
  );
  const maxOrders = Math.max(1, ...data.map((d) => d.orders));
  const maxImpr = Math.max(1, ...data.map((d) => d.impressions));

  const groupW = plotW / data.length;
  const numBars = hasOv ? 3 : 2;
  const barW = Math.min(20, Math.max(3.5, (groupW * 0.56) / numBars));
  const barGap = data.length > 20 ? 1.5 : 3;
  const groupInnerW = barW * numBars + (numBars - 1) * barGap;

  const yTicks = [0, 0.33, 0.67, 1];
  const labelStride = data.length > 22 ? 3 : data.length > 13 ? 2 : 1;

  const roasPoints = data
    .map((d, i) => {
      const cx = padLeft + i * groupW + groupW / 2;
      const cy = padTop + plotH - (d.adRoas / maxRoas) * plotH;
      return `${cx},${cy}`;
    })
    .join(' ');

  const maRoasPoints = movingAvgRoas
    .map((val, i) => {
      const cx = padLeft + i * groupW + groupW / 2;
      const cy = padTop + plotH - (val / maxRoas) * plotH;
      return `${cx},${cy}`;
    })
    .join(' ');

  const acosPoints = data
    .map((d, i) => {
      const cx = padLeft + i * groupW + groupW / 2;
      const cy = padTop + plotH - (d.acos / maxPct) * plotH;
      return `${cx},${cy}`;
    })
    .join(' ');

  const tacosPoints = data
    .map((d, i) => {
      const cx = padLeft + i * groupW + groupW / 2;
      const cy = padTop + plotH - (d.tacos / maxPct) * plotH;
      return `${cx},${cy}`;
    })
    .join(' ');

  const imprPoints = data
    .map((d, i) => {
      const cx = padLeft + i * groupW + groupW / 2;
      const cy = padTop + plotH - (d.impressions / maxImpr) * plotH;
      return `${cx},${cy}`;
    })
    .join(' ');

  const avgRoasY = padTop + plotH - (avgRoas / maxRoas) * plotH;
  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  const modeSelector = (
    <div className="inline-flex items-center rounded-lg bg-[#F1F5F9] border border-slate-200 p-0.5">
      {[
        { id: 'revenue' as const, label: 'Spend & Sales' },
        { id: 'efficiency' as const, label: 'ACOS / TACOS' },
        { id: 'volume' as const, label: 'Orders & Impr.' },
      ].map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => setViewMode(m.id)}
          className={`px-2.5 py-1 rounded-md text-[11px] font-bold border-0 cursor-pointer transition-colors ${
            viewMode === m.id
              ? 'bg-[#1D4ED8] text-white'
              : 'bg-transparent text-slate-600 hover:text-[#1E3A8A]'
          }`}
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        >
          {m.label}
        </button>
      ))}
    </div>
  );

  const legend = (
    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 mb-2">
      {viewMode === 'revenue' && (
        <>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: COLOR_SPENDS }} />
            Spends
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: COLOR_AD_SALES }} />
            Ad Sales
          </span>
          {hasOv && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm border border-[#38BDF8] inline-block"
                style={{ backgroundColor: COLOR_OV_SALES }}
              />
              Overall Sales
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: COLOR_ROAS_LINE }} />
            Ad ROAS (x)
          </span>
          {data.length > 2 && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3.5 border-t-2 border-dashed inline-block"
                style={{ borderColor: COLOR_MA_LINE }}
              />
              3P Avg ROAS
            </span>
          )}
        </>
      )}

      {viewMode === 'efficiency' && (
        <>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: COLOR_ACOS }} />
            ACOS (%)
          </span>
          {hasOv && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: COLOR_TACOS }} />
              TACOS (%)
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: COLOR_ROAS_LINE }} />
            Ad ROAS (x)
          </span>
        </>
      )}

      {viewMode === 'volume' && (
        <>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: COLOR_AD_SALES }} />
            Ad Orders
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: COLOR_SPENDS }} />
            Impressions
          </span>
        </>
      )}
    </div>
  );

  const hoverBar = hovered && (
    <div
      className="mt-2.5 px-3.5 py-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#1E3A8A] flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums selectable-text"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      <strong>{hovered.label}</strong>
      <span>Spends: ₹{Math.round(hovered.spends).toLocaleString('en-US')}</span>
      <span>Ad Sales: ₹{Math.round(hovered.adSales).toLocaleString('en-US')}</span>
      {hasOv && <span>Overall Sales: ₹{Math.round(hovered.overallSales).toLocaleString('en-US')}</span>}
      <span>Ad ROAS: {hovered.adRoas.toFixed(2)}x</span>
      <span>ACOS: {hovered.acos.toFixed(2)}%</span>
      {hasOv && <span>TACOS: {hovered.tacos.toFixed(2)}%</span>}
      <span>Orders: {Math.round(hovered.orders).toLocaleString('en-US')}</span>
      <span>Impressions: {Math.round(hovered.impressions).toLocaleString('en-US')}</span>
    </div>
  );

  return (
    <ChartExpandWrapper
      title={title}
      subtitle={subtitle}
      headerRight={modeSelector}
      footer={hoverBar}
    >
      {({ isExpanded }) => (
        <div>
          {legend}
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{
              width: '100%',
              minWidth: '560px',
              height: isExpanded ? '430px' : '295px',
              fontFamily: 'Arial, Helvetica, sans-serif',
            }}
          >
            {yTicks.map((t) => {
              const y = padTop + plotH - t * plotH;
              const leftLabel =
                viewMode === 'revenue'
                  ? formatCompactInr(maxMoney * t)
                  : viewMode === 'efficiency'
                    ? `${(maxPct * t).toFixed(2)}%`
                    : formatCompactCount(maxOrders * t);
              const rightLabel =
                viewMode === 'volume'
                  ? formatCompactCount(maxImpr * t)
                  : `${(maxRoas * t).toFixed(2)}x`;

              return (
                <g key={t}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray={t === 0 ? undefined : '4,4'}
                  />
                  <text
                    x={padLeft - 10}
                    y={y}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fill="#64748B"
                    fontSize="10"
                  >
                    {leftLabel}
                  </text>
                  <text
                    x={width - padRight + 10}
                    y={y}
                    textAnchor="start"
                    dominantBaseline="middle"
                    fill="#4338CA"
                    fontSize="10"
                  >
                    {rightLabel}
                  </text>
                </g>
              );
            })}

            {/* Period Avg ROAS Reference Line */}
            {viewMode !== 'volume' && avgRoas > 0 && (
              <g pointerEvents="none">
                <line
                  x1={padLeft}
                  y1={avgRoasY}
                  x2={width - padRight}
                  y2={avgRoasY}
                  stroke="#93C5FD"
                  strokeWidth={1.2}
                  strokeDasharray="6,4"
                />
                <text
                  x={width - padRight - 4}
                  y={Math.max(padTop + 10, avgRoasY - 5)}
                  textAnchor="end"
                  fill="#1D4ED8"
                  fontSize="9.5"
                  fontWeight="700"
                >
                  Avg ROAS {avgRoas.toFixed(2)}x
                </text>
              </g>
            )}

            {/* Hover bands & primary bars */}
            {data.map((d, i) => {
              const groupStart = padLeft + i * groupW + (groupW - groupInnerW) / 2;
              const isHov = hoveredIdx === i;
              const showLabel = isHov || i % labelStride === 0 || i === data.length - 1;

              const spendsH = (d.spends / maxMoney) * plotH;
              const adSalesH = (d.adSales / maxMoney) * plotH;
              const ovSalesH = hasOv ? (d.overallSales / maxMoney) * plotH : 0;
              const singleBarW = Math.min(24, Math.max(5, groupW * 0.44));
              const ordH = (d.orders / maxOrders) * plotH;

              return (
                <g
                  key={`${d.label}-${i}`}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={padLeft + i * groupW}
                    y={padTop}
                    width={groupW}
                    height={plotH}
                    fill={isHov ? '#EFF6FF' : 'transparent'}
                    rx={4}
                  />

                  {viewMode === 'revenue' && (
                    <>
                      <rect
                        x={groupStart}
                        y={padTop + plotH - spendsH}
                        width={barW}
                        height={Math.max(1.5, spendsH)}
                        rx={2.5}
                        fill={COLOR_SPENDS}
                        opacity={hoveredIdx !== null && !isHov ? 0.55 : 1}
                      />
                      <rect
                        x={groupStart + barW + barGap}
                        y={padTop + plotH - adSalesH}
                        width={barW}
                        height={Math.max(1.5, adSalesH)}
                        rx={2.5}
                        fill={COLOR_AD_SALES}
                        opacity={hoveredIdx !== null && !isHov ? 0.55 : 1}
                      />
                      {hasOv && (
                        <rect
                          x={groupStart + (barW + barGap) * 2}
                          y={padTop + plotH - ovSalesH}
                          width={barW}
                          height={Math.max(1.5, ovSalesH)}
                          rx={2.5}
                          fill={COLOR_OV_SALES}
                          opacity={hoveredIdx !== null && !isHov ? 0.55 : 1}
                        />
                      )}
                    </>
                  )}

                  {viewMode === 'volume' && (
                    <rect
                      x={padLeft + i * groupW + (groupW - singleBarW) / 2}
                      y={padTop + plotH - ordH}
                      width={singleBarW}
                      height={Math.max(1.5, ordH)}
                      rx={3}
                      fill={COLOR_AD_SALES}
                      opacity={hoveredIdx !== null && !isHov ? 0.55 : 1}
                    />
                  )}

                  {showLabel && (
                    <text
                      x={padLeft + i * groupW + groupW / 2}
                      y={padTop + plotH + 18}
                      textAnchor="middle"
                      fill={isHov ? '#1D4ED8' : '#64748B'}
                      fontWeight={isHov ? '700' : '500'}
                      fontSize={data.length > 16 ? '9.5' : '10.5'}
                    >
                      {d.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Lines per viewMode */}
            {viewMode === 'revenue' && data.length > 1 && (
              <>
                {data.length > 2 && (
                  <polyline
                    fill="none"
                    stroke={COLOR_MA_LINE}
                    strokeWidth={1.8}
                    strokeDasharray="5,4"
                    strokeLinejoin="round"
                    points={maRoasPoints}
                    pointerEvents="none"
                  />
                )}
                <polyline
                  fill="none"
                  stroke={COLOR_ROAS_LINE}
                  strokeWidth={2.2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={roasPoints}
                  pointerEvents="none"
                />
                {data.map((d, i) => {
                  const cx = padLeft + i * groupW + groupW / 2;
                  const cy = padTop + plotH - (d.adRoas / maxRoas) * plotH;
                  const isHov = hoveredIdx === i;
                  if (data.length > 18 && !isHov && i % 2 !== 0) return null;
                  return (
                    <circle
                      key={`pt-rev-${i}`}
                      cx={cx}
                      cy={cy}
                      r={isHov ? 5 : 3}
                      fill={COLOR_ROAS_LINE}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                      pointerEvents="none"
                    />
                  );
                })}
              </>
            )}

            {viewMode === 'efficiency' && data.length > 1 && (
              <>
                <polyline
                  fill="none"
                  stroke={COLOR_ACOS}
                  strokeWidth={2.4}
                  strokeLinejoin="round"
                  points={acosPoints}
                  pointerEvents="none"
                />
                {hasOv && (
                  <polyline
                    fill="none"
                    stroke={COLOR_TACOS}
                    strokeWidth={2.2}
                    strokeDasharray="5,3"
                    strokeLinejoin="round"
                    points={tacosPoints}
                    pointerEvents="none"
                  />
                )}
                <polyline
                  fill="none"
                  stroke={COLOR_ROAS_LINE}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  points={roasPoints}
                  pointerEvents="none"
                />
                {data.map((d, i) => {
                  const cx = padLeft + i * groupW + groupW / 2;
                  const acosY = padTop + plotH - (d.acos / maxPct) * plotH;
                  const tacosY = padTop + plotH - (d.tacos / maxPct) * plotH;
                  const isHov = hoveredIdx === i;
                  return (
                    <g key={`pt-eff-${i}`} pointerEvents="none">
                      <circle cx={cx} cy={acosY} r={isHov ? 5 : 3.2} fill={COLOR_ACOS} stroke="#FFFFFF" strokeWidth={1.4} />
                      {hasOv && (
                        <circle cx={cx} cy={tacosY} r={isHov ? 5 : 3} fill={COLOR_TACOS} stroke="#FFFFFF" strokeWidth={1.4} />
                      )}
                    </g>
                  );
                })}
              </>
            )}

            {viewMode === 'volume' && data.length > 1 && (
              <>
                <polyline
                  fill="none"
                  stroke={COLOR_SPENDS}
                  strokeWidth={2.4}
                  strokeLinejoin="round"
                  points={imprPoints}
                  pointerEvents="none"
                />
                {data.map((d, i) => {
                  const cx = padLeft + i * groupW + groupW / 2;
                  const cy = padTop + plotH - (d.impressions / maxImpr) * plotH;
                  const isHov = hoveredIdx === i;
                  return (
                    <circle
                      key={`pt-vol-${i}`}
                      cx={cx}
                      cy={cy}
                      r={isHov ? 5 : 3}
                      fill={COLOR_SPENDS}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                      pointerEvents="none"
                    />
                  );
                })}
              </>
            )}
          </svg>
        </div>
      )}
    </ChartExpandWrapper>
  );
};

interface RankedHorizontalBarChartProps {
  title: string;
  subtitle?: string;
  items: RankedEntityBar[];
}

export const RankedHorizontalBarChart: React.FC<RankedHorizontalBarChartProps> = ({
  title,
  subtitle,
  items,
}) => {
  const [sortBy, setSortBy] = useState<'spends' | 'sales' | 'roas'>('spends');

  const sortedVisible = useMemo(() => {
    if (!items || items.length === 0) return [];
    const copy = [...items];
    copy.sort((a, b) => {
      if (sortBy === 'sales') return b.sales - a.sales;
      if (sortBy === 'roas') return b.roas - a.roas;
      return b.spends - a.spends;
    });
    return copy.slice(0, 10);
  }, [items, sortBy]);

  if (!items || items.length === 0) {
    return null;
  }

  const maxVal = Math.max(1, ...sortedVisible.map((x) => Math.max(x.spends, x.sales)));

  const headerRight = (
    <div className="inline-flex items-center rounded-lg bg-[#F1F5F9] border border-slate-200 p-0.5">
      {[
        { id: 'spends' as const, label: 'By Spends' },
        { id: 'sales' as const, label: 'By Ad Sales' },
        { id: 'roas' as const, label: 'By ROAS' },
      ].map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => setSortBy(opt.id)}
          className={`px-2 py-1 rounded-md text-[11px] font-bold border-0 cursor-pointer transition-colors ${
            sortBy === opt.id
              ? 'bg-[#1D4ED8] text-white'
              : 'bg-transparent text-slate-600 hover:text-[#1E3A8A]'
          }`}
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );

  // Also compute SVG geometry inside ChartExpandWrapper so Excel image capture produces crisp horizontal bars!
  const hasMvp = sortedVisible.some((x) => x.avgMvp !== null);
  const rowH = 34;
  const svgW = 660;
  const svgH = Math.max(160, sortedVisible.length * rowH + 20);
  const labelW = 205;
  const metricW = hasMvp ? 210 : 155;
  const trackW = svgW - labelW - metricW - 20;

  return (
    <ChartExpandWrapper title={title} subtitle={subtitle} headerRight={headerRight}>
      {({ isExpanded }) => (
        <div>
          <div className="flex items-center gap-4 text-xs text-slate-700 mb-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: COLOR_SPENDS }} />
              Spends
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: COLOR_AD_SALES }} />
              Ad Sales
            </span>
          </div>

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            style={{
              width: '100%',
              minWidth: '460px',
              height: isExpanded ? `${Math.max(340, sortedVisible.length * 42)}px` : `${Math.max(240, sortedVisible.length * 32)}px`,
              fontFamily: 'Arial, Helvetica, sans-serif',
            }}
          >
            {sortedVisible.map((item, idx) => {
              const yTop = 10 + idx * rowH;
              const spendW = Math.max(3, (item.spends / maxVal) * trackW);
              const salesW = Math.max(3, (item.sales / maxVal) * trackW);
              const shortLbl =
                item.label.length > 26 ? `${item.label.slice(0, 24)}…` : item.label;

              return (
                <g key={`${item.label}-${idx}`}>
                  <line
                    x1={0}
                    y1={yTop + rowH - 2}
                    x2={svgW}
                    y2={yTop + rowH - 2}
                    stroke="#F1F5F9"
                    strokeWidth={1}
                  />
                  <text
                    x={4}
                    y={yTop + 17}
                    fill="#1E293B"
                    fontSize="10.5"
                    fontWeight="700"
                    dominantBaseline="middle"
                  >
                    {idx + 1}. {shortLbl}
                  </text>

                  {/* Track 1: Spends */}
                  <rect
                    x={labelW}
                    y={yTop + 5}
                    width={trackW}
                    height={8}
                    rx={4}
                    fill="#EFF6FF"
                  />
                  <rect
                    x={labelW}
                    y={yTop + 5}
                    width={spendW}
                    height={8}
                    rx={4}
                    fill={COLOR_SPENDS}
                  />

                  {/* Track 2: Sales */}
                  <rect
                    x={labelW}
                    y={yTop + 16}
                    width={trackW}
                    height={8}
                    rx={4}
                    fill="#ECFEFF"
                  />
                  <rect
                    x={labelW}
                    y={yTop + 16}
                    width={salesW}
                    height={8}
                    rx={4}
                    fill={COLOR_AD_SALES}
                  />

                  <text
                    x={svgW - 4}
                    y={yTop + 17}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fill="#334155"
                    fontSize="10"
                    fontWeight="600"
                  >
                    ₹{Math.round(item.spends).toLocaleString('en-US')}
                    {item.avgMvp !== null
                      ? ` (MVP ${
                          Math.abs(Math.round((item.avgMvp + Number.EPSILON) * 10) / 10 - Math.round(item.avgMvp)) < 1e-6
                            ? Math.round(item.avgMvp)
                            : (Math.round((item.avgMvp + Number.EPSILON) * 10) / 10).toFixed(1)
                        })`
                      : ''}{' '}
                    · ₹
                    {Math.round(item.sales).toLocaleString('en-US')} ({item.roas.toFixed(2)}x)
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </ChartExpandWrapper>
  );
};
