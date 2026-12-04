import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Download,
  FileText,
  MapPin,
  Package,
  Search,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AdRow,
  FlatTable,
  ParsedAdDataset,
  ParsedInventoryDataset,
  ParsedSalesDataset,
} from '../types/analytics';
import {
  buildRegionCityAnalytics,
  classifyAdBucket,
  computeAdPerfRows,
  countOrders,
  createCategoryPerformanceTables,
  createDailyTrackerTable,
  createDailyTrendSeries,
  createDayOfWeekAnalysisTable,
  createEfficiencyDiagnosticsTables,
  createMomComparisonTable,
  createMonthlySummaryDaywiseTable,
  createMonthlySummaryTable,
  createMonthlyTrendSeries,
  createSkuPerformanceTable,
  createTopEntitiesBarData,
  createWeeklyComparisonTableWithSales,
  getCalendarMonthsAsc,
  round2,
} from '../utils/analytics';
import {
  captureSvgChartsInContainer,
  convertDataframeToExcelDownload,
  exportCompactMomWorkbook,
  exportRichSectionWorkbook,
  triggerExcelDownload,
} from '../utils/excelExport';
import { buildCampaignKeywordsAnalytics } from '../utils/campaignKeywordsAnalytics';
import { buildKeywordCannibalizationAnalytics } from '../utils/keywordCannibalization';
import { RankedHorizontalBarChart, TrendComboChart } from './BarTrendChart';
import { CampaignKeywordsPanel } from './CampaignKeywordsPanel';
import { DataTable } from './DataTable';
import { GrowthMatrixTab } from './GrowthMatrixTab';
import { InventoryCoverTab } from './InventoryCoverTab';
import { KeywordCannibalizationPanel } from './KeywordCannibalizationPanel';
import {
  filterAdRowsByLocalPeriod,
  formatLocalPeriodLabel,
  getAdDateBounds,
  LocalPeriodFilterBar,
} from './LocalPeriodFilterBar';
import { PieChartCard } from './PieChartCard';
import { RoasTrendIndicator } from './RoasTrendIndicator';

export interface ActiveSubTabExportInfo {
  label: string;
  exportFn: () => Promise<void>;
}

interface DashboardTabsProps {
  adData: ParsedAdDataset | null;
  salesData: ParsedSalesDataset;
  inventoryData: ParsedInventoryDataset | null;
  selectedMonth: string;
  availableMonthsAsc: string[];
  filteredDf: AdRow[];
  hasSalesData: boolean;
  mainTab: number;
  onMainTabChange: (tabIndex: number) => void;
  onTriggerInventoryUpload: () => void;
  onActiveExportChange?: (info: ActiveSubTabExportInfo | null) => void;
}

export const DashboardTabs: React.FC<DashboardTabsProps> = ({
  adData,
  salesData,
  inventoryData,
  availableMonthsAsc,
  hasSalesData,
  mainTab,
  onMainTabChange,
  onTriggerInventoryUpload,
  onActiveExportChange,
}) => {
  const panelRootRef = useRef<HTMLDivElement>(null);
  const childExportRef = useRef<(() => Promise<void>) | null>(null);
  const [hasChildExport, setHasChildExport] = useState(false);

  const registerChildExport = useCallback((fn: (() => Promise<void>) | null) => {
    childExportRef.current = fn;
    setHasChildExport(Boolean(fn));
  }, []);
  const finalDf = useMemo(() => adData?.finalDf ?? [], [adData]);
  const finalColumns = useMemo(() => adData?.columns ?? [], [adData]);
  const rawFilesDict = useMemo(() => adData?.rawFilesDict ?? {}, [adData]);
  const matchCol = adData?.matchCol ?? null;
  const targetCol = adData?.targetCol ?? null;
  const hasAdData = finalDf.length > 0;
  const enrichedFinalDf = useMemo(
    () =>
      finalDf.map((r) => ({
        ...r,
        _ad_bucket: classifyAdBucket(r, matchCol, targetCol),
      })),
    [finalDf, matchCol, targetCol]
  );
  const { masterSalesDf, columns: salesColumns } = salesData;

  // Tab 0 sub-tabs (Raw Files Preview)
  const [rawSubTab, setRawSubTab] = useState<number>(0);
  const fileNames = useMemo(() => Object.keys(rawFilesDict), [rawFilesDict]);
  const [selRawFile, setSelRawFile] = useState<string>('');
  const activeRawFile = fileNames.includes(selRawFile) ? selRawFile : fileNames[0] || '';
  const sheetNames = useMemo(
    () => (activeRawFile ? Object.keys(rawFilesDict[activeRawFile] || {}) : []),
    [rawFilesDict, activeRawFile]
  );
  const [selRawSheet, setSelRawSheet] = useState<string>('');
  const activeRawSheet = sheetNames.includes(selRawSheet) ? selRawSheet : sheetNames[0] || '';

  const [adsRawMonth, setAdsRawMonth] = useState<string>('All Months');
  const [selAdsRawCampaign, setSelAdsRawCampaign] = useState<string>('All Campaigns');
  const [salesRawMonth, setSalesRawMonth] = useState<string>('All Months');
  const [salesRawSyllable, setSalesRawSyllable] = useState<string>('');

  // Tab 1 (Trends & Charts)
  const [trendDailyMonth, setTrendDailyMonth] = useState<string>('');
  const activeTrendMonth = availableMonthsAsc.includes(trendDailyMonth)
    ? trendDailyMonth
    : availableMonthsAsc[0] || '';
  const [trendsMonths, setTrendsMonths] = useState<string[] | null>(null);
  const [trendsStartDate, setTrendsStartDate] = useState<string>('');
  const [trendsEndDate, setTrendsEndDate] = useState<string>('');

  // Tab 2 sub-tabs (Comparison Tables MoM)
  const [compSubTab, setCompSubTab] = useState<number>(0);
  const [selMsMonth, setSelMsMonth] = useState<string>('All Months');
  const [campMomMonths, setCampMomMonths] = useState<string[] | null>(null);
  const [campMomStartDate, setCampMomStartDate] = useState<string>('');
  const [campMomEndDate, setCampMomEndDate] = useState<string>('');
  const [adTypeMomMonths, setAdTypeMomMonths] = useState<string[] | null>(null);
  const [adTypeMomStartDate, setAdTypeMomStartDate] = useState<string>('');
  const [adTypeMomEndDate, setAdTypeMomEndDate] = useState<string>('');
  const [assetMomMonths, setAssetMomMonths] = useState<string[] | null>(null);
  const [assetMomStartDate, setAssetMomStartDate] = useState<string>('');
  const [assetMomEndDate, setAssetMomEndDate] = useState<string>('');
  const [kwMonths, setKwMonths] = useState<string[] | null>(null);
  const [kwStartDate, setKwStartDate] = useState<string>('');
  const [kwEndDate, setKwEndDate] = useState<string>('');
  const [kwSearchQuery, setKwSearchQuery] = useState<string>('');

  // Independent local period filters for Campaign -> Keywords (MoM sub-tab 5) & Weekly (sub-tab 6)
  const [campKwMonths, setCampKwMonths] = useState<string[] | null>(null);
  const [campKwStartDate, setCampKwStartDate] = useState<string>('');
  const [campKwEndDate, setCampKwEndDate] = useState<string>('');
  const [weeklyMomMonths, setWeeklyMomMonths] = useState<string[] | null>(null);
  const [weeklyMomStartDate, setWeeklyMomStartDate] = useState<string>('');
  const [weeklyMomEndDate, setWeeklyMomEndDate] = useState<string>('');

  // Tab 3 Daily Tracker
  const [trackerMonth, setTrackerMonth] = useState<string>('');
  const activeTrackerMonth = availableMonthsAsc.includes(trackerMonth)
    ? trackerMonth
    : availableMonthsAsc[0] || '';

  // Tab 4 Region / City Level
  const [selCityMonth, setSelCityMonth] = useState<string>('All Months');
  const [selState, setSelState] = useState<string>('All Regions');

  // Tab 5 Drilldown (Ad & Campaign) + independent period filters
  const [drillSubTab, setDrillSubTab] = useState<number>(0);
  const [selDrillCamp, setSelDrillCamp] = useState<string>('');
  const [adDrillMonths, setAdDrillMonths] = useState<string[] | null>(null);
  const [adDrillStartDate, setAdDrillStartDate] = useState<string>('');
  const [adDrillEndDate, setAdDrillEndDate] = useState<string>('');
  const [kwCanMonths, setKwCanMonths] = useState<string[] | null>(null);
  const [kwCanStartDate, setKwCanStartDate] = useState<string>('');
  const [kwCanEndDate, setKwCanEndDate] = useState<string>('');

  // Tab 6 SKU & Category Insights + independent period filters
  const [insightsSubTab, setInsightsSubTab] = useState<number>(0);
  const [skuMonth, setSkuMonth] = useState<string>('All Months');
  const [skuSearchQuery, setSkuSearchQuery] = useState<string>('');
  const [catMonth, setCatMonth] = useState<string>('All Months');
  const [dowMonth, setDowMonth] = useState<string>('All Months');
  const [effMonths, setEffMonths] = useState<string[] | null>(null);
  const [effStartDate, setEffStartDate] = useState<string>('');
  const [effEndDate, setEffEndDate] = useState<string>('');

  const stripFileExt = (name: string) => {
    const i = name.lastIndexOf('.');
    return i > 0 ? name.slice(0, i) : name;
  };

  // Ad date bounds shared by all independent local period filter bars
  const adDateBounds = useMemo(() => getAdDateBounds(finalDf), [finalDf]);

  const trendsPeriodLabel = useMemo(
    () => formatLocalPeriodLabel(trendsMonths, trendsStartDate, trendsEndDate, adDateBounds),
    [trendsMonths, trendsStartDate, trendsEndDate, adDateBounds]
  );
  const campMomPeriodLabel = useMemo(
    () => formatLocalPeriodLabel(campMomMonths, campMomStartDate, campMomEndDate, adDateBounds),
    [campMomMonths, campMomStartDate, campMomEndDate, adDateBounds]
  );
  const adTypeMomPeriodLabel = useMemo(
    () =>
      formatLocalPeriodLabel(
        adTypeMomMonths,
        adTypeMomStartDate,
        adTypeMomEndDate,
        adDateBounds
      ),
    [adTypeMomMonths, adTypeMomStartDate, adTypeMomEndDate, adDateBounds]
  );
  const assetMomPeriodLabel = useMemo(
    () =>
      formatLocalPeriodLabel(assetMomMonths, assetMomStartDate, assetMomEndDate, adDateBounds),
    [assetMomMonths, assetMomStartDate, assetMomEndDate, adDateBounds]
  );
  const kwPeriodLabel = useMemo(
    () => formatLocalPeriodLabel(kwMonths, kwStartDate, kwEndDate, adDateBounds),
    [kwMonths, kwStartDate, kwEndDate, adDateBounds]
  );
  const campKwPeriodLabel = useMemo(
    () => formatLocalPeriodLabel(campKwMonths, campKwStartDate, campKwEndDate, adDateBounds),
    [campKwMonths, campKwStartDate, campKwEndDate, adDateBounds]
  );
  const weeklyMomPeriodLabel = useMemo(
    () =>
      formatLocalPeriodLabel(
        weeklyMomMonths,
        weeklyMomStartDate,
        weeklyMomEndDate,
        adDateBounds
      ),
    [weeklyMomMonths, weeklyMomStartDate, weeklyMomEndDate, adDateBounds]
  );
  const adDrillPeriodLabel = useMemo(
    () => formatLocalPeriodLabel(adDrillMonths, adDrillStartDate, adDrillEndDate, adDateBounds),
    [adDrillMonths, adDrillStartDate, adDrillEndDate, adDateBounds]
  );
  const kwCanPeriodLabel = useMemo(
    () => formatLocalPeriodLabel(kwCanMonths, kwCanStartDate, kwCanEndDate, adDateBounds),
    [kwCanMonths, kwCanStartDate, kwCanEndDate, adDateBounds]
  );
  const effPeriodLabel = useMemo(
    () => formatLocalPeriodLabel(effMonths, effStartDate, effEndDate, adDateBounds),
    [effMonths, effStartDate, effEndDate, adDateBounds]
  );

  const campCol = useMemo(
    () =>
      ['Campaign Name', 'Campaign', 'CampaignId', 'Campaign ID'].find((c) =>
        finalColumns.includes(c)
      ) ?? null,
    [finalColumns]
  );

  const kwCol = useMemo(
    () => ['Search Term', 'Keyword', 'Targeting Value'].find((c) => finalColumns.includes(c)) ?? null,
    [finalColumns]
  );

  // Memoized full MoM pivots (for Monthly Summary & Download All MoM)
  const momTables = useMemo(() => {
    const monthlySummary = createMonthlySummaryTable(finalDf, masterSalesDf);
    const campMom = campCol ? createMomComparisonTable(finalDf, campCol) : null;
    const adTypeMom = createMomComparisonTable(finalDf, 'Ad Type Combined');
    const assetMom = createMomComparisonTable(finalDf, 'Asset_Clean');
    if (assetMom) assetMom.indexName = 'ASSET';
    const kwMom = kwCol ? createMomComparisonTable(finalDf, kwCol) : null;
    const weeklyMom = createWeeklyComparisonTableWithSales(finalDf, masterSalesDf);
    return { monthlySummary, campMom, adTypeMom, assetMom, kwMom, weeklyMom };
  }, [finalDf, campCol, masterSalesDf, kwCol]);

  // Independent local MoM tables
  const campMomTable = useMemo(() => {
    if (!campCol) return null;
    const rows = filterAdRowsByLocalPeriod(
      finalDf,
      campMomMonths,
      campMomStartDate,
      campMomEndDate
    );
    return rows.length > 0
      ? createMomComparisonTable(
          rows,
          campCol,
          undefined,
          finalDf,
          Boolean(campMomStartDate || campMomEndDate)
        )
      : null;
  }, [finalDf, campCol, campMomMonths, campMomStartDate, campMomEndDate]);

  const adTypeMomTable = useMemo(() => {
    const rows = filterAdRowsByLocalPeriod(
      finalDf,
      adTypeMomMonths,
      adTypeMomStartDate,
      adTypeMomEndDate
    );
    return rows.length > 0
      ? createMomComparisonTable(
          rows,
          'Ad Type Combined',
          undefined,
          finalDf,
          Boolean(adTypeMomStartDate || adTypeMomEndDate)
        )
      : null;
  }, [finalDf, adTypeMomMonths, adTypeMomStartDate, adTypeMomEndDate]);

  const assetMomTable = useMemo(() => {
    const rows = filterAdRowsByLocalPeriod(
      finalDf,
      assetMomMonths,
      assetMomStartDate,
      assetMomEndDate
    );
    if (rows.length === 0) return null;
    const tbl = createMomComparisonTable(
      rows,
      'Asset_Clean',
      undefined,
      finalDf,
      Boolean(assetMomStartDate || assetMomEndDate)
    );
    if (tbl) tbl.indexName = 'ASSET';
    return tbl;
  }, [finalDf, assetMomMonths, assetMomStartDate, assetMomEndDate]);

  const weeklyMomTable = useMemo(() => {
    const fAd = filterAdRowsByLocalPeriod(
      finalDf,
      weeklyMomMonths,
      weeklyMomStartDate,
      weeklyMomEndDate
    );
    let fSales = masterSalesDf;
    if (weeklyMomMonths && weeklyMomMonths.length > 0) {
      const allowed = new Set(weeklyMomMonths);
      fSales = fSales.filter((r) => allowed.has(r.Month));
    }
    if (weeklyMomStartDate || weeklyMomEndDate) {
      fSales = fSales.filter((r) => {
        if (!r.Date_str) return false;
        if (weeklyMomStartDate && r.Date_str < weeklyMomStartDate) return false;
        if (weeklyMomEndDate && r.Date_str > weeklyMomEndDate) return false;
        return true;
      });
    }
    return createWeeklyComparisonTableWithSales(fAd, fSales);
  }, [finalDf, masterSalesDf, weeklyMomMonths, weeklyMomStartDate, weeklyMomEndDate]);

  const keywordCannibalization = useMemo(
    () =>
      buildKeywordCannibalizationAnalytics({
        adRows: finalDf,
        adColumns: finalColumns,
        selectedMonth: 'All Months',
        selectedMonths: kwCanMonths,
        startDate: kwCanStartDate,
        endDate: kwCanEndDate,
      }),
    [finalDf, finalColumns, kwCanMonths, kwCanStartDate, kwCanEndDate]
  );

  const campaignKeywords = useMemo(
    () =>
      buildCampaignKeywordsAnalytics({
        adRows: finalDf,
        adColumns: finalColumns,
        selectedMonth: 'All Months',
        selectedMonths: campKwMonths,
        startDate: campKwStartDate,
        endDate: campKwEndDate,
      }),
    [finalDf, finalColumns, campKwMonths, campKwStartDate, campKwEndDate]
  );

  // Trends & Charts data
  const monthlyTrendSeries = useMemo(
    () => createMonthlyTrendSeries(finalDf, masterSalesDf),
    [finalDf, masterSalesDf]
  );

  const dailyTrendSeries = useMemo(
    () => (activeTrendMonth ? createDailyTrendSeries(finalDf, masterSalesDf, activeTrendMonth) : []),
    [finalDf, masterSalesDf, activeTrendMonth]
  );

  const trendsFilteredRows = useMemo(
    () => filterAdRowsByLocalPeriod(finalDf, trendsMonths, trendsStartDate, trendsEndDate),
    [finalDf, trendsMonths, trendsStartDate, trendsEndDate]
  );

  const topCampaignBars = useMemo(
    () => createTopEntitiesBarData(trendsFilteredRows, campCol, 10),
    [trendsFilteredRows, campCol]
  );

  const topKeywordBars = useMemo(
    () => createTopEntitiesBarData(trendsFilteredRows, kwCol, 10),
    [trendsFilteredRows, kwCol]
  );

  // Independent month option lists
  const adMonthsAvail = useMemo(() => {
    if (!hasAdData) return ['All Months'];
    return ['All Months', ...getCalendarMonthsAsc(finalDf)];
  }, [hasAdData, finalDf]);

  const salesMonthsAvail = useMemo(() => {
    if (!hasSalesData) return [];
    return ['All Months', ...getCalendarMonthsAsc(masterSalesDf)];
  }, [hasSalesData, masterSalesDf]);

  const allInsightsMonthsAvail = useMemo(
    () => ['All Months', ...availableMonthsAsc],
    [availableMonthsAsc]
  );

  const activeAdsRawMonth = adMonthsAvail.includes(adsRawMonth) ? adsRawMonth : 'All Months';
  const activeSalesRawMonth = salesMonthsAvail.includes(salesRawMonth)
    ? salesRawMonth
    : 'All Months';
  const activeSkuMonth = salesMonthsAvail.includes(skuMonth) ? skuMonth : 'All Months';
  const activeCatMonth = allInsightsMonthsAvail.includes(catMonth) ? catMonth : 'All Months';
  const activeDowMonth = allInsightsMonthsAvail.includes(dowMonth) ? dowMonth : 'All Months';

  const regionCityData = useMemo(() => {
    if (!hasSalesData) return null;
    return buildRegionCityAnalytics(masterSalesDf, salesColumns, selCityMonth, selState);
  }, [hasSalesData, masterSalesDf, salesColumns, selCityMonth, selState]);

  // Tab 5 Drilldown data (independently scoped by local period filter)
  const adDrillPeriodRows = useMemo(
    () => filterAdRowsByLocalPeriod(finalDf, adDrillMonths, adDrillStartDate, adDrillEndDate),
    [finalDf, adDrillMonths, adDrillStartDate, adDrillEndDate]
  );

  const adDrillDf = useMemo(() => {
    return adDrillPeriodRows.map((r) => ({
      ...r,
      _ad_bucket: classifyAdBucket(r, matchCol, targetCol),
    }));
  }, [adDrillPeriodRows, matchCol, targetCol]);

  // Tab 6 SKU & Category Insights data (independently scoped per sub-tab)
  const skuTable = useMemo(
    () =>
      hasSalesData
        ? createSkuPerformanceTable(masterSalesDf, salesColumns, activeSkuMonth, skuSearchQuery)
        : { kind: 'flat' as const, columns: [], rows: [] },
    [hasSalesData, masterSalesDf, salesColumns, activeSkuMonth, skuSearchQuery]
  );

  const categoryTables = useMemo(
    () =>
      createCategoryPerformanceTables(
        finalDf,
        finalColumns,
        masterSalesDf,
        salesColumns,
        activeCatMonth
      ),
    [finalDf, finalColumns, masterSalesDf, salesColumns, activeCatMonth]
  );

  const dowAnalysis = useMemo(
    () => createDayOfWeekAnalysisTable(finalDf, masterSalesDf, activeDowMonth),
    [finalDf, masterSalesDf, activeDowMonth]
  );

  const effFilteredRows = useMemo(
    () => filterAdRowsByLocalPeriod(finalDf, effMonths, effStartDate, effEndDate),
    [finalDf, effMonths, effStartDate, effEndDate]
  );

  const efficiencyDiagnostics = useMemo(
    () =>
      createEfficiencyDiagnosticsTables(effFilteredRows, finalColumns, 'All Months', {
        rawAdRows: finalDf,
        disableTrends: Boolean(effStartDate || effEndDate),
      }),
    [effFilteredRows, finalColumns, finalDf, effStartDate, effEndDate]
  );

  const mainTabs = [
    { label: 'Raw Preview', icon: FileText },
    { label: 'Trends & Charts', icon: TrendingUp },
    { label: 'MoM Tables', icon: BarChart3 },
    { label: 'Daily Tracker', icon: Calendar },
    { label: 'City & Region', icon: MapPin },
    { label: 'Ad & Campaign', icon: Target },
    { label: 'SKU & Insights', icon: ShoppingBag },
    { label: 'Inventory & Cover', icon: Package },
    { label: 'Growth Matrix', icon: Sparkles },
  ];

  // Unified rich export executor for the currently active mainTab + subTab
  const executeRichActiveExport = useCallback(async () => {
    // Tabs 7 (Inventory) & 8 (Growth Matrix) delegate to their rich registered exporters
    if ((mainTab === 7 || mainTab === 8) && childExportRef.current) {
      await childExportRef.current();
      return;
    }

    const snapshots = await captureSvgChartsInContainer(panelRootRef.current);

    if (mainTab === 0) {
      if (rawSubTab === 0) {
        if (!activeRawFile || !activeRawSheet || !rawFilesDict[activeRawFile]?.[activeRawSheet]) return;
        const sheet = rawFilesDict[activeRawFile][activeRawSheet];
        const bytes = await convertDataframeToExcelDownload(
          sheet.columns,
          sheet.rows,
          activeRawSheet
        );
        triggerExcelDownload(bytes, `${stripFileExt(activeRawFile)}_${activeRawSheet}.xlsx`);
        return;
      }
      if (rawSubTab === 1 && campCol) {
        const adsMonthRows =
          activeAdsRawMonth === 'All Months'
            ? finalDf
            : finalDf.filter((r) => r.Month === activeAdsRawMonth);
        const adsFilteredRaw =
          selAdsRawCampaign === 'All Campaigns'
            ? adsMonthRows
            : adsMonthRows.filter(
                (r) => String((r as Record<string, any>)[campCol]) === selAdsRawCampaign
              );
        const fAdSales = round2(adsFilteredRaw.reduce((s, r) => s + r._sales, 0));
        const fAdSpends = round2(adsFilteredRaw.reduce((s, r) => s + r._budget_consumed, 0));
        const fAdImp = Math.round(adsFilteredRaw.reduce((s, r) => s + r._impressions, 0));
        const fAdRoas = fAdSpends > 0 ? round2(fAdSales / fAdSpends) : 0.0;
        const previewCols = finalColumns.filter((c) => !c.startsWith('_'));
        const bytes = await exportRichSectionWorkbook({
          title: `Ads Raw Overview — ${activeAdsRawMonth} · ${selAdsRawCampaign}`,
          kpis: [
            { label: 'Filtered Ad Sales', value: Math.round(fAdSales) },
            { label: 'Filtered Spends', value: Math.round(fAdSpends) },
            { label: 'Filtered Ad ROAS', value: fAdRoas },
            { label: 'Filtered Impressions', value: fAdImp },
          ],
          tables: {
            Ads_Raw_Filtered: { kind: 'flat', columns: previewCols, rows: adsFilteredRaw },
          },
        });
        triggerExcelDownload(
          bytes,
          `Ads_Raw_Filtered_${activeAdsRawMonth.replace(/ /g, '_')}_${selAdsRawCampaign.replace(/ /g, '_').slice(0, 20)}.xlsx`
        );
        return;
      }
      if (rawSubTab === 2 && masterSalesDf.length > 0) {
        const prodColName =
          ['Item Name', 'Product Name', 'Product', 'item_name'].find((c) =>
            salesColumns.includes(c)
          ) ?? null;
        const salesMonthRows =
          activeSalesRawMonth === 'All Months'
            ? masterSalesDf
            : masterSalesDf.filter((r) => r.Month === activeSalesRawMonth);
        const q = salesRawSyllable.trim().toLowerCase();
        const salesFilteredRaw =
          q && prodColName
            ? salesMonthRows.filter((r) =>
                String((r as Record<string, any>)[prodColName] ?? '').toLowerCase().includes(q)
              )
            : salesMonthRows;
        const fSalesAmt = round2(salesFilteredRaw.reduce((s, r) => s + r._gross_amt, 0));
        const fSalesQty = Math.round(salesFilteredRaw.reduce((s, r) => s + r._qty, 0));
        const fSalesOrders = countOrders(salesFilteredRaw);
        const fAov = fSalesOrders > 0 ? round2(fSalesAmt / fSalesOrders) : 0.0;
        const previewCols = salesColumns.filter((c) => !c.startsWith('_'));
        const bytes = await exportRichSectionWorkbook({
          title: `Overall Sales Raw Overview — ${activeSalesRawMonth}${salesRawSyllable ? ` — "${salesRawSyllable}"` : ''}`,
          kpis: [
            { label: 'Filtered Sales Amount', value: Math.round(fSalesAmt) },
            { label: 'Filtered Units Sold', value: fSalesQty },
            { label: 'Filtered Total Orders', value: fSalesOrders },
            { label: 'Filtered AOV', value: fAov },
          ],
          tables: {
            Overall_Sales_Raw: { kind: 'flat', columns: previewCols, rows: salesFilteredRaw },
          },
        });
        const suffix = salesRawSyllable.trim().replace(/ /g, '_').slice(0, 15) || 'All';
        triggerExcelDownload(
          bytes,
          `Overall_Sales_Filtered_${activeSalesRawMonth.replace(/ /g, '_')}_${suffix}.xlsx`
        );
        return;
      }
    }

    if (mainTab === 1) {
      const trendMapCols = [
        'PERIOD',
        'SPENDS',
        'AD SALES',
        ...(hasSalesData ? ['OVERALL SALES'] : []),
        'AD ROAS',
        'ACOS',
        ...(hasSalesData ? ['TACOS'] : []),
        'AD ORDERS',
        'IMPRESSIONS',
      ];
      const mapTrend = (pts: typeof monthlyTrendSeries) =>
        pts.map((p) => ({
          PERIOD: p.label,
          SPENDS: Math.round(p.spends),
          'AD SALES': Math.round(p.adSales),
          ...(hasSalesData ? { 'OVERALL SALES': Math.round(p.overallSales) } : {}),
          'AD ROAS': round2(p.adRoas),
          ACOS: round2(p.acos),
          ...(hasSalesData ? { TACOS: round2(p.tacos) } : {}),
          'AD ORDERS': Math.round(p.orders),
          IMPRESSIONS: Math.round(p.impressions),
        }));

      const mapBars = (bars: typeof topCampaignBars, includeMvp = false) =>
        bars.map((b, idx) => ({
          RANK: idx + 1,
          ENTITY: b.label,
          SPENDS: Math.round(b.spends),
          ...(includeMvp ? { 'AVG MVP': b.avgMvp ?? '—' } : {}),
          'AD SALES': Math.round(b.sales),
          'AD ROAS': round2(b.roas),
        }));

      const safeTrendsPeriod = trendsPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
      const bytes = await exportRichSectionWorkbook({
        title: `Trends & Visual Charts (${trendsPeriodLabel})`,
        subtitle: `Includes Monthly Trajectory, Daily Trajectory (${activeTrendMonth}), Top Campaigns & Top Keywords (${trendsPeriodLabel})`,
        charts: [
          {
            sheetName: 'Monthly_Trend_Chart',
            title: 'Monthly Performance Trend: Spends vs. Sales & Ad ROAS',
            columns: trendMapCols,
            rows: mapTrend(monthlyTrendSeries),
            snapshot: snapshots[0] ?? null,
          },
          {
            sheetName: `Daily_${activeTrendMonth || 'Trend'}`,
            title: `Daily Trajectory — ${activeTrendMonth}`,
            columns: trendMapCols,
            rows: mapTrend(dailyTrendSeries),
            snapshot: snapshots[1] ?? null,
          },
          {
            sheetName: 'Top_Campaigns_Chart',
            title: `Top 10 Campaigns by Spends (${trendsPeriodLabel})`,
            columns: ['RANK', 'ENTITY', 'SPENDS', 'AD SALES', 'AD ROAS'],
            rows: mapBars(topCampaignBars),
            snapshot: snapshots[2] ?? null,
          },
          {
            sheetName: 'Top_Keywords_Chart',
            title: `Top 10 Keywords / Search Terms (${trendsPeriodLabel})`,
            columns: ['RANK', 'ENTITY', 'SPENDS', 'AVG MVP', 'AD SALES', 'AD ROAS'],
            rows: mapBars(topKeywordBars, true),
            snapshot: snapshots[3] ?? null,
          },
        ],
      });
      triggerExcelDownload(bytes, `Trends_and_Charts_${safeTrendsPeriod}.xlsx`);
      return;
    }

    if (mainTab === 2) {
      if (compSubTab === 0) {
        const msTable: FlatTable =
          selMsMonth === 'All Months'
            ? momTables.monthlySummary
            : createMonthlySummaryDaywiseTable(finalDf, masterSalesDf, selMsMonth);
        const sheetLabel =
          selMsMonth === 'All Months' ? 'Monthly_Summary' : `Monthly_Summary_${selMsMonth}`;
        const bytes = await exportRichSectionWorkbook({
          title: `Monthly Summary (${selMsMonth})`,
          tables: { [sheetLabel]: msTable },
        });
        triggerExcelDownload(bytes, `${sheetLabel}_Report.xlsx`);
        return;
      }
      if (compSubTab === 1 && campMomTable) {
        const safePeriod = campMomPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const bytes = await exportRichSectionWorkbook({
          title: `Campaign MoM Comparison (${campMomPeriodLabel})`,
          tables: { Campaign_MoM: campMomTable },
        });
        triggerExcelDownload(bytes, `Campaign_MoM_Comparison_${safePeriod}.xlsx`);
        return;
      }
      if (compSubTab === 2 && adTypeMomTable) {
        const safePeriod = adTypeMomPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const bytes = await exportRichSectionWorkbook({
          title: `Ad Type MoM Comparison (${adTypeMomPeriodLabel})`,
          tables: { AdType_MoM: adTypeMomTable },
        });
        triggerExcelDownload(bytes, `Ad_Type_MoM_Comparison_${safePeriod}.xlsx`);
        return;
      }
      if (compSubTab === 3 && assetMomTable) {
        const safePeriod = assetMomPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const bytes = await exportRichSectionWorkbook({
          title: `Recommendation Asset MoM Comparison (${assetMomPeriodLabel})`,
          tables: { Asset_MoM: assetMomTable },
        });
        triggerExcelDownload(bytes, `Asset_MoM_Comparison_${safePeriod}.xlsx`);
        return;
      }
      if (compSubTab === 4 && kwCol) {
        let kwFiltered = filterAdRowsByLocalPeriod(finalDf, kwMonths, kwStartDate, kwEndDate);
        const kwQ = kwSearchQuery.trim().toLowerCase();
        if (kwQ) {
          kwFiltered = kwFiltered.filter((r) =>
            String((r as Record<string, any>)[kwCol] ?? '').toLowerCase().includes(kwQ)
          );
        }
        const kwRawFiltered = kwQ
          ? finalDf.filter((r) =>
              String((r as Record<string, any>)[kwCol] ?? '').toLowerCase().includes(kwQ)
            )
          : finalDf;
        const kwPivot =
          kwFiltered.length > 0
            ? createMomComparisonTable(
                kwFiltered,
                kwCol,
                undefined,
                kwRawFiltered,
                Boolean(kwStartDate || kwEndDate)
              )
            : null;
        if (kwPivot) {
          const safePeriod = kwPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
          const bytes = await exportRichSectionWorkbook({
            title: `Keyword MoM Comparison (${kwPeriodLabel})${kwQ ? ` (Filter: "${kwSearchQuery.trim()}")` : ''}`,
            tables: { Keyword_MoM: kwPivot },
          });
          triggerExcelDownload(bytes, `Keyword_MoM_Comparison_${safePeriod}.xlsx`);
        }
        return;
      }
      if (compSubTab === 5) {
        const safePeriod = campKwPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const bytes = await exportRichSectionWorkbook({
          title: `Campaign -> Keywords Breakdown (${campKwPeriodLabel})`,
          kpis: [
            {
              label: 'Active Campaigns',
              value: campaignKeywords.totalCampaignCount,
              note: `${campaignKeywords.campaignsWithKeywordsCount} campaigns with ${campaignKeywords.totalKeywordLinksCount} keywords`,
            },
            {
              label: 'Total Campaign Spend',
              value: Math.round(campaignKeywords.totalCampaignSpend),
              note: `Blended ROAS: ${campaignKeywords.blendedRoas.toFixed(2)}x`,
            },
            {
              label: 'Campaign Ad Sales',
              value: Math.round(campaignKeywords.totalCampaignAdSales),
              note: `Avg MVP: ${campaignKeywords.overallAvgMvp !== null ? campaignKeywords.overallAvgMvp.toFixed(2) : '—'}`,
            },
          ],
          tables: {
            Campaign_Summary: campaignKeywords.summaryTable,
            Campaign_Keywords_Breakdown: campaignKeywords.flatBreakdownTable,
          },
        });
        triggerExcelDownload(bytes, `Campaign_Keywords_${safePeriod}.xlsx`);
        return;
      }
      if (compSubTab === 6) {
        const safePeriod = weeklyMomPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const bytes = await exportRichSectionWorkbook({
          title: `Weekly MoM Comparison (${weeklyMomPeriodLabel})`,
          tables: { Weekly_MoM: weeklyMomTable },
        });
        triggerExcelDownload(bytes, `Weekly_MoM_Comparison_${safePeriod}.xlsx`);
        return;
      }
      if (compSubTab === 7) {
        const fullCampKw = buildCampaignKeywordsAnalytics({
          adRows: finalDf,
          adColumns: finalColumns,
          selectedMonth: 'All Months',
        });
        const bytes = await exportCompactMomWorkbook({
          Monthly_Summary: momTables.monthlySummary,
          Campaign_MoM: momTables.campMom,
          AdType_MoM: momTables.adTypeMom,
          Asset_MoM: momTables.assetMom,
          Keyword_MoM: momTables.kwMom,
          Campaign_Summary: fullCampKw.summaryTable,
          Campaign_Keywords: fullCampKw.flatBreakdownTable,
          Weekly_MoM: momTables.weeklyMom,
        });
        triggerExcelDownload(bytes, 'All_MoM_Comparison_Tables_Compact.xlsx');
        return;
      }
    }

    if (mainTab === 3 && activeTrackerMonth) {
      const dailyTable = createDailyTrackerTable(finalDf, masterSalesDf, activeTrackerMonth);
      const aovCols = [
        'Date',
        'Spend',
        'Orders',
        'Sales',
        'ACOS',
        'ROAS',
        'Qty Sold',
        'OV Sales',
        'T-ACOS',
        'AOV',
      ].filter((c) => dailyTable.columns.includes(c));
      const exportDailyTable: FlatTable = {
        kind: 'flat',
        columns: aovCols,
        rows: dailyTable.rows,
      };
      const bytes = await exportRichSectionWorkbook({
        title: `Daily Tracker — ${activeTrackerMonth}`,
        tables: { Daily_Tracker: exportDailyTable },
      });
      triggerExcelDownload(bytes, `Daily_Tracker_${activeTrackerMonth}.xlsx`);
      return;
    }

    if (mainTab === 4 && regionCityData) {
      const bytes = await exportRichSectionWorkbook({
        title: `City & Region Performance (${selCityMonth} · ${selState})`,
        kpis: [
          { label: 'Gross Sales', value: Math.round(regionCityData.ovGeoSales) },
          { label: 'Orders', value: regionCityData.ovGeoOrders },
          { label: 'Units Sold', value: regionCityData.ovGeoUnits },
          {
            label: 'AOV (₹)',
            value: round2(regionCityData.ovGeoAov),
            note: `${regionCityData.ovGeoRegions} Regions`,
          },
        ],
        visualSnapshots: snapshots,
        tables: {
          Region_Summary: regionCityData.regionSummaryTable,
          Region_Product_MRP: regionCityData.flatExportTable,
        },
      });
      triggerExcelDownload(
        bytes,
        `City_Region_Complete_${selCityMonth.replace(/ /g, '_')}.xlsx`
      );
      return;
    }

    if (mainTab === 5) {
      const adDrillHasCustomDates = Boolean(adDrillStartDate || adDrillEndDate);
      if (drillSubTab === 0) {
        const manualDf = adDrillDf.filter((r) => r._ad_bucket === 'Manual Ads');
        const recDf = adDrillDf.filter((r) => r._ad_bucket === 'Recommendation Ads');
        const otherDf = adDrillDf.filter(
          (r) => r._ad_bucket !== 'Manual Ads' && r._ad_bucket !== 'Recommendation Ads'
        );
        const exportSheets: Record<string, FlatTable> = {};
        if (manualDf.length > 0) {
          exportSheets.Manual_Ads = computeAdPerfRows(manualDf, '_ad_bucket', 'AD TYPE', {
            rawAdRows: enrichedFinalDf,
            disableTrends: adDrillHasCustomDates,
            filterPredicate: (r) => r._ad_bucket === 'Manual Ads',
          });
        }
        if (recDf.length > 0) {
          exportSheets.Recommendation_Overall = computeAdPerfRows(recDf, '_ad_bucket', 'AD TYPE', {
            rawAdRows: enrichedFinalDf,
            disableTrends: adDrillHasCustomDates,
            filterPredicate: (r) => r._ad_bucket === 'Recommendation Ads',
          });
          exportSheets.Recommendation_Assets = computeAdPerfRows(recDf, 'Asset_Clean', 'ASSET', {
            rawAdRows: enrichedFinalDf,
            disableTrends: adDrillHasCustomDates,
            filterPredicate: (r) => r._ad_bucket === 'Recommendation Ads',
          });
        }
        if (otherDf.length > 0) {
          exportSheets.Other_Ad_Types = computeAdPerfRows(otherDf, '_ad_bucket', 'AD TYPE', {
            rawAdRows: enrichedFinalDf,
            disableTrends: adDrillHasCustomDates,
            filterPredicate: (r) =>
              r._ad_bucket !== 'Manual Ads' && r._ad_bucket !== 'Recommendation Ads',
          });
        }
        const safePeriod = adDrillPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const bytes = await exportRichSectionWorkbook({
          title: `Ad Type Performance (${adDrillPeriodLabel})`,
          tables: exportSheets,
        });
        triggerExcelDownload(bytes, `Ad_Type_Performance_${safePeriod}.xlsx`);
        return;
      }
      if (drillSubTab === 1 && campCol) {
        const campOverviewTbl = computeAdPerfRows(adDrillDf, campCol, 'CAMPAIGN NAME', {
          rawAdRows: enrichedFinalDf,
          disableTrends: adDrillHasCustomDates,
        });
        const campChoices = campOverviewTbl.rows
          .map((r) => String(r['CAMPAIGN NAME']))
          .filter((x) => x !== 'Grand Total');
        const activeCamp = campChoices.includes(selDrillCamp) ? selDrillCamp : campChoices[0] || '';
        const cSub = activeCamp
          ? adDrillDf.filter((r) => String((r as Record<string, any>)[campCol] ?? '').trim() === activeCamp)
          : [];
        const kwExpTbl =
          kwCol && cSub.length > 0
            ? computeAdPerfRows(cSub, kwCol, 'KEYWORD', {
                rawAdRows: enrichedFinalDf,
                disableTrends: adDrillHasCustomDates,
                filterPredicate: (r) =>
                  String((r as Record<string, any>)[campCol] ?? '').trim() === activeCamp,
              })
            : { kind: 'flat' as const, columns: [], rows: [] };
        const cRecSub = cSub.filter((r) => r._ad_bucket === 'Recommendation Ads');
        const cAssetTbl =
          cRecSub.length > 0
            ? computeAdPerfRows(cRecSub, 'Asset_Clean', 'ASSET', {
                rawAdRows: enrichedFinalDf,
                disableTrends: adDrillHasCustomDates,
                filterPredicate: (r) =>
                  String((r as Record<string, any>)[campCol] ?? '').trim() === activeCamp &&
                  r._ad_bucket === 'Recommendation Ads',
              })
            : { kind: 'flat' as const, columns: [], rows: [] };
        const drillSheets: Record<string, FlatTable> = {
          Campaign_Overview: campOverviewTbl,
        };
        if (kwCol && kwExpTbl.rows.length > 0) drillSheets.Campaign_Keywords = kwExpTbl;
        if (cRecSub.length > 0 && cAssetTbl.rows.length > 0) drillSheets.Campaign_Rec_Assets = cAssetTbl;
        const safePeriod = adDrillPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const safeCamp = activeCamp.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 22);
        const bytes = await exportRichSectionWorkbook({
          title: `Campaign Drilldown (${adDrillPeriodLabel}) — ${activeCamp}`,
          tables: drillSheets,
        });
        triggerExcelDownload(bytes, `Campaign_Drilldown_${safeCamp}_${safePeriod}.xlsx`);
        return;
      }
      if (drillSubTab === 2) {
        const safePeriod = kwCanPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const bytes = await exportRichSectionWorkbook({
          title: `Keyword Cannibalization & Campaign Overlap (${kwCanPeriodLabel})`,
          kpis: [
            {
              label: 'Overlapping Keywords (2+ Campaigns)',
              value: keywordCannibalization.cannibalizedKeywordCount,
              note: `Out of ${keywordCannibalization.totalKeywordCount} active keywords`,
            },
            {
              label: 'Cannibalized Keyword Spend',
              value: Math.round(keywordCannibalization.cannibalizedSpend),
              note: `${keywordCannibalization.cannibalizedSpendPct.toFixed(2)}% of total KW spend`,
            },
            {
              label: 'Cannibalized Ad Sales',
              value: Math.round(keywordCannibalization.cannibalizedAdSales),
              note: `Overlap ROAS: ${keywordCannibalization.cannibalizedRoas.toFixed(2)}x`,
            },
          ],
          tables: {
            Keyword_Summary: keywordCannibalization.summaryTable,
            Keyword_Campaign_Breakdown: keywordCannibalization.flatBreakdownTable,
          },
        });
        triggerExcelDownload(bytes, `Keyword_Cannibalization_${safePeriod}.xlsx`);
        return;
      }
    }

    if (mainTab === 6) {
      if (insightsSubTab === 0) {
        const bytes = await exportRichSectionWorkbook({
          title: `SKU / Product Sales Leaderboard (${activeSkuMonth})`,
          tables: { SKU_Leaderboard: skuTable },
        });
        triggerExcelDownload(bytes, `SKU_Leaderboard_${activeSkuMonth.replace(/ /g, '_')}.xlsx`);
        return;
      }
      if (insightsSubTab === 1) {
        const bytes = await exportRichSectionWorkbook({
          title: `Category Performance Matrix (${activeCatMonth})`,
          tables: {
            Sales_Category_Matrix: categoryTables.salesCategoryTable,
            Ad_Category_Matrix: categoryTables.adCategoryTable,
          },
        });
        triggerExcelDownload(bytes, `Category_Matrix_${activeCatMonth.replace(/ /g, '_')}.xlsx`);
        return;
      }
      if (insightsSubTab === 2) {
        const chartRows = dowAnalysis.chartPoints.map((p) => ({
          DAY: p.label,
          SPENDS: Math.round(p.spends),
          'AD SALES': Math.round(p.adSales),
          ...(hasSalesData ? { 'OVERALL SALES': Math.round(p.overallSales) } : {}),
          'AD ROAS': round2(p.adRoas),
          ACOS: round2(p.acos),
          ...(hasSalesData ? { TACOS: round2(p.tacos) } : {}),
        }));
        const bytes = await exportRichSectionWorkbook({
          title: `Day-of-Week Pacing (${activeDowMonth})`,
          charts: [
            {
              sheetName: 'Weekday_Curve_Chart',
              title: `Weekday Performance Curve — ${activeDowMonth}`,
              columns: Object.keys(chartRows[0] ?? {}),
              rows: chartRows,
              snapshot: snapshots[0] ?? null,
            },
          ],
          tables: { Day_of_Week_Analysis: dowAnalysis.table },
        });
        triggerExcelDownload(bytes, `Day_of_Week_Analysis_${activeDowMonth.replace(/ /g, '_')}.xlsx`);
        return;
      }
      if (insightsSubTab === 3) {
        const safePeriod = effPeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const bytes = await exportRichSectionWorkbook({
          title: `Efficiency Diagnostics (${effPeriodLabel})`,
          kpis: [
            {
              label: 'Zero-Sales Ad Spend Waste',
              value: Math.round(efficiencyDiagnostics.totalWastedSpend),
              note: `${efficiencyDiagnostics.wasteRatioPct.toFixed(2)}% of total spend`,
            },
          ],
          tables: {
            Zero_Sales_Waste: efficiencyDiagnostics.wasteTable,
            Top_ROAS_Winners: efficiencyDiagnostics.winnersTable,
          },
        });
        triggerExcelDownload(bytes, `Efficiency_Diagnostics_${safePeriod}.xlsx`);
      }
    }
  }, [
    mainTab,
    rawSubTab,
    activeRawFile,
    activeRawSheet,
    rawFilesDict,
    campCol,
    activeAdsRawMonth,
    selAdsRawCampaign,
    finalDf,
    finalColumns,
    masterSalesDf,
    salesColumns,
    activeSalesRawMonth,
    salesRawSyllable,
    hasSalesData,
    trendsPeriodLabel,
    activeTrendMonth,
    monthlyTrendSeries,
    dailyTrendSeries,
    topCampaignBars,
    topKeywordBars,
    compSubTab,
    selMsMonth,
    momTables,
    campMomTable,
    campMomPeriodLabel,
    adTypeMomTable,
    adTypeMomPeriodLabel,
    assetMomTable,
    assetMomPeriodLabel,
    weeklyMomTable,
    weeklyMomPeriodLabel,
    kwCol,
    kwMonths,
    kwStartDate,
    kwEndDate,
    kwPeriodLabel,
    kwSearchQuery,
    campKwPeriodLabel,
    adDrillPeriodLabel,
    kwCanPeriodLabel,
    effPeriodLabel,
    activeTrackerMonth,
    regionCityData,
    selCityMonth,
    selState,
    drillSubTab,
    adDrillDf,
    enrichedFinalDf,
    adDrillStartDate,
    adDrillEndDate,
    selDrillCamp,
    insightsSubTab,
    activeSkuMonth,
    activeCatMonth,
    activeDowMonth,
    skuTable,
    categoryTables,
    dowAnalysis,
    efficiencyDiagnostics,
    keywordCannibalization,
    campaignKeywords,
  ]);

  const latestExportRef = useRef(executeRichActiveExport);
  latestExportRef.current = executeRichActiveExport;

  const activeSubTabLabel = useMemo(() => {
    if (mainTab === 0) {
      return rawSubTab === 0
        ? `Raw File (${activeRawSheet || 'Sheet'})`
        : rawSubTab === 1
          ? 'Ads Raw Overview'
          : 'Sales Raw Overview';
    }
    if (mainTab === 1) return 'Trends & Charts';
    if (mainTab === 2) {
      const names = [
        'Monthly Summary',
        'Campaign Comparison',
        'Ad Type Comparison',
        'Asset Comparison',
        'Keyword Comparison',
        'Campaign → Keywords',
        'Weekly Comparison',
        'All MoM Tables',
      ];
      return names[compSubTab] || 'MoM Tables';
    }
    if (mainTab === 3) return 'Daily Tracker';
    if (mainTab === 4) return 'City & Region';
    if (mainTab === 5) {
      return drillSubTab === 0
        ? 'Ad Type Performance'
        : drillSubTab === 1
          ? 'Campaign Drilldown'
          : 'Keyword Cannibalization';
    }
    if (mainTab === 6) {
      const names = [
        'SKU Leaderboard',
        'Category Matrix',
        'Day-of-Week Analysis',
        'Efficiency Diagnostics',
      ];
      return names[insightsSubTab] || 'SKU & Insights';
    }
    if (mainTab === 7) return 'Inventory & Cover';
    return 'Growth Matrix';
  }, [mainTab, rawSubTab, activeRawSheet, compSubTab, drillSubTab, insightsSubTab]);

  const canExportActiveSubTab = useMemo(() => {
    if (mainTab === 0) {
      if (rawSubTab === 0) return Boolean(activeRawFile && activeRawSheet && rawFilesDict[activeRawFile]?.[activeRawSheet]);
      if (rawSubTab === 1) return hasAdData;
      return masterSalesDf.length > 0;
    }
    if (mainTab === 1) return hasAdData || hasSalesData;
    if (mainTab === 2) return hasAdData;
    if (mainTab === 3) return hasSalesData;
    if (mainTab === 4) return Boolean(hasSalesData && regionCityData);
    if (mainTab === 5) return hasAdData;
    if (mainTab === 6) return hasAdData || hasSalesData;
    if (mainTab === 7 || mainTab === 8) return hasChildExport;
    return false;
  }, [
    mainTab,
    rawSubTab,
    activeRawFile,
    activeRawSheet,
    rawFilesDict,
    hasAdData,
    masterSalesDf.length,
    hasSalesData,
    regionCityData,
    hasChildExport,
  ]);

  useEffect(() => {
    if (!onActiveExportChange) return;
    if (!canExportActiveSubTab) {
      onActiveExportChange(null);
      return;
    }
    onActiveExportChange({
      label: activeSubTabLabel,
      exportFn: () => latestExportRef.current(),
    });
  }, [onActiveExportChange, canExportActiveSubTab, activeSubTabLabel]);

  return (
    <div ref={panelRootRef} className="surface-panel p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#1E3A8A] m-0">
            Analytics &amp; Performance Breakdown
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-0">
            All metrics, charts, and tables render in Arial and support direct copy-paste, pinch-zoom &amp; multi-sheet Excel export.
          </p>
        </div>
      </div>

      <div className="tabs-bar mb-5" role="tablist" aria-label="Analytics sections">
        {mainTabs.map((tab, idx) => {
          const Icon = tab.icon;
          const isActive = mainTab === idx;
          return (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`tab-btn ${isActive ? 'active' : ''}`}
              onClick={() => onMainTabChange(idx)}
            >
              <Icon size={14} className={isActive ? 'text-white' : 'text-slate-500'} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 0: RAW FILES PREVIEW */}
      {mainTab === 0 && (
        <div key={`main-0-${rawSubTab}`} className="tab-panel-animate">
          <div className="subtabs-bar">
            {[
              'Standard File & Sheet Inspector',
              'Ads Raw Filter & Overview',
              'Overall Sales Raw Filter & Overview',
            ].map((t, idx) => (
              <button
                key={t}
                type="button"
                className={`subtab-btn ${rawSubTab === idx ? 'active' : ''}`}
                onClick={() => setRawSubTab(idx)}
              >
                {t}
              </button>
            ))}
          </div>

          {rawSubTab === 0 && (
            <div className="tab-panel-animate">
              {fileNames.length === 0 ? (
                <div className="notice-info">
                  Upload Ad Campaign Reports to inspect raw Ad workbook sheets, or switch to
                  &quot;Overall Sales Raw Filter &amp; Overview&quot; / &quot;Inventory &amp; Cover&quot;.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div>
                      <label className="form-label">Select Uploaded File to Preview</label>
                      <select
                        className="form-select"
                        value={activeRawFile}
                        onChange={(e) => setSelRawFile(e.target.value)}
                      >
                    {fileNames.map((fn) => (
                      <option key={fn} value={fn}>
                        {fn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">Select Sheet Tab</label>
                  <select
                    className="form-select"
                    value={activeRawSheet}
                    onChange={(e) => setSelRawSheet(e.target.value)}
                  >
                    {sheetNames.map((sn) => (
                      <option key={sn} value={sn}>
                        {sn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {activeRawFile && activeRawSheet && rawFilesDict[activeRawFile]?.[activeRawSheet] && (
                <>
                  <div className="text-xs text-slate-500 mb-2 tabular-nums">
                    Showing first {Math.min(100, rawFilesDict[activeRawFile][activeRawSheet].rows.length)} of{' '}
                    {rawFilesDict[activeRawFile][activeRawSheet].rows.length.toLocaleString('en-US')} rows ·{' '}
                    {rawFilesDict[activeRawFile][activeRawSheet].columns.length} columns
                  </div>
                  <DataTable
                    table={{
                      kind: 'flat',
                      columns: rawFilesDict[activeRawFile][activeRawSheet].columns,
                      rows: rawFilesDict[activeRawFile][activeRawSheet].rows.slice(0, 100),
                    }}
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const sheet = rawFilesDict[activeRawFile][activeRawSheet];
                      const bytes = await convertDataframeToExcelDownload(
                        sheet.columns,
                        sheet.rows,
                        activeRawSheet
                      );
                      triggerExcelDownload(
                        bytes,
                        `${stripFileExt(activeRawFile)}_${activeRawSheet}.xlsx`
                      );
                    }}
                  >
                    <Download size={14} />
                    <span>Download {activeRawSheet} (.xlsx)</span>
                  </button>
                </>
              )}
                </>
              )}
            </div>
          )}

          {rawSubTab === 1 && (() => {
            if (!campCol) {
              return <div className="notice-info">Campaign Name column not found in ads data.</div>;
            }
            const adsMonthRows =
              activeAdsRawMonth === 'All Months'
                ? finalDf
                : finalDf.filter((r) => r.Month === activeAdsRawMonth);
            const uniqueCamps = Array.from(
              new Set(
                adsMonthRows
                  .map((r) => (r as Record<string, any>)[campCol])
                  .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
                  .map((v) => String(v))
              )
            ).sort();

            const adsFilteredRaw =
              selAdsRawCampaign === 'All Campaigns'
                ? adsMonthRows
                : adsMonthRows.filter(
                    (r) => String((r as Record<string, any>)[campCol]) === selAdsRawCampaign
                  );

            const fAdSales = round2(adsFilteredRaw.reduce((s, r) => s + r._sales, 0));
            const fAdSpends = round2(adsFilteredRaw.reduce((s, r) => s + r._budget_consumed, 0));
            const fAdImp = Math.round(adsFilteredRaw.reduce((s, r) => s + r._impressions, 0));
            const fAdRoas = fAdSpends > 0 ? round2(fAdSales / fAdSpends) : 0.0;
            const previewCols = finalColumns.filter((c) => !c.startsWith('_'));

            return (
              <div className="tab-panel-animate">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl mb-4">
                  <div>
                    <label className="form-label">Select Month (Ads Raw Filter)</label>
                    <select
                      className="form-select"
                      value={activeAdsRawMonth}
                      onChange={(e) => {
                        setAdsRawMonth(e.target.value);
                        setSelAdsRawCampaign('All Campaigns');
                      }}
                    >
                      {adMonthsAvail.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Select Campaign Name for Ads Raw View &amp; Export</label>
                    <select
                      className="form-select"
                      value={selAdsRawCampaign}
                      onChange={(e) => setSelAdsRawCampaign(e.target.value)}
                    >
                      <option value="All Campaigns">All Campaigns</option>
                      {uniqueCamps.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                  <div className="kpi-card">
                    <div className="kpi-label">Filtered Ad Sales</div>
                    <div className="kpi-value">₹{Math.round(fAdSales).toLocaleString('en-US')}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Filtered Spends</div>
                    <div className="kpi-value">₹{Math.round(fAdSpends).toLocaleString('en-US')}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Filtered Ad ROAS</div>
                    <div className="kpi-value text-[#0891B2]">{fAdRoas.toFixed(2)}x</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Filtered Impressions</div>
                    <div className="kpi-value">{fAdImp.toLocaleString('en-US')}</div>
                  </div>
                </div>

                <div className="text-xs text-slate-500 mb-2 tabular-nums">
                  Previewing first {Math.min(200, adsFilteredRaw.length)} of{' '}
                  {adsFilteredRaw.length.toLocaleString('en-US')} matching rows
                </div>
                <DataTable
                  table={{
                    kind: 'flat',
                    columns: previewCols,
                    rows: adsFilteredRaw.slice(0, 200),
                  }}
                />
                <button
                  type="button"
                  className="btn-primary"
                  onClick={executeRichActiveExport}
                >
                  <Download size={14} />
                  <span>Download Filtered Ads Raw Data (.xlsx)</span>
                </button>
              </div>
            );
          })()}

          {rawSubTab === 2 && (() => {
            if (masterSalesDf.length === 0) {
              return <div className="notice-info">Please upload Sales Reports to use this feature.</div>;
            }
            const prodColName =
              ['Item Name', 'Product Name', 'Product', 'item_name'].find((c) =>
                salesColumns.includes(c)
              ) ?? null;
            if (!prodColName) {
              return <div className="notice-info">Product/Item Name column not found in sales reports.</div>;
            }

            const salesMonthRows =
              activeSalesRawMonth === 'All Months'
                ? masterSalesDf
                : masterSalesDf.filter((r) => r.Month === activeSalesRawMonth);
            const q = salesRawSyllable.trim().toLowerCase();
            const salesFilteredRaw = q
              ? salesMonthRows.filter((r) =>
                  String((r as Record<string, any>)[prodColName] ?? '')
                    .toLowerCase()
                    .includes(q)
                )
              : salesMonthRows;

            const fSalesAmt = round2(salesFilteredRaw.reduce((s, r) => s + r._gross_amt, 0));
            const fSalesQty = Math.round(salesFilteredRaw.reduce((s, r) => s + r._qty, 0));
            const fSalesOrders = countOrders(salesFilteredRaw);
            const fAov = fSalesOrders > 0 ? round2(fSalesAmt / fSalesOrders) : 0.0;
            const previewCols = salesColumns.filter((c) => !c.startsWith('_'));

            return (
              <div className="tab-panel-animate">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl mb-4">
                  <div>
                    <label className="form-label">Select Month (Sales Raw Filter)</label>
                    <select
                      className="form-select"
                      value={activeSalesRawMonth}
                      onChange={(e) => setSalesRawMonth(e.target.value)}
                    >
                      {salesMonthsAvail.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">
                      Product Name Syllable / Keyword (e.g., &apos;oil&apos;, &apos;masala&apos;, &apos;atta&apos;)
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      value={salesRawSyllable}
                      onChange={(e) => setSalesRawSyllable(e.target.value)}
                      placeholder="Type keyword to filter sales rows..."
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                  <div className="kpi-card">
                    <div className="kpi-label">Filtered Sales Amount</div>
                    <div className="kpi-value">₹{Math.round(fSalesAmt).toLocaleString('en-US')}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Filtered Units Sold</div>
                    <div className="kpi-value">{fSalesQty.toLocaleString('en-US')}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Filtered Total Orders</div>
                    <div className="kpi-value">{fSalesOrders.toLocaleString('en-US')}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Filtered AOV</div>
                    <div className="kpi-value">
                      ₹{fAov.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-500 mb-2 tabular-nums">
                  Previewing first {Math.min(200, salesFilteredRaw.length)} of{' '}
                  {salesFilteredRaw.length.toLocaleString('en-US')} matching rows
                </div>
                <DataTable
                  table={{
                    kind: 'flat',
                    columns: previewCols,
                    rows: salesFilteredRaw.slice(0, 200),
                  }}
                />
                <button
                  type="button"
                  className="btn-primary"
                  onClick={executeRichActiveExport}
                >
                  <Download size={14} />
                  <span>Download Filtered Sales Raw Data (.xlsx)</span>
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 1: TRENDS & CHARTS */}
      {mainTab === 1 && (
        <div key="main-1" className="tab-panel-animate space-y-5">
          {!hasAdData && !hasSalesData ? (
            <div className="notice-info">
              Upload Ad Campaign Reports or Sales Reports to view Monthly and Daily Trends.
            </div>
          ) : (
            <>
              <TrendComboChart
                title="Monthly Performance Trend: Spends vs. Sales & Ad ROAS"
                subtitle="Hover over any month bar group to inspect exact Spends, Sales, ROAS, ACOS, and TACOS."
                data={monthlyTrendSeries}
                showOverallSales={hasSalesData}
              />

          <div className="surface-panel p-4 bg-[#F8FAFC]">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-bold text-[#1E3A8A] m-0">
                  Daily Pacing Trend (Spends, Ad Sales &amp; Ad ROAS)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 mb-0">
                  Track day-by-day volatility and spot high-efficiency scaling days.
                </p>
              </div>
              {availableMonthsAsc.length > 0 && (
                <div className="w-full sm:w-56">
                  <label className="form-label">Select Month</label>
                  <select
                    className="form-select"
                    value={activeTrendMonth}
                    onChange={(e) => setTrendDailyMonth(e.target.value)}
                  >
                    {availableMonthsAsc.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {dailyTrendSeries.length > 0 ? (
              <TrendComboChart
                title={`Daily Trajectory — ${activeTrendMonth}`}
                data={dailyTrendSeries}
                showOverallSales={hasSalesData}
              />
            ) : (
              <div className="notice-info">No daily trend points found for {activeTrendMonth}.</div>
            )}
          </div>

          <div className="space-y-3">
            <LocalPeriodFilterBar
              availableMonths={availableMonthsAsc}
              selectedMonths={trendsMonths}
              onSelectedMonthsChange={setTrendsMonths}
              dateBounds={adDateBounds}
              startDate={trendsStartDate}
              endDate={trendsEndDate}
              onStartDateChange={setTrendsStartDate}
              onEndDateChange={setTrendsEndDate}
              scopeLabel="Top 10 Campaigns & Keywords Month & Date Filter (does not affect Overall KPIs)"
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <RankedHorizontalBarChart
                title={`Top 10 Campaigns by Spends (${trendsPeriodLabel})`}
                subtitle="Spends vs. Ad Sales & resulting ROAS"
                items={topCampaignBars}
              />
              <RankedHorizontalBarChart
                title={`Top 10 Keywords / Search Terms (${trendsPeriodLabel})`}
                subtitle="Spends vs. Ad Sales & resulting ROAS"
                items={topKeywordBars}
              />
            </div>
          </div>

          <div className="pt-1">
            <button
              type="button"
              className="btn-primary"
              onClick={executeRichActiveExport}
            >
              <Download size={14} />
              <span>Download Trends &amp; Visual Charts Workbook (.xlsx)</span>
            </button>
          </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: COMPARISON TABLES (MoM) */}
      {mainTab === 2 && (
        <div key={`main-2-${compSubTab}`} className="tab-panel-animate">
          <div className="subtabs-bar">
            {[
              'Monthly Summary',
              'Campaign Comparison',
              'Ad Type Comparison',
              'Asset Comparison',
              'Keyword Comparison',
              'Campaign → Keywords',
              'Weekly Comparison',
              'Download All MoM',
            ].map((t, idx) => (
              <button
                key={t}
                type="button"
                className={`subtab-btn ${compSubTab === idx ? 'active' : ''}`}
                onClick={() => setCompSubTab(idx)}
              >
                {t}
              </button>
            ))}
          </div>

          {compSubTab === 0 && (() => {
            const msTable: FlatTable =
              selMsMonth === 'All Months'
                ? momTables.monthlySummary
                : createMonthlySummaryDaywiseTable(finalDf, masterSalesDf, selMsMonth);

            return (
              <div className="tab-panel-animate">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
                  <div className="w-full sm:max-w-sm">
                    <label className="form-label">
                      Select Month for Monthly Summary (Expands Day-Wise 1–31)
                    </label>
                    <select
                      className="form-select"
                      value={selMsMonth}
                      onChange={(e) => setSelMsMonth(e.target.value)}
                    >
                      <option value="All Months">All Months</option>
                      {availableMonthsAsc.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {msTable.rows.length > 0 ? (
                  <>
                    <DataTable table={msTable} />
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={executeRichActiveExport}
                    >
                      <Download size={14} />
                      <span>Download Monthly Summary Table (.xlsx)</span>
                    </button>
                  </>
                ) : (
                  <div className="notice-info">
                    {selMsMonth !== 'All Months' && !hasSalesData
                      ? 'Please upload a Sales Report to expand day-wise Monthly Summary.'
                      : 'No monthly summary data available for this selection.'}
                  </div>
                )}
              </div>
            );
          })()}

          {compSubTab === 1 && (
            <div className="tab-panel-animate space-y-4">
              <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
                Campaign Comparison Table ({campMomPeriodLabel})
              </h3>
              <LocalPeriodFilterBar
                availableMonths={availableMonthsAsc}
                selectedMonths={campMomMonths}
                onSelectedMonthsChange={setCampMomMonths}
                dateBounds={adDateBounds}
                startDate={campMomStartDate}
                endDate={campMomEndDate}
                onStartDateChange={setCampMomStartDate}
                onEndDateChange={setCampMomEndDate}
                scopeLabel="Campaign Comparison Month & Date Filter (does not affect Overall KPIs)"
              />
              {campMomTable ? (
                <>
                  <DataTable table={campMomTable} />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={executeRichActiveExport}
                  >
                    <Download size={14} />
                    <span>Download Campaign Comparison Table (.xlsx)</span>
                  </button>
                </>
              ) : (
                <div className="notice-info">
                  {campCol
                    ? `No campaign rows available for ${campMomPeriodLabel}.`
                    : 'Campaign Name column not found in uploaded ad files.'}
                </div>
              )}
            </div>
          )}

          {compSubTab === 2 && (
            <div className="tab-panel-animate space-y-4">
              <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
                Ad Type Comparison Table ({adTypeMomPeriodLabel})
              </h3>
              <LocalPeriodFilterBar
                availableMonths={availableMonthsAsc}
                selectedMonths={adTypeMomMonths}
                onSelectedMonthsChange={setAdTypeMomMonths}
                dateBounds={adDateBounds}
                startDate={adTypeMomStartDate}
                endDate={adTypeMomEndDate}
                onStartDateChange={setAdTypeMomStartDate}
                onEndDateChange={setAdTypeMomEndDate}
                scopeLabel="Ad Type Comparison Month & Date Filter (does not affect Overall KPIs)"
              />
              {adTypeMomTable ? (
                <>
                  <DataTable table={adTypeMomTable} />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={executeRichActiveExport}
                  >
                    <Download size={14} />
                    <span>Download Ad Type Comparison Table (.xlsx)</span>
                  </button>
                </>
              ) : (
                <div className="notice-info">
                  No ad type data available for {adTypeMomPeriodLabel}.
                </div>
              )}
            </div>
          )}

          {compSubTab === 3 && (
            <div className="tab-panel-animate space-y-4">
              <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
                Recommendation Asset Comparison Table ({assetMomPeriodLabel})
              </h3>
              <LocalPeriodFilterBar
                availableMonths={availableMonthsAsc}
                selectedMonths={assetMomMonths}
                onSelectedMonthsChange={setAssetMomMonths}
                dateBounds={adDateBounds}
                startDate={assetMomStartDate}
                endDate={assetMomEndDate}
                onStartDateChange={setAssetMomStartDate}
                onEndDateChange={setAssetMomEndDate}
                scopeLabel="Asset Comparison Month & Date Filter (does not affect Overall KPIs)"
              />
              {assetMomTable ? (
                <>
                  <DataTable table={assetMomTable} />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={executeRichActiveExport}
                  >
                    <Download size={14} />
                    <span>Download Asset Comparison Table (.xlsx)</span>
                  </button>
                </>
              ) : (
                <div className="notice-info">
                  No asset comparison data available for {assetMomPeriodLabel}.
                </div>
              )}
            </div>
          )}

          {compSubTab === 4 && (() => {
            if (!kwCol) {
              return <div className="notice-info">Keyword column not found in uploaded ad files.</div>;
            }
            let kwFiltered = filterAdRowsByLocalPeriod(
              finalDf,
              kwMonths,
              kwStartDate,
              kwEndDate
            );
            const kwQ = kwSearchQuery.trim().toLowerCase();
            if (kwQ) {
              kwFiltered = kwFiltered.filter((r) =>
                String((r as Record<string, any>)[kwCol] ?? '')
                  .toLowerCase()
                  .includes(kwQ)
              );
            }
            const kwRawFiltered = kwQ
              ? finalDf.filter((r) =>
                  String((r as Record<string, any>)[kwCol] ?? '')
                    .toLowerCase()
                    .includes(kwQ)
                )
              : finalDf;
            const kwPivot =
              kwFiltered.length > 0
                ? createMomComparisonTable(
                    kwFiltered,
                    kwCol,
                    undefined,
                    kwRawFiltered,
                    Boolean(kwStartDate || kwEndDate)
                  )
                : null;

            return (
              <div className="tab-panel-animate space-y-4">
                <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
                  Keyword Performance &amp; Comparison ({kwPeriodLabel})
                </h3>

                <LocalPeriodFilterBar
                  availableMonths={availableMonthsAsc}
                  selectedMonths={kwMonths}
                  onSelectedMonthsChange={setKwMonths}
                  dateBounds={adDateBounds}
                  startDate={kwStartDate}
                  endDate={kwEndDate}
                  onStartDateChange={setKwStartDate}
                  onEndDateChange={setKwEndDate}
                  scopeLabel="Keyword Comparison Month & Date Filter (does not affect Overall KPIs)"
                />

                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3.5">
                  <label className="form-label">
                    Search Keywords by Term (e.g., &apos;ab&apos; shows all keywords containing &quot;ab&quot;)
                  </label>
                  <div className="relative max-w-md">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    />
                    <input
                      type="text"
                      className="form-input"
                      style={{ paddingLeft: '32px', paddingRight: kwSearchQuery ? '32px' : '12px' }}
                      value={kwSearchQuery}
                      onChange={(e) => setKwSearchQuery(e.target.value)}
                      placeholder="Type any letters or term to filter keywords..."
                    />
                    {kwSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setKwSearchQuery('')}
                        aria-label="Clear keyword search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#1E3A8A] bg-transparent border-0 p-0.5 cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {kwPivot ? (
                  <>
                    <DataTable table={kwPivot} />
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={executeRichActiveExport}
                    >
                      <Download size={14} />
                      <span>Download Keyword Comparison Table (.xlsx)</span>
                    </button>
                  </>
                ) : (
                  <div className="notice-info">No keyword data available for the selected filters.</div>
                )}
              </div>
            );
          })()}

          {compSubTab === 5 && (
            <div className="tab-panel-animate">
              <CampaignKeywordsPanel
                analytics={campaignKeywords}
                selectedMonth="All Months"
                periodLabel={campKwPeriodLabel}
                periodFilterBar={
                  <LocalPeriodFilterBar
                    availableMonths={availableMonthsAsc}
                    selectedMonths={campKwMonths}
                    onSelectedMonthsChange={setCampKwMonths}
                    dateBounds={adDateBounds}
                    startDate={campKwStartDate}
                    endDate={campKwEndDate}
                    onStartDateChange={setCampKwStartDate}
                    onEndDateChange={setCampKwEndDate}
                    scopeLabel="Campaign → Keywords Month & Date Filter (does not affect Overall KPIs)"
                  />
                }
                onExport={executeRichActiveExport}
              />
            </div>
          )}

          {compSubTab === 6 && (
            <div className="tab-panel-animate space-y-4">
              <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
                Weekly Comparison Table ({weeklyMomPeriodLabel})
              </h3>
              <LocalPeriodFilterBar
                availableMonths={availableMonthsAsc}
                selectedMonths={weeklyMomMonths}
                onSelectedMonthsChange={setWeeklyMomMonths}
                dateBounds={adDateBounds}
                startDate={weeklyMomStartDate}
                endDate={weeklyMomEndDate}
                onStartDateChange={setWeeklyMomStartDate}
                onEndDateChange={setWeeklyMomEndDate}
                scopeLabel="Weekly Comparison Month & Date Filter (does not affect Overall KPIs)"
              />
              {weeklyMomTable.rows.length > 0 ? (
                <>
                  <DataTable table={weeklyMomTable} />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={executeRichActiveExport}
                  >
                    <Download size={14} />
                    <span>Download Weekly Comparison Table (.xlsx)</span>
                  </button>
                </>
              ) : (
                <div className="notice-info">
                  No weekly comparison data available for {weeklyMomPeriodLabel}.
                </div>
              )}
            </div>
          )}

          {compSubTab === 7 && (
            <div className="tab-panel-animate bg-[#F8FAFC] border border-slate-200 rounded-xl p-5">
              <h3 className="font-display text-base font-bold text-[#1E3A8A] mt-0 mb-1">
                Download All MoM Tables in One Workbook
              </h3>
              <p className="text-sm text-slate-600 mb-4">
                Exports a bordered, Arial-formatted Excel workbook containing separate sheets for Monthly
                Summary, Campaign MoM, Ad Type MoM, Asset MoM, Keyword MoM, Campaign Summary,
                Campaign Keywords Breakdown, and Weekly MoM.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={executeRichActiveExport}
              >
                <Download size={14} />
                <span>Download All MoM Tables — Compact Export (.xlsx)</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DAILY TRACKER */}
      {mainTab === 3 && (
        <div key="main-3" className="tab-panel-animate">
          <h3 className="font-display text-base font-bold text-[#1E3A8A] mb-3">Daily Tracker</h3>
          {hasSalesData ? (
            <>
              <div className="max-w-xs mb-4">
                <label className="form-label">Select Month for Daily Tracker</label>
                <select
                  className="form-select"
                  value={activeTrackerMonth}
                  onChange={(e) => setTrackerMonth(e.target.value)}
                >
                  {availableMonthsAsc.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              {(() => {
                const dailyTable = activeTrackerMonth
                  ? createDailyTrackerTable(finalDf, masterSalesDf, activeTrackerMonth)
                  : { kind: 'flat' as const, columns: [], rows: [] };
                if (dailyTable.rows.length === 0) {
                  return <div className="notice-info">No sales data available for the selected month.</div>;
                }
                return (
                  <>
                    <DataTable table={dailyTable} />
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={executeRichActiveExport}
                    >
                      <Download size={14} />
                      <span>Download Daily Tracker Table (.xlsx)</span>
                    </button>
                  </>
                );
              })()}
            </>
          ) : (
            <div className="notice-info">Please upload a Sales Report to view the Daily Tracker.</div>
          )}
        </div>
      )}

      {/* TAB 4: CITY & REGION LEVEL */}
      {mainTab === 4 && (
        <div key="main-4" className="tab-panel-animate">
          <h3 className="font-display text-base font-bold text-[#1E3A8A] mb-3">
            Region Level Overview &amp; Product / MRP Breakdown
          </h3>
          {hasSalesData && regionCityData ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div>
                  <label className="form-label">Select Month for Region View</label>
                  <select
                    className="form-select"
                    value={selCityMonth}
                    onChange={(e) => {
                      setSelCityMonth(e.target.value);
                      setSelState('All Regions');
                    }}
                  >
                    {salesMonthsAvail.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="form-label">Select Region</label>
                  <select
                    className="form-select"
                    value={selState}
                    onChange={(e) => setSelState(e.target.value)}
                  >
                    {regionCityData.stateOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
                <div className="kpi-card">
                  <div className="kpi-label">Gross Sales</div>
                  <div className="kpi-value inline-flex items-center">
                    <span>₹{Math.round(regionCityData.ovGeoSales).toLocaleString('en-US')}</span>
                    <RoasTrendIndicator trend={regionCityData.ovGeoSalesTrend} />
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Orders</div>
                  <div className="kpi-value">
                    {regionCityData.ovGeoOrders.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Units</div>
                  <div className="kpi-value inline-flex items-center">
                    <span>{regionCityData.ovGeoUnits.toLocaleString('en-US')}</span>
                    <RoasTrendIndicator trend={regionCityData.ovGeoUnitsTrend} />
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">AOV / Regions</div>
                  <div className="kpi-value">
                    ₹
                    {regionCityData.ovGeoAov.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    · {regionCityData.ovGeoRegions}
                  </div>
                </div>
              </div>

              <h4 className="text-sm font-bold text-[#1E3A8A] mb-2">Region-Wise Sales &amp; Orders</h4>
              <DataTable table={regionCityData.regionSummaryTable} />
              <div className="mb-6">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const bytes = await exportRichSectionWorkbook({
                      title: `Region Summary (${selCityMonth})`,
                      tables: { Region_Summary: regionCityData.regionSummaryTable },
                    });
                    triggerExcelDownload(
                      bytes,
                      `Region_Summary_${selCityMonth.replace(/ /g, '_')}.xlsx`
                    );
                  }}
                >
                  <Download size={14} />
                  <span>Download Region-Wise Summary (.xlsx)</span>
                </button>
              </div>

              <h4 className="text-sm font-bold text-[#1E3A8A] mb-2">
                Region → Product → MRP Breakdown
              </h4>
              <DataTable table={regionCityData.stackedTable} highlightRegionRows />
              {regionCityData.flatExportTable.rows.length > 0 && (
                <div className="mb-6">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={async () => {
                      const bytes = await exportRichSectionWorkbook({
                        title: `Region -> Product -> MRP (${selCityMonth})`,
                        tables: { Region_Product_MRP: regionCityData.flatExportTable },
                      });
                      triggerExcelDownload(
                        bytes,
                        `Region_Product_MRP_${selCityMonth.replace(/ /g, '_')}.xlsx`
                      );
                    }}
                  >
                    <Download size={14} />
                    <span>Download Region → Product → MRP Table (.xlsx)</span>
                  </button>
                </div>
              )}

              <hr className="border-slate-200 my-6" />
              <h4 className="font-display text-base font-bold text-[#1E3A8A] mb-3">
                Product Variation &amp; Top Cities Contribution
              </h4>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
                {regionCityData.mainVarPie.length > 0 && (
                  <PieChartCard
                    title={`Main: Product Variation Contribution${
                      selState !== 'All Regions' ? ` — ${selState}` : ' — All Regions'
                    } (₹)`}
                    data={regionCityData.mainVarPie}
                    palette={['#1D4ED8', '#0891B2', '#60A5FA', '#4F46E5', '#0284C7', '#7DD3FC']}
                    showOutsideLabels
                    isVariation
                  />
                )}
                {regionCityData.cityPie.length > 0 && (
                  <PieChartCard
                    title="Top 5 Cities Contribution (₹)"
                    data={regionCityData.cityPie}
                    palette={['#1E40AF', '#0284C7', '#0891B2', '#3B82F6', '#7DD3FC']}
                    showOutsideLabels={false}
                    isVariation={false}
                  />
                )}
              </div>

              {regionCityData.top3RegionsPies.length > 0 && (
                <div>
                  <div className="text-sm font-bold text-[#1E3A8A] mb-3">
                    Product Variation Contribution — Top 3 Regions
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {regionCityData.top3RegionsPies.map((rp, idx) => {
                      const regionPalettes = [
                        ['#1D4ED8', '#0891B2', '#60A5FA', '#4F46E5', '#38BDF8'],
                        ['#0284C7', '#1E3A8A', '#06B6D4', '#6366F1', '#93C5FD'],
                        ['#2563EB', '#0D9488', '#38BDF8', '#4338CA', '#BAE6FD'],
                      ];
                      if (rp.data.length === 0) {
                        return (
                          <div key={rp.region} className="notice-info">
                            No variation sales for {rp.region}.
                          </div>
                        );
                      }
                      return (
                        <PieChartCard
                          key={rp.region}
                          title={`${idx + 1}. ${rp.region} — Variation Contribution (₹)`}
                          data={rp.data}
                          palette={regionPalettes[idx % regionPalettes.length]}
                          showOutsideLabels={false}
                          isVariation
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-5">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={executeRichActiveExport}
                >
                  <Download size={14} />
                  <span>Download Complete City &amp; Region Workbook (KPIs + Charts + Tables) (.xlsx)</span>
                </button>
              </div>
            </>
          ) : (
            <div className="notice-info">Please upload a Sales Report to view Region Level Overview.</div>
          )}
        </div>
      )}

      {/* TAB 5: AD TYPE & CAMPAIGN DRILLDOWN */}
      {mainTab === 5 && (
        <div key={`main-5-${drillSubTab}`} className="tab-panel-animate">
          <div className="subtabs-bar">
            {[
              'Ad Type Performance (Manual & Recommendation)',
              'Campaign Drilldown (Keywords & Recommendation Assets)',
              'Keyword Cannibalization (Campaign Overlap)',
            ].map((t, idx) => (
              <button
                key={t}
                type="button"
                className={`subtab-btn ${drillSubTab === idx ? 'active' : ''}`}
                onClick={() => setDrillSubTab(idx)}
              >
                {t}
              </button>
            ))}
          </div>

          {drillSubTab === 0 && (() => {
            const adDrillHasCustomDates = Boolean(adDrillStartDate || adDrillEndDate);
            const manualDf = adDrillDf.filter((r) => r._ad_bucket === 'Manual Ads');
            const recDf = adDrillDf.filter((r) => r._ad_bucket === 'Recommendation Ads');
            const otherDf = adDrillDf.filter(
              (r) => r._ad_bucket !== 'Manual Ads' && r._ad_bucket !== 'Recommendation Ads'
            );

            const manualTbl = computeAdPerfRows(manualDf, '_ad_bucket', 'AD TYPE', {
              rawAdRows: enrichedFinalDf,
              disableTrends: adDrillHasCustomDates,
              filterPredicate: (r) => r._ad_bucket === 'Manual Ads',
            });
            const recOverallTbl = computeAdPerfRows(recDf, '_ad_bucket', 'AD TYPE', {
              rawAdRows: enrichedFinalDf,
              disableTrends: adDrillHasCustomDates,
              filterPredicate: (r) => r._ad_bucket === 'Recommendation Ads',
            });
            const assetWiseTbl = computeAdPerfRows(recDf, 'Asset_Clean', 'ASSET', {
              rawAdRows: enrichedFinalDf,
              disableTrends: adDrillHasCustomDates,
              filterPredicate: (r) => r._ad_bucket === 'Recommendation Ads',
            });
            const otherTbl = computeAdPerfRows(otherDf, '_ad_bucket', 'AD TYPE', {
              rawAdRows: enrichedFinalDf,
              disableTrends: adDrillHasCustomDates,
              filterPredicate: (r) =>
                r._ad_bucket !== 'Manual Ads' && r._ad_bucket !== 'Recommendation Ads',
            });

            const hasAnyDrillRows = manualDf.length > 0 || recDf.length > 0 || otherDf.length > 0;

            return (
              <div className="tab-panel-animate space-y-5">
                <LocalPeriodFilterBar
                  availableMonths={availableMonthsAsc}
                  selectedMonths={adDrillMonths}
                  onSelectedMonthsChange={setAdDrillMonths}
                  dateBounds={adDateBounds}
                  startDate={adDrillStartDate}
                  endDate={adDrillEndDate}
                  onStartDateChange={setAdDrillStartDate}
                  onEndDateChange={setAdDrillEndDate}
                  scopeLabel="Ad Type & Drilldown Month & Date Filter (does not affect Overall KPIs)"
                />

                <div>
                  <h4 className="text-sm font-bold text-[#1E3A8A] mb-2">
                    1. Manual Ads Performance ({adDrillPeriodLabel})
                  </h4>
                  {manualDf.length > 0 ? (
                    <DataTable table={manualTbl} />
                  ) : (
                    <div className="notice-info">
                      No Manual Ads rows found for {adDrillPeriodLabel}.
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-bold text-[#1E3A8A] mb-2">
                    2. Recommendation Ads Overall Performance ({adDrillPeriodLabel})
                  </h4>
                  {recDf.length > 0 ? (
                    <>
                      <DataTable table={recOverallTbl} />
                      <h5 className="text-xs font-bold text-slate-700 mt-4 mb-2">
                        Recommendation Ads — Asset-Wise Breakdown
                      </h5>
                      <DataTable table={assetWiseTbl} />
                    </>
                  ) : (
                    <div className="notice-info">
                      No Recommendation Ads rows found for {adDrillPeriodLabel}.
                    </div>
                  )}
                </div>

                {otherDf.length > 0 && (
                  <div>
                    <h4 className="text-sm font-bold text-[#1E3A8A] mb-2">
                      3. Other Ad Types Performance ({adDrillPeriodLabel})
                    </h4>
                    <DataTable table={otherTbl} />
                  </div>
                )}

                {hasAnyDrillRows && (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={executeRichActiveExport}
                  >
                    <Download size={14} />
                    <span>Download Ad Type &amp; Asset Performance (.xlsx)</span>
                  </button>
                )}
              </div>
            );
          })()}

          {drillSubTab === 1 && (() => {
            if (!campCol) {
              return <div className="notice-info">Campaign Name column not found in uploaded ad data.</div>;
            }

            const adDrillHasCustomDates = Boolean(adDrillStartDate || adDrillEndDate);
            const campOverviewTbl = computeAdPerfRows(adDrillDf, campCol, 'CAMPAIGN NAME', {
              rawAdRows: enrichedFinalDf,
              disableTrends: adDrillHasCustomDates,
            });
            const campChoices = campOverviewTbl.rows
              .map((r) => String(r['CAMPAIGN NAME']))
              .filter((x) => x !== 'Grand Total');
            const activeCamp = campChoices.includes(selDrillCamp)
              ? selDrillCamp
              : campChoices[0] || '';

            const cSub = activeCamp
              ? adDrillDf.filter(
                  (r) => String((r as Record<string, any>)[campCol] ?? '').trim() === activeCamp
                )
              : [];
            const kwExpTbl =
              kwCol && cSub.length > 0
                ? computeAdPerfRows(cSub, kwCol, 'KEYWORD', {
                    rawAdRows: enrichedFinalDf,
                    disableTrends: adDrillHasCustomDates,
                    filterPredicate: (r) =>
                      String((r as Record<string, any>)[campCol] ?? '').trim() === activeCamp,
                  })
                : { kind: 'flat' as const, columns: [], rows: [] };
            const cRecSub = cSub.filter((r) => r._ad_bucket === 'Recommendation Ads');
            const cAssetTbl =
              cRecSub.length > 0
                ? computeAdPerfRows(cRecSub, 'Asset_Clean', 'ASSET', {
                    rawAdRows: enrichedFinalDf,
                    disableTrends: adDrillHasCustomDates,
                    filterPredicate: (r) =>
                      String((r as Record<string, any>)[campCol] ?? '').trim() === activeCamp &&
                      r._ad_bucket === 'Recommendation Ads',
                  })
                : { kind: 'flat' as const, columns: [], rows: [] };

            return (
              <div className="tab-panel-animate space-y-4">
                <LocalPeriodFilterBar
                  availableMonths={availableMonthsAsc}
                  selectedMonths={adDrillMonths}
                  onSelectedMonthsChange={setAdDrillMonths}
                  dateBounds={adDateBounds}
                  startDate={adDrillStartDate}
                  endDate={adDrillEndDate}
                  onStartDateChange={setAdDrillStartDate}
                  onEndDateChange={setAdDrillEndDate}
                  scopeLabel="Campaign Drilldown Month & Date Filter (does not affect Overall KPIs)"
                />

                <div>
                  <h4 className="text-sm font-bold text-[#1E3A8A] mb-2">
                    Campaign-Wise Overview ({adDrillPeriodLabel})
                  </h4>
                  {campOverviewTbl.rows.length > 0 ? (
                    <DataTable table={campOverviewTbl} />
                  ) : (
                    <div className="notice-info">
                      No campaign rows found for {adDrillPeriodLabel}.
                    </div>
                  )}
                </div>

                {campChoices.length > 0 && (
                  <>
                    <div className="max-w-lg mb-4">
                      <label className="form-label">Select a Campaign to Inspect Details</label>
                      <select
                        className="form-select"
                        value={activeCamp}
                        onChange={(e) => setSelDrillCamp(e.target.value)}
                      >
                        {campChoices.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    {activeCamp && (
                      <div className="pt-2">
                        <div className="text-sm font-bold text-[#1E3A8A] mb-3">
                          Expanded View for Campaign: {activeCamp} ({adDrillPeriodLabel})
                        </div>

                        {kwCol ? (
                          <div className="mb-4">
                            <div className="text-xs font-semibold text-slate-700 mb-2">
                              Keyword / Search Term Breakdown
                            </div>
                            {kwExpTbl.rows.length > 0 ? (
                              <DataTable table={kwExpTbl} />
                            ) : (
                              <div className="notice-info">No keyword rows for this campaign.</div>
                            )}
                          </div>
                        ) : (
                          <div className="notice-info mb-4">
                            No keyword/search term column found in the uploaded report.
                          </div>
                        )}

                        {cRecSub.length > 0 && (
                          <div className="mb-4">
                            <div className="text-xs font-semibold text-slate-700 mb-2">
                              Recommendation Asset-Level Breakdown
                            </div>
                            <DataTable table={cAssetTbl} />
                          </div>
                        )}

                        <button
                          type="button"
                          className="btn-primary"
                          onClick={executeRichActiveExport}
                        >
                          <Download size={14} />
                          <span>Download Campaign &amp; Expanded Drilldown (.xlsx)</span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {drillSubTab === 2 && (
            <div className="tab-panel-animate">
              <KeywordCannibalizationPanel
                analytics={keywordCannibalization}
                selectedMonth="All Months"
                periodLabel={kwCanPeriodLabel}
                periodFilterBar={
                  <LocalPeriodFilterBar
                    availableMonths={availableMonthsAsc}
                    selectedMonths={kwCanMonths}
                    onSelectedMonthsChange={setKwCanMonths}
                    dateBounds={adDateBounds}
                    startDate={kwCanStartDate}
                    endDate={kwCanEndDate}
                    onStartDateChange={setKwCanStartDate}
                    onEndDateChange={setKwCanEndDate}
                    scopeLabel="Keyword Cannibalization Month & Date Filter (does not affect Overall KPIs)"
                  />
                }
                showKpis
                onExport={executeRichActiveExport}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 6: SKU & CATEGORY INSIGHTS */}
      {mainTab === 6 && (
        <div key={`main-6-${insightsSubTab}`} className="tab-panel-animate">
          <div className="subtabs-bar">
            {[
              'SKU / Product Leaderboard',
              'Category Matrix',
              'Day-of-Week (Mon–Sun)',
              'Spend Waste & ROAS Winners',
            ].map((t, idx) => (
              <button
                key={t}
                type="button"
                className={`subtab-btn ${insightsSubTab === idx ? 'active' : ''}`}
                onClick={() => setInsightsSubTab(idx)}
              >
                {t}
              </button>
            ))}
          </div>

          {insightsSubTab === 0 && (
            <div className="tab-panel-animate">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 mb-4">
                <div>
                  <h3 className="font-display text-base font-bold text-[#1E3A8A] m-0">
                    SKU / Product Sales Leaderboard ({activeSkuMonth})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 mb-0">
                    Ranked by gross sales contribution across uploaded sales sheets (independent of Overall KPIs).
                  </p>
                </div>
                {hasSalesData && (
                  <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
                    {salesMonthsAvail.length > 0 && (
                      <div className="w-full sm:w-48">
                        <label className="form-label">Select Month (Local)</label>
                        <select
                          className="form-select"
                          value={activeSkuMonth}
                          onChange={(e) => setSkuMonth(e.target.value)}
                        >
                          {salesMonthsAvail.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="w-full sm:w-64">
                      <label className="form-label">Filter Product Name or MRP</label>
                      <input
                        type="text"
                        className="form-input"
                        value={skuSearchQuery}
                        onChange={(e) => setSkuSearchQuery(e.target.value)}
                        placeholder="Search product name or MRP..."
                      />
                    </div>
                  </div>
                )}
              </div>

              {hasSalesData ? (
                skuTable.rows.length > 0 ? (
                  <>
                    <DataTable table={skuTable} />
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={executeRichActiveExport}
                    >
                      <Download size={14} />
                      <span>Download SKU Leaderboard (.xlsx)</span>
                    </button>
                  </>
                ) : (
                  <div className="notice-info">No SKUs match the selected month or search filter.</div>
                )
              ) : (
                <div className="notice-info">
                  Please upload a Sales Report to inspect the SKU / Product Leaderboard.
                </div>
              )}
            </div>
          )}

          {insightsSubTab === 1 && (
            <div className="tab-panel-animate space-y-6">
              {allInsightsMonthsAvail.length > 1 && (
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 bg-[#F8FAFC] border border-slate-200 rounded-xl p-3.5">
                  <div>
                    <div className="text-xs font-bold text-[#1E3A8A]">
                      Category Matrix Month Filter (does not affect Overall KPIs)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Showing Sales &amp; Ad Category performance for: {activeCatMonth}
                    </div>
                  </div>
                  <div className="w-full sm:w-52">
                    <label className="form-label">Select Month</label>
                    <select
                      className="form-select"
                      value={activeCatMonth}
                      onChange={(e) => setCatMonth(e.target.value)}
                    >
                      {allInsightsMonthsAvail.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <h3 className="font-display text-base font-bold text-[#1E3A8A] mb-2">
                  Sales Category Contribution ({activeCatMonth})
                </h3>
                {categoryTables.salesCategoryTable.rows.length > 0 ? (
                  <DataTable table={categoryTables.salesCategoryTable} />
                ) : (
                  <div className="notice-info">
                    No category column detected in uploaded Sales Reports for {activeCatMonth}.
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-display text-base font-bold text-[#1E3A8A] mb-2">
                  Ad Category &amp; Sub-Category Performance ({activeCatMonth})
                </h3>
                {categoryTables.adCategoryTable.rows.length > 0 ? (
                  <DataTable table={categoryTables.adCategoryTable} />
                ) : (
                  <div className="notice-info">
                    No Category column found in the uploaded Ad Campaign Reports for {activeCatMonth}.
                  </div>
                )}
              </div>

              {(categoryTables.salesCategoryTable.rows.length > 0 ||
                categoryTables.adCategoryTable.rows.length > 0) && (
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={executeRichActiveExport}
                  >
                    <Download size={14} />
                    <span>Download Complete Category Matrix (.xlsx)</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {insightsSubTab === 2 && (
            <div className="tab-panel-animate space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[#1E3A8A] mb-1">
                    Day-of-Week Pacing (Monday – Sunday · {activeDowMonth})
                  </h3>
                  <p className="text-xs text-slate-500 m-0">
                    Identify weekday vs. weekend spend efficiency, ROAS peaks, and TACOS shifts (does not affect Overall KPIs).
                  </p>
                </div>
                {allInsightsMonthsAvail.length > 1 && (
                  <div className="w-full sm:w-52">
                    <label className="form-label">Select Month (Local)</label>
                    <select
                      className="form-select"
                      value={activeDowMonth}
                      onChange={(e) => setDowMonth(e.target.value)}
                    >
                      {allInsightsMonthsAvail.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <TrendComboChart
                title={`Weekday Performance Curve — ${activeDowMonth}`}
                data={dowAnalysis.chartPoints}
                showOverallSales={hasSalesData}
              />
              <DataTable table={dowAnalysis.table} />
              <button
                type="button"
                className="btn-primary"
                onClick={executeRichActiveExport}
              >
                <Download size={14} />
                <span>Download Day-of-Week Chart &amp; Table (.xlsx)</span>
              </button>
            </div>
          )}

          {insightsSubTab === 3 && (
            <div className="tab-panel-animate space-y-5">
              <LocalPeriodFilterBar
                availableMonths={availableMonthsAsc}
                selectedMonths={effMonths}
                onSelectedMonthsChange={setEffMonths}
                dateBounds={adDateBounds}
                startDate={effStartDate}
                endDate={effEndDate}
                onStartDateChange={setEffStartDate}
                onEndDateChange={setEffEndDate}
                scopeLabel="Efficiency Diagnostics Month & Date Filter (does not affect Overall KPIs)"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="kpi-card">
                  <div className="kpi-label">Zero-Sales Ad Spend Waste ({effPeriodLabel})</div>
                  <div className="kpi-value text-[#4F46E5]">
                    ₹{Math.round(efficiencyDiagnostics.totalWastedSpend).toLocaleString('en-US')}
                  </div>
                  <div className="kpi-hint">Keywords/campaigns with Spends &gt; 0 and ₹0 Ad Sales</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Wasted Spend Share of Total Spend</div>
                  <div className="kpi-value">{efficiencyDiagnostics.wasteRatioPct.toFixed(2)}%</div>
                  <div className="kpi-hint">Immediate bid-optimization opportunity</div>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-[#1E3A8A] mb-2">
                  Zero-Sales Spend Drain ({effPeriodLabel} · Ranked by Highest Spend)
                </h4>
                {efficiencyDiagnostics.wasteTable.rows.length > 0 ? (
                  <DataTable table={efficiencyDiagnostics.wasteTable} />
                ) : (
                  <div className="notice-info">No zero-sales spend waste detected for {effPeriodLabel}.</div>
                )}
              </div>

              <div>
                <h4 className="text-sm font-bold text-[#1E3A8A] mb-2">
                  Top High-ROAS Performers ({effPeriodLabel} · Top 50)
                </h4>
                {efficiencyDiagnostics.winnersTable.rows.length > 0 ? (
                  <DataTable table={efficiencyDiagnostics.winnersTable} />
                ) : (
                  <div className="notice-info">No revenue-generating keywords/campaigns detected for {effPeriodLabel}.</div>
                )}
              </div>

              {(efficiencyDiagnostics.wasteTable.rows.length > 0 ||
                efficiencyDiagnostics.winnersTable.rows.length > 0) && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={executeRichActiveExport}
                >
                  <Download size={14} />
                  <span>Download Efficiency Diagnostics (.xlsx)</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: INVENTORY & STOCK COVER */}
      {mainTab === 7 && (
        <InventoryCoverTab
          inventoryData={inventoryData}
          salesData={salesData}
          hasSalesData={hasSalesData}
          onTriggerInventoryUpload={onTriggerInventoryUpload}
          onRegisterExport={registerChildExport}
        />
      )}

      {/* TAB 8: GROWTH MATRIX (AD x STOCK x HALO) */}
      {mainTab === 8 && (
        <GrowthMatrixTab
          adRows={finalDf}
          adColumns={finalColumns}
          salesData={salesData}
          inventoryData={inventoryData}
          onRegisterExport={registerChildExport}
        />
      )}
    </div>
  );
};
