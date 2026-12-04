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
  | 'cpm'
  | 'atc'
  | 'adOrders'
  | 'adSales'
  | 'adRoas'
  | 'acos'
  | 'avgMvp';

interface KeywordCannibalizationPanelProps {
  analytics: KeywordCannibalizationAnalytics;
  selectedMonth: string;
  periodLabel?: string;
  periodFilterBar?: React.ReactNode;
  showKpis?: boolean;
  onExport?: () => Promise<void>;
}

const COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: 'keyword', label: 'KEYWORD / SEARCH TERM' },
  { key: 'campaignCount', label: 'CAMPAIGNS' },
  { key: 'impressions', label: 'IMPRESSIONS' },
  { key: 'spends', label: 'SPENDS (₹)' },
  { key: 'avgMvp', label: 'AVG MVP' },
  { key: 'cpm', label: 'CPM (₹)' },
  { key: 'atc', label: 'ATC' },
  { key: 'adOrders', label: 'AD ORDERS' },
  { key: 'adSales', label: 'AD SALES (₹)' },
  { key: 'adRoas', label: 'AD ROAS' },
  { key: 'acos', label: 'ACOS' },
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

  // Cell range selection for Excel-style copy-paste
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set());
  const [anchorCell, setAnchorCell] = useState<{ r: number; c: number } | null>(null);
  const [copiedMode, setCopiedMode] = useState<'none' | 'selection' | 'table'>('none');
  const isDraggingRef = useRef(false);
  const dragMovedRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSelectedCells(new Set());
    setAnchorCell(null);
  }, [filterMode, searchQuery, sortConfig, displayPeriod]);

  useEffect(() => {
    const onUp = () => {
      isDraggingRef.current = false;
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, []);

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

    const sorted = [...list].sort((a, b) => {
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
    return sorted;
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
          return `${e.campaignCount} (${e.overlapStatus})`;
        case 'impressions':
          return e.impressions.toLocaleString('en-US');
        case 'spends':
          return e.spends.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        case 'avgMvp':
          return e.avgMvp !== null ? e.avgMvp.toFixed(2) : '—';
        case 'cpm':
          return e.cpm.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        case 'atc':
          return e.atc.toLocaleString('en-US');
        case 'adOrders':
          return e.adOrders.toLocaleString('en-US');
        case 'adSales':
          return e.adSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        case 'adRoas':
          return e.adRoas.toFixed(2);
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
          ? `${c.spendSharePct.toFixed(2)}% Spend Share · ${c.recommendedAction}`
          : `${c.spendSharePct.toFixed(2)}% Spend Share`;
      case 'impressions':
        return c.impressions.toLocaleString('en-US');
      case 'spends':
        return c.spends.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      case 'avgMvp':
        return c.avgMvp !== null ? c.avgMvp.toFixed(2) : '—';
      case 'cpm':
        return c.cpm.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      case 'atc':
        return c.atc.toLocaleString('en-US');
      case 'adOrders':
        return c.adOrders.toLocaleString('en-US');
      case 'adSales':
        return c.adSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      case 'adRoas':
        return c.adRoas.toFixed(2);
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

  // Global Ctrl+C / Cmd+C and Escape support when cells are selected
  useEffect(() => {
    const onDocKeyDown = (e: KeyboardEvent) => {
      if (selectedCells.size === 0) return;
      const activeTag = document.activeElement?.tagName ?? '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

      if (e.key === 'Escape') {
        setSelectedCells(new Set());
        setAnchorCell(null);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const nativeText = window.getSelection()?.toString() ?? '';
        if (selectedCells.size === 1 && nativeText.length > 0) return;
        e.preventDefault();
        void handleCopySelection();
      }
    };
    document.addEventListener('keydown', onDocKeyDown);
    return () => document.removeEventListener('keydown', onDocKeyDown);
  }, [selectedCells, handleCopySelection]);

  const handleNativeCopy = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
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
          e.preventDefault();
          e.clipboardData.setData('text/plain', buildExcelTsv(gridRows));
          e.clipboardData.setData('text/html', buildExcelHtmlTable(gridRows, 0));
          flashCopied('selection');
          return;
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
            e.preventDefault();
            e.clipboardData.setData('text/plain', buildExcelTsv(gridRows));
            e.clipboardData.setData('text/html', buildExcelHtmlTable(gridRows, 0));
            flashCopied('selection');
            return;
          }
        }

        if (nativeText) {
          e.preventDefault();
          const cleaned = stripUiSignsMultiline(nativeText);
          e.clipboardData.setData('text/plain', cleaned);
          e.clipboardData.setData(
            'text/html',
            buildExcelHtmlTable(
              cleaned.split(/\r?\n/).map((line) =>
                line.split('\t').map((cell) => ({ text: cell }))
              ),
              0
            )
          );
          flashCopied('selection');
        }
      }
    },
    [selectedCells, buildGridCell, flashCopied]
  );

  const handleCellMouseDown = (
    r: number,
    c: number,
    e: React.MouseEvent<HTMLTableCellElement>
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    isDraggingRef.current = true;
    dragMovedRef.current = false;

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
    } else if (e.ctrlKey || e.metaKey) {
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
    } else {
      setAnchorCell({ r, c });
      setSelectedCells(new Set([`${r}:${c}`]));
    }
  };

  const handleCellMouseEnter = (r: number, c: number) => {
    if (!isDraggingRef.current || !anchorCell) return;
    dragMovedRef.current = true;
    window.getSelection()?.removeAllRanges();
    const next = new Set<string>();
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
  };

  const handleTableKeyDown = async (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedCells.size > 0) {
      const nativeSel = window.getSelection()?.toString() || '';
      if (!nativeSel) {
        e.preventDefault();
        await handleCopySelection();
      }
    } else if (e.key === 'Escape' && selectedCells.size > 0) {
      setSelectedCells(new Set());
      setAnchorCell(null);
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
                Keyword Cannibalization &amp; Campaign Overlap ({displayPeriod})
              </h4>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 mb-0">
              Keywords &amp; Search Terms sorted by Spends — click the arrow beside any keyword to inspect every competing Campaign and compare Spend Share %, ROAS, and ACOS.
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
              Keyword Cannibalization &amp; Campaign Overlap ({displayPeriod})
            </h4>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 mb-0">
            Keywords &amp; Search Terms sorted by Spends — click the arrow beside any keyword to inspect every competing Campaign and compare Spend Share %, ROAS, and ACOS.
          </p>
        </div>
        {onExport && (
          <button type="button" className="btn-primary shrink-0" onClick={onExport}>
            <Download size={14} />
            <span>Download Keyword Cannibalization (.xlsx)</span>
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
              Out of {analytics.totalKeywordCount.toLocaleString('en-US')} active keywords ({analytics.highOverlapCount} in 3+ campaigns)
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Cannibalized Keyword Spend</div>
            <div className="kpi-value text-[#1D4ED8] tabular-nums">
              ₹{Math.round(analytics.cannibalizedSpend).toLocaleString('en-US')}
            </div>
            <div className="kpi-hint tabular-nums">
              {analytics.cannibalizedSpendPct.toFixed(2)}% of total ₹{Math.round(analytics.totalKeywordSpend).toLocaleString('en-US')} KW spend
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Cannibalized Ad Sales &amp; ROAS</div>
            <div className="kpi-value text-[#0891B2] tabular-nums">
              ₹{Math.round(analytics.cannibalizedAdSales).toLocaleString('en-US')}
            </div>
            <div className="kpi-hint tabular-nums">
              Blended Overlap ROAS: {analytics.cannibalizedRoas.toFixed(2)}x
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Top Overlapping Keyword</div>
            <div
              className="kpi-value text-[#0284C7] truncate"
              style={{ fontSize: '16px' }}
              title={analytics.topOverlapEntry?.keyword || 'None'}
            >
              {analytics.topOverlapEntry ? analytics.topOverlapEntry.keyword : 'No Overlaps'}
            </div>
            <div className="kpi-hint tabular-nums">
              {analytics.topOverlapEntry
                ? `${analytics.topOverlapEntry.campaignCount} Campaigns · ₹${Math.round(analytics.topOverlapEntry.spends).toLocaleString('en-US')} spend`
                : 'Every keyword runs in a single campaign'}
            </div>
          </div>
        </div>
      )}

      {/* Search & Overlap Filter Toolbar */}
      <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            {
              id: 'all' as const,
              label: `All Keywords (${analytics.totalKeywordCount})`,
            },
            {
              id: 'cannibalized' as const,
              label: `Cannibalized (2+ Campaigns) (${analytics.cannibalizedKeywordCount})`,
            },
            {
              id: 'high_overlap' as const,
              label: `High Overlap (3+) (${analytics.highOverlapCount})`,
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
            {allExpanded ? 'Collapse All Arrows' : 'Expand All Keywords'}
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
            placeholder="Search keyword or campaign..."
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
        <span>
          Showing {filteredAndSorted.length.toLocaleString('en-US')} keywords (click arrow to expand competing campaigns · click header to sort · drag or Ctrl/Shift-click cells &amp; Copy to Excel)
        </span>
        <div className="flex items-center gap-1.5">
          {selectedCells.size > 0 && (
            <>
              <span className="text-[#1D4ED8] font-bold">
                {selectedCells.size} cell{selectedCells.size === 1 ? '' : 's'} selected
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
                    ? `Copied ${selectedCells.size} Cell${selectedCells.size === 1 ? '' : 's'}`
                    : `Copy Selected (${selectedCells.size})`}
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
            {copiedMode === 'table' ? <Check size={13} className="text-[#0891B2]" /> : <Copy size={13} />}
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
          className="data-table-wrap"
          tabIndex={0}
          onKeyDown={handleTableKeyDown}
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
                        cIdx === 0 ? 'data-sticky-col data-sticky-edge text-left' : ''
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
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
                  const rowBgClass = e.isCannibalized ? 'bg-[#F8FAFC]' : '';

                  return (
                    <tr key={rItem.keyId} className={rowBgClass}>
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
                              onDoubleClick={() => toggleExpand(e.key)}
                              className={`data-td-index data-sticky-col data-sticky-edge font-bold text-left ${
                                isSel ? 'data-td-selected' : ''
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onMouseDown={(ev) => ev.stopPropagation()}
                                  onClick={() => toggleExpand(e.key)}
                                  aria-expanded={isExp}
                                  aria-label={isExp ? `Collapse ${e.keyword}` : `Expand ${e.keyword}`}
                                  className="w-5 h-5 inline-flex items-center justify-center rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white cursor-pointer shrink-0 transition-colors select-none"
                                >
                                  {isExp ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                </button>
                                <span
                                  className="text-left font-bold text-[#1E3A8A] selectable-text"
                                  style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
                                >
                                  {e.keyword}
                                </span>
                              </div>
                            </td>
                          );
                        }

                        if (cIdx === 1) {
                          return (
                            <td
                              key={col.key}
                              data-r={rIdx}
                              data-c={cIdx}
                              onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                              onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                              className={`data-td ${isSel ? 'data-td-selected' : ''}`}
                            >
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                                  e.campaignCount >= 3
                                    ? 'bg-[#DBEAFE] text-[#1E3A8A] border border-[#93C5FD]'
                                    : e.campaignCount === 2
                                      ? 'bg-[#E0F2FE] text-[#0369A1] border border-[#7DD3FC]'
                                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                {e.campaignCount} {e.campaignCount === 1 ? 'Camp.' : 'Camps.'} · {e.overlapStatus}
                              </span>
                            </td>
                          );
                        }

                        return (
                          <td
                            key={col.key}
                            data-r={rIdx}
                            data-c={cIdx}
                            onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                            onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                            className={`data-td font-semibold text-slate-800 ${
                              isSel ? 'data-td-selected' : ''
                            }`}
                          >
                            <span className="inline-flex items-center justify-center">
                              <span>{getCellText(rItem, cIdx)}</span>
                              {col.key === 'adRoas' && <RoasTrendIndicator trend={e.roasTrend} />}
                              {col.key === 'adSales' && <RoasTrendIndicator trend={e.salesTrend} />}
                              {col.key === 'adOrders' && <RoasTrendIndicator trend={e.ordersTrend} />}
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
                  <tr key={rItem.keyId} className="data-row-city">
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
                            className={`data-td-index data-sticky-col data-sticky-edge text-left pl-8 ${
                              isSel ? 'data-td-selected' : ''
                            }`}
                            style={{ background: '#F0F9FF', color: '#0369A1', fontWeight: 600 }}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span aria-hidden="true" className="text-[#0284C7] select-none">
                                ↳
                              </span>
                              <span className="selectable-text">{c.campaign}</span>
                            </span>
                          </td>
                        );
                      }

                      if (cIdx === 1) {
                        return (
                          <td
                            key={col.key}
                            data-r={rIdx}
                            data-c={cIdx}
                            onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                            onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                            className={`data-td ${isSel ? 'data-td-selected' : ''}`}
                            style={{ background: '#F0F9FF' }}
                          >
                            <span className="inline-flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold text-[#0369A1]">
                              <span>{c.spendSharePct.toFixed(2)}% Share</span>
                              {rItem.entry.campaignCount > 1 && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] ${
                                    isKeepWinner
                                      ? 'bg-[#DBEAFE] text-[#1E3A8A]'
                                      : isBleeder
                                        ? 'bg-sky-100 text-[#0369A1] border border-sky-300'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {c.recommendedAction}
                                </span>
                              )}
                            </span>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={col.key}
                          data-r={rIdx}
                          data-c={cIdx}
                          onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                          onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                          className={`data-td text-slate-700 ${isSel ? 'data-td-selected' : ''}`}
                          style={{ background: '#F0F9FF' }}
                        >
                          <span className="inline-flex items-center justify-center">
                            <span>{getCellText(rItem, cIdx)}</span>
                            {col.key === 'adRoas' && <RoasTrendIndicator trend={c.roasTrend} />}
                            {col.key === 'adSales' && <RoasTrendIndicator trend={c.salesTrend} />}
                            {col.key === 'adOrders' && <RoasTrendIndicator trend={c.ordersTrend} />}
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
