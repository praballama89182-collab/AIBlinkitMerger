import React, { useState } from 'react';
import type { PieDatum } from '../types/analytics';
import { ChartExpandWrapper } from './ChartExpandWrapper';

interface PieChartCardProps {
  title: string;
  data: PieDatum[];
  palette: string[];
  showOutsideLabels?: boolean;
  isVariation?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArcSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const sweep = endAngle - startAngle;
  if (sweep >= 359.999) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
  }
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = sweep <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export const PieChartCard: React.FC<PieChartCardProps> = ({
  title,
  data,
  palette,
  showOutsideLabels = false,
  isVariation = true,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return null;
  }

  const total = data.reduce((s, d) => s + d.value, 0);
  const cx = showOutsideLabels ? 240 : 140;
  const cy = 145;
  const radius = showOutsideLabels ? 95 : 112;
  const viewBox = showOutsideLabels ? '0 0 480 300' : '0 0 280 290';

  let currentAngle = 0;
  const slices = data.map((d, idx) => {
    const angle = total > 0 ? (d.value / total) * 360 : 0;
    const startAngle = currentAngle;
    const endAngle = currentAngle + angle;
    const midAngle = startAngle + angle / 2;
    currentAngle = endAngle;
    return {
      ...d,
      idx,
      color: palette[idx % palette.length],
      startAngle,
      endAngle,
      midAngle,
    };
  });

  const hovered = hoveredIdx !== null ? slices[hoveredIdx] : null;

  return (
    <ChartExpandWrapper title={title}>
      {({ isExpanded }) => (
        <div
          className={`flex gap-4 items-center relative ${
            showOutsideLabels ? 'flex-col' : 'flex-col sm:flex-row'
          }`}
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        >
          <div
            className="relative w-full"
            style={{ maxWidth: showOutsideLabels || isExpanded ? '100%' : '250px' }}
          >
            <svg
              viewBox={viewBox}
              style={{
                width: '100%',
                height: isExpanded
                  ? '390px'
                  : showOutsideLabels
                    ? '290px'
                    : '240px',
                overflow: 'visible',
                fontFamily: 'Arial, Helvetica, sans-serif',
              }}
            >
              {slices.map((s) => {
                const isHov = hoveredIdx === s.idx;
                const offset = isHov ? 5 : 0;
                const shift = polarToCartesian(0, 0, offset, s.midAngle);
                const labelPos = polarToCartesian(cx, cy, radius * 0.65, s.midAngle);
                const outerStart = polarToCartesian(cx, cy, radius + 3, s.midAngle);
                const outerEnd = polarToCartesian(cx, cy, radius + 20, s.midAngle);
                const isRight = outerEnd.x >= cx;

                return (
                  <g
                    key={s.idx}
                    transform={`translate(${shift.x}, ${shift.y})`}
                    onMouseEnter={() => setHoveredIdx(s.idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    style={{
                      cursor: 'pointer',
                      transition: 'transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                  >
                    <path
                      d={describeArcSlice(cx, cy, radius, s.startAngle, s.endAngle)}
                      fill={s.color}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                      opacity={hoveredIdx !== null && !isHov ? 0.78 : 1}
                    />
                    {!showOutsideLabels && s.percent >= 5 && (
                      <text
                        x={labelPos.x}
                        y={labelPos.y}
                        fill={
                          ['#7DD3FC', '#93C5FD', '#BAE6FD', '#38BDF8', '#60A5FA'].includes(
                            s.color.toUpperCase()
                          )
                            ? '#0F172A'
                            : '#FFFFFF'
                        }
                        fontSize="10"
                        fontWeight="700"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        pointerEvents="none"
                      >
                        {s.percent.toFixed(2)}%
                      </text>
                    )}
                    {showOutsideLabels && s.percent >= 4 && (
                      <g pointerEvents="none">
                        <polyline
                          points={`${outerStart.x},${outerStart.y} ${outerEnd.x},${outerEnd.y} ${
                            outerEnd.x + (isRight ? 12 : -12)
                          },${outerEnd.y}`}
                          fill="none"
                          stroke={s.color}
                          strokeWidth={1}
                        />
                        <text
                          x={outerEnd.x + (isRight ? 15 : -15)}
                          y={outerEnd.y}
                          fill="#1E3A8A"
                          fontSize="9.5"
                          fontWeight="600"
                          textAnchor={isRight ? 'start' : 'end'}
                          dominantBaseline="middle"
                        >
                          {`${
                            s.label.length > 22 ? `${s.label.slice(0, 20)}…` : s.label
                          }: ₹${Math.round(s.value).toLocaleString('en-US')} (${s.percent.toFixed(2)}%)`}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>

            {hovered && (
              <div className="absolute top-2 right-2 bg-[#1E3A8A]/95 text-white px-3 py-2 rounded-lg text-xs leading-relaxed pointer-events-none z-10 shadow-md max-w-[240px] tabular-nums border border-[#93C5FD]/50">
                <div>
                  <span className="text-[#7DD3FC]">{isVariation ? 'Variant:' : 'City:'}</span>{' '}
                  <span className="font-semibold">{hovered.label}</span>
                </div>
                <div>
                  <span className="text-slate-300">Sales:</span>{' '}
                  <span className="font-semibold">
                    ₹
                    {hovered.value.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-slate-300">Orders:</span>{' '}
                  <span className="font-semibold">{hovered.orders.toLocaleString('en-US')}</span>
                </div>
                {hovered.units !== undefined && (
                  <div>
                    <span className="text-slate-300">Units:</span>{' '}
                    <span className="font-semibold">{hovered.units.toLocaleString('en-US')}</span>
                  </div>
                )}
                <div>
                  <span className="text-slate-300">AOV:</span>{' '}
                  <span className="font-semibold">
                    ₹
                    {hovered.aov.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-slate-300">Share:</span>{' '}
                  <span className="font-semibold">{hovered.percent.toFixed(2)}%</span>
                </div>
              </div>
            )}
          </div>

          {!showOutsideLabels && (
            <div className="flex-1 w-full max-h-[250px] overflow-y-auto flex flex-col gap-1.5 text-xs text-slate-700 tabular-nums">
              {slices.map((s) => (
                <div
                  key={s.idx}
                  onMouseEnter={() => setHoveredIdx(s.idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className={`flex items-center gap-2 cursor-pointer py-0.5 ${
                    hoveredIdx === s.idx ? 'font-semibold text-slate-900' : 'font-normal'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="truncate">
                    {s.label} ({s.percent.toFixed(2)}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </ChartExpandWrapper>
  );
};
