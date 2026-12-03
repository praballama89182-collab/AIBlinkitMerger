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
import { copyTextSafe } from './DataTable';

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
  | 'acos';

interface KeywordCannibalizationPanelProps {
  analytics: KeywordCannibalizationAnalytics;
  selectedMonth: string;
  showKpis?: boolean;
  onExport?: () => Promise<void>;
}

const COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: 'keyword', label: 'KEYWORD / SEARCH TERM' },
  { key: 'campaignCount', label: 'CAMPAIGNS' },
  { key: 'impressions', label: 'IMPRESSIONS' },
  { key: 'spends', label: 'SPENDS (₹)' },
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const KeywordCannibalizationPanel: React.FC<KeywordCannibalizationPanelProps> = ({
  analytics,
  selectedMonth,
  showKpis = true,
  onExport,
}) => {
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
  const [copiedCells, setCopiedCells] = useState(false);
  const isDraggingRef = useRef(false);
  const dragMovedRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedCells(new Set());
    setAnchorCell(null);
  }, [filterMode, searchQuery, sortConfig, selectedMonth]);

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

  const getCellText = useCallback((row: RenderedRow, colIdx: number): string => {
    if (row.kind === 'parent') {
      const e = row.entry;
      switch (colIdx) {
        case 0:
          return e.keyword;
        case 1:
          return `${e.campaignCount} (${e.overlapStatus})`;
        case 2:
          return e.impressions.toLocaleString('en-US');
        case 3:
          return e.spends.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        case 4:
          return e.cpm.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        case 5:
          return e.atc.toLocaleString('en-US');
        case 6:
          return e.adOrders.toLocaleString('en-US');
        case 7:
          return e.adSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        case 8:
          return `${e.adRoas.toFixed(2)}x`;
        case 9:
          return `${e.acos.toFixed(2)}%`;
        default:
          return '';
      }
    }
    const c = row.child!;
    switch (colIdx) {
      case 0:
        return `↳ ${c.campaign}`;
      case 1:
        return `${c.spendSharePct.toFixed(2)}% Spend Share`;
      case 2:
        return c.impressions.toLocaleString('en-US');
      case 3:
        return c.spends.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      case 4:
        return c.cpm.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      case 5:
        return c.atc.toLocaleString('en-US');
      case 6:
        return c.adOrders.toLocaleString('en-US');
      case 7:
        return c.adSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      case 8:
        return `${c.adRoas.toFixed(2)}x`;
      case 9:
        return `${c.acos.toFixed(2)}%`;
      default:
        return '';
    }
  }, []);

  const handleCopySelection = useCallback(async () => {
    if (selectedCells.size === 0) return false;
    const coords = Array.from(selectedCells).map((k) => {
      const [r, c] = k.split(':').map(Number);
      return { r, c };
    });
    const minR = Math.min(...coords.map((x) => x.r));
    const maxR = Math.max(...coords.map((x) => x.r));
    const minC = Math.min(...coords.map((x) => x.c));
    const maxC = Math.max(...coords.map((x) => x.c));

    const tsvRows: string[] = [];
    const htmlRows: string[] = [];

    for (let r = minR; r <= maxR; r++) {
      const row = renderedRows[r];
      if (!row) continue;
      const lineTsv: string[] = [];
      const lineHtml: string[] = [];
      for (let c = minC; c <= maxC; c++) {
        const isSel = selectedCells.has(`${r}:${c}`);
        const val = isSel ? getCellText(row, c) : '';
        lineTsv.push(val);
        lineHtml.push(
          `<td style="border:1px solid #cbd5e1;padding:6px 10px;font-family:Arial,Helvetica,sans-serif;font-size:10pt;${
            c === 0 ? 'text-align:left;font-weight:700;' : 'text-align:center;'
          }">${escapeHtml(val)}</td>`
        );
      }
      tsvRows.push(lineTsv.join('\t'));
      htmlRows.push(`<tr>${lineHtml.join('')}</tr>`);
    }

    const tsv = tsvRows.join('\n');
    const html = `<table style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:10pt;">${htmlRows.join('')}</table>`;

    let ok = false;
    if (
      typeof window !== 'undefined' &&
      window.navigator?.clipboard?.write &&
      typeof ClipboardItem !== 'undefined'
    ) {
      try {
        await window.navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': new Blob([tsv], { type: 'text/plain' }),
            'text/html': new Blob([html], { type: 'text/html' }),
          }),
        ]);
        ok = true;
      } catch {
        ok = await copyTextSafe(tsv);
      }
    } else {
      ok = await copyTextSafe(tsv);
    }

    if (ok) {
      setCopiedCells(true);
      window.setTimeout(() => setCopiedCells(false), 1800);
    }
    return ok;
  }, [selectedCells, renderedRows, getCellText]);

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
      <div className="notice-info">
        Keyword / Search Term or Campaign Name column was not found in the uploaded Ad Reports.
      </div>
    );
  }

  if (analytics.entries.length === 0) {
    return (
      <div className="notice-info">
        No valid keyword-level spend rows detected for {selectedMonth}.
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
              Keyword Cannibalization &amp; Campaign Overlap ({selectedMonth})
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
          Showing {filteredAndSorted.length.toLocaleString('en-US')} keywords (click arrow to expand competing campaigns · click header to sort · drag or Ctrl/Shift-click cells to copy)
        </span>
        {selectedCells.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-[#1D4ED8] font-bold">
              {selectedCells.size} cell{selectedCells.size === 1 ? '' : 's'} selected
            </span>
            <button type="button" className="btn-secondary" onClick={handleCopySelection}>
              {copiedCells ? <Check size={13} className="text-[#0891B2]" /> : <Copy size={13} />}
              <span>{copiedCells ? 'Copied' : 'Copy Selected'}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSelectedCells(new Set());
                setAnchorCell(null);
              }}
            >
              <X size={13} />
              <span>Clear</span>
            </button>
          </div>
        )}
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
        >
          <table className="data-table">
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
                              onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                              onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                              className={`data-td-index data-sticky-col data-sticky-edge font-bold text-left ${
                                isSel ? 'data-td-selected' : ''
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(e.key)}
                                  aria-expanded={isExp}
                                  aria-label={isExp ? `Collapse ${e.keyword}` : `Expand ${e.keyword}`}
                                  className="w-5 h-5 inline-flex items-center justify-center rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white cursor-pointer shrink-0 transition-colors"
                                >
                                  {isExp ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(e.key)}
                                  className="text-left bg-transparent border-0 p-0 font-bold text-[#1E3A8A] hover:text-[#1D4ED8] cursor-pointer selectable-text"
                                  style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
                                >
                                  {e.keyword}
                                </button>
                              </div>
                            </td>
                          );
                        }

                        if (cIdx === 1) {
                          return (
                            <td
                              key={col.key}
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
                            onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                            onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                            className={`data-td font-semibold text-slate-800 ${
                              isSel ? 'data-td-selected' : ''
                            }`}
                          >
                            {getCellText(rItem, cIdx)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                }

                // Child Campaign breakdown row inside expanded Keyword
                const c = rItem.child!;
                const bestCampRoas = Math.max(...rItem.entry.campaigns.map((x) => x.adRoas));
                const isBestRoas =
                  rItem.entry.campaignCount > 1 && c.adRoas > 0 && c.adRoas === bestCampRoas;

                return (
                  <tr key={rItem.keyId} className="data-row-city">
                    {COLUMNS.map((col, cIdx) => {
                      const isSel = selectedCells.has(`${rIdx}:${cIdx}`);
                      if (cIdx === 0) {
                        return (
                          <td
                            key={col.key}
                            onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                            onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                            className={`data-td-index data-sticky-col data-sticky-edge text-left pl-8 ${
                              isSel ? 'data-td-selected' : ''
                            }`}
                            style={{ background: '#F0F9FF', color: '#0369A1', fontWeight: 600 }}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span className="text-[#0284C7]">↳</span>
                              <span>{c.campaign}</span>
                            </span>
                          </td>
                        );
                      }

                      if (cIdx === 1) {
                        return (
                          <td
                            key={col.key}
                            onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                            onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                            className={`data-td ${isSel ? 'data-td-selected' : ''}`}
                            style={{ background: '#F0F9FF' }}
                          >
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0369A1]">
                              <span>{c.spendSharePct.toFixed(2)}% Spend Share</span>
                              {isBestRoas && (
                                <span className="px-1.5 py-0.5 rounded bg-[#DBEAFE] text-[#1E3A8A] text-[10px]">
                                  Top ROAS
                                </span>
                              )}
                            </span>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={col.key}
                          onMouseDown={(ev) => handleCellMouseDown(rIdx, cIdx, ev)}
                          onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                          className={`data-td text-slate-700 ${isSel ? 'data-td-selected' : ''}`}
                          style={{ background: '#F0F9FF' }}
                        >
                          {getCellText(rItem, cIdx)}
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
