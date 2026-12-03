import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { AnyTable } from '../types/analytics';
import { formatDashboardValue, tableToTSV } from '../utils/analytics';

interface DataTableProps {
  table: AnyTable;
  highlightRegionRows?: boolean;
  maxRows?: number;
}

export function copyTextSafe(text: string): Promise<boolean> {
  if (typeof window !== 'undefined' && window.navigator?.clipboard?.writeText) {
    return window.navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const DataTable: React.FC<DataTableProps> = ({
  table,
  highlightRegionRows = false,
  maxRows,
}) => {
  const [copied, setCopied] = useState(false);

  if (!table || table.rows.length === 0) {
    return null;
  }

  const handleCopyTable = async () => {
    const tsv = tableToTSV(table);
    const ok = await copyTextSafe(tsv);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  if (table.kind === 'multi') {
    const displayRows = maxRows ? table.rows.slice(0, maxRows) : table.rows;
    return (
      <div className="mb-3">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-xs text-slate-500 tabular-nums">
            {displayRows.length.toLocaleString('en-US')} rows · Drag-select or copy in Arial
          </span>
          <button
            type="button"
            onClick={handleCopyTable}
            className="btn-secondary"
            style={{ minHeight: '30px', padding: '4px 10px', fontSize: '12px' }}
          >
            {copied ? <Check size={13} className="text-[#0284C7]" /> : <Copy size={13} />}
            <span>{copied ? 'Copied Table' : 'Copy Table'}</span>
          </button>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th
                  rowSpan={2}
                  className="data-th-primary data-sticky-col"
                  style={{ textAlign: 'left' }}
                >
                  {table.indexName}
                </th>
                {table.months.map((month) => {
                  const span = table.columns.filter((c) => c.month === month).length;
                  return (
                    <th key={month} colSpan={span} className="data-th-primary">
                      {month}
                    </th>
                  );
                })}
              </tr>
              <tr>
                {table.columns.map((col) => (
                  <th key={col.key} className="data-th-secondary">
                    {col.metric}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row, idx) => {
                const isGrandTotal = ['grand total', 'aggregate / average'].includes(
                  row.indexValue.trim().toLowerCase()
                );
                return (
                  <tr key={idx} className={isGrandTotal ? 'data-row-total' : ''}>
                    <td
                      className={`data-sticky-col data-td-index ${isGrandTotal ? 'data-row-total' : ''}`}
                      style={{ textAlign: 'left', fontWeight: isGrandTotal ? 700 : 600 }}
                    >
                      {row.indexValue}
                    </td>
                    {table.columns.map((col) => (
                      <td key={col.key} className="data-td tabular-nums">
                        {formatDashboardValue(row.values[col.key], col.metric)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const displayRows = maxRows ? table.rows.slice(0, maxRows) : table.rows;
  const firstCol = table.columns[0];

  return (
    <div className="mb-3">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs text-slate-500 tabular-nums">
          {displayRows.length.toLocaleString('en-US')} rows · Selectable in Arial
        </span>
        <button
          type="button"
          onClick={handleCopyTable}
          className="btn-secondary"
          style={{ minHeight: '30px', padding: '4px 10px', fontSize: '12px' }}
        >
          {copied ? <Check size={13} className="text-[#0284C7]" /> : <Copy size={13} />}
          <span>{copied ? 'Copied Table' : 'Copy Table'}</span>
        </button>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {table.columns.map((col, idx) => (
                <th
                  key={col}
                  className="data-th"
                  style={idx === 0 && highlightRegionRows ? { textAlign: 'left' } : undefined}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row, rIdx) => {
              const firstVal = firstCol ? String(row[firstCol] ?? '').trim() : '';
              const firstLow = firstVal.toLowerCase();
              const isTotal =
                firstLow === 'grand total' ||
                firstLow === 'aggregate / average' ||
                firstLow.startsWith('aggregate');

              let rowClass = '';
              let firstCellExtra: React.CSSProperties = {};
              if (highlightRegionRows) {
                if (firstVal.startsWith('📍')) {
                  rowClass = 'data-row-region';
                  firstCellExtra = { textAlign: 'left', fontWeight: 700 };
                } else if (firstVal.startsWith('🏙️')) {
                  rowClass = 'data-row-city';
                  firstCellExtra = { textAlign: 'left', fontWeight: 650 };
                } else if (firstVal === 'Grand Total') {
                  rowClass = 'data-row-total';
                  firstCellExtra = { textAlign: 'left', fontWeight: 700 };
                } else if (firstVal.startsWith('▸')) {
                  firstCellExtra = { textAlign: 'left', fontWeight: 600, color: '#0F172A' };
                } else if (firstVal.startsWith('•')) {
                  firstCellExtra = { textAlign: 'left', color: '#475569' };
                }
              } else if (isTotal) {
                rowClass = 'data-row-total';
              }

              return (
                <tr key={rIdx} className={rowClass}>
                  {table.columns.map((col, cIdx) => (
                    <td
                      key={col}
                      className="data-td tabular-nums"
                      style={cIdx === 0 ? firstCellExtra : undefined}
                    >
                      {formatDashboardValue(row[col], col)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
