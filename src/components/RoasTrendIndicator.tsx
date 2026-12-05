import React from 'react';
import type { RoasTrendMeta } from '../types/analytics';

interface RoasTrendIndicatorProps {
  trend: RoasTrendMeta | null | undefined;
}

function formatTrendNum(
  val: number,
  isInteger?: boolean,
  isOneDecimal?: boolean
): string {
  if (isInteger) {
    return Math.round(val).toLocaleString('en-US');
  }
  if (isOneDecimal) {
    const rounded = Math.round((val + Number.EPSILON) * 10) / 10;
    return Math.abs(rounded - Math.round(rounded)) < 1e-6
      ? String(Math.round(rounded))
      : rounded.toFixed(1);
  }
  return Math.abs(val) >= 1000
    ? val.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : val.toFixed(2);
}

export const RoasTrendIndicator: React.FC<RoasTrendIndicatorProps> = ({ trend }) => {
  if (!trend) return null;

  const isUp = trend.dir === 'up';
  const sign = trend.delta > 0 ? '+' : '';
  const currFmt = formatTrendNum(trend.currRoas, trend.isIntegerMetric, trend.isOneDecimalMetric);
  const prevFmt = formatTrendNum(trend.prevRoas, trend.isIntegerMetric, trend.isOneDecimalMetric);
  const deltaFmt = formatTrendNum(trend.delta, trend.isIntegerMetric, trend.isOneDecimalMetric);
  const rankNote = trend.isInverseRank ? (isUp ? ' · Rank improved' : ' · Rank dropped') : '';
  const tooltip = `${trend.currMonth}: ${currFmt} vs ${trend.prevMonth}: ${prevFmt} (${sign}${deltaFmt}${rankNote})`;

  return (
    <span
      title={tooltip}
      aria-label={tooltip}
      className="inline-flex items-center justify-center ml-0.5 align-middle select-none pointer-events-none shrink-0"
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
    </span>
  );
};
