import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Download,
  FileText,
  Layers,
  MapPin,
  Target,
} from 'lucide-react';
import type {
  AdRow,
  FlatTable,
  ParsedAdDataset,
  ParsedSalesDataset,
} from '../types/analytics';
import {
  buildRegionCityAnalytics,
  classifyAdBucket,
  computeAdPerfRows,
  countOrders,
  createDailyTrackerTable,
  createMomComparisonTable,
  createMonthlySummaryDaywiseTable,
  createMonthlySummaryTable,
  createWeeklyComparisonTableWithSales,
  MONTH_ORDER_ASC,
  round2,
} from '../utils/analytics';
import {
  convertDataframeToExcelDownload,
  exportCompactMomWorkbook,
  styleAndExportPivot,
  triggerExcelDownload,
} from '../utils/excelExport';
import { formatDateYmd } from '../utils/parsers';
import { DataTable } from './DataTable';
import { PieChartCard } from './PieChartCard';

interface DashboardTabsProps {
  adData: ParsedAdDataset;
  salesData: ParsedSalesDataset;
  selectedMonth: string;
  availableMonthsAsc: string[];
  filteredDf: AdRow[];
  hasSalesData: boolean;
  mainTab: number;
  onMainTabChange: (tabIndex: number) => void;
}

export const DashboardTabs: React.FC<DashboardTabsProps> = ({
  adData,
  salesData,
  selectedMonth,
  availableMonthsAsc,
  filteredDf,
  hasSalesData,
  mainTab,
  onMainTabChange,
}) => {
  const { finalDf, columns: finalColumns, rawFilesDict, matchCol, targetCol } = adData;
  const { masterSalesDf, columns: salesColumns } = salesData;

  // Tab 1 sub-tabs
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

  const [selAdsRawCampaign, setSelAdsRawCampaign] = useState<string>('All Campaigns');
  const [salesRawSyllable, setSalesRawSyllable] = useState<string>('');

  // Tab 3 sub-tabs (Comparison Tables MoM)
  const [compSubTab, setCompSubTab] = useState<number>(0);
  const [selMsMonth, setSelMsMonth] = useState<string>('All Months');
  const [kwMonths, setKwMonths] = useState<string[]>(availableMonthsAsc);
  const [kwStartDate, setKwStartDate] = useState<string>('');
  const [kwEndDate, setKwEndDate] = useState<string>('');

  // Tab 4 Daily Tracker
  const [trackerMonth, setTrackerMonth] = useState<string>('');
  const activeTrackerMonth = availableMonthsAsc.includes(trackerMonth)
    ? trackerMonth
    : availableMonthsAsc[0] || '';

  // Tab 5 Region / City Level
  const [selCityMonth, setSelCityMonth] = useState<string>('All Months');
  const [selState, setSelState] = useState<string>('All Regions');

  // Tab 6 Drilldown
  const [drillSubTab, setDrillSubTab] = useState<number>(0);
  const [selDrillCamp, setSelDrillCamp] = useState<string>('');

  const stripFileExt = (name: string) => {
    const i = name.lastIndexOf('.');
    return i > 0 ? name.slice(0, i) : name;
  };

  // Keyword min/max date bounds
  const kwDateBounds = useMemo(() => {
    const valid = finalDf.filter((r) => r._date_dt !== null).map((r) => r._date_dt!.getTime());
    if (valid.length === 0) return null;
    const minDt = new Date(Math.min(...valid));
    const maxDt = new Date(Math.max(...valid));
    return {
      min: formatDateYmd(minDt) || '',
      max: formatDateYmd(maxDt) || '',
    };
  }, [finalDf]);

  const effectiveKwStart = kwStartDate || kwDateBounds?.min || '';
  const effectiveKwEnd = kwEndDate || kwDateBounds?.max || '';
  const effectiveKwMonths = kwMonths.filter((m) => availableMonthsAsc.includes(m));

  const kwCol = useMemo(
    () => ['Search Term', 'Keyword', 'Targeting Value'].find((c) => finalColumns.includes(c)) ?? null,
    [finalColumns]
  );

  // Memoized MoM pivots
  const momTables = useMemo(() => {
    const monthlySummary = createMonthlySummaryTable(finalDf, masterSalesDf);
    const campMom = finalColumns.includes('Campaign Name')
      ? createMomComparisonTable(finalDf, 'Campaign Name')
      : null;
    const adTypeMom = createMomComparisonTable(finalDf, 'Ad Type Combined');
    const assetMom = createMomComparisonTable(finalDf, 'Asset_Clean');
    if (assetMom) assetMom.indexName = 'ASSET';
    const kwMom = kwCol ? createMomComparisonTable(finalDf, kwCol) : null;
    const weeklyMom = createWeeklyComparisonTableWithSales(finalDf, masterSalesDf);
    return { monthlySummary, campMom, adTypeMom, assetMom, kwMom, weeklyMom };
  }, [finalDf, finalColumns, masterSalesDf, kwCol]);

  // Tab 5 Region/City analytics
  const salesMonthsAvail = useMemo(() => {
    if (!hasSalesData) return [];
    const set = new Set<string>();
    for (const r of masterSalesDf) {
      if (r.Month && r.Month.trim() !== '') set.add(r.Month.trim().toUpperCase());
    }
    return [
      'All Months',
      ...Array.from(set).sort((a, b) => (MONTH_ORDER_ASC[a] ?? 99) - (MONTH_ORDER_ASC[b] ?? 99)),
    ];
  }, [hasSalesData, masterSalesDf]);

  const regionCityData = useMemo(() => {
    if (!hasSalesData) return null;
    return buildRegionCityAnalytics(masterSalesDf, salesColumns, selCityMonth, selState);
  }, [hasSalesData, masterSalesDf, salesColumns, selCityMonth, selState]);

  // Tab 6 Drilldown data
  const adDrillDf = useMemo(() => {
    return filteredDf.map((r) => ({
      ...r,
      _ad_bucket: classifyAdBucket(r, matchCol, targetCol),
    }));
  }, [filteredDf, matchCol, targetCol]);

  const mainTabs = [
    { label: 'Raw Files Preview', icon: FileText },
    { label: 'Consolidated Master', icon: Layers },
    { label: 'Comparison Tables (MoM)', icon: BarChart3 },
    { label: 'Daily Tracker', icon: Calendar },
    { label: 'City & Region Level', icon: MapPin },
    { label: 'Ad Type & Campaign Drilldown', icon: Target },
  ];

  return (
    <div className="surface-panel p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 m-0">
            Analytics &amp; Performance Breakdown
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-0">
            Inspect raw sheets, consolidated master rows, month-on-month pivots, daily pacing, and regional splits.
          </p>
        </div>
      </div>

      <div className="tabs-bar mb-5" role="tablist" aria-label="Analytics sections">
        {mainTabs.map((tab, idx) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={mainTab === idx}
              className={`tab-btn ${mainTab === idx ? 'active' : ''}`}
              onClick={() => onMainTabChange(idx)}
            >
              <Icon size={14} className={mainTab === idx ? 'text-[#0C831F]' : 'text-slate-500'} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: RAW FILES PREVIEW */}
      {mainTab === 0 && (
        <div>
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
            <div>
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
            </div>
          )}

          {rawSubTab === 1 && (() => {
            const campColName =
              ['Campaign Name', 'Campaign', 'CampaignId', 'Campaign ID'].find((c) =>
                finalColumns.includes(c)
              ) ?? null;
            if (!campColName) {
              return <div className="notice-info">Campaign Name column not found in ads data.</div>;
            }
            const uniqueCamps = Array.from(
              new Set(
                finalDf
                  .map((r) => r[campColName])
                  .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
                  .map((v) => String(v))
              )
            ).sort();

            const adsFilteredRaw =
              selAdsRawCampaign === 'All Campaigns'
                ? finalDf
                : finalDf.filter((r) => String(r[campColName]) === selAdsRawCampaign);

            const fAdSales = round2(adsFilteredRaw.reduce((s, r) => s + r._sales, 0));
            const fAdSpends = round2(adsFilteredRaw.reduce((s, r) => s + r._budget_consumed, 0));
            const fAdImp = Math.round(adsFilteredRaw.reduce((s, r) => s + r._impressions, 0));
            const fAdRoas = fAdSpends > 0 ? round2(fAdSales / fAdSpends) : 0.0;
            const previewCols = finalColumns.filter((c) => !c.startsWith('_'));

            return (
              <div>
                <div className="max-w-lg mb-4">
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
                    <div className="kpi-value">{fAdRoas.toFixed(2)}x</div>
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
                  onClick={async () => {
                    const bytes = await convertDataframeToExcelDownload(
                      previewCols,
                      adsFilteredRaw,
                      'Ads_Raw_Filtered'
                    );
                    triggerExcelDownload(
                      bytes,
                      `Ads_Raw_Filtered_${selAdsRawCampaign.replace(/ /g, '_').slice(0, 20)}.xlsx`
                    );
                  }}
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

            const q = salesRawSyllable.trim().toLowerCase();
            const salesFilteredRaw = q
              ? masterSalesDf.filter((r) =>
                  String(r[prodColName] ?? '')
                    .toLowerCase()
                    .includes(q)
                )
              : masterSalesDf;

            const fSalesAmt = round2(salesFilteredRaw.reduce((s, r) => s + r._gross_amt, 0));
            const fSalesQty = Math.round(salesFilteredRaw.reduce((s, r) => s + r._qty, 0));
            const fSalesOrders = countOrders(salesFilteredRaw);
            const fAov = fSalesOrders > 0 ? round2(fSalesAmt / fSalesOrders) : 0.0;
            const previewCols = salesColumns.filter((c) => !c.startsWith('_'));

            return (
              <div>
                <div className="max-w-lg mb-4">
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
                  onClick={async () => {
                    const bytes = await convertDataframeToExcelDownload(
                      previewCols,
                      salesFilteredRaw,
                      'Overall_Sales_Raw_Filtered'
                    );
                    const suffix = salesRawSyllable.trim().replace(/ /g, '_').slice(0, 15) || 'All';
                    triggerExcelDownload(bytes, `Overall_Sales_Filtered_${suffix}.xlsx`);
                  }}
                >
                  <Download size={14} />
                  <span>Download Filtered Sales Raw Data (.xlsx)</span>
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 2: CONSOLIDATED MASTER */}
      {mainTab === 1 && (() => {
        const previewCols = finalColumns.filter(
          (c) => !c.startsWith('_') && c !== 'Ad Type Combined' && c !== 'Asset_Clean'
        );
        return (
          <div>
            <div className="text-xs text-slate-500 mb-3 tabular-nums">
              Combined dataset across all uploaded ad files · Showing first{' '}
              {Math.min(100, finalDf.length)} of {finalDf.length.toLocaleString('en-US')} rows
            </div>
            <DataTable
              table={{
                kind: 'flat',
                columns: previewCols,
                rows: finalDf.slice(0, 100),
              }}
            />
            <button
              type="button"
              className="btn-primary"
              onClick={async () => {
                const bytes = await convertDataframeToExcelDownload(
                  previewCols,
                  finalDf,
                  'Consolidated_Master'
                );
                triggerExcelDownload(bytes, 'Consolidated_Master_Table.xlsx');
              }}
            >
              <Download size={14} />
              <span>Download Consolidated Master Table (.xlsx)</span>
            </button>
          </div>
        );
      })()}

      {/* TAB 3: COMPARISON TABLES (MoM) */}
      {mainTab === 2 && (
        <div>
          <div className="subtabs-bar">
            {[
              'Monthly Summary',
              'Campaign Comparison',
              'Ad Type Comparison',
              'Asset Comparison',
              'Keyword Comparison',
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
            const sheetLabel =
              selMsMonth === 'All Months' ? 'Monthly_Summary' : `Monthly_Summary_${selMsMonth}`;

            return (
              <div>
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
                      onClick={async () => {
                        const bytes = await styleAndExportPivot(msTable, sheetLabel);
                        triggerExcelDownload(bytes, `${sheetLabel}_Report.xlsx`);
                      }}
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
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                Campaign Comparison Table
              </h3>
              {momTables.campMom ? (
                <>
                  <DataTable table={momTables.campMom} />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const bytes = await styleAndExportPivot(momTables.campMom!, 'Campaign_MoM');
                      triggerExcelDownload(bytes, 'Campaign_MoM_Comparison_Report.xlsx');
                    }}
                  >
                    <Download size={14} />
                    <span>Download Campaign Comparison Table (.xlsx)</span>
                  </button>
                </>
              ) : (
                <div className="notice-info">Campaign Name column not found in uploaded ad files.</div>
              )}
            </div>
          )}

          {compSubTab === 2 && (
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                Ad Type Comparison Table
              </h3>
              {momTables.adTypeMom ? (
                <>
                  <DataTable table={momTables.adTypeMom} />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const bytes = await styleAndExportPivot(momTables.adTypeMom!, 'AdType_MoM');
                      triggerExcelDownload(bytes, 'Ad_Type_MoM_Comparison_Report.xlsx');
                    }}
                  >
                    <Download size={14} />
                    <span>Download Ad Type Comparison Table (.xlsx)</span>
                  </button>
                </>
              ) : (
                <div className="notice-info">No ad type data available.</div>
              )}
            </div>
          )}

          {compSubTab === 3 && (
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                Recommendation Asset Comparison Table
              </h3>
              {momTables.assetMom ? (
                <>
                  <DataTable table={momTables.assetMom} />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const bytes = await styleAndExportPivot(momTables.assetMom!, 'Asset_MoM');
                      triggerExcelDownload(bytes, 'Asset_MoM_Comparison_Report.xlsx');
                    }}
                  >
                    <Download size={14} />
                    <span>Download Asset Comparison Table (.xlsx)</span>
                  </button>
                </>
              ) : (
                <div className="notice-info">No asset comparison data available.</div>
              )}
            </div>
          )}

          {compSubTab === 4 && (() => {
            if (!kwCol) {
              return <div className="notice-info">Keyword column not found in uploaded ad files.</div>;
            }
            const activeMonths =
              effectiveKwMonths.length > 0 ? effectiveKwMonths : availableMonthsAsc;
            let kwFiltered = finalDf.filter((r) => activeMonths.includes(r.Month));
            if (effectiveKwStart || effectiveKwEnd) {
              kwFiltered = kwFiltered.filter((r) => {
                if (!r._date_dt) return false;
                const dStr = formatDateYmd(r._date_dt);
                if (!dStr) return false;
                if (effectiveKwStart && dStr < effectiveKwStart) return false;
                if (effectiveKwEnd && dStr > effectiveKwEnd) return false;
                return true;
              });
            }
            const kwPivot =
              kwFiltered.length > 0 ? createMomComparisonTable(kwFiltered, kwCol) : null;

            return (
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                  Keyword Performance &amp; Comparison
                </h3>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="form-label">Filter by Month(s)</label>
                      <div className="flex flex-wrap gap-1.5">
                        {availableMonthsAsc.map((m) => {
                          const checked = activeMonths.includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                if (checked) {
                                  setKwMonths(activeMonths.filter((x) => x !== m));
                                } else {
                                  setKwMonths([...activeMonths, m]);
                                }
                              }}
                              className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="form-label">Filter by Date Range</label>
                      {kwDateBounds ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="date"
                            className="form-input"
                            value={effectiveKwStart}
                            min={kwDateBounds.min}
                            max={kwDateBounds.max}
                            onChange={(e) => setKwStartDate(e.target.value)}
                          />
                          <span className="text-xs text-slate-500 shrink-0">to</span>
                          <input
                            type="date"
                            className="form-input"
                            value={effectiveKwEnd}
                            min={kwDateBounds.min}
                            max={kwDateBounds.max}
                            onChange={(e) => setKwEndDate(e.target.value)}
                          />
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">No valid dates available.</div>
                      )}
                    </div>
                  </div>
                </div>

                {kwPivot ? (
                  <>
                    <DataTable table={kwPivot} />
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={async () => {
                        const bytes = await styleAndExportPivot(kwPivot, 'Keyword_MoM');
                        triggerExcelDownload(bytes, 'Keyword_MoM_Comparison_Report.xlsx');
                      }}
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
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                Weekly Comparison Table
              </h3>
              {momTables.weeklyMom.rows.length > 0 ? (
                <>
                  <DataTable table={momTables.weeklyMom} />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const bytes = await styleAndExportPivot(momTables.weeklyMom, 'Weekly_MoM');
                      triggerExcelDownload(bytes, 'Weekly_MoM_Comparison_Report.xlsx');
                    }}
                  >
                    <Download size={14} />
                    <span>Download Weekly Comparison Table (.xlsx)</span>
                  </button>
                </>
              ) : (
                <div className="notice-info">No weekly comparison data available.</div>
              )}
            </div>
          )}

          {compSubTab === 6 && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
              <h3 className="font-display text-base font-bold text-slate-900 mt-0 mb-1">
                Download All MoM Tables in One Workbook
              </h3>
              <p className="text-sm text-slate-600 mb-4">
                Exports a compact, landscape-formatted Excel workbook containing separate sheets for
                Monthly Summary, Campaign MoM, Ad Type MoM, Asset MoM, Keyword MoM, and Weekly MoM.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  const bytes = await exportCompactMomWorkbook({
                    Monthly_Summary: momTables.monthlySummary,
                    Campaign_MoM: momTables.campMom,
                    AdType_MoM: momTables.adTypeMom,
                    Asset_MoM: momTables.assetMom,
                    Keyword_MoM: momTables.kwMom,
                    Weekly_MoM: momTables.weeklyMom,
                  });
                  triggerExcelDownload(bytes, 'All_MoM_Comparison_Tables_Compact.xlsx');
                }}
              >
                <Download size={14} />
                <span>Download All MoM Tables — Compact Export (.xlsx)</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: DAILY TRACKER */}
      {mainTab === 3 && (
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 mb-3">Daily Tracker</h3>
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
                return (
                  <>
                    <DataTable table={dailyTable} />
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={async () => {
                        const bytes = await styleAndExportPivot(exportDailyTable, 'Daily_Tracker');
                        triggerExcelDownload(bytes, `Daily_Tracker_${activeTrackerMonth}.xlsx`);
                      }}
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

      {/* TAB 5: CITY LEVEL */}
      {mainTab === 4 && (
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 mb-3">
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
                  <div className="kpi-value">
                    ₹{Math.round(regionCityData.ovGeoSales).toLocaleString('en-US')}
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
                  <div className="kpi-value">
                    {regionCityData.ovGeoUnits.toLocaleString('en-US')}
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

              <h4 className="text-sm font-bold text-slate-900 mb-2">Region-Wise Sales &amp; Orders</h4>
              <DataTable table={regionCityData.regionSummaryTable} />
              <div className="mb-6">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={async () => {
                    const bytes = await styleAndExportPivot(
                      regionCityData.regionSummaryTable,
                      'Region_Summary'
                    );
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

              <h4 className="text-sm font-bold text-slate-900 mb-2">
                Region → Product → MRP Breakdown
              </h4>
              <DataTable table={regionCityData.stackedTable} highlightRegionRows />
              {regionCityData.flatExportTable.rows.length > 0 && (
                <div className="mb-6">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const bytes = await styleAndExportPivot(
                        regionCityData.flatExportTable,
                        'Region_Product_MRP'
                      );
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
              <h4 className="font-display text-base font-bold text-slate-900 mb-3">
                Product Variation &amp; Top Cities Contribution
              </h4>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
                {regionCityData.mainVarPie.length > 0 && (
                  <PieChartCard
                    title={`Main: Product Variation Contribution${
                      selState !== 'All Regions' ? ` — ${selState}` : ' — All Regions'
                    } (₹)`}
                    data={regionCityData.mainVarPie}
                    palette={['#0F172A', '#1E3A5F', '#0C831F', '#2F5D62', '#64748B', '#94A3B8']}
                    showOutsideLabels
                    isVariation
                  />
                )}
                {regionCityData.cityPie.length > 0 && (
                  <PieChartCard
                    title="Top 5 Cities Contribution (₹)"
                    data={regionCityData.cityPie}
                    palette={['#0C831F', '#15803D', '#2F5D62', '#475569', '#94A3B8']}
                    showOutsideLabels={false}
                    isVariation={false}
                  />
                )}
              </div>

              {regionCityData.top3RegionsPies.length > 0 && (
                <div>
                  <div className="text-sm font-semibold text-slate-900 mb-3">
                    Product Variation Contribution — Top 3 Regions
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {regionCityData.top3RegionsPies.map((rp, idx) => {
                      const regionPalettes = [
                        ['#0F172A', '#1E293B', '#334155', '#64748B', '#94A3B8'],
                        ['#0C831F', '#15803D', '#2F5D62', '#6B9A9E', '#93B8BB'],
                        ['#1E3A5F', '#33546D', '#5B7F95', '#87A8BD', '#BFD4E3'],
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
            </>
          ) : (
            <div className="notice-info">Please upload a Sales Report to view Region Level Overview.</div>
          )}
        </div>
      )}

      {/* TAB 6: AD TYPE & CAMPAIGN DRILLDOWN */}
      {mainTab === 5 && (
        <div>
          <div className="subtabs-bar">
            {[
              'Ad Type Performance (Manual & Recommendation)',
              'Campaign Drilldown (Keywords & Recommendation Assets)',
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
            const manualDf = adDrillDf.filter((r) => r._ad_bucket === 'Manual Ads');
            const recDf = adDrillDf.filter((r) => r._ad_bucket === 'Recommendation Ads');
            const otherDf = adDrillDf.filter(
              (r) => r._ad_bucket !== 'Manual Ads' && r._ad_bucket !== 'Recommendation Ads'
            );

            const manualTbl = computeAdPerfRows(manualDf, '_ad_bucket', 'AD TYPE');
            const recOverallTbl = computeAdPerfRows(recDf, '_ad_bucket', 'AD TYPE');
            const assetWiseTbl = computeAdPerfRows(recDf, 'Asset_Clean', 'ASSET');
            const otherTbl = computeAdPerfRows(otherDf, '_ad_bucket', 'AD TYPE');

            const exportSheets: Record<string, FlatTable> = {};
            if (manualDf.length > 0) exportSheets.Manual_Ads = manualTbl;
            if (recDf.length > 0) {
              exportSheets.Recommendation_Overall = recOverallTbl;
              exportSheets.Recommendation_Assets = assetWiseTbl;
            }
            if (otherDf.length > 0) exportSheets.Other_Ad_Types = otherTbl;

            return (
              <div className="space-y-5">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 mb-2">1. Manual Ads Performance</h4>
                  {manualDf.length > 0 ? (
                    <DataTable table={manualTbl} />
                  ) : (
                    <div className="notice-info">No Manual Ads rows found for the selected month filter.</div>
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-bold text-slate-900 mb-2">
                    2. Recommendation Ads Overall Performance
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
                      No Recommendation Ads rows found for the selected month filter.
                    </div>
                  )}
                </div>

                {otherDf.length > 0 && (
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 mb-2">
                      3. Other Ad Types Performance
                    </h4>
                    <DataTable table={otherTbl} />
                  </div>
                )}

                {Object.keys(exportSheets).length > 0 && (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const bytes = await exportCompactMomWorkbook(exportSheets);
                      triggerExcelDownload(
                        bytes,
                        `Ad_Type_Performance_${selectedMonth.replace(/ /g, '_')}.xlsx`
                      );
                    }}
                  >
                    <Download size={14} />
                    <span>Download Ad Type &amp; Asset Performance (.xlsx)</span>
                  </button>
                )}
              </div>
            );
          })()}

          {drillSubTab === 1 && (() => {
            const campColDrill =
              ['Campaign Name', 'Campaign', 'CampaignId', 'Campaign ID'].find((c) =>
                finalColumns.includes(c)
              ) ?? null;
            const kwColDrill =
              ['Search Term', 'Keyword', 'Targeting Value'].find((c) =>
                finalColumns.includes(c)
              ) ?? null;

            if (!campColDrill) {
              return <div className="notice-info">Campaign Name column not found in uploaded ad data.</div>;
            }

            const campOverviewTbl = computeAdPerfRows(adDrillDf, campColDrill, 'CAMPAIGN NAME');
            const campChoices = campOverviewTbl.rows
              .map((r) => String(r['CAMPAIGN NAME']))
              .filter((x) => x !== 'Grand Total');
            const activeCamp = campChoices.includes(selDrillCamp)
              ? selDrillCamp
              : campChoices[0] || '';

            const cSub = activeCamp
              ? adDrillDf.filter(
                  (r) => String((r as Record<string, any>)[campColDrill] ?? '').trim() === activeCamp
                )
              : [];
            const kwExpTbl =
              kwColDrill && cSub.length > 0
                ? computeAdPerfRows(cSub, kwColDrill, 'KEYWORD')
                : { kind: 'flat' as const, columns: [], rows: [] };
            const cRecSub = cSub.filter((r) => r._ad_bucket === 'Recommendation Ads');
            const cAssetTbl =
              cRecSub.length > 0
                ? computeAdPerfRows(cRecSub, 'Asset_Clean', 'ASSET')
                : { kind: 'flat' as const, columns: [], rows: [] };

            return (
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2">Campaign-Wise Overview</h4>
                <DataTable table={campOverviewTbl} />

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
                        <div className="text-sm font-bold text-slate-900 mb-3">
                          Expanded View for Campaign: {activeCamp}
                        </div>

                        {kwColDrill ? (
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
                          onClick={async () => {
                            const drillSheets: Record<string, FlatTable> = {
                              Campaign_Overview: campOverviewTbl,
                            };
                            if (kwColDrill && kwExpTbl.rows.length > 0) {
                              drillSheets.Campaign_Keywords = kwExpTbl;
                            }
                            if (cRecSub.length > 0 && cAssetTbl.rows.length > 0) {
                              drillSheets.Campaign_Rec_Assets = cAssetTbl;
                            }
                            const bytes = await exportCompactMomWorkbook(drillSheets);
                            triggerExcelDownload(
                              bytes,
                              `Campaign_Drilldown_${activeCamp.replace(/ /g, '_').slice(0, 25)}.xlsx`
                            );
                          }}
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
        </div>
      )}
    </div>
  );
};
