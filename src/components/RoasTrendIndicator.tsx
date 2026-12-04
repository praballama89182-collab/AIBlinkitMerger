import React from 'react';
import type { RoasTrendMeta } from '../types/analytics';

interface RoasTrendIndicatorProps {
  trend: RoasTrendMeta | null | undefined;
}

function formatTrendNum(val: number, isInteger?: boolean): string {
  if (isInteger) {
    return Math.round(val).toLocaleString('en-US');
  }
  return Math.abs(val) >= 1000
    ? val.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : val.toFixed(2);
}

export const RoasTrendIndicator: React.FC<RoasTrendIndicatorProps> = ({ trend }) => {
  if (!trend) return null;

  const isUp = trend.dir === 'up';
  const sign = trend.delta > 0 ? '+' : '';
  const pct =
    trend.pctChange !== undefined
      ? trend.pctChange
      : trend.prevRoas > 0
        ? ((trend.currRoas - trend.prevRoas) / trend.prevRoas) * 100
        : null;
  const hasPct = pct !== null && Number.isFinite(pct) && Math.abs(pct) >= 0.05;
  const pctText = hasPct ? `${pct! > 0 ? '+' : ''}${pct!.toFixed(1)}%` : '';

  const tooltip = `${trend.currMonth}: ${formatTrendNum(trend.currRoas, trend.isIntegerMetric)} vs ${trend.prevMonth}: ${formatTrendNum(trend.prevRoas, trend.isIntegerMetric)} (${sign}${formatTrendNum(trend.delta, trend.isIntegerMetric)}${pctText ? `, ${pctText}` : ''})`;

  return (
    <span
      title={tooltip}
      aria-label={tooltip}
      className="inline-flex items-center justify-center ml-1 align-middle select-none pointer-events-none"
      style={{ verticalAlign: 'middle' }}
    >
      <svg
        width="8.5"
        height="8.5"
        viewBox="0 0 10 10"
        aria-hidden="true"
        className="shrink-0"
      >
        {isUp ? (
          <path d="M5 1.25L9.2 8.25H0.8L5 1.25Z" fill="#16A34A" />
        ) : (
          <path d="M5 8.75L0.8 1.75H9.2L5 8.75Z" fill="#DC2626" />
        )}
      </svg>
      {hasPct && (
        <span
          aria-hidden="true"
          className="ml-0.5 font-normal tabular-nums leading-none select-none"
          style={{
            fontSize: '8.5px',
            color: '#94A3B8',
            opacity: 0.72,
          }}
        >
          {pctText}
        </span>
      )}
    </span>
  );
};
