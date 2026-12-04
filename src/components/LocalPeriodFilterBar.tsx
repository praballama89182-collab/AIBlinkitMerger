import React from 'react';
import { Calendar, RotateCcw } from 'lucide-react';
import type { AdRow } from '../types/analytics';
import { formatDateYmd } from '../utils/parsers';

export interface DateBounds {
  min: string;
  max: string;
}

export function getAdDateBounds(adRows: AdRow[]): DateBounds | null {
  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const r of adRows) {
    if (!r._date_dt) continue;
    const ms = r._date_dt.getTime();
    if (!Number.isFinite(ms)) continue;
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
  }
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) return null;
  const min = formatDateYmd(new Date(minMs)) || '';
  const max = formatDateYmd(new Date(maxMs)) || '';
  return min && max ? { min, max } : null;
}

export function filterAdRowsByLocalPeriod(
  adRows: AdRow[],
  selectedMonths: string[] | null,
  startDate: string,
  endDate: string
): AdRow[] {
  let out = adRows;
  if (selectedMonths && selectedMonths.length > 0) {
    const allowed = new Set(selectedMonths);
    out = out.filter((r) => allowed.has(r.Month));
  }
  if (startDate || endDate) {
    out = out.filter((r) => {
      if (!r._date_dt) return false;
      const dStr = formatDateYmd(r._date_dt);
      if (!dStr) return false;
      if (startDate && dStr < startDate) return false;
      if (endDate && dStr > endDate) return false;
      return true;
    });
  }
  return out;
}

export function formatLocalPeriodLabel(
  selectedMonths: string[] | null,
  startDate: string,
  endDate: string,
  dateBounds: DateBounds | null
): string {
  let monthPart = 'All Months';
  if (selectedMonths && selectedMonths.length > 0) {
    if (selectedMonths.length <= 2) {
      monthPart = selectedMonths.join(' + ');
    } else {
      monthPart = `${selectedMonths.length} Months (${selectedMonths[0].slice(0, 3)}–${selectedMonths[selectedMonths.length - 1].slice(0, 3)})`;
    }
  }
  if (startDate || endDate) {
    const s = startDate || dateBounds?.min || 'Start';
    const e = endDate || dateBounds?.max || 'End';
    return `${monthPart} · ${s} to ${e}`;
  }
  return monthPart;
}

interface LocalPeriodFilterBarProps {
  availableMonths: string[];
  selectedMonths: string[] | null;
  onSelectedMonthsChange: (next: string[] | null) => void;
  dateBounds: DateBounds | null;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  scopeLabel?: string;
}

export const LocalPeriodFilterBar: React.FC<LocalPeriodFilterBarProps> = ({
  availableMonths,
  selectedMonths,
  onSelectedMonthsChange,
  dateBounds,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  scopeLabel = 'Independent Month & Date Filter (does not affect Overall KPIs)',
}) => {
  const activeSet =
    selectedMonths && selectedMonths.length > 0
      ? new Set(selectedMonths.filter((m) => availableMonths.includes(m)))
      : null;
  const isAllMonths = !activeSet || activeSet.size === 0 || activeSet.size === availableMonths.length;
  const hasCustomDates = Boolean(startDate || endDate);
  const periodSummary = formatLocalPeriodLabel(
    isAllMonths ? null : Array.from(activeSet!),
    startDate,
    endDate,
    dateBounds
  );

  const handleToggleMonth = (month: string) => {
    if (isAllMonths) {
      // Single click from All Months isolates that single month immediately
      onSelectedMonthsChange([month]);
      return;
    }
    const next = new Set(activeSet);
    if (next.has(month)) {
      next.delete(month);
    } else {
      next.add(month);
    }
    if (next.size === 0 || next.size === availableMonths.length) {
      onSelectedMonthsChange(null);
    } else {
      // Preserve chronological order
      onSelectedMonthsChange(availableMonths.filter((m) => next.has(m)));
    }
  };

  const handleResetAll = () => {
    onSelectedMonthsChange(null);
    onStartDateChange('');
    onEndDateChange('');
  };

  if (availableMonths.length === 0 && !dateBounds) {
    return null;
  }

  return (
    <div
      className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3.5 space-y-3"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#1E3A8A]">
          <Calendar size={14} className="text-[#1D4ED8] shrink-0" />
          <span>{scopeLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[11px] font-bold text-[#1D4ED8] tabular-nums">
            Showing: {periodSummary}
          </span>
          {(!isAllMonths || hasCustomDates) && (
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-white border border-slate-200 text-slate-600 hover:border-[#1D4ED8] hover:text-[#1E3A8A] cursor-pointer transition-colors"
            >
              <RotateCcw size={11} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        {availableMonths.length > 0 && (
          <div className="lg:col-span-7">
            <label className="form-label mb-1">
              Month(s) — click one or toggle multiple
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectedMonthsChange(null)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold border cursor-pointer transition-colors ${
                  isAllMonths
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-[#1D4ED8]/60 hover:text-[#1E3A8A]'
                }`}
              >
                All Months
              </button>
              {availableMonths.map((m) => {
                const selected = !isAllMonths && activeSet!.has(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleToggleMonth(m)}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold border cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-[#1D4ED8]/60 hover:text-[#1E3A8A]'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {dateBounds && (
          <div className={availableMonths.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'}>
            <label className="form-label mb-1">Custom Date Range</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                className="form-input"
                value={startDate || dateBounds.min}
                min={dateBounds.min}
                max={endDate || dateBounds.max}
                onChange={(e) => onStartDateChange(e.target.value)}
              />
              <span className="text-xs text-slate-500 shrink-0">to</span>
              <input
                type="date"
                className="form-input"
                value={endDate || dateBounds.max}
                min={startDate || dateBounds.min}
                max={dateBounds.max}
                onChange={(e) => onEndDateChange(e.target.value)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
