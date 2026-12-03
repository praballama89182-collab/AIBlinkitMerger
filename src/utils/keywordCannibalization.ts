import type { AdRow, DataRow, FlatTable } from '../types/analytics';
import { round2 } from './analytics';

export interface KeywordCampaignChild {
  campaign: string;
  impressions: number;
  cpm: number;
  atc: number;
  spends: number;
  adSales: number;
  adRoas: number;
  adOrders: number;
  acos: number;
  spendSharePct: number;
}

export interface KeywordCannibalizationEntry {
  key: string;
  keyword: string;
  campaignCount: number;
  isCannibalized: boolean;
  overlapStatus: string;
  impressions: number;
  cpm: number;
  atc: number;
  spends: number;
  adSales: number;
  adRoas: number;
  adOrders: number;
  acos: number;
  campaigns: KeywordCampaignChild[];
}

export interface KeywordCannibalizationAnalytics {
  hasKeywordColumn: boolean;
  hasCampaignColumn: boolean;
  entries: KeywordCannibalizationEntry[];
  totalKeywordCount: number;
  cannibalizedKeywordCount: number;
  highOverlapCount: number;
  totalKeywordSpend: number;
  cannibalizedSpend: number;
  cannibalizedSpendPct: number;
  cannibalizedAdSales: number;
  cannibalizedRoas: number;
  topOverlapEntry: KeywordCannibalizationEntry | null;
  summaryTable: FlatTable;
  flatBreakdownTable: FlatTable;
}

const INVALID_KEYWORD_VALUES = new Set([
  '',
  '#na',
  '#n/a',
  'n/a',
  'na',
  'null',
  'undefined',
  'nan',
  '-',
  '--',
  '—',
]);

function isInvalidKeyword(raw: string): boolean {
  return INVALID_KEYWORD_VALUES.has(raw.trim().toLowerCase());
}

function findColCI(cols: string[], candidates: string[]): string | null {
  for (const cand of candidates) {
    const exact = cols.find((c) => c.trim() === cand);
    if (exact) return exact;
  }
  for (const cand of candidates) {
    const ci = cols.find((c) => c.trim().toLowerCase() === cand.toLowerCase());
    if (ci) return ci;
  }
  return null;
}

export function buildKeywordCannibalizationAnalytics(params: {
  adRows: AdRow[];
  adColumns: string[];
  selectedMonth?: string;
}): KeywordCannibalizationAnalytics {
  const { adRows, adColumns, selectedMonth = 'All Months' } = params;

  const kwCol = findColCI(adColumns, [
    'Search Term',
    'Keyword',
    'Targeting Value',
    'keyword',
    'search_term',
  ]);
  const campCol = findColCI(adColumns, [
    'Campaign Name',
    'Campaign',
    'CampaignId',
    'Campaign ID',
    'campaign_name',
  ]);

  if (!kwCol || !campCol || adRows.length === 0) {
    return {
      hasKeywordColumn: Boolean(kwCol),
      hasCampaignColumn: Boolean(campCol),
      entries: [],
      totalKeywordCount: 0,
      cannibalizedKeywordCount: 0,
      highOverlapCount: 0,
      totalKeywordSpend: 0,
      cannibalizedSpend: 0,
      cannibalizedSpendPct: 0,
      cannibalizedAdSales: 0,
      cannibalizedRoas: 0,
      topOverlapEntry: null,
      summaryTable: { kind: 'flat', columns: [], rows: [] },
      flatBreakdownTable: { kind: 'flat', columns: [], rows: [] },
    };
  }

  const scopedRows =
    selectedMonth && selectedMonth !== 'All Months'
      ? adRows.filter((r) => r.Month === selectedMonth)
      : adRows;

  interface AccStats {
    impressions: number;
    atc: number;
    spends: number;
    adSales: number;
    adOrders: number;
  }

  interface KwBucket extends AccStats {
    displayCounts: Map<string, number>;
    campaigns: Map<string, AccStats>;
  }

  const kwMap = new Map<string, KwBucket>();

  for (const r of scopedRows) {
    const rawKw = r[kwCol] != null ? String(r[kwCol]).trim() : '';
    if (isInvalidKeyword(rawKw)) continue;

    const rawCamp = r[campCol] != null ? String(r[campCol]).trim() : '';
    const campName = isInvalidKeyword(rawCamp) ? 'Unspecified Campaign' : rawCamp;

    const kwKey = rawKw.toLowerCase().replace(/\s+/g, ' ');
    if (!kwMap.has(kwKey)) {
      kwMap.set(kwKey, {
        impressions: 0,
        atc: 0,
        spends: 0,
        adSales: 0,
        adOrders: 0,
        displayCounts: new Map<string, number>(),
        campaigns: new Map<string, AccStats>(),
      });
    }

    const kb = kwMap.get(kwKey)!;
    kb.impressions += r._impressions;
    kb.atc += r._atc;
    kb.spends += r._budget_consumed;
    kb.adSales += r._sales;
    kb.adOrders += r._orders;

    // Track display casing weighted by spend (plus 0.01 so zero-spend rows still pick a label)
    kb.displayCounts.set(rawKw, (kb.displayCounts.get(rawKw) ?? 0) + r._budget_consumed + 0.01);

    if (!kb.campaigns.has(campName)) {
      kb.campaigns.set(campName, {
        impressions: 0,
        atc: 0,
        spends: 0,
        adSales: 0,
        adOrders: 0,
      });
    }
    const cb = kb.campaigns.get(campName)!;
    cb.impressions += r._impressions;
    cb.atc += r._atc;
    cb.spends += r._budget_consumed;
    cb.adSales += r._sales;
    cb.adOrders += r._orders;
  }

  const entries: KeywordCannibalizationEntry[] = [];

  for (const [key, kb] of kwMap.entries()) {
    let bestLabel = key;
    let bestScore = -1;
    for (const [lbl, score] of kb.displayCounts.entries()) {
      if (score > bestScore) {
        bestScore = score;
        bestLabel = lbl;
      }
    }

    const totImp = Math.round(kb.impressions);
    const totAtc = Math.round(kb.atc);
    const totOrds = Math.round(kb.adOrders);
    const totSpends = round2(kb.spends);
    const totSales = round2(kb.adSales);
    const totCpm = totImp > 0 ? round2((totSpends / totImp) * 1000) : 0;
    const totRoas = totSpends > 0 ? round2(totSales / totSpends) : 0;
    const totAcos = totSales > 0 ? round2((totSpends / totSales) * 100) : 0;

    const children: KeywordCampaignChild[] = Array.from(kb.campaigns.entries())
      .map(([campaign, c]) => {
        const cImp = Math.round(c.impressions);
        const cAtc = Math.round(c.atc);
        const cOrds = Math.round(c.adOrders);
        const cSpends = round2(c.spends);
        const cSales = round2(c.adSales);
        const cCpm = cImp > 0 ? round2((cSpends / cImp) * 1000) : 0;
        const cRoas = cSpends > 0 ? round2(cSales / cSpends) : 0;
        const cAcos = cSales > 0 ? round2((cSpends / cSales) * 100) : 0;
        const spendSharePct = totSpends > 0 ? round2((cSpends / totSpends) * 100) : 0;

        return {
          campaign,
          impressions: cImp,
          cpm: cCpm,
          atc: cAtc,
          spends: cSpends,
          adSales: cSales,
          adRoas: cRoas,
          adOrders: cOrds,
          acos: cAcos,
          spendSharePct,
        };
      })
      .sort((a, b) => b.spends - a.spends || b.adSales - a.adSales);

    const campaignCount = children.length;
    const isCannibalized = campaignCount >= 2;
    const overlapStatus =
      campaignCount >= 3
        ? `High Overlap (${campaignCount})`
        : campaignCount === 2
          ? 'Overlap (2)'
          : 'Single Campaign';

    entries.push({
      key,
      keyword: bestLabel,
      campaignCount,
      isCannibalized,
      overlapStatus,
      impressions: totImp,
      cpm: totCpm,
      atc: totAtc,
      spends: totSpends,
      adSales: totSales,
      adRoas: totRoas,
      adOrders: totOrds,
      acos: totAcos,
      campaigns: children,
    });
  }

  // Sort keywords strictly from largest Spends to smallest (tie-break: Campaign count desc, Ad Sales desc)
  entries.sort(
    (a, b) =>
      b.spends - a.spends || b.campaignCount - a.campaignCount || b.adSales - a.adSales
  );

  const cannibalizedEntries = entries.filter((e) => e.isCannibalized);
  const highOverlapCount = entries.filter((e) => e.campaignCount >= 3).length;
  const totalKeywordSpend = round2(entries.reduce((s, e) => s + e.spends, 0));
  const cannibalizedSpend = round2(cannibalizedEntries.reduce((s, e) => s + e.spends, 0));
  const cannibalizedSpendPct =
    totalKeywordSpend > 0 ? round2((cannibalizedSpend / totalKeywordSpend) * 100) : 0;
  const cannibalizedAdSales = round2(cannibalizedEntries.reduce((s, e) => s + e.adSales, 0));
  const cannibalizedRoas =
    cannibalizedSpend > 0 ? round2(cannibalizedAdSales / cannibalizedSpend) : 0;
  const topOverlapEntry = cannibalizedEntries[0] ?? null;

  const summaryRows: DataRow[] = entries.map((e) => ({
    'KEYWORD / SEARCH TERM': e.keyword,
    CAMPAIGNS: e.campaignCount,
    'OVERLAP STATUS': e.overlapStatus,
    IMPRESSIONS: e.impressions,
    SPENDS: e.spends,
    CPM: e.cpm,
    ATC: e.atc,
    'AD ORDERS': e.adOrders,
    'AD SALES': e.adSales,
    'AD ROAS': e.adRoas,
    ACOS: e.acos,
  }));

  if (summaryRows.length > 0) {
    const totImp = entries.reduce((s, e) => s + e.impressions, 0);
    const totAtc = entries.reduce((s, e) => s + e.atc, 0);
    const totOrds = entries.reduce((s, e) => s + e.adOrders, 0);
    const totSales = round2(entries.reduce((s, e) => s + e.adSales, 0));
    summaryRows.push({
      'KEYWORD / SEARCH TERM': `Grand Total (${entries.length} Keywords)`,
      CAMPAIGNS: cannibalizedEntries.length,
      'OVERLAP STATUS': `${cannibalizedEntries.length} Cannibalized`,
      IMPRESSIONS: totImp,
      SPENDS: totalKeywordSpend,
      CPM: totImp > 0 ? round2((totalKeywordSpend / totImp) * 1000) : 0,
      ATC: totAtc,
      'AD ORDERS': totOrds,
      'AD SALES': totSales,
      'AD ROAS': totalKeywordSpend > 0 ? round2(totSales / totalKeywordSpend) : 0,
      ACOS: totSales > 0 ? round2((totalKeywordSpend / totSales) * 100) : 0,
    });
  }

  const summaryTable: FlatTable = {
    kind: 'flat',
    columns: [
      'KEYWORD / SEARCH TERM',
      'CAMPAIGNS',
      'OVERLAP STATUS',
      'IMPRESSIONS',
      'SPENDS',
      'CPM',
      'ATC',
      'AD ORDERS',
      'AD SALES',
      'AD ROAS',
      'ACOS',
    ],
    rows: summaryRows,
  };

  const flatRows: DataRow[] = [];
  for (const e of entries) {
    for (const c of e.campaigns) {
      flatRows.push({
        'KEYWORD / SEARCH TERM': e.keyword,
        'TOTAL CAMPAIGNS': e.campaignCount,
        'CAMPAIGN NAME': c.campaign,
        'SPEND SHARE %': c.spendSharePct,
        IMPRESSIONS: c.impressions,
        SPENDS: c.spends,
        CPM: c.cpm,
        ATC: c.atc,
        'AD ORDERS': c.adOrders,
        'AD SALES': c.adSales,
        'AD ROAS': c.adRoas,
        ACOS: c.acos,
      });
    }
  }

  const flatBreakdownTable: FlatTable = {
    kind: 'flat',
    columns: [
      'KEYWORD / SEARCH TERM',
      'TOTAL CAMPAIGNS',
      'CAMPAIGN NAME',
      'SPEND SHARE %',
      'IMPRESSIONS',
      'SPENDS',
      'CPM',
      'ATC',
      'AD ORDERS',
      'AD SALES',
      'AD ROAS',
      'ACOS',
    ],
    rows: flatRows,
  };

  return {
    hasKeywordColumn: true,
    hasCampaignColumn: true,
    entries,
    totalKeywordCount: entries.length,
    cannibalizedKeywordCount: cannibalizedEntries.length,
    highOverlapCount,
    totalKeywordSpend,
    cannibalizedSpend,
    cannibalizedSpendPct,
    cannibalizedAdSales,
    cannibalizedRoas,
    topOverlapEntry,
    summaryTable,
    flatBreakdownTable,
  };
}
