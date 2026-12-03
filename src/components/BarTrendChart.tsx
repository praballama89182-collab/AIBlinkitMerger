import React, { useState } from 'react';
import type { RankedEntityBar, TrendPoint } from '../utils/analytics';

function formatCompactInr(val: number): string {
  if (val >= 1_000_000) return `₹${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `₹${(val / 1_000).toFixed(1)}K`;
  return `₹${Math.round(val)}`;
}

// Color-wheel harmonious palette paired with Blinkit Yellow & Green (no black)
const COLOR_SPENDS = '#2563EB'; // Royal Blue (cool contrast to yellow/green)
const COLOR_AD_SALES = '#0C831F'; // Blinkit Green
const COLOR_OV_SALES = '#EAB308'; // Blinkit Gold-Yellow
const COLOR_ROAS_LINE = '#EA580C'; // Warm Coral-Orange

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

  const width = 760;
  const height = 280;
  const padLeft = 64;
  const padRight = 46;
  const padTop = 24;
  const padBottom = 38;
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
  const barW = Math.min(22, Math.max(4, (groupW * 0.72) / numBars));
  const groupInnerW = barW * numBars + (numBars - 1) * 2;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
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
      className="bg-white border border-zinc-200 rounded-xl p-4 relative selectable-text"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div>
          <div className="text-sm font-bold text-[#14532D]">{title}</div>
          {subtitle && <div className="text-xs text-zinc-500 mt-0.5">{subtitle}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-700">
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
                className="w-2.5 h-2.5 rounded-sm border border-[#CA8A04] inline-block"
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
          style={{ width: '100%', minWidth: '520px', height: '270px', fontFamily: 'Arial, sans-serif' }}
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
                  strokeDasharray={t === 0 ? undefined : '3,3'}
                />
                <text
                  x={padLeft - 8}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fill="#475569"
                  fontSize="10"
                >
                  {formatCompactInr(maxMoney * t)}
                </text>
                <text
                  x={width - padRight + 8}
                  y={y}
                  textAnchor="start"
                  dominantBaseline="middle"
                  fill="#C2410C"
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
                  fill={isHov ? '#FEF9E7' : 'transparent'}
                />
                <rect
                  x={groupStart}
                  y={padTop + plotH - spendsH}
                  width={barW}
                  height={Math.max(1, spendsH)}
                  rx={2.5}
                  fill={COLOR_SPENDS}
                  opacity={hoveredIdx !== null && !isHov ? 0.8 : 1}
                />
                <rect
                  x={groupStart + barW + 2}
                  y={padTop + plotH - adSalesH}
                  width={barW}
                  height={Math.max(1, adSalesH)}
                  rx={2.5}
                  fill={COLOR_AD_SALES}
                  opacity={hoveredIdx !== null && !isHov ? 0.8 : 1}
                />
                {hasOv && (
                  <rect
                    x={groupStart + (barW + 2) * 2}
                    y={padTop + plotH - ovSalesH}
                    width={barW}
                    height={Math.max(1, ovSalesH)}
                    rx={2.5}
                    fill={COLOR_OV_SALES}
                    opacity={hoveredIdx !== null && !isHov ? 0.8 : 1}
                  />
                )}
                <text
                  x={padLeft + i * groupW + groupW / 2}
                  y={padTop + plotH + 16}
                  textAnchor="middle"
                  fill={isHov ? '#0C831F' : '#475569'}
                  fontWeight={isHov ? '700' : '500'}
                  fontSize={data.length > 16 ? '9' : '10.5'}
                >
                  {d.label}
                </text>
              </g>
            );
          })}

          {data.length > 1 && (
            <polyline
              fill="none"
              stroke={COLOR_ROAS_LINE}
              strokeWidth={2.2}
              points={roasPoints}
              pointerEvents="none"
            />
          )}
          {data.map((d, i) => {
            const cx = padLeft + i * groupW + groupW / 2;
            const cy = padTop + plotH - (d.adRoas / maxRoas) * plotH;
            return (
              <circle
                key={`pt-${i}`}
                cx={cx}
                cy={cy}
                r={hoveredIdx === i ? 4.8 : 3.2}
                fill={COLOR_ROAS_LINE}
                stroke="#FFFFFF"
                strokeWidth={1.3}
                pointerEvents="none"
              />
            );
          })}
        </svg>

        {hovered && (
          <div
            className="mt-2 px-3 py-2 rounded-lg bg-[#FEF9E7] border border-[#E5B72F]/60 text-xs text-[#14532D] flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums selectable-text"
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

  const maxVal = Math.max(1, ...items.map((x) => Math.max(x.spends, x.sales)));

  return (
    <div
      className="bg-white border border-zinc-200 rounded-xl p-4 selectable-text"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div>
          <div className="text-sm font-bold text-[#14532D]">{title}</div>
          {subtitle && <div className="text-xs text-zinc-500 mt-0.5">{subtitle}</div>}
        </div>
        <div className="flex items-center gap-3 text-xs text-zinc-700">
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

      <div className="space-y-2.5">
        {items.map((item, idx) => {
          const spendPct = Math.min(100, (item.spends / maxVal) * 100);
          const salesPct = Math.min(100, (item.sales / maxVal) * 100);
          return (
            <div key={`${item.label}-${idx}`} className="text-xs">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-semibold text-zinc-800 truncate" title={item.label}>
                  {idx + 1}. {item.label}
                </span>
                <span className="text-zinc-600 tabular-nums shrink-0">
                  ₹{Math.round(item.spends).toLocaleString('en-US')} / ₹
                  {Math.round(item.sales).toLocaleString('en-US')} · {item.roas.toFixed(2)}x ROAS
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full bg-[#EFF6FF] rounded overflow-hidden">
                  <div
                    className="h-full rounded transition-all duration-300"
                    style={{ width: `${Math.max(1, spendPct)}%`, backgroundColor: COLOR_SPENDS }}
                  />
                </div>
                <div className="h-2 w-full bg-[#ECFDF3] rounded overflow-hidden">
                  <div
                    className="h-full rounded transition-all duration-300"
                    style={{ width: `${Math.max(1, salesPct)}%`, backgroundColor: COLOR_AD_SALES }}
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
