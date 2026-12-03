import React, { useState } from 'react';
import type { RankedEntityBar, TrendPoint } from '../utils/analytics';

function formatCompactInr(val: number): string {
  if (val >= 1_000_000) return `₹${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `₹${(val / 1_000).toFixed(1)}K`;
  return `₹${Math.round(val)}`;
}

// Cool-Base Color Wheel Palette (Sapphire -> Cyan-Teal -> Sky Periwinkle -> Indigo)
const COLOR_SPENDS = '#1D4ED8'; // Cobalt / Sapphire Blue
const COLOR_AD_SALES = '#0891B2'; // Ocean Cyan-Teal (cool analogous neighbor)
const COLOR_OV_SALES = '#7DD3FC'; // Airy Ice-Sky Blue
const COLOR_ROAS_LINE = '#4F46E5'; // Crisp Cool Indigo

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

  if (!data || data.length === 0) {
    return null;
  }

  const width = 840;
  const height = 290;
  const padLeft = 66;
  const padRight = 50;
  const padTop = 26;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const hasOv = showOverallSales && data.some((d) => d.overallSales > 0);
  const maxMoney = Math.max(
    1,
    ...data.map((d) => Math.max(d.spends, d.adSales, hasOv ? d.overallSales : 0))
  );
  const maxRoas = Math.max(1, ...data.map((d) => d.adRoas));

  const groupW = plotW / data.length;
  const numBars = hasOv ? 3 : 2;
  // Give generous breathing room between bar groups so bars never feel clustered
  const barW = Math.min(20, Math.max(3.5, (groupW * 0.56) / numBars));
  const barGap = data.length > 20 ? 1.5 : 3;
  const groupInnerW = barW * numBars + (numBars - 1) * barGap;

  // Cleaner 4 horizontal gridlines instead of 5
  const yTicks = [0, 0.33, 0.67, 1];
  const labelStride = data.length > 20 ? 3 : data.length > 13 ? 2 : 1;

  const roasPoints = data
    .map((d, i) => {
      const cx = padLeft + i * groupW + groupW / 2;
      const cy = padTop + plotH - (d.adRoas / maxRoas) * plotH;
      return `${cx},${cy}`;
    })
    .join(' ');

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div
      className="bg-white border border-slate-200 rounded-xl p-5 relative selectable-text"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div>
          <div className="text-sm font-bold text-[#1E3A8A]">{title}</div>
          {subtitle && <div className="text-xs text-slate-500 mt-0.5">{subtitle}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm inline-block"
              style={{ backgroundColor: COLOR_SPENDS }}
            />
            Spends
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm inline-block"
              style={{ backgroundColor: COLOR_AD_SALES }}
            />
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
            <span
              className="w-3 h-0.5 inline-block"
              style={{ backgroundColor: COLOR_ROAS_LINE }}
            />
            Ad ROAS (x)
          </span>
        </div>
      </div>

      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: '100%', minWidth: '540px', height: '280px', fontFamily: 'Arial, sans-serif' }}
        >
          {yTicks.map((t) => {
            const y = padTop + plotH - t * plotH;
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
                  {formatCompactInr(maxMoney * t)}
                </text>
                <text
                  x={width - padRight + 10}
                  y={y}
                  textAnchor="start"
                  dominantBaseline="middle"
                  fill="#4338CA"
                  fontSize="10"
                >
                  {(maxRoas * t).toFixed(1)}x
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const groupStart = padLeft + i * groupW + (groupW - groupInnerW) / 2;
            const spendsH = (d.spends / maxMoney) * plotH;
            const adSalesH = (d.adSales / maxMoney) * plotH;
            const ovSalesH = hasOv ? (d.overallSales / maxMoney) * plotH : 0;
            const isHov = hoveredIdx === i;
            const showLabel = isHov || i % labelStride === 0 || i === data.length - 1;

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

          {data.length > 1 && (
            <polyline
              fill="none"
              stroke={COLOR_ROAS_LINE}
              strokeWidth={2.2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={roasPoints}
              pointerEvents="none"
            />
          )}
          {data.map((d, i) => {
            const cx = padLeft + i * groupW + groupW / 2;
            const cy = padTop + plotH - (d.adRoas / maxRoas) * plotH;
            const isHov = hoveredIdx === i;
            if (data.length > 18 && !isHov && i % 2 !== 0) return null;
            return (
              <circle
                key={`pt-${i}`}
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
        </svg>

        {hovered && (
          <div
            className="mt-2.5 px-3.5 py-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#1E3A8A] flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums selectable-text"
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
          >
            <strong>{hovered.label}</strong>
            <span>Spends: ₹{Math.round(hovered.spends).toLocaleString('en-US')}</span>
            <span>Ad Sales: ₹{Math.round(hovered.adSales).toLocaleString('en-US')}</span>
            {hasOv && (
              <span>Overall Sales: ₹{Math.round(hovered.overallSales).toLocaleString('en-US')}</span>
            )}
            <span>Ad ROAS: {hovered.adRoas.toFixed(2)}x</span>
            <span>ACOS: {hovered.acos.toFixed(2)}%</span>
            {hasOv && <span>TACOS: {hovered.tacos.toFixed(2)}%</span>}
          </div>
        )}
      </div>
    </div>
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
  if (!items || items.length === 0) {
    return null;
  }

  // Show top 8 cleanly spaced rows so horizontal charts remain airy and readable
  const visibleItems = items.slice(0, 8);
  const maxVal = Math.max(1, ...visibleItems.map((x) => Math.max(x.spends, x.sales)));

  return (
    <div
      className="bg-white border border-slate-200 rounded-xl p-5 selectable-text"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div>
          <div className="text-sm font-bold text-[#1E3A8A]">{title}</div>
          {subtitle && <div className="text-xs text-slate-500 mt-0.5">{subtitle}</div>}
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm inline-block"
              style={{ backgroundColor: COLOR_SPENDS }}
            />
            Spends
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm inline-block"
              style={{ backgroundColor: COLOR_AD_SALES }}
            />
            Ad Sales
          </span>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {visibleItems.map((item, idx) => {
          const spendPct = Math.min(100, (item.spends / maxVal) * 100);
          const salesPct = Math.min(100, (item.sales / maxVal) * 100);
          return (
            <div key={`${item.label}-${idx}`} className="py-2.5 first:pt-0 last:pb-0 text-xs">
              <div className="flex items-center justify-between gap-3 mb-1.5">
                <span className="font-semibold text-slate-800 truncate" title={item.label}>
                  {idx + 1}. {item.label}
                </span>
                <span className="text-slate-600 tabular-nums shrink-0">
                  ₹{Math.round(item.spends).toLocaleString('en-US')} · ₹
                  {Math.round(item.sales).toLocaleString('en-US')} ({item.roas.toFixed(2)}x)
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-full bg-[#EFF6FF] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(1.5, spendPct)}%`, backgroundColor: COLOR_SPENDS }}
                  />
                </div>
                <div className="h-2.5 w-full bg-[#ECFEFF] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(1.5, salesPct)}%`, backgroundColor: COLOR_AD_SALES }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
