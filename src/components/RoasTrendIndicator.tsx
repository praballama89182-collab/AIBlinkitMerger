import React from 'react';
import type { RoasTrendMeta } from '../types/analytics';

interface RoasTrendIndicatorProps {
  trend: RoasTrendMeta | null | undefined;
}

export const RoasTrendIndicator: React.FC<RoasTrendIndicatorProps> = ({ trend }) => {
  if (!trend) return null;

  const isUp = trend.dir === 'up';
  const sign = trend.delta > 0 ? '+' : '';
  const tooltip = `${trend.currMonth}: ${trend.currRoas.toFixed(2)} vs ${trend.prevMonth}: ${trend.prevRoas.toFixed(2)} (${sign}${trend.delta.toFixed(2)})`;

  return (
    <span
      title={tooltip}
      aria-label={tooltip}
      className="inline-flex items-center justify-center ml-1 align-middle select-none"
      style={{ verticalAlign: 'middle' }}
    >
      <svg
        width="9"
        height="9"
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
