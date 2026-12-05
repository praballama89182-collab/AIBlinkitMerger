import type { AdRow, DataRow, FlatTable, RoasTrendMeta } from '../types/analytics';
import {
  computeMoMMvpTrend,
  computeMoMRoasTrendForPair,
  computeValueTrend,
  getCalendarMonthsAsc,
  getPriorRawMonth,
  round1,
  round2,
} from './analytics';
import { formatDateYmd } from './parsers';

export interface KeywordCampaignChild {
  campaign: string;
  impressions: number;
  cpm: number;
  atc: number;
  spends: number;
  adSales: number;
  adRoas: number;
  roasTrend: RoasTrendMeta | null;
  salesTrend?: RoasTrendMeta | null;
  ordersTrend?: RoasTrendMeta | null;
  mvpTrend?: RoasTrendMeta | null;
  adOrders: number;
  acos: number;
  avgMvp: number | null;
  spendSharePct: number;
  recommendedAction: string;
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
  roasTrend: RoasTrendMeta | null;
  salesTrend?: RoasTrendMeta | null;
  ordersTrend?: RoasTrendMeta | null;
  mvpTrend?: RoasTrendMeta | null;
  adOrders: number;
  acos: number;
  avgMvp: number | null;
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
  overallAvgMvp: number | null;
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

export function isInvalidKeywordValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  return INVALID_KEYWORD_VALUES.has(String(val).trim().toLowerCase());
}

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
  selectedMonths?: string[] | null;
  startDate?: string;
  endDate?: string;
}): KeywordCannibalizationAnalytics {
  const {
    adRows,
    adColumns,
    selectedMonth = 'All Months',
    selectedMonths = null,
    startDate = '',
    endDate = '',
  } = params;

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
      overallAvgMvp: null,
      topOverlapEntry: null,
      summaryTable: { kind: 'flat', columns: [], rows: [] },
      flatBreakdownTable: { kind: 'flat', columns: [], rows: [] },
    };
  }

  let scopedRows = adRows;
  if (selectedMonths && selectedMonths.length > 0) {
    const allowed = new Set(selectedMonths);
    scopedRows = scopedRows.filter((r) => allowed.has(r.Month));
  } else if (selectedMonth && selectedMonth !== 'All Months') {
    scopedRows = scopedRows.filter((r) => r.Month === selectedMonth);
  }
  if (startDate || endDate) {
    scopedRows = scopedRows.filter((r) => {
      if (!r._date_dt) return false;
      const dStr = formatDateYmd(r._date_dt);
      if (!dStr) return false;
      if (startDate && dStr < startDate) return false;
      if (endDate && dStr > endDate) return false;
      return true;
    });
  }

  const rawMonthsAsc = getCalendarMonthsAsc(adRows);
  const scopedMonths = getCalendarMonthsAsc(scopedRows);
  const hasCustomDates = Boolean(startDate || endDate);
  const currM =
    !hasCustomDates && scopedMonths.length > 0 ? scopedMonths[scopedMonths.length - 1] : '';
  const prevM = currM ? getPriorRawMonth(rawMonthsAsc, currM) : null;
  const hasTrendPair = prevM !== null;

  interface AccStats {
    impressions: number;
    atc: number;
    spends: number;
    adSales: number;
    adOrders: number;
    mvpSum: number;
    mvpCount: number;
  }

  interface KwBucket extends AccStats {
    displayCounts: Map<string, number>;
    campaigns: Map<string, AccStats>;
  }

  const kwMap = new Map<string, KwBucket>();
  let totMvpSum = 0;
  let totMvpCount = 0;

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
        mvpSum: 0,
        mvpCount: 0,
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
    if (r._most_viewed_position > 0) {
      kb.mvpSum += r._most_viewed_position;
      kb.mvpCount += 1;
      totMvpSum += r._most_viewed_position;
      totMvpCount += 1;
    }

    kb.displayCounts.set(rawKw, (kb.displayCounts.get(rawKw) ?? 0) + r._budget_consumed + 0.01);

    if (!kb.campaigns.has(campName)) {
      kb.campaigns.set(campName, {
        impressions: 0,
        atc: 0,
        spends: 0,
        adSales: 0,
        adOrders: 0,
        mvpSum: 0,
        mvpCount: 0,
      });
    }
    const cb = kb.campaigns.get(campName)!;
    cb.impressions += r._impressions;
    cb.atc += r._atc;
    cb.spends += r._budget_consumed;
    cb.adSales += r._sales;
    cb.adOrders += r._orders;
    if (r._most_viewed_position > 0) {
      cb.mvpSum += r._most_viewed_position;
      cb.mvpCount += 1;
    }
  }

  type PairAgg = {
    spends: number;
    sales: number;
    orders: number;
    mvpSum: number;
    mvpCount: number;
  };
  const kwMonthStats = new Map<string, Map<string, PairAgg>>();
  const kwCampMonthStats = new Map<string, Map<string, PairAgg>>();

  if (hasTrendPair && prevM) {
    for (const r of adRows) {
      if (r.Month !== prevM && r.Month !== currM) continue;
      const rawKw = r[kwCol] != null ? String(r[kwCol]).trim() : '';
      if (isInvalidKeyword(rawKw)) continue;
      const rawCamp = r[campCol] != null ? String(r[campCol]).trim() : '';
      const campName = isInvalidKeyword(rawCamp) ? 'Unspecified Campaign' : rawCamp;
      const kwKey = rawKw.toLowerCase().replace(/\s+/g, ' ');

      if (!kwMonthStats.has(kwKey)) kwMonthStats.set(kwKey, new Map());
      const kMap = kwMonthStats.get(kwKey)!;
      const kAcc = kMap.get(r.Month) ?? {
        spends: 0,
        sales: 0,
        orders: 0,
        mvpSum: 0,
        mvpCount: 0,
      };
      kAcc.spends += r._budget_consumed;
      kAcc.sales += r._sales;
      kAcc.orders += r._orders;
      if (r._most_viewed_position > 0) {
        kAcc.mvpSum += r._most_viewed_position;
        kAcc.mvpCount += 1;
      }
      kMap.set(r.Month, kAcc);

      const compositeKey = `${kwKey}|||${campName}`;
      if (!kwCampMonthStats.has(compositeKey)) kwCampMonthStats.set(compositeKey, new Map());
      const cMap = kwCampMonthStats.get(compositeKey)!;
      const cAcc = cMap.get(r.Month) ?? {
        spends: 0,
        sales: 0,
        orders: 0,
        mvpSum: 0,
        mvpCount: 0,
      };
      cAcc.spends += r._budget_consumed;
      cAcc.sales += r._sales;
      cAcc.orders += r._orders;
      if (r._most_viewed_position > 0) {
        cAcc.mvpSum += r._most_viewed_position;
        cAcc.mvpCount += 1;
      }
      cMap.set(r.Month, cAcc);
    }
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
    const totAvgMvp = kb.mvpCount > 0 ? round1(kb.mvpSum / kb.mvpCount) : null;

    const rawChildren = Array.from(kb.campaigns.entries())
      .map(([campaign, c]) => {
        const cImp = Math.round(c.impressions);
        const cAtc = Math.round(c.atc);
        const cOrds = Math.round(c.adOrders);
        const cSpends = round2(c.spends);
        const cSales = round2(c.adSales);
        const cCpm = cImp > 0 ? round2((cSpends / cImp) * 1000) : 0;
        const cRoas = cSpends > 0 ? round2(cSales / cSpends) : 0;
        const cAcos = cSales > 0 ? round2((cSpends / cSales) * 100) : 0;
        const cAvgMvp = c.mvpCount > 0 ? round1(c.mvpSum / c.mvpCount) : null;
        const spendSharePct = totSpends > 0 ? round2((cSpends / totSpends) * 100) : 0;

        const cMonthMap = hasTrendPair ? kwCampMonthStats.get(`${key}|||${campaign}`) : undefined;
        const prevCb = hasTrendPair && prevM ? cMonthMap?.get(prevM) : undefined;
        const currCb = hasTrendPair && prevM ? cMonthMap?.get(currM) : undefined;

        return {
          campaign,
          impressions: cImp,
          cpm: cCpm,
          atc: cAtc,
          spends: cSpends,
          adSales: cSales,
          adRoas: cRoas,
          roasTrend:
            hasTrendPair && prevM
              ? computeMoMRoasTrendForPair(prevCb, currCb, prevM, currM)
              : null,
          salesTrend:
            hasTrendPair && prevM && prevCb && currCb
              ? computeValueTrend(prevCb.sales, currCb.sales, prevM, currM)
              : null,
          ordersTrend:
            hasTrendPair && prevM && prevCb && currCb
              ? computeValueTrend(prevCb.orders, currCb.orders, prevM, currM, true)
              : null,
          mvpTrend:
            hasTrendPair && prevM && prevCb && currCb
              ? computeMoMMvpTrend(
                  prevCb.mvpCount > 0 ? prevCb.mvpSum / prevCb.mvpCount : null,
                  currCb.mvpCount > 0 ? currCb.mvpSum / currCb.mvpCount : null,
                  prevM,
                  currM
                )
              : null,
          adOrders: cOrds,
          acos: cAcos,
          avgMvp: cAvgMvp,
          spendSharePct,
        };
      })
      .sort((a, b) => b.spends - a.spends || b.adSales - a.adSales);

    const bestChildRoas = Math.max(0, ...rawChildren.map((x) => x.adRoas));
    const bestWinnerCamp =
      bestChildRoas > 0
        ? rawChildren.find((x) => x.adRoas === bestChildRoas)?.campaign ?? ''
        : '';

    const children: KeywordCampaignChild[] = rawChildren.map((c) => {
      let recommendedAction = 'Single Campaign';
      if (rawChildren.length >= 2) {
        if (bestChildRoas > 0 && c.campaign === bestWinnerCamp) {
          recommendedAction = 'Keep (Best ROAS)';
        } else if (c.spends > 0 && c.adSales === 0) {
          recommendedAction = 'Pause / Negate (0 Sales)';
        } else {
          recommendedAction = 'Review / Trim Overlap';
        }
      }
      return { ...c, recommendedAction };
    });

    const campaignCount = children.length;
    const isCannibalized = campaignCount >= 2;
    const overlapStatus =
      campaignCount >= 3
        ? `High Overlap (${campaignCount})`
        : campaignCount === 2
          ? 'Overlap (2)'
          : 'Single Campaign';

    const kMonthMap = hasTrendPair ? kwMonthStats.get(key) : undefined;
    const prevKb = hasTrendPair && prevM ? kMonthMap?.get(prevM) : undefined;
    const currKb = hasTrendPair && prevM ? kMonthMap?.get(currM) : undefined;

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
      roasTrend:
        hasTrendPair && prevM
          ? computeMoMRoasTrendForPair(prevKb, currKb, prevM, currM)
          : null,
      salesTrend:
        hasTrendPair && prevM && prevKb && currKb
          ? computeValueTrend(prevKb.sales, currKb.sales, prevM, currM)
          : null,
      ordersTrend:
        hasTrendPair && prevM && prevKb && currKb
          ? computeValueTrend(prevKb.orders, currKb.orders, prevM, currM, true)
          : null,
      mvpTrend:
        hasTrendPair && prevM && prevKb && currKb
          ? computeMoMMvpTrend(
              prevKb.mvpCount > 0 ? prevKb.mvpSum / prevKb.mvpCount : null,
              currKb.mvpCount > 0 ? currKb.mvpSum / currKb.mvpCount : null,
              prevM,
              currM
            )
          : null,
      adOrders: totOrds,
      acos: totAcos,
      avgMvp: totAvgMvp,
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
  const overallAvgMvp = totMvpCount > 0 ? round1(totMvpSum / totMvpCount) : null;
  const topOverlapEntry = cannibalizedEntries[0] ?? null;

  const summaryRows: DataRow[] = entries.map((e) => ({
    'KEYWORD / SEARCH TERM': e.keyword,
    CAMPAIGNS: e.campaignCount,
    'OVERLAP STATUS': e.overlapStatus,
    IMPRESSIONS: e.impressions,
    SPENDS: e.spends,
    'AD SALES': e.adSales,
    'AD ROAS': e.adRoas,
    CPM: e.cpm,
    'AVG MVP': e.avgMvp ?? '—',
    ATC: e.atc,
    'AD ORDERS': e.adOrders,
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
      'AD SALES': totSales,
      'AD ROAS': totalKeywordSpend > 0 ? round2(totSales / totalKeywordSpend) : 0,
      CPM: totImp > 0 ? round2((totalKeywordSpend / totImp) * 1000) : 0,
      'AVG MVP': overallAvgMvp ?? '—',
      ATC: totAtc,
      'AD ORDERS': totOrds,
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
      'AD SALES',
      'AD ROAS',
      'CPM',
      'AVG MVP',
      'ATC',
      'AD ORDERS',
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
        'RECOMMENDED ACTION': c.recommendedAction,
        IMPRESSIONS: c.impressions,
        SPENDS: c.spends,
        'AD SALES': c.adSales,
        'AD ROAS': c.adRoas,
        CPM: c.cpm,
        'AVG MVP': c.avgMvp ?? '—',
        ATC: c.atc,
        'AD ORDERS': c.adOrders,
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
      'RECOMMENDED ACTION',
      'IMPRESSIONS',
      'SPENDS',
      'AD SALES',
      'AD ROAS',
      'CPM',
      'AVG MVP',
      'ATC',
      'AD ORDERS',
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
    overallAvgMvp,
    topOverlapEntry,
    summaryTable,
    flatBreakdownTable,
  };
}
