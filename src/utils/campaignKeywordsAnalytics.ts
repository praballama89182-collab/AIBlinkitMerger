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
import { isInvalidKeywordValue } from './keywordCannibalization';
import { formatDateYmd } from './parsers';

export interface CampaignKeywordChild {
  key: string;
  keyword: string;
  matchType: string;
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
  hasZeroSalesSpend: boolean;
}

export interface CampaignKeywordsEntry {
  key: string;
  campaign: string;
  keywordCount: number;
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
  keywords: CampaignKeywordChild[];
}

export interface CampaignKeywordsAnalytics {
  hasCampaignColumn: boolean;
  hasKeywordColumn: boolean;
  entries: CampaignKeywordsEntry[];
  totalCampaignCount: number;
  campaignsWithKeywordsCount: number;
  totalKeywordLinksCount: number;
  zeroSalesCampaignCount: number;
  totalCampaignSpend: number;
  totalCampaignAdSales: number;
  blendedRoas: number;
  overallAvgMvp: number | null;
  topCampaignEntry: CampaignKeywordsEntry | null;
  summaryTable: FlatTable;
  flatBreakdownTable: FlatTable;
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

export function buildCampaignKeywordsAnalytics(params: {
  adRows: AdRow[];
  adColumns: string[];
  selectedMonth?: string;
  selectedMonths?: string[] | null;
  startDate?: string;
  endDate?: string;
}): CampaignKeywordsAnalytics {
  const {
    adRows,
    adColumns,
    selectedMonth = 'All Months',
    selectedMonths = null,
    startDate = '',
    endDate = '',
  } = params;

  const campCol = findColCI(adColumns, [
    'Campaign Name',
    'Campaign',
    'CampaignId',
    'Campaign ID',
    'campaign_name',
  ]);
  const kwCol = findColCI(adColumns, [
    'Search Term',
    'Keyword',
    'Targeting Value',
    'keyword',
    'search_term',
  ]);
  const matchCol = findColCI(adColumns, [
    'Targeting Type',
    'Targeting type',
    'Match Type',
    'Match type',
    'targeting_type',
    'match_type',
  ]);

  if (!campCol || adRows.length === 0) {
    return {
      hasCampaignColumn: Boolean(campCol),
      hasKeywordColumn: Boolean(kwCol),
      entries: [],
      totalCampaignCount: 0,
      campaignsWithKeywordsCount: 0,
      totalKeywordLinksCount: 0,
      zeroSalesCampaignCount: 0,
      totalCampaignSpend: 0,
      totalCampaignAdSales: 0,
      blendedRoas: 0,
      overallAvgMvp: null,
      topCampaignEntry: null,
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

  interface KwAcc extends AccStats {
    displayCounts: Map<string, number>;
    matchCounts: Map<string, number>;
  }

  interface CampBucket extends AccStats {
    displayCounts: Map<string, number>;
    keywords: Map<string, KwAcc>;
  }

  const campMap = new Map<string, CampBucket>();
  let totMvpSum = 0;
  let totMvpCount = 0;

  for (const r of scopedRows) {
    const rawCamp = r[campCol] != null ? String(r[campCol]).trim() : '';
    const campLabel = isInvalidKeywordValue(rawCamp) ? 'Unspecified Campaign' : rawCamp;
    const campKey = campLabel.toLowerCase().replace(/\s+/g, ' ');

    if (!campMap.has(campKey)) {
      campMap.set(campKey, {
        impressions: 0,
        atc: 0,
        spends: 0,
        adSales: 0,
        adOrders: 0,
        mvpSum: 0,
        mvpCount: 0,
        displayCounts: new Map<string, number>(),
        keywords: new Map<string, KwAcc>(),
      });
    }

    const cb = campMap.get(campKey)!;
    cb.impressions += r._impressions;
    cb.atc += r._atc;
    cb.spends += r._budget_consumed;
    cb.adSales += r._sales;
    cb.adOrders += r._orders;
    if (r._most_viewed_position > 0) {
      cb.mvpSum += r._most_viewed_position;
      cb.mvpCount += 1;
      totMvpSum += r._most_viewed_position;
      totMvpCount += 1;
    }
    cb.displayCounts.set(campLabel, (cb.displayCounts.get(campLabel) ?? 0) + r._budget_consumed + 0.01);

    if (kwCol) {
      const rawKw = r[kwCol] != null ? String(r[kwCol]).trim() : '';
      if (!isInvalidKeywordValue(rawKw)) {
        const kwKey = rawKw.toLowerCase().replace(/\s+/g, ' ');
        if (!cb.keywords.has(kwKey)) {
          cb.keywords.set(kwKey, {
            impressions: 0,
            atc: 0,
            spends: 0,
            adSales: 0,
            adOrders: 0,
            mvpSum: 0,
            mvpCount: 0,
            displayCounts: new Map<string, number>(),
            matchCounts: new Map<string, number>(),
          });
        }
        const kb = cb.keywords.get(kwKey)!;
        kb.impressions += r._impressions;
        kb.atc += r._atc;
        kb.spends += r._budget_consumed;
        kb.adSales += r._sales;
        kb.adOrders += r._orders;
        if (r._most_viewed_position > 0) {
          kb.mvpSum += r._most_viewed_position;
          kb.mvpCount += 1;
        }
        kb.displayCounts.set(rawKw, (kb.displayCounts.get(rawKw) ?? 0) + r._budget_consumed + 0.01);

        const rawMatch =
          matchCol && r[matchCol] != null && !isInvalidKeywordValue(r[matchCol])
            ? String(r[matchCol]).trim()
            : r['Ad Type Combined'] || 'Standard';
        kb.matchCounts.set(rawMatch, (kb.matchCounts.get(rawMatch) ?? 0) + r._budget_consumed + 0.01);
      }
    }
  }

  type PairAgg = {
    spends: number;
    sales: number;
    orders: number;
    mvpSum: number;
    mvpCount: number;
  };
  const campMonthStats = new Map<string, Map<string, PairAgg>>();
  const kwMonthStats = new Map<string, Map<string, PairAgg>>();

  if (hasTrendPair && prevM) {
    for (const r of adRows) {
      if (r.Month !== prevM && r.Month !== currM) continue;
      const rawCamp = r[campCol] != null ? String(r[campCol]).trim() : '';
      const campLabel = isInvalidKeywordValue(rawCamp) ? 'Unspecified Campaign' : rawCamp;
      const campKey = campLabel.toLowerCase().replace(/\s+/g, ' ');

      if (!campMonthStats.has(campKey)) campMonthStats.set(campKey, new Map());
      const cMap = campMonthStats.get(campKey)!;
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

      if (kwCol) {
        const rawKw = r[kwCol] != null ? String(r[kwCol]).trim() : '';
        if (!isInvalidKeywordValue(rawKw)) {
          const kwKey = rawKw.toLowerCase().replace(/\s+/g, ' ');
          const compositeKey = `${campKey}|||${kwKey}`;
          if (!kwMonthStats.has(compositeKey)) kwMonthStats.set(compositeKey, new Map());
          const kMap = kwMonthStats.get(compositeKey)!;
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
        }
      }
    }
  }

  const pickBest = (counts: Map<string, number>, fallback: string): string => {
    let bestLbl = fallback;
    let bestScore = -1;
    for (const [lbl, sc] of counts.entries()) {
      if (sc > bestScore) {
        bestScore = sc;
        bestLbl = lbl;
      }
    }
    return bestLbl;
  };

  const entries: CampaignKeywordsEntry[] = [];

  for (const [key, cb] of campMap.entries()) {
    const campLabel = pickBest(cb.displayCounts, key);
    const totImp = Math.round(cb.impressions);
    const totAtc = Math.round(cb.atc);
    const totOrds = Math.round(cb.adOrders);
    const totSpends = round2(cb.spends);
    const totSales = round2(cb.adSales);
    const totCpm = totImp > 0 ? round2((totSpends / totImp) * 1000) : 0;
    const totRoas = totSpends > 0 ? round2(totSales / totSpends) : 0;
    const totAcos = totSales > 0 ? round2((totSpends / totSales) * 100) : 0;
    const totAvgMvp = cb.mvpCount > 0 ? round1(cb.mvpSum / cb.mvpCount) : null;

    const keywords: CampaignKeywordChild[] = Array.from(cb.keywords.entries())
      .map(([kwKey, kb]) => {
        const kImp = Math.round(kb.impressions);
        const kAtc = Math.round(kb.atc);
        const kOrds = Math.round(kb.adOrders);
        const kSpends = round2(kb.spends);
        const kSales = round2(kb.adSales);
        const kCpm = kImp > 0 ? round2((kSpends / kImp) * 1000) : 0;
        const kRoas = kSpends > 0 ? round2(kSales / kSpends) : 0;
        const kAcos = kSales > 0 ? round2((kSpends / kSales) * 100) : 0;
        const kAvgMvp = kb.mvpCount > 0 ? round1(kb.mvpSum / kb.mvpCount) : null;
        const spendSharePct = totSpends > 0 ? round2((kSpends / totSpends) * 100) : 0;

        const kMonthMap = hasTrendPair ? kwMonthStats.get(`${key}|||${kwKey}`) : undefined;
        const prevKb = hasTrendPair && prevM ? kMonthMap?.get(prevM) : undefined;
        const currKb = hasTrendPair && prevM ? kMonthMap?.get(currM) : undefined;

        return {
          key: kwKey,
          keyword: pickBest(kb.displayCounts, kwKey),
          matchType: pickBest(kb.matchCounts, 'Standard'),
          impressions: kImp,
          cpm: kCpm,
          atc: kAtc,
          spends: kSpends,
          adSales: kSales,
          adRoas: kRoas,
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
          adOrders: kOrds,
          acos: kAcos,
          avgMvp: kAvgMvp,
          spendSharePct,
          hasZeroSalesSpend: kSpends > 0 && kSales === 0,
        };
      })
      .sort((a, b) => b.spends - a.spends || b.adSales - a.adSales);

    const cMonthMap = hasTrendPair ? campMonthStats.get(key) : undefined;
    const prevCb = hasTrendPair && prevM ? cMonthMap?.get(prevM) : undefined;
    const currCb = hasTrendPair && prevM ? cMonthMap?.get(currM) : undefined;

    entries.push({
      key,
      campaign: campLabel,
      keywordCount: keywords.length,
      impressions: totImp,
      cpm: totCpm,
      atc: totAtc,
      spends: totSpends,
      adSales: totSales,
      adRoas: totRoas,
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
      adOrders: totOrds,
      acos: totAcos,
      avgMvp: totAvgMvp,
      keywords,
    });
  }

  entries.sort((a, b) => b.spends - a.spends || b.adSales - a.adSales);

  const campaignsWithKeywordsCount = entries.filter((e) => e.keywordCount > 0).length;
  const totalKeywordLinksCount = entries.reduce((s, e) => s + e.keywordCount, 0);
  const zeroSalesCampaignCount = entries.filter((e) =>
    e.keywords.some((k) => k.hasZeroSalesSpend)
  ).length;
  const totalCampaignSpend = round2(entries.reduce((s, e) => s + e.spends, 0));
  const totalCampaignAdSales = round2(entries.reduce((s, e) => s + e.adSales, 0));
  const blendedRoas =
    totalCampaignSpend > 0 ? round2(totalCampaignAdSales / totalCampaignSpend) : 0;
  const overallAvgMvp = totMvpCount > 0 ? round1(totMvpSum / totMvpCount) : null;
  const topCampaignEntry = entries[0] ?? null;

  const summaryRows: DataRow[] = entries.map((e) => ({
    'CAMPAIGN NAME': e.campaign,
    KEYWORDS: e.keywordCount,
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
    summaryRows.push({
      'CAMPAIGN NAME': `Grand Total (${entries.length} Campaigns)`,
      KEYWORDS: totalKeywordLinksCount,
      IMPRESSIONS: totImp,
      SPENDS: totalCampaignSpend,
      'AD SALES': totalCampaignAdSales,
      'AD ROAS': blendedRoas,
      CPM: totImp > 0 ? round2((totalCampaignSpend / totImp) * 1000) : 0,
      'AVG MVP': overallAvgMvp ?? '—',
      ATC: totAtc,
      'AD ORDERS': totOrds,
      ACOS:
        totalCampaignAdSales > 0
          ? round2((totalCampaignSpend / totalCampaignAdSales) * 100)
          : 0,
    });
  }

  const summaryTable: FlatTable = {
    kind: 'flat',
    columns: [
      'CAMPAIGN NAME',
      'KEYWORDS',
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
    for (const kw of e.keywords) {
      flatRows.push({
        'CAMPAIGN NAME': e.campaign,
        'TOTAL KEYWORDS': e.keywordCount,
        'KEYWORD / SEARCH TERM': kw.keyword,
        'MATCH / TARGETING TYPE': kw.matchType,
        'SPEND SHARE %': kw.spendSharePct,
        IMPRESSIONS: kw.impressions,
        SPENDS: kw.spends,
        'AD SALES': kw.adSales,
        'AD ROAS': kw.adRoas,
        CPM: kw.cpm,
        'AVG MVP': kw.avgMvp ?? '—',
        ATC: kw.atc,
        'AD ORDERS': kw.adOrders,
        ACOS: kw.acos,
      });
    }
  }

  const flatBreakdownTable: FlatTable = {
    kind: 'flat',
    columns: [
      'CAMPAIGN NAME',
      'TOTAL KEYWORDS',
      'KEYWORD / SEARCH TERM',
      'MATCH / TARGETING TYPE',
      'SPEND SHARE %',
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
    hasCampaignColumn: true,
    hasKeywordColumn: Boolean(kwCol),
    entries,
    totalCampaignCount: entries.length,
    campaignsWithKeywordsCount,
    totalKeywordLinksCount,
    zeroSalesCampaignCount,
    totalCampaignSpend,
    totalCampaignAdSales,
    blendedRoas,
    overallAvgMvp,
    topCampaignEntry,
    summaryTable,
    flatBreakdownTable,
  };
}
