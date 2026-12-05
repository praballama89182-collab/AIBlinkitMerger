import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Copy, X } from 'lucide-react';
import type { AnyTable, DataRow, MultiIndexPivotTable, RoasTrendMeta } from '../types/analytics';
import { formatDashboardValue, round2 } from '../utils/analytics';
import {
  buildExcelHtmlTable,
  buildExcelTsv,
  copyGridToExcel,
  copyTextSafe,
  type GridCopyCell,
  stripUiSigns,
  stripUiSignsMultiline,
} from '../utils/clipboardCopy';
import { RoasTrendIndicator } from './RoasTrendIndicator';

export { copyTextSafe };

type MultiIndexRow = MultiIndexPivotTable['rows'][number];

interface DataTableProps {
  table: AnyTable;
  highlightRegionRows?: boolean;
  maxRows?: number;
}

type SortDir = 'desc' | 'asc';

interface SortConfig {
  key: string;
  dir: SortDir;
}

type GridCell = GridCopyCell;

async function copyFormattedGrid(
  rows: Array<Array<GridCell | null>>,
  headerRowCount = 0
): Promise<boolean> {
  return copyGridToExcel(rows, headerRowCount);
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function parseSortableValue(
  raw: unknown
): { kind: 'num' | 'date' | 'text'; num?: number; text?: string } | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { kind: 'num', num: raw } : null;
  }
  if (typeof raw === 'boolean') {
    return { kind: 'num', num: raw ? 1 : 0 };
  }

  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  const low = trimmed.toLowerCase();
  if (
    low === '—' ||
    low === '-' ||
    low === '--' ||
    low === 'n/a' ||
    low === 'na' ||
    low === 'null' ||
    low === 'no recent sales' ||
    low === 'out of stock'
  ) {
    return null;
  }

  // Strip optional currency, commas, spaces, and common numeric unit suffixes (%, d, days, x)
  const numericCandidate = trimmed
    .replace(/[₹$,\s]/g, '')
    .replace(/(days|day|d|x|%)$/i, '');
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(numericCandidate)) {
    const parsed = Number(numericCandidate);
    if (Number.isFinite(parsed)) {
      return { kind: 'num', num: parsed };
    }
  }

  // "DD MMM YYYY" (e.g. 21 Dec 2026)
  const dmyText = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (dmyText) {
    const mIdx = MONTH_MAP[dmyText[2].toLowerCase()];
    if (mIdx !== undefined) {
      const ts = new Date(Number(dmyText[3]), mIdx, Number(dmyText[1])).getTime();
      if (Number.isFinite(ts)) return { kind: 'date', num: ts };
    }
  }

  // ISO "YYYY-MM-DD"
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const ts = Date.parse(trimmed);
    if (Number.isFinite(ts)) return { kind: 'date', num: ts };
  }

  return { kind: 'text', text: trimmed };
}

function compareCells(a: unknown, b: unknown, dir: SortDir): number {
  const pa = parseSortableValue(a);
  const pb = parseSortableValue(b);

  if (!pa && !pb) return 0;
  if (!pa) return 1; // Keep missing/placeholder values at bottom
  if (!pb) return -1;

  if ((pa.kind === 'num' || pa.kind === 'date') && (pb.kind === 'num' || pb.kind === 'date')) {
    const diff = (pa.num ?? 0) - (pb.num ?? 0);
    return dir === 'desc' ? -diff : diff;
  }

  const ta = String(pa.text ?? a);
  const tb = String(pb.text ?? b);
  const cmp = ta.localeCompare(tb, undefined, { numeric: true, sensitivity: 'base' });
  return dir === 'desc' ? -cmp : cmp;
}

function isMultiTotalRow(row: MultiIndexRow): boolean {
  const low = row.indexValue.trim().toLowerCase();
  return low === 'grand total' || low === 'aggregate / average';
}

function isFlatTotalRow(row: DataRow, firstCol: string | undefined): boolean {
  if (!firstCol) return false;
  const low = String(row[firstCol] ?? '').trim().toLowerCase();
  return (
    low === 'grand total' ||
    low === 'aggregate / average' ||
    low.startsWith('grand total') ||
    low.startsWith('aggregate')
  );
}

function cellKey(r: number, c: number): string {
  return `${r}:${c}`;
}

function isNumericMetricCell(
  raw: unknown,
  formatted: string,
  hasTrend: boolean
): boolean {
  if (hasTrend || typeof raw === 'number') return true;
  const t = formatted.trim();
  if (!t || t === '—' || t === '-') return false;
  return /^[+-]?₹?[\d,.]+(?:%|x)?$/i.test(t);
}

function buildRangeSet(
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  base?: Set<string>
): Set<string> {
  const next = new Set<string>(base);
  const minR = Math.min(r1, r2);
  const maxR = Math.max(r1, r2);
  const minC = Math.min(c1, c2);
  const maxC = Math.max(c1, c2);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      next.add(cellKey(r, c));
    }
  }
  return next;
}

const SortIcon: React.FC<{ activeDir: SortDir | null; light?: boolean }> = ({
  activeDir,
  light = false,
}) => {
  if (activeDir === 'desc') {
    return <ArrowDown size={12} className={light ? 'text-white shrink-0' : 'text-[#1D4ED8] shrink-0'} />;
  }
  if (activeDir === 'asc') {
    return <ArrowUp size={12} className={light ? 'text-white shrink-0' : 'text-[#1D4ED8] shrink-0'} />;
  }
  return (
    <ArrowUpDown
      size={11}
      className={light ? 'text-sky-200/80 shrink-0' : 'text-slate-400 shrink-0'}
    />
  );
};

export const DataTable: React.FC<DataTableProps> = ({
  table,
  highlightRegionRows = false,
  maxRows,
}) => {
  const [copiedMode, setCopiedMode] = useState<'none' | 'selection' | 'table'>('none');
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(null);
  const [selectedCells, setSelectedCells] = useState<Set<string>>(() => new Set());
  const [anchorCell, setAnchorCell] = useState<{ r: number; c: number } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    startR: number;
    startC: number;
    moved: boolean;
  } | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const col0ThRef = useRef<HTMLTableCellElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [stickyCol2Left, setStickyCol2Left] = useState<number>(110);

  const freezeTwoCols =
    table.kind === 'flat' &&
    table.columns.length >= 2 &&
    /^(item|product|sku)\s*id$/i.test(table.columns[0].trim()) &&
    /^(item|product)\s*name$/i.test(table.columns[1].trim());

  useEffect(() => {
    if (!freezeTwoCols || !col0ThRef.current) return;
    const el = col0ThRef.current;
    const updateWidth = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setStickyCol2Left(Math.round(w));
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [freezeTwoCols, table]);

  const activeSort = useMemo<SortConfig | null>(() => {
    if (!sortConfig || !table) return null;
    if (table.kind === 'multi') {
      const valid =
        sortConfig.key === '__index__' ||
        table.columns.some((c) => c.key === sortConfig.key);
      return valid ? sortConfig : null;
    }
    return table.columns.includes(sortConfig.key) ? sortConfig : null;
  }, [sortConfig, table]);

  const sortedMultiRows = useMemo<MultiIndexRow[]>(() => {
    if (!table || table.kind !== 'multi') return [];
    let rows = table.rows;
    if (activeSort) {
      const main: MultiIndexRow[] = [];
      const pinned: MultiIndexRow[] = [];
      for (const r of table.rows) {
        if (isMultiTotalRow(r)) pinned.push(r);
        else main.push(r);
      }
      main.sort((a, b) => {
        const va = activeSort.key === '__index__' ? a.indexValue : a.values[activeSort.key];
        const vb = activeSort.key === '__index__' ? b.indexValue : b.values[activeSort.key];
        return compareCells(va, vb, activeSort.dir);
      });
      rows = [...main, ...pinned];
    }
    return maxRows ? rows.slice(0, maxRows) : rows;
  }, [table, activeSort, maxRows]);

  const sortedFlatRows = useMemo<DataRow[]>(() => {
    if (!table || table.kind !== 'flat') return [];
    const firstCol = table.columns[0];
    let rows = table.rows;
    if (activeSort) {
      const main: DataRow[] = [];
      const pinned: DataRow[] = [];
      for (const r of table.rows) {
        if (isFlatTotalRow(r, firstCol)) pinned.push(r);
        else main.push(r);
      }

      const hasRegionBlocks =
        highlightRegionRows &&
        firstCol &&
        main.some((r) => String(r[firstCol] ?? '').trim().startsWith('📍'));

      if (hasRegionBlocks && firstCol) {
        const blocks: Array<{ head: DataRow; children: DataRow[] }> = [];
        for (const r of main) {
          const val = String(r[firstCol] ?? '').trim();
          if (val.startsWith('📍') || blocks.length === 0) {
            blocks.push({ head: r, children: [] });
          } else {
            blocks[blocks.length - 1].children.push(r);
          }
        }
        blocks.sort((a, b) =>
          compareCells(a.head[activeSort.key], b.head[activeSort.key], activeSort.dir)
        );
        rows = [...blocks.flatMap((blk) => [blk.head, ...blk.children]), ...pinned];
      } else {
        main.sort((a, b) =>
          compareCells(a[activeSort.key], b[activeSort.key], activeSort.dir)
        );
        rows = [...main, ...pinned];
      }
    }
    return maxRows ? rows.slice(0, maxRows) : rows;
  }, [table, activeSort, highlightRegionRows, maxRows]);

  // Reset cell selection cleanly if dataset size changes underneath
  const currentRowCount =
    table?.kind === 'multi' ? sortedMultiRows.length : sortedFlatRows.length;
  useEffect(() => {
    setSelectedCells((prev) => (prev.size > 0 ? new Set() : prev));
    setAnchorCell(null);
  }, [activeSort, currentRowCount, table]);

  // Global mouseup handler for drag selection or clean single-cell click
  useEffect(() => {
    const onWindowMouseUp = () => {
      if (!dragRef.current?.active) return;
      const { startR, startC, moved } = dragRef.current;
      dragRef.current = null;
      if (!moved) {
        const nativeText = window.getSelection()?.toString() ?? '';
        if (!nativeText) {
          window.getSelection()?.removeAllRanges();
          setSelectedCells(new Set([cellKey(startR, startC)]));
          setAnchorCell({ r: startR, c: startC });
        }
      }
    };
    window.addEventListener('mouseup', onWindowMouseUp);
    return () => window.removeEventListener('mouseup', onWindowMouseUp);
  }, []);

  // Deselect cells when clicking anywhere outside this table wrapper
  useEffect(() => {
    if (selectedCells.size === 0) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setSelectedCells(new Set());
        setAnchorCell(null);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [selectedCells.size]);

  const flashCopied = useCallback((mode: 'selection' | 'table') => {
    if (copyTimerRef.current) {
      window.clearTimeout(copyTimerRef.current);
    }
    setCopiedMode(mode);
    copyTimerRef.current = window.setTimeout(() => setCopiedMode('none'), 1900);
  }, []);

  const getCellEntry = useCallback(
    (rIdx: number, cIdx: number): GridCell | null => {
      if (!table) return null;
      if (table.kind === 'multi') {
        const row = sortedMultiRows[rIdx];
        if (!row) return null;
        const isTotal = isMultiTotalRow(row);
        if (cIdx === 0) {
          return {
            text: stripUiSigns(row.indexValue),
            meta: {
              align: 'left',
              bold: true,
              bg: isTotal ? '#dbeafe' : '#f8fafc',
              color: '#1e3a8a',
            },
          };
        }
        const col = table.columns[cIdx - 1];
        if (!col) return null;
        return {
          text: stripUiSigns(formatDashboardValue(row.values[col.key], col.metric)),
          meta: {
            align: 'center',
            bold: isTotal,
            bg: isTotal ? '#dbeafe' : '#ffffff',
            color: isTotal ? '#1e3a8a' : '#334155',
          },
        };
      }

      const row = sortedFlatRows[rIdx];
      const col = table.columns[cIdx];
      if (!row || col === undefined) return null;
      const firstCol = table.columns[0];
      const firstVal = firstCol ? String(row[firstCol] ?? '').trim() : '';
      const isTotal = isFlatTotalRow(row, firstCol);
      const isRegion = highlightRegionRows && firstVal.startsWith('📍');
      const isCity = highlightRegionRows && firstVal.startsWith('🏙️');

      let bg = '#ffffff';
      let color = '#334155';
      let bold = false;
      let align: 'left' | 'center' = 'center';

      if (isTotal) {
        bg = '#dbeafe';
        color = '#1e3a8a';
        bold = true;
      } else if (isRegion) {
        bg = '#e0f2fe';
        color = '#0369a1';
        bold = true;
      } else if (isCity) {
        bg = '#eff6ff';
        color = '#1d4ed8';
        bold = true;
      }

      if (cIdx === 0 && highlightRegionRows) {
        align = 'left';
        if (firstVal.startsWith('▸')) {
          bold = true;
          color = '#0f172a';
        }
      }

      return {
        text: stripUiSigns(formatDashboardValue(row[col], col)),
        meta: { align, bold, bg, color },
      };
    },
    [table, sortedMultiRows, sortedFlatRows, highlightRegionRows]
  );

  const handleCopyFullTable = useCallback(async () => {
    if (!table) return;
    if (table.kind === 'multi') {
      const headerRow1: GridCell[] = [
        {
          text: table.indexName,
          meta: { align: 'left', bold: true, bg: '#1e3a8a', color: '#ffffff' },
        },
        ...table.columns.map((col) => ({
          text: col.month,
          meta: { align: 'center' as const, bold: true, bg: '#1e3a8a', color: '#ffffff' },
        })),
      ];
      const headerRow2: GridCell[] = [
        {
          text: '',
          meta: { align: 'left', bold: true, bg: '#0284c7', color: '#ffffff' },
        },
        ...table.columns.map((col) => ({
          text: col.metric,
          meta: { align: 'center' as const, bold: true, bg: '#0284c7', color: '#ffffff' },
        })),
      ];
      const bodyRows = sortedMultiRows.map((_, rIdx) =>
        Array.from({ length: 1 + table.columns.length }, (__, cIdx) =>
          getCellEntry(rIdx, cIdx)
        )
      );
      const ok = await copyFormattedGrid([headerRow1, headerRow2, ...bodyRows], 2);
      if (ok) flashCopied('table');
      return;
    }

    const headerRow: GridCell[] = table.columns.map((col, idx) => ({
      text: col,
      meta: {
        align: idx === 0 && highlightRegionRows ? 'left' : 'center',
        bold: true,
        bg: '#eff6ff',
        color: '#1e3a8a',
      },
    }));
    const bodyRows = sortedFlatRows.map((_, rIdx) =>
      table.columns.map((__, cIdx) => getCellEntry(rIdx, cIdx))
    );
    const ok = await copyFormattedGrid([headerRow, ...bodyRows], 1);
    if (ok) flashCopied('table');
  }, [table, sortedMultiRows, sortedFlatRows, highlightRegionRows, getCellEntry, flashCopied]);

  const handleCopySelectedCells = useCallback(async () => {
    if (!table) return;

    // 1. Copy explicit multi-cell selection (supports arbitrary non-contiguous combinations & ranges)
    if (selectedCells.size > 0) {
      const rowSet = new Set<number>();
      const colSet = new Set<number>();
      for (const k of selectedCells) {
        const [rStr, cStr] = k.split(':');
        const r = Number(rStr);
        const c = Number(cStr);
        if (Number.isInteger(r) && Number.isInteger(c)) {
          rowSet.add(r);
          colSet.add(c);
        }
      }
      const rowsSorted = Array.from(rowSet).sort((a, b) => a - b);
      const colsSorted = Array.from(colSet).sort((a, b) => a - b);

      const gridRows = rowsSorted.map((r) =>
        colsSorted.map((c) => (selectedCells.has(cellKey(r, c)) ? getCellEntry(r, c) : null))
      );

      const ok = await copyFormattedGrid(gridRows, 0);
      if (ok) flashCopied('selection');
      return;
    }

    // 2. Check if user made a native browser text selection spanning table cells
    const nativeSel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (nativeSel && !nativeSel.isCollapsed && tableRef.current) {
      const allCells = Array.from(
        tableRef.current.querySelectorAll<HTMLTableCellElement>('tbody td[data-r][data-c]')
      );
      const touched = allCells.filter((el) => nativeSel.containsNode(el, true));
      if (touched.length > 1) {
        const picked = new Set<string>();
        const rowSet = new Set<number>();
        const colSet = new Set<number>();
        for (const el of touched) {
          const r = Number(el.dataset.r);
          const c = Number(el.dataset.c);
          if (Number.isInteger(r) && Number.isInteger(c)) {
            picked.add(cellKey(r, c));
            rowSet.add(r);
            colSet.add(c);
          }
        }
        const rowsSorted = Array.from(rowSet).sort((a, b) => a - b);
        const colsSorted = Array.from(colSet).sort((a, b) => a - b);
        const gridRows = rowsSorted.map((r) =>
          colsSorted.map((c) => (picked.has(cellKey(r, c)) ? getCellEntry(r, c) : null))
        );
        const ok = await copyFormattedGrid(gridRows, 0);
        if (ok) flashCopied('selection');
        return;
      }
      const text = nativeSel.toString();
      if (text) {
        const ok = await copyTextSafe(text);
        if (ok) flashCopied('selection');
        return;
      }
    }

    // 3. Fallback: copy entire sorted table
    await handleCopyFullTable();
  }, [table, selectedCells, getCellEntry, flashCopied, handleCopyFullTable]);

  // Escape key clears selection
  useEffect(() => {
    if (selectedCells.size === 0) return;
    const onDocKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const activeTag = activeEl?.tagName ?? '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }
      if (e.key === 'Escape') {
        setSelectedCells(new Set());
        setAnchorCell(null);
      }
    };

    document.addEventListener('keydown', onDocKeyDown);
    return () => document.removeEventListener('keydown', onDocKeyDown);
  }, [selectedCells.size]);

  const applyClipboardGridData = useCallback(
    (clipboardData: DataTransfer | null): boolean => {
      if (!clipboardData) return false;
      const nativeSel = window.getSelection();
      const nativeText = nativeSel?.toString() ?? '';

      if (selectedCells.size > 0 && !(selectedCells.size === 1 && nativeText.length > 0)) {
        const rowSet = new Set<number>();
        const colSet = new Set<number>();
        for (const k of selectedCells) {
          const [rStr, cStr] = k.split(':');
          const r = Number(rStr);
          const c = Number(cStr);
          if (Number.isInteger(r) && Number.isInteger(c)) {
            rowSet.add(r);
            colSet.add(c);
          }
        }
        const rowsSorted = Array.from(rowSet).sort((a, b) => a - b);
        const colsSorted = Array.from(colSet).sort((a, b) => a - b);
        const gridRows = rowsSorted.map((r) =>
          colsSorted.map((c) => (selectedCells.has(cellKey(r, c)) ? getCellEntry(r, c) : null))
        );
        if (gridRows.length > 0) {
          clipboardData.setData('text/plain', buildExcelTsv(gridRows));
          clipboardData.setData('text/html', buildExcelHtmlTable(gridRows, 0));
          flashCopied('selection');
          return true;
        }
      }

      if (nativeSel && !nativeSel.isCollapsed && tableRef.current) {
        const allCells = Array.from(
          tableRef.current.querySelectorAll<HTMLTableCellElement>('tbody td[data-r][data-c]')
        );
        const touched = allCells.filter((el) => nativeSel.containsNode(el, true));
        if (touched.length > 1) {
          const picked = new Set<string>();
          const rowSet = new Set<number>();
          const colSet = new Set<number>();
          for (const el of touched) {
            const r = Number(el.dataset.r);
            const c = Number(el.dataset.c);
            if (Number.isInteger(r) && Number.isInteger(c)) {
              picked.add(cellKey(r, c));
              rowSet.add(r);
              colSet.add(c);
            }
          }
          const rowsSorted = Array.from(rowSet).sort((a, b) => a - b);
          const colsSorted = Array.from(colSet).sort((a, b) => a - b);
          const gridRows = rowsSorted.map((r) =>
            colsSorted.map((c) => (picked.has(cellKey(r, c)) ? getCellEntry(r, c) : null))
          );
          if (gridRows.length > 0) {
            clipboardData.setData('text/plain', buildExcelTsv(gridRows));
            clipboardData.setData('text/html', buildExcelHtmlTable(gridRows, 0));
            flashCopied('selection');
            return true;
          }
        }

        if (nativeText) {
          const cleaned = stripUiSignsMultiline(nativeText);
          clipboardData.setData('text/plain', cleaned);
          clipboardData.setData(
            'text/html',
            buildExcelHtmlTable(
              cleaned.split(/\r?\n/).map((line) =>
                line.split('\t').map((cell) => ({ text: cell }))
              ),
              0
            )
          );
          flashCopied('selection');
          return true;
        }
      }

      return false;
    },
    [selectedCells, getCellEntry, flashCopied]
  );

  // Document-level synchronous copy listener so Ctrl+C works even when focus stays on document.body
  useEffect(() => {
    if (selectedCells.size === 0) return;
    const onDocCopy = (e: ClipboardEvent) => {
      const activeTag = document.activeElement?.tagName ?? '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }
      if (applyClipboardGridData(e.clipboardData)) {
        e.preventDefault();
      }
    };
    document.addEventListener('copy', onDocCopy);
    return () => document.removeEventListener('copy', onDocCopy);
  }, [selectedCells.size, applyClipboardGridData]);

  const handleNativeCopy = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      if (applyClipboardGridData(e.clipboardData)) {
        e.preventDefault();
      }
    },
    [applyClipboardGridData]
  );

  if (!table || table.rows.length === 0) {
    return null;
  }

  const handleHeaderSort = (key: string) => {
    setSortConfig((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'desc' }; // Largest to smallest first
      if (prev.dir === 'desc') return { key, dir: 'asc' };
      return null;
    });
  };

  const handleCellMouseDown = (
    rIdx: number,
    cIdx: number,
    e: React.MouseEvent<HTMLTableCellElement>
  ) => {
    if (e.button !== 0) return;

    if (e.shiftKey && anchorCell) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      setSelectedCells((prev) =>
        buildRangeSet(
          anchorCell.r,
          anchorCell.c,
          rIdx,
          cIdx,
          e.ctrlKey || e.metaKey ? prev : undefined
        )
      );
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      const k = cellKey(rIdx, cIdx);
      setSelectedCells((prev) => {
        const next = new Set(prev);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        return next;
      });
      setAnchorCell({ r: rIdx, c: cIdx });
      return;
    }

    dragRef.current = { active: true, startR: rIdx, startC: cIdx, moved: false };
  };

  const handleCellMouseEnter = (rIdx: number, cIdx: number) => {
    const drag = dragRef.current;
    if (!drag || !drag.active) return;
    if (rIdx !== drag.startR || cIdx !== drag.startC) {
      drag.moved = true;
      window.getSelection()?.removeAllRanges();
      setSelectedCells(buildRangeSet(drag.startR, drag.startC, rIdx, cIdx));
      setAnchorCell({ r: drag.startR, c: drag.startC });
    }
  };

  const clearSelection = () => {
    setSelectedCells(new Set());
    setAnchorCell(null);
  };

  const selCount = selectedCells.size;

  const renderToolbar = (rowCount: number) => (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
      <span className="text-xs text-slate-500 tabular-nums">
        {rowCount.toLocaleString('en-US')} rows ·{' '}
        {selCount > 0 ? (
          <span className="font-bold text-[#1D4ED8]">
            {selCount.toLocaleString('en-US')} {selCount === 1 ? 'cell' : 'cells'} selected (Ctrl+Click mix · Shift+Click range · Ctrl+C)
          </span>
        ) : (
          <span>
            Click column header to sort (Largest → Smallest) · Click/Drag/Ctrl+Click cells &amp; Copy in Arial
          </span>
        )}
      </span>

      <div className="flex items-center gap-1.5">
        {selCount > 0 && (
          <>
            <button
              type="button"
              onClick={clearSelection}
              className="btn-secondary"
              style={{ minHeight: '30px', padding: '4px 9px', fontSize: '12px' }}
              title="Clear selected cells (Esc)"
            >
              <X size={13} />
              <span>Clear ({selCount})</span>
            </button>
            <button
              type="button"
              onClick={handleCopySelectedCells}
              className="btn-primary"
              style={{ minHeight: '30px', padding: '4px 11px', fontSize: '12px' }}
            >
              {copiedMode === 'selection' ? <Check size={13} /> : <Copy size={13} />}
              <span>
                {copiedMode === 'selection'
                  ? `Copied ${selCount} ${selCount === 1 ? 'Cell' : 'Cells'}`
                  : `Copy Selected (${selCount})`}
              </span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={selCount > 0 ? handleCopyFullTable : handleCopySelectedCells}
          className="btn-secondary"
          style={{ minHeight: '30px', padding: '4px 10px', fontSize: '12px' }}
        >
          {copiedMode === 'table' || (selCount === 0 && copiedMode === 'selection') ? (
            <Check size={13} className="text-[#0284C7]" />
          ) : (
            <Copy size={13} />
          )}
          <span>
            {copiedMode === 'table'
              ? 'Copied Table'
              : copiedMode === 'selection' && selCount === 0
              ? 'Copied Selection'
              : selCount > 0
              ? 'Copy Full Table'
              : 'Copy Table'}
          </span>
        </button>
      </div>
    </div>
  );

  if (table.kind === 'multi') {
    return (
      <div className="mb-3" ref={wrapRef}>
        {renderToolbar(sortedMultiRows.length)}

        <div className="data-table-wrap" onCopy={handleNativeCopy}>
          <table ref={tableRef} className="data-table">
            <thead>
              <tr>
                <th
                  rowSpan={2}
                  onClick={() => handleHeaderSort('__index__')}
                  className="data-th-primary data-sticky-col data-sticky-edge data-th-sortable"
                  style={{ textAlign: 'left' }}
                  title="Click to sort column (Largest to Smallest)"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span>{table.indexName}</span>
                    <SortIcon
                      activeDir={activeSort?.key === '__index__' ? activeSort.dir : null}
                      light
                    />
                  </span>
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
                {table.columns.map((col) => {
                  const dir = activeSort?.key === col.key ? activeSort.dir : null;
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleHeaderSort(col.key)}
                      className="data-th-secondary data-th-sortable"
                      title={`Sort ${col.month} ${col.metric} (Largest to Smallest)`}
                    >
                      <span className="inline-flex items-center justify-center gap-1">
                        <span>{col.metric}</span>
                        <SortIcon activeDir={dir} light />
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedMultiRows.map((row, rIdx) => {
                const isGrandTotal = isMultiTotalRow(row);
                const indexSelected = selectedCells.has(cellKey(rIdx, 0));
                return (
                  <tr key={rIdx} className={isGrandTotal ? 'data-row-total' : ''}>
                    <td
                      data-r={rIdx}
                      data-c={0}
                      onMouseDown={(e) => handleCellMouseDown(rIdx, 0, e)}
                      onMouseEnter={() => handleCellMouseEnter(rIdx, 0)}
                      className={`data-sticky-col data-sticky-edge data-td-index ${
                        isGrandTotal ? 'data-row-total' : ''
                      } ${indexSelected ? 'data-td-selected' : ''}`}
                      style={{ textAlign: 'left', fontWeight: isGrandTotal ? 700 : 600 }}
                    >
                      {row.indexValue}
                    </td>
                    {table.columns.map((col, mIdx) => {
                      const cIdx = mIdx + 1;
                      const isSel = selectedCells.has(cellKey(rIdx, cIdx));
                      let roasTrend: RoasTrendMeta | null = null;
                      if (table.cellTrends !== undefined) {
                        roasTrend = table.cellTrends[row.indexValue]?.[col.key] ?? null;
                      } else {
                        const currMetricUpper = col.metric.toUpperCase();
                        if (table.months.length >= 2) {
                          const monthPos = table.months.indexOf(col.month);
                          if (monthPos >= 1) {
                            const prevMonth = table.months[monthPos - 1];
                            const currSpends = Number(row.values[`${col.month}__Spends`] ?? 0);
                            const prevSpends = Number(row.values[`${prevMonth}__Spends`] ?? 0);
                            if (currMetricUpper === 'ROAS') {
                              const currRoas = round2(Number(row.values[col.key] ?? 0));
                              const prevRoas = round2(Number(row.values[`${prevMonth}__ROAS`] ?? 0));
                              if (currSpends > 0 && (prevSpends > 0 || prevRoas > 0)) {
                                const delta = round2(currRoas - prevRoas);
                                if (delta !== 0) {
                                  roasTrend = {
                                    dir: delta > 0 ? 'up' : 'down',
                                    prevRoas,
                                    currRoas,
                                    delta,
                                    prevMonth,
                                    currMonth: col.month,
                                    pctChange: prevRoas > 0 ? round2(((currRoas - prevRoas) / prevRoas) * 100) : null,
                                  };
                                }
                              }
                            } else if (currMetricUpper === 'SALES' || currMetricUpper === 'ORDERS') {
                              const isInt = currMetricUpper === 'ORDERS';
                              const currVal = Number(row.values[col.key] ?? 0);
                              const prevVal = Number(row.values[`${prevMonth}__${col.metric}`] ?? 0);
                              if (prevVal > 0 && currVal > 0) {
                                const prevRounded = isInt ? Math.round(prevVal) : round2(prevVal);
                                const currRounded = isInt ? Math.round(currVal) : round2(currVal);
                                const delta = isInt ? currRounded - prevRounded : round2(currRounded - prevRounded);
                                if (delta !== 0) {
                                  roasTrend = {
                                    dir: delta > 0 ? 'up' : 'down',
                                    prevRoas: prevRounded,
                                    currRoas: currRounded,
                                    delta,
                                    prevMonth,
                                    currMonth: col.month,
                                    pctChange: round2(((currVal - prevVal) / prevVal) * 100),
                                    isIntegerMetric: isInt,
                                  };
                                }
                              }
                            }
                          }
                        }
                      }
                      const formattedText = formatDashboardValue(row.values[col.key], col.metric);
                      const isNumeric = isNumericMetricCell(
                        row.values[col.key],
                        formattedText,
                        Boolean(roasTrend)
                      );
                      return (
                        <td
                          key={col.key}
                          data-r={rIdx}
                          data-c={cIdx}
                          onMouseDown={(e) => handleCellMouseDown(rIdx, cIdx, e)}
                          onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                          className={`data-td tabular-nums ${isSel ? 'data-td-selected' : ''}`}
                        >
                          {isNumeric ? (
                            <span className="metric-cell-aligned">
                              <span>{formattedText}</span>
                              <span className="w-3 inline-flex items-center justify-center">
                                {roasTrend ? <RoasTrendIndicator trend={roasTrend} /> : null}
                              </span>
                            </span>
                          ) : (
                            <span>{formattedText}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const firstCol = table.columns[0];

  return (
    <div className="mb-3" ref={wrapRef}>
      {renderToolbar(sortedFlatRows.length)}

      <div className="data-table-wrap" onCopy={handleNativeCopy}>
        <table
          ref={tableRef}
          className="data-table"
          style={
            freezeTwoCols
              ? ({ '--sticky-col2-left': `${stickyCol2Left}px` } as React.CSSProperties)
              : undefined
          }
        >
          <thead>
            <tr>
              {table.columns.map((col, idx) => {
                const dir = activeSort?.key === col ? activeSort.dir : null;
                const isSticky1 = idx === 0;
                const isSticky2 = freezeTwoCols && idx === 1;
                const stickyClasses = isSticky1
                  ? `data-sticky-col ${freezeTwoCols ? '' : 'data-sticky-edge'}`
                  : isSticky2
                  ? 'data-sticky-col-2 data-sticky-edge-md'
                  : '';
                const leftAligned = isSticky1 || isSticky2;
                return (
                  <th
                    key={col}
                    ref={isSticky1 ? col0ThRef : undefined}
                    onClick={() => handleHeaderSort(col)}
                    className={`data-th data-th-sortable ${stickyClasses}`}
                    style={leftAligned ? { textAlign: 'left' } : undefined}
                    title={`Sort ${col} (Largest to Smallest)`}
                  >
                    <span
                      className={`inline-flex items-center gap-1 ${
                        leftAligned ? 'justify-start' : 'justify-center'
                      }`}
                    >
                      <span>{col}</span>
                      <SortIcon activeDir={dir} />
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedFlatRows.map((row, rIdx) => {
              const firstVal = firstCol ? String(row[firstCol] ?? '').trim() : '';
              const isTotal = isFlatTotalRow(row, firstCol);

              let rowClass = '';
              let firstCellExtra: React.CSSProperties = {
                textAlign: 'left',
                fontWeight: isTotal ? 700 : 600,
              };
              if (highlightRegionRows) {
                const wrapBase: React.CSSProperties = {
                  textAlign: 'left',
                  minWidth: '200px',
                  maxWidth: '295px',
                  whiteSpace: 'normal',
                  lineHeight: 1.35,
                };
                if (firstVal.startsWith('📍')) {
                  rowClass = 'data-row-region';
                  firstCellExtra = { ...wrapBase, fontWeight: 700 };
                } else if (firstVal.startsWith('🏙️')) {
                  rowClass = 'data-row-city';
                  firstCellExtra = { ...wrapBase, fontWeight: 650, paddingLeft: '20px' };
                } else if (isTotal) {
                  rowClass = 'data-row-total';
                  firstCellExtra = { ...wrapBase, fontWeight: 700 };
                } else if (firstVal.startsWith('▸')) {
                  firstCellExtra = {
                    ...wrapBase,
                    fontWeight: 600,
                    color: '#0F172A',
                    paddingLeft: '30px',
                  };
                } else if (firstVal.startsWith('•')) {
                  firstCellExtra = {
                    ...wrapBase,
                    color: '#475569',
                    paddingLeft: '36px',
                  };
                }
              } else if (isTotal) {
                rowClass = 'data-row-total';
              }

              return (
                <tr key={rIdx} className={rowClass}>
                  {table.columns.map((col, cIdx) => {
                    const isSel = selectedCells.has(cellKey(rIdx, cIdx));
                    const isSticky1 = cIdx === 0;
                    const isSticky2 = freezeTwoCols && cIdx === 1;
                    const stickyClasses = isSticky1
                      ? `data-sticky-col ${freezeTwoCols ? '' : 'data-sticky-edge'}`
                      : isSticky2
                      ? 'data-sticky-col-2 data-sticky-edge-md'
                      : '';
                    const cellStyle: React.CSSProperties | undefined = isSticky1
                      ? firstCellExtra
                      : isSticky2
                      ? {
                          textAlign: 'left',
                          fontWeight: isTotal ? 700 : 600,
                          minWidth: '180px',
                          maxWidth: '260px',
                          whiteSpace: 'normal',
                          lineHeight: 1.35,
                        }
                      : undefined;
                    const trendRowKey =
                      row.__trendKey !== undefined && row.__trendKey !== null
                        ? String(row.__trendKey)
                        : firstVal;
                    const flatTrend = table.roasTrends?.[trendRowKey]?.[col];
                    const formattedText = formatDashboardValue(row[col], col);
                    const isNumeric =
                      cIdx > 0 &&
                      isNumericMetricCell(row[col], formattedText, Boolean(flatTrend));
                    return (
                      <td
                        key={col}
                        data-r={rIdx}
                        data-c={cIdx}
                        onMouseDown={(e) => handleCellMouseDown(rIdx, cIdx, e)}
                        onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                        className={`data-td tabular-nums ${stickyClasses} ${
                          isSel ? 'data-td-selected' : ''
                        }`}
                        style={cellStyle}
                      >
                        {cIdx === 0 && highlightRegionRows ? (
                          <span>{formattedText}</span>
                        ) : isNumeric ? (
                          <span className="metric-cell-aligned">
                            <span>{formattedText}</span>
                            <span className="w-3 inline-flex items-center justify-center">
                              {flatTrend ? <RoasTrendIndicator trend={flatTrend} /> : null}
                            </span>
                          </span>
                        ) : (
                          <span>{formattedText}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
