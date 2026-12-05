import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  GitFork,
  Search,
  X,
} from 'lucide-react';
import type {
  KeywordCampaignChild,
  KeywordCannibalizationAnalytics,
  KeywordCannibalizationEntry,
} from '../utils/keywordCannibalization';
import { formatMvpValue } from '../utils/analytics';
import {
  buildExcelHtmlTable,
  buildExcelTsv,
  copyGridToExcel,
  type GridCopyCell,
  stripUiSigns,
  stripUiSignsMultiline,
} from '../utils/clipboardCopy';
import { RoasTrendIndicator } from './RoasTrendIndicator';

type FilterMode = 'all' | 'cannibalized' | 'high_overlap';
type SortKey =
  | 'keyword'
  | 'campaignCount'
  | 'impressions'
  | 'spends'
  | 'adSales'
  | 'adRoas'
  | 'cpm'
  | 'avgMvp'
  | 'atc'
  | 'adOrders'
  | 'acos';

interface KeywordCannibalizationPanelProps {
  analytics: KeywordCannibalizationAnalytics;
  selectedMonth: string;
  periodLabel?: string;
  periodFilterBar?: React.ReactNode;
  showKpis?: boolean;
  onExport?: () => Promise<void>;
}

const COLUMNS: Array<{ key: SortKey; label: string; isNum?: boolean }> = [
  { key: 'keyword', label: 'KEYWORD / CAMPAIGN' },
  { key: 'campaignCount', label: 'OVERLAP · ACTION' },
  { key: 'impressions', label: 'IMPRESSIONS', isNum: true },
  { key: 'spends', label: 'SPENDS (₹)', isNum: true },
  { key: 'adSales', label: 'AD SALES (₹)', isNum: true },
  { key: 'adRoas', label: 'AD ROAS', isNum: true },
  { key: 'cpm', label: 'CPM (₹)', isNum: true },
  { key: 'avgMvp', label: 'AVG MVP', isNum: true },
  { key: 'atc', label: 'ATC', isNum: true },
  { key: 'adOrders', label: 'AD ORDERS', isNum: true },
  { key: 'acos', label: 'ACOS', isNum: true },
];

interface RenderedRow {
  kind: 'parent' | 'child';
  keyId: string;
  entry: KeywordCannibalizationEntry;
  child?: KeywordCampaignChild;
}

export const KeywordCannibalizationPanel: React.FC<KeywordCannibalizationPanelProps> = ({
  analytics,
  selectedMonth,
  periodLabel,
  periodFilterBar,
  showKpis = true,
  onExport,
}) => {
  const displayPeriod = periodLabel || selectedMonth;
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    const topDup = analytics.entries.find((e) => e.isCannibalized);
    if (topDup) initial.add(topDup.key);
    return initial;
  });
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; dir: 'desc' | 'asc' }>({
    key: 'spends',
    dir: 'desc',
  });

  // Excel-style cell range selection & copy state
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set());
  const [anchorCell, setAnchorCell] = useState<{ r: number; c: number } | null>(null);
  const [copiedMode, setCopiedMode] = useState<'none' | 'selection' | 'table'>('none');
  const dragRef = useRef<{ active: boolean; startR: number; startC: number; moved: boolean } | null>(
    null
  );
  const wrapRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSelectedCells(new Set());
    setAnchorCell(null);
  }, [filterMode, searchQuery, sortConfig, displayPeriod]);

  useEffect(() => {
    const onUp = () => {
      if (dragRef.current) {
        dragRef.current.active = false;
      }
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, []);

  // Click anywhere outside the table immediately deselects selected cells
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

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = analytics.entries.filter((e) => {
      if (filterMode === 'cannibalized' && !e.isCannibalized) return false;
      if (filterMode === 'high_overlap' && e.campaignCount < 3) return false;
      if (q) {
        const kwMatch = e.keyword.toLowerCase().includes(q);
        const campMatch = e.campaigns.some((c) => c.campaign.toLowerCase().includes(q));
        if (!kwMatch && !campMatch) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortConfig.key === 'keyword') {
        const cmp = a.keyword.localeCompare(b.keyword);
        return sortConfig.dir === 'asc' ? cmp : -cmp;
      }
      if (sortConfig.key === 'avgMvp') {
        const va = a.avgMvp;
        const vb = b.avgMvp;
        if (va === null && vb === null) return b.spends - a.spends;
        if (va === null) return 1;
        if (vb === null) return -1;
        if (va === vb) return b.spends - a.spends;
        return sortConfig.dir === 'desc' ? vb - va : va - vb;
      }
      const va = a[sortConfig.key];
      const vb = b[sortConfig.key];
      if (va === vb) return b.spends - a.spends;
      return sortConfig.dir === 'desc' ? vb - va : va - vb;
    });
  }, [analytics.entries, filterMode, searchQuery, sortConfig]);

  const renderedRows = useMemo<RenderedRow[]>(() => {
    const rows: RenderedRow[] = [];
    for (const entry of filteredAndSorted) {
      rows.push({ kind: 'parent', keyId: `p-${entry.key}`, entry });
      if (expandedKeys.has(entry.key)) {
        for (const child of entry.campaigns) {
          rows.push({
            kind: 'child',
            keyId: `c-${entry.key}-${child.campaign}`,
            entry,
            child,
          });
        }
      }
    }
    return rows;
  }, [filteredAndSorted, expandedKeys]);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allExpanded =
    filteredAndSorted.length > 0 &&
    filteredAndSorted.every((e) => expandedKeys.has(e.key));

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedKeys(new Set());
    } else {
      setExpandedKeys(new Set(filteredAndSorted.map((e) => e.key)));
    }
  };

  const handleSortClick = (key: SortKey) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: 'desc' }
    );
  };

  const flashCopied = useCallback((mode: 'selection' | 'table') => {
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    setCopiedMode(mode);
    copyTimerRef.current = window.setTimeout(() => setCopiedMode('none'), 1900);
  }, []);

  const getCellText = useCallback((row: RenderedRow, colIdx: number): string => {
    const colKey = COLUMNS[colIdx]?.key;
    if (!colKey) return '';
    if (row.kind === 'parent') {
      const e = row.entry;
      switch (colKey) {
        case 'keyword':
          return stripUiSigns(e.keyword);
        case 'campaignCount':
          return `${e.campaignCount} ${e.campaignCount === 1 ? 'Camp.' : 'Camps.'} · ${e.overlapStatus}`;
        case 'impressions':
          return e.impressions.toLocaleString('en-US');
        case 'spends':
          return e.spends.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
        case 'adSales':
          return e.adSales.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
        case 'adRoas':
          return e.adRoas.toFixed(2);
        case 'cpm':
          return e.cpm.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
        case 'avgMvp':
          return e.avgMvp !== null ? formatMvpValue(e.avgMvp) : '—';
        case 'atc':
          return e.atc.toLocaleString('en-US');
        case 'adOrders':
          return e.adOrders.toLocaleString('en-US');
        case 'acos':
          return `${e.acos.toFixed(2)}%`;
        default:
          return '';
      }
    }
    const c = row.child!;
    switch (colKey) {
      case 'keyword':
        return stripUiSigns(c.campaign);
      case 'campaignCount':
        return row.entry.campaignCount > 1
          ? `${c.spendSharePct.toFixed(1)}% · ${c.recommendedAction}`
          : `${c.spendSharePct.toFixed(1)}% Share`;
      case 'impressions':
        return c.impressions.toLocaleString('en-US');
      case 'spends':
        return c.spends.toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
      case 'adSales':
        return c.adSales.toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
      case 'adRoas':
        return c.adRoas.toFixed(2);
      case 'cpm':
        return c.cpm.toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
      case 'avgMvp':
        return c.avgMvp !== null ? formatMvpValue(c.avgMvp) : '—';
      case 'atc':
        return c.atc.toLocaleString('en-US');
      case 'adOrders':
        return c.adOrders.toLocaleString('en-US');
      case 'acos':
        return `${c.acos.toFixed(2)}%`;
      default:
        return '';
    }
  }, []);

  const buildGridCell = useCallback(
    (rIdx: number, cIdx: number): GridCopyCell | null => {
      const row = renderedRows[rIdx];
      if (!row) return null;
      const text = getCellText(row, cIdx);
      const isChild = row.kind === 'child';
      return {
        text,
        meta: {
          align: cIdx === 0 ? 'left' : 'center',
          bold: !isChild && cIdx === 0,
          bg: isChild ? '#f0f9ff' : '#ffffff',
          color: isChild && cIdx === 0 ? '#0369a1' : cIdx === 0 ? '#1e3a8a' : '#0f172a',
        },
      };
    },
    [renderedRows, getCellText]
  );

  const handleCopyFullTable = useCallback(async () => {
    if (renderedRows.length === 0) return false;
    const headerRow: GridCopyCell[] = COLUMNS.map((col, idx) => ({
      text: col.label,
      meta: {
        align: idx === 0 ? 'left' : 'center',
        bold: true,
        bg: '#eff6ff',
        color: '#1e3a8a',
      },
    }));
    const bodyRows = renderedRows.map((_, rIdx) =>
      COLUMNS.map((__, cIdx) => buildGridCell(rIdx, cIdx))
    );
    const ok = await copyGridToExcel([headerRow, ...bodyRows], 1);
    if (ok) flashCopied('table');
    return ok;
  }, [renderedRows, buildGridCell, flashCopied]);

  const handleCopySelection = useCallback(async () => {
    if (selectedCells.size === 0) {
      return handleCopyFullTable();
    }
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
      colsSorted.map((c) => (selectedCells.has(`${r}:${c}`) ? buildGridCell(r, c) : null))
    );
    const ok = await copyGridToExcel(gridRows, 0);
    if (ok) flashCopied('selection');
    return ok;
  }, [selectedCells, buildGridCell, flashCopied, handleCopyFullTable]);

  // Escape deselects without interrupting native Ctrl+C -> copy event
  useEffect(() => {
    const onDocKeyDown = (e: KeyboardEvent) => {
      if (selectedCells.size === 0) return;
      const activeTag = document.activeElement?.tagName ?? '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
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
          colsSorted.map((c) => (selectedCells.has(`${r}:${c}`) ? buildGridCell(r, c) : null))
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
              picked.add(`${r}:${c}`);
              rowSet.add(r);
              colSet.add(c);
            }
          }
          const rowsSorted = Array.from(rowSet).sort((a, b) => a - b);
          const colsSorted = Array.from(colSet).sort((a, b) => a - b);
          const gridRows = rowsSorted.map((r) =>
            colsSorted.map((c) => (picked.has(`${r}:${c}`) ? buildGridCell(r, c) : null))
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
    [selectedCells, buildGridCell, flashCopied]
  );

  // Document-level synchronous copy listener so Ctrl+C -> external Ctrl+V works reliably
  useEffect(() => {
    if (selectedCells.size === 0) return;
    const onDocCopy = (e: ClipboardEvent) => {
      const activeTag = document.activeElement?.tagName ?? '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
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

  const handleCellMouseDown = (
    r: number,
    c: number,
    e: React.MouseEvent<HTMLTableCellElement>
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;

    if (e.shiftKey && anchorCell) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      const next = new Set(e.ctrlKey || e.metaKey ? selectedCells : []);
      const r0 = Math.min(anchorCell.r, r);
      const r1 = Math.max(anchorCell.r, r);
      const c0 = Math.min(anchorCell.c, c);
      const c1 = Math.max(anchorCell.c, c);
      for (let rr = r0; rr <= r1; rr++) {
        for (let cc = c0; cc <= c1; cc++) {
          next.add(`${rr}:${cc}`);
        }
      }
      setSelectedCells(next);
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      setAnchorCell({ r, c });
      setSelectedCells((prev) => {
        const next = new Set(prev);
        const key = `${r}:${c}`;
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      return;
    }

    dragRef.current = { active: true, startR: r, startC: c, moved: false };
  };

  const handleCellMouseEnter = (r: number, c: number) => {
    const drag = dragRef.current;
    if (!drag || !drag.active) return;
    if (r !== drag.startR || c !== drag.startC) {
      drag.moved = true;
      window.getSelection()?.removeAllRanges();
      const next = new Set<string>();
      const r0 = Math.min(drag.startR, r);
      const r1 = Math.max(drag.startR, r);
      const c0 = Math.min(drag.startC, c);
      const c1 = Math.max(drag.startC, c);
      for (let rr = r0; rr <= r1; rr++) {
        for (let cc = c0; cc <= c1; cc++) {
          next.add(`${rr}:${cc}`);
        }
      }
      setAnchorCell({ r: drag.startR, c: drag.startC });
      setSelectedCells(next);
    }
  };

  const handleCellClick = (r: number, c: number, e: React.MouseEvent<HTMLTableCellElement>) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const drag = dragRef.current;
    const moved = Boolean(drag?.moved);
    dragRef.current = null;
    if (moved) return;

    const nativeText = window.getSelection()?.toString() ?? '';
    if (nativeText.length === 0) {
      window.getSelection()?.removeAllRanges();
      setAnchorCell({ r, c });
      setSelectedCells(new Set([`${r}:${c}`]));
    }
  };

  if (!analytics.hasKeywordColumn || !analytics.hasCampaignColumn) {
    return (
      <div className="space-y-4" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
        {periodFilterBar}
        <div className="notice-info">
          Keyword / Search Term or Campaign Name column was not found in the uploaded Ad Reports.
        </div>
      </div>
    );
  }

  if (analytics.entries.length === 0) {
    return (
      <div className="space-y-4" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <GitFork size={16} className="text-[#1D4ED8]" />
              <h4 className="font-display text-base font-bold text-[#1E3A8A] m-0">
                Keyword → Campaigns Overlap &amp; Cannibalization ({displayPeriod})
              </h4>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 mb-0">
              Sorted by Spends — expand any keyword to inspect competing campaigns, spend share &amp; ROAS efficiency.
            </p>
          </div>
        </div>
        {periodFilterBar}
        <div className="notice-info">
          No valid keyword-level spend rows detected for {displayPeriod}.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <GitFork size={16} className="text-[#1D4ED8]" />
            <h4 className="font-display text-base font-bold text-[#1E3A8A] m-0">
              Keyword → Campaigns Overlap &amp; Cannibalization ({displayPeriod})
            </h4>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 mb-0">
            Click chevron or double-click any Keyword row to reveal competing Campaigns — click any cell and press Ctrl+C to copy cleanly.
          </p>
        </div>
        {onExport && (
          <button type="button" className="btn-primary shrink-0" onClick={onExport}>
            <Download size={14} />
            <span>Export KW Overlap (.xlsx)</span>
          </button>
        )}
      </div>

      {periodFilterBar}

      {showKpis && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="kpi-card">
            <div className="kpi-label">Overlapping Keywords</div>
            <div className="kpi-value text-[#1E3A8A] tabular-nums">
              {analytics.cannibalizedKeywordCount.toLocaleString('en-US')}
            </div>
            <div className="kpi-hint tabular-nums">
              Out of {analytics.totalKeywordCount.toLocaleString('en-US')} KWs ({analytics.highOverlapCount} in 3+ camps)
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Cannibalized KW Spend</div>
            <div className="kpi-value text-[#1D4ED8] tabular-nums">
              ₹{Math.round(analytics.cannibalizedSpend).toLocaleString('en-US')}
            </div>
            <div className="kpi-hint tabular-nums">
              {analytics.cannibalizedSpendPct.toFixed(2)}% of ₹{Math.round(analytics.totalKeywordSpend).toLocaleString('en-US')} KW spend
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Overlap Sales &amp; ROAS</div>
            <div className="kpi-value text-[#0891B2] tabular-nums">
              ₹{Math.round(analytics.cannibalizedAdSales).toLocaleString('en-US')}
            </div>
            <div className="kpi-hint tabular-nums">
              ROAS {analytics.cannibalizedRoas.toFixed(2)}x · Avg MVP{' '}
              {analytics.overallAvgMvp !== null ? formatMvpValue(analytics.overallAvgMvp) : '—'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Top Overlapping Keyword</div>
            <div
              className="kpi-value text-[#0284C7] truncate"
              style={{ fontSize: '15px' }}
              title={analytics.topOverlapEntry?.keyword || 'None'}
            >
              {analytics.topOverlapEntry ? analytics.topOverlapEntry.keyword : 'No Overlaps'}
            </div>
            <div className="kpi-hint tabular-nums">
              {analytics.topOverlapEntry
                ? `${analytics.topOverlapEntry.campaignCount} Camps · ₹${Math.round(analytics.topOverlapEntry.spends).toLocaleString('en-US')} spend`
                : 'Single campaign per keyword'}
            </div>
          </div>
        </div>
      )}

      {/* Unified Filter & Search Toolbar */}
      <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: `All (${analytics.totalKeywordCount})` },
            {
              id: 'cannibalized' as const,
              label: `Overlap 2+ (${analytics.cannibalizedKeywordCount})`,
            },
            {
              id: 'high_overlap' as const,
              label: `High 3+ (${analytics.highOverlapCount})`,
            },
          ].map((btn) => {
            const active = filterMode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilterMode(btn.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-[#60A5FA] hover:text-[#1E3A8A]'
                }`}
              >
                {btn.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={toggleExpandAll}
            className="px-3 py-1.5 rounded-lg text-xs font-bold border border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A] hover:bg-[#DBEAFE] cursor-pointer transition-colors"
          >
            {allExpanded ? 'Collapse All' : 'Expand All'}
          </button>
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '32px', paddingRight: searchQuery ? '32px' : '12px' }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter keyword or campaign..."
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear cannibalization search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#1E3A8A] bg-transparent border-0 p-0.5 cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Table Controls & Selection Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="tabular-nums">
          {filteredAndSorted.length.toLocaleString('en-US')} keywords ·{' '}
          {expandedKeys.size > 0
            ? `${expandedKeys.size} expanded`
            : 'click › to expand campaigns'}
        </span>
        <div className="flex items-center gap-1.5">
          {selectedCells.size > 0 && (
            <>
              <span className="text-[#1D4ED8] font-bold">
                {selectedCells.size} {selectedCells.size === 1 ? 'cell' : 'cells'} selected (Ctrl+C)
              </span>
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: '30px', padding: '4px 9px', fontSize: '12px' }}
                onClick={() => {
                  setSelectedCells(new Set());
                  setAnchorCell(null);
                }}
              >
                <X size={13} />
                <span>Clear</span>
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ minHeight: '30px', padding: '4px 11px', fontSize: '12px' }}
                onClick={handleCopySelection}
              >
                {copiedMode === 'selection' ? <Check size={13} /> : <Copy size={13} />}
                <span>
                  {copiedMode === 'selection'
                    ? `Copied ${selectedCells.size}`
                    : `Copy (${selectedCells.size})`}
                </span>
              </button>
            </>
          )}
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: '30px', padding: '4px 10px', fontSize: '12px' }}
            onClick={handleCopyFullTable}
          >
            {copiedMode === 'table' ? (
              <Check size={13} className="text-[#0891B2]" />
            ) : (
              <Copy size={13} />
            )}
            <span>{copiedMode === 'table' ? 'Copied Table' : 'Copy Table'}</span>
          </button>
        </div>
      </div>

      {filteredAndSorted.length === 0 ? (
        <div className="notice-info">
          No keywords match your current overlap filter or search term.
        </div>
      ) : (
        <div
          ref={wrapRef}
          className="data-table-wrap scroll-smooth"
          style={{ maxHeight: '640px' }}
          tabIndex={0}
          onCopy={handleNativeCopy}
        >
          <table ref={tableRef} className="data-table">
            <thead>
              <tr>
                {COLUMNS.map((col, cIdx) => {
                  const isSorted = sortConfig.key === col.key;
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleSortClick(col.key)}
                      title={`Sort by ${col.label}`}
                      className={`data-th data-th-sortable ${
                        cIdx === 0
                          ? 'data-sticky-col data-sticky-edge text-left min-w-[240px]'
                          : col.isNum
                            ? 'text-right'
                            : 'text-center'
                      }`}
                    >
                      <span
                        className={`inline-flex items-center gap-1 ${
                          col.isNum ? 'justify-end pr-3' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {isSorted ? (
                          sortConfig.dir === 'desc' ? (
                            <ArrowDown size={12} className="text-[#1D4ED8]" />
                          ) : (
                            <ArrowUp size={12} className="text-[#1D4ED8]" />
                          )
                        ) : (
                          <ArrowUpDown size={11} className="text-slate-400 opacity-65" />
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {renderedRows.map((rItem, rIdx) => {
                if (rItem.kind === 'parent') {
                  const e = rItem.entry;
                  const isExp = expandedKeys.has(e.key);

                  return (
                    <tr
                      key={rItem.keyId}
                      className={isExp || e.isCannibalized ? 'bg-[#F8FAFC]' : ''}
                      style={{ height: '42px' }}
                    >
                      {COLUMNS.map((col, cIdx) => {
                        const isSel = selectedCells.has(`${rIdx}:${cIdx}`);
                        if (cIdx === 0) {
                          return (
                            <td
                              key={col.key}
                              data-r={rIdx}
                              data-c={cIdx}
                              onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                              onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                              onClick={(ev) => handleCellClick(rIdx, cIdx, ev)}
                              onDoubleClick={() => toggleExpand(e.key)}
                              className={`data-td-index data-sticky-col data-sticky-edge font-bold text-left ${
                                isSel ? 'data-td-selected' : ''
                              }`}
                              style={{ minWidth: '240px', maxWidth: '320px' }}
                            >
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onMouseDown={(ev) => ev.stopPropagation()}
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    toggleExpand(e.key);
                                  }}
                                  aria-expanded={isExp}
                                  aria-label={isExp ? `Collapse ${e.keyword}` : `Expand ${e.keyword}`}
                                  className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white cursor-pointer shrink-0 transition-colors select-none"
                                >
                                  {isExp ? (
                                    <ChevronDown size={14} />
                                  ) : (
                                    <ChevronRight size={14} />
                                  )}
                                </button>
                                <span
                                  className="text-left font-bold text-[#1E3A8A] selectable-text leading-snug"
                                  style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
                                >
                                  {e.keyword}
                                </span>
                              </div>
                            </td>
                          );
                        }

                        if (cIdx === 1) {
                          const overlapTone =
                            e.campaignCount >= 3
                              ? 'text-[#1E3A8A] font-bold'
                              : e.campaignCount === 2
                                ? 'text-[#0284C7] font-semibold'
                                : 'text-slate-500 font-medium';
                          return (
                            <td
                              key={col.key}
                              data-r={rIdx}
                              data-c={cIdx}
                              onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                              onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                              onClick={(ev) => handleCellClick(rIdx, cIdx, ev)}
                              className={`data-td text-center text-xs ${overlapTone} ${
                                isSel ? 'data-td-selected' : ''
                              }`}
                            >
                              {e.campaignCount} {e.campaignCount === 1 ? 'Camp.' : 'Camps.'} · {e.overlapStatus}
                            </td>
                          );
                        }

                        const trend =
                          col.key === 'adRoas'
                            ? e.roasTrend
                            : col.key === 'adSales'
                              ? e.salesTrend
                              : col.key === 'adOrders'
                                ? e.ordersTrend
                                : col.key === 'avgMvp'
                                  ? e.mvpTrend
                                  : null;

                        return (
                          <td
                            key={col.key}
                            data-r={rIdx}
                            data-c={cIdx}
                            onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                            onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                            onClick={(ev) => handleCellClick(rIdx, cIdx, ev)}
                            className={`data-td font-semibold text-slate-800 ${
                              isSel ? 'data-td-selected' : ''
                            }`}
                          >
                            <span className="metric-cell-aligned">
                              <span>{getCellText(rItem, cIdx)}</span>
                              <span className="inline-flex items-center justify-start w-3">
                                {trend && <RoasTrendIndicator trend={trend} />}
                              </span>
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                }

                // Child Campaign breakdown row inside expanded Keyword
                const c = rItem.child!;
                const isKeepWinner =
                  rItem.entry.campaignCount > 1 && c.recommendedAction === 'Keep (Best ROAS)';
                const isBleeder =
                  rItem.entry.campaignCount > 1 && c.recommendedAction.startsWith('Pause');

                return (
                  <tr
                    key={rItem.keyId}
                    className="data-row-city"
                    style={{ height: '38px' }}
                  >
                    {COLUMNS.map((col, cIdx) => {
                      const isSel = selectedCells.has(`${rIdx}:${cIdx}`);
                      if (cIdx === 0) {
                        return (
                          <td
                            key={col.key}
                            data-r={rIdx}
                            data-c={cIdx}
                            onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                            onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                            onClick={(ev) => handleCellClick(rIdx, cIdx, ev)}
                            className={`data-td-index data-sticky-col data-sticky-edge text-left pl-9 border-l-2 border-l-[#38BDF8] ${
                              isSel ? 'data-td-selected' : ''
                            }`}
                            style={{
                              background: '#F0F9FF',
                              color: '#0369A1',
                              fontWeight: 600,
                              minWidth: '240px',
                              maxWidth: '320px',
                            }}
                          >
                            <span className="selectable-text">{c.campaign}</span>
                          </td>
                        );
                      }

                      if (cIdx === 1) {
                        const actionColor = isKeepWinner
                          ? 'text-[#1E3A8A]'
                          : isBleeder
                            ? 'text-red-700'
                            : 'text-[#0369A1]';
                        return (
                          <td
                            key={col.key}
                            data-r={rIdx}
                            data-c={cIdx}
                            onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                            onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                            onClick={(ev) => handleCellClick(rIdx, cIdx, ev)}
                            className={`data-td text-center text-[11.5px] font-semibold ${actionColor} ${
                              isSel ? 'data-td-selected' : ''
                            }`}
                            style={{ background: '#F0F9FF' }}
                          >
                            {rItem.entry.campaignCount > 1
                              ? `${c.spendSharePct.toFixed(1)}% · ${c.recommendedAction}`
                              : `${c.spendSharePct.toFixed(1)}% Share`}
                          </td>
                        );
                      }

                      const trend =
                        col.key === 'adRoas'
                          ? c.roasTrend
                          : col.key === 'adSales'
                            ? c.salesTrend
                            : col.key === 'adOrders'
                              ? c.ordersTrend
                              : col.key === 'avgMvp'
                                ? c.mvpTrend
                                : null;

                      return (
                        <td
                          key={col.key}
                          data-r={rIdx}
                          data-c={cIdx}
                          onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                          onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                          onClick={(ev) => handleCellClick(rIdx, cIdx, ev)}
                          className={`data-td text-slate-700 ${isSel ? 'data-td-selected' : ''}`}
                          style={{ background: '#F0F9FF' }}
                        >
                          <span className="metric-cell-aligned">
                            <span>{getCellText(rItem, cIdx)}</span>
                            <span className="inline-flex items-center justify-start w-3">
                              {trend && <RoasTrendIndicator trend={trend} />}
                            </span>
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
