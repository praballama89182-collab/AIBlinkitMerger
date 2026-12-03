import React from 'react';
import type { AnyTable } from '../types/analytics';
import { formatDashboardValue } from '../utils/analytics';

interface DataTableProps {
  table: AnyTable;
  highlightRegionRows?: boolean;
  maxRows?: number;
}

export const DataTable: React.FC<DataTableProps> = ({
  table,
  highlightRegionRows = false,
  maxRows,
}) => {
  if (!table || table.rows.length === 0) {
    return null;
  }

  if (table.kind === 'multi') {
    const displayRows = maxRows ? table.rows.slice(0, maxRows) : table.rows;
    return (
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th rowSpan={2} className="data-th-primary data-sticky-col" style={{ textAlign: 'left' }}>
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
    );
  }

  const displayRows = maxRows ? table.rows.slice(0, maxRows) : table.rows;
  const firstCol = table.columns[0];

  return (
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
  );
};
