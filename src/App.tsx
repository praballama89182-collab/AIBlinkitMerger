import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { DashboardTabs } from './components/DashboardTabs';
import { FileUploadSlot } from './components/FileUploadSlot';
import { Header, type NavSection } from './components/Header';
import type { ParsedAdDataset, ParsedSalesDataset } from './types/analytics';
import { buildMasterWorkbookSheets, getCalendarMonthsAsc, round2 } from './utils/analytics';
import { exportMultiSheetWorkbook, triggerExcelDownload } from './utils/excelExport';
import { parseAdFiles, parseSalesFiles } from './utils/parsers';

const FILE_ACCEPT = '.csv,.xlsx,.xls,.xlsb,.xlsm';

export function App() {
  const [adSlots, setAdSlots] = useState<Array<File | null>>([null, null, null, null, null]);
  const [salesSlots, setSalesSlots] = useState<Array<File | null>>([null, null, null, null, null]);

  const [adData, setAdData] = useState<ParsedAdDataset | null>(null);
  const [salesData, setSalesData] = useState<ParsedSalesDataset>({
    masterSalesDf: [],
    columns: [],
    errors: [],
  });
  const [isParsing, setIsParsing] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>('All Months');
  const [isExportingMaster, setIsExportingMaster] = useState(false);

  const [activeNav, setActiveNav] = useState<NavSection>('uploads');
  const [mainTab, setMainTab] = useState<number>(0);

  const uploadsSectionRef = useRef<HTMLElement>(null);
  const overviewSectionRef = useRef<HTMLElement>(null);
  const analyticsSectionRef = useRef<HTMLElement>(null);
  const exportSectionRef = useRef<HTMLElement>(null);
  const batchAdInputRef = useRef<HTMLInputElement>(null);
  const batchSalesInputRef = useRef<HTMLInputElement>(null);

  const uploadedAdFiles = useMemo(
    () => adSlots.filter((f): f is File => f !== null),
    [adSlots]
  );
  const uploadedSalesFiles = useMemo(
    () => salesSlots.filter((f): f is File => f !== null),
    [salesSlots]
  );

  useEffect(() => {
    let cancelled = false;
    if (uploadedSalesFiles.length === 0) {
      setSalesData({ masterSalesDf: [], columns: [], errors: [] });
      return;
    }
    setIsParsing(true);
    parseSalesFiles(uploadedSalesFiles).then((res) => {
      if (!cancelled) {
        setSalesData(res);
        setIsParsing(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [uploadedSalesFiles]);

  useEffect(() => {
    let cancelled = false;
    if (uploadedAdFiles.length === 0) {
      setAdData(null);
      return;
    }
    setIsParsing(true);
    parseAdFiles(uploadedAdFiles).then((res) => {
      if (!cancelled) {
        setAdData(res);
        setIsParsing(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [uploadedAdFiles]);

  const availableMonthsAsc = useMemo(() => {
    if (!adData || adData.finalDf.length === 0) return [];
    return getCalendarMonthsAsc(adData.finalDf);
  }, [adData]);

  const effectiveSelectedMonth =
    selectedMonth === 'All Months' || availableMonthsAsc.includes(selectedMonth)
      ? selectedMonth
      : 'All Months';

  const filteredDf = useMemo(() => {
    if (!adData) return [];
    if (effectiveSelectedMonth === 'All Months') return adData.finalDf;
    return adData.finalDf.filter((r) => r.Month === effectiveSelectedMonth);
  }, [adData, effectiveSelectedMonth]);

  const hasSalesData = useMemo(
    () =>
      salesData.masterSalesDf.length > 0 &&
      salesData.masterSalesDf.some((r) => r._sales_dt !== null),
    [salesData]
  );

  const hasAnalyzedData = Boolean(
    uploadedAdFiles.length > 0 && adData && adData.finalDf.length > 0
  );

  const kpis = useMemo(() => {
    const totalAdSales = round2(filteredDf.reduce((s, r) => s + r._sales, 0));
    const totalAdSpends = round2(filteredDf.reduce((s, r) => s + r._budget_consumed, 0));
    const overallAdRoas = totalAdSpends > 0 ? round2(totalAdSales / totalAdSpends) : 0.0;

    if (hasSalesData) {
      const fSales =
        effectiveSelectedMonth === 'All Months'
          ? salesData.masterSalesDf
          : salesData.masterSalesDf.filter((r) => r.Month === effectiveSelectedMonth);
      const totalOverallSales = round2(fSales.reduce((s, r) => s + r._gross_amt, 0));
      const overallTacos =
        totalOverallSales > 0 ? round2((totalAdSpends / totalOverallSales) * 100) : 0.0;
      const overallTroas = totalAdSpends > 0 ? round2(totalOverallSales / totalAdSpends) : 0.0;

      return {
        totalAdSales,
        totalAdSpends,
        overallAdRoas,
        totalOverallSales,
        overallTacos,
        overallTroas,
      };
    }

    return {
      totalAdSales,
      totalAdSpends,
      overallAdRoas,
      totalOverallSales: 0,
      overallTacos: 0,
      overallTroas: 0,
    };
  }, [filteredDf, hasSalesData, salesData.masterSalesDf, effectiveSelectedMonth]);

  const masterSheets = useMemo(() => {
    if (!adData || adData.finalDf.length === 0) return [];
    return buildMasterWorkbookSheets(
      adData.finalDf,
      adData.columns,
      salesData.masterSalesDf,
      adData.consolidatedRawTabs
    );
  }, [adData, salesData.masterSalesDf]);

  const assignFilesIntoSlots = (
    prev: Array<File | null>,
    startIdx: number,
    files: File[]
  ): Array<File | null> => {
    const next = [...prev];
    if (files.length === 1) {
      next[startIdx] = files[0];
      return next;
    }
    let fileCursor = 0;
    for (let i = startIdx; i < next.length && fileCursor < files.length; i++) {
      if (!next[i] || i === startIdx) {
        next[i] = files[fileCursor++];
      }
    }
    for (let i = 0; i < next.length && fileCursor < files.length; i++) {
      if (!next[i]) {
        next[i] = files[fileCursor++];
      }
    }
    return next;
  };

  const handleBatchAssign = (
    setter: React.Dispatch<React.SetStateAction<Array<File | null>>>,
    files: File[]
  ) => {
    if (files.length === 0) return;
    setter((prev) => {
      const next = [...prev];
      let cursor = 0;
      for (let i = 0; i < next.length && cursor < files.length; i++) {
        if (!next[i]) next[i] = files[cursor++];
      }
      for (let i = 0; i < next.length && cursor < files.length; i++) {
        next[i] = files[cursor++];
      }
      return next;
    });
  };

  const handleMasterExport = async () => {
    if (!hasAnalyzedData || masterSheets.length === 0) return;
    setIsExportingMaster(true);
    try {
      const bytes = await exportMultiSheetWorkbook(masterSheets);
      triggerExcelDownload(bytes, 'Blinkit_Consolidated_Master_Report.xlsx');
    } finally {
      setIsExportingMaster(false);
    }
  };

  const handleNavigate = (section: NavSection) => {
    setActiveNav(section);
    if (section === 'uploads') {
      uploadsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!hasAnalyzedData) {
      uploadsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (section === 'overview') {
      overviewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (section === 'mom') {
      setMainTab(2);
      analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (section === 'regional') {
      setMainTab(4);
      analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (section === 'drilldown') {
      setMainTab(5);
      analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleMainTabChange = (idx: number) => {
    setMainTab(idx);
    if (idx === 2) setActiveNav('mom');
    else if (idx === 4) setActiveNav('regional');
    else if (idx === 5) setActiveNav('drilldown');
    else setActiveNav('overview');
  };

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-700">
      <Header
        activeSection={activeNav}
        hasData={hasAnalyzedData}
        isExporting={isExportingMaster}
        onNavigate={handleNavigate}
        onPrimaryAction={() => {
          if (hasAnalyzedData) {
            handleMasterExport();
          } else {
            uploadsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            batchAdInputRef.current?.click();
          }
        }}
      />

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-6 py-8 space-y-8">
        {/* Hero Intro */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="max-w-2xl">
            <h1
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 m-0"
              style={{ textWrap: 'balance' }}
            >
              Blinkit Merger 2026
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-2 mb-0 leading-relaxed">
              Consolidate monthly Ad Campaign spreadsheets and Sales Reports to evaluate TACOS,
              TROAS, Ad ROAS, Month-on-Month pivots, daily pacing, and regional product contribution.
            </p>
          </div>
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 shrink-0">
            <span>Up to 5 Ad &amp; 5 Sales files</span>
            <span aria-hidden="true">·</span>
            <span>CSV, XLSX, XLS, XLSB, XLSM</span>
            <span aria-hidden="true">·</span>
            <span>In-browser processing</span>
          </div>
        </section>

        {/* Data Sources Upload Section */}
        <section ref={uploadsSectionRef} className="space-y-6 scroll-mt-20">
          <input
            ref={batchAdInputRef}
            type="file"
            accept={FILE_ACCEPT}
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files) handleBatchAssign(setAdSlots, Array.from(e.target.files));
              e.target.value = '';
            }}
          />
          <input
            ref={batchSalesInputRef}
            type="file"
            accept={FILE_ACCEPT}
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files) handleBatchAssign(setSalesSlots, Array.from(e.target.files));
              e.target.value = '';
            }}
          />

          {/* Ad Campaign Reports Group */}
          <div className="surface-panel p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 m-0">
                  Ad Campaign Reports
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 mb-0">
                  Upload up to 5 monthly Blinkit Ads files · {uploadedAdFiles.length} of 5 slots loaded
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {uploadedAdFiles.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setAdSlots([null, null, null, null, null])}
                  >
                    <Trash2 size={14} />
                    <span>Clear Ad Files</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => batchAdInputRef.current?.click()}
                >
                  <Upload size={14} />
                  <span>Select Multiple Ad Files</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {adSlots.map((file, i) => (
                <FileUploadSlot
                  key={`ad-${i}`}
                  label={`Ad Report ${i + 1}`}
                  file={file}
                  accept={FILE_ACCEPT}
                  onSelect={(files) => setAdSlots((prev) => assignFilesIntoSlots(prev, i, files))}
                  onClear={() =>
                    setAdSlots((prev) => {
                      const next = [...prev];
                      next[i] = null;
                      return next;
                    })
                  }
                />
              ))}
            </div>
          </div>

          {/* Sales Reports Group */}
          <div className="surface-panel p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 m-0">
                  Overall Sales Reports
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 mb-0">
                  Upload up to 5 monthly Sales Reports to unlock TACOS, TROAS, Daily Tracker &amp; City insights ·{' '}
                  {uploadedSalesFiles.length} of 5 slots loaded
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {uploadedSalesFiles.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setSalesSlots([null, null, null, null, null])}
                  >
                    <Trash2 size={14} />
                    <span>Clear Sales Files</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => batchSalesInputRef.current?.click()}
                >
                  <Upload size={14} />
                  <span>Select Multiple Sales Files</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {salesSlots.map((file, i) => (
                <FileUploadSlot
                  key={`sales-${i}`}
                  label={`Sales Report ${i + 1}`}
                  file={file}
                  accept={FILE_ACCEPT}
                  onSelect={(files) => setSalesSlots((prev) => assignFilesIntoSlots(prev, i, files))}
                  onClear={() =>
                    setSalesSlots((prev) => {
                      const next = [...prev];
                      next[i] = null;
                      return next;
                    })
                  }
                />
              ))}
            </div>
          </div>
        </section>

        {/* Parsing / Error States */}
        {isParsing && (
          <div className="notice-info">
            Parsing spreadsheets and building consolidated metrics...
          </div>
        )}

        {salesData.errors.map((err, i) => (
          <div key={`serr-${i}`} className="notice-error">
            {err}
          </div>
        ))}
        {adData?.errors.map((err, i) => (
          <div key={`aerr-${i}`} className="notice-error">
            {err}
          </div>
        ))}

        {/* Main Analytics Content */}
        {hasAnalyzedData && adData ? (
          <>
            {/* Overview & KPI Strip */}
            <section ref={overviewSectionRef} className="space-y-4 scroll-mt-20">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 m-0">
                    Overall Campaign Performance
                  </h2>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {filteredDf.length.toLocaleString('en-US')} Ad rows
                    {hasSalesData && (
                      <>
                        <span aria-hidden="true"> · </span>
                        {salesData.masterSalesDf.length.toLocaleString('en-US')} Sales rows
                      </>
                    )}
                    <span aria-hidden="true"> · </span>
                    {availableMonthsAsc.length} {availableMonthsAsc.length === 1 ? 'Month' : 'Months'}
                  </div>
                </div>

                <div className="w-full md:w-80">
                  <label className="form-label">
                    Dashboard Month Filter (Excludes Comparison Tables)
                  </label>
                  <select
                    className="form-select"
                    value={effectiveSelectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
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

              {hasSalesData ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="kpi-card">
                    <div className="kpi-label">Ad Sales</div>
                    <div className="kpi-value">
                      ₹{Math.round(kpis.totalAdSales).toLocaleString('en-US')}
                    </div>
                    <div className="kpi-hint">Direct + Indirect</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Overall Sales</div>
                    <div className="kpi-value">
                      ₹{Math.round(kpis.totalOverallSales).toLocaleString('en-US')}
                    </div>
                    <div className="kpi-hint">Gross bill amount</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Ad ROAS</div>
                    <div className="kpi-value text-[#0C831F]">{kpis.overallAdRoas.toFixed(2)}x</div>
                    <div className="kpi-hint">Ad sales / Spends</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">TACOS</div>
                    <div className="kpi-value">{kpis.overallTacos.toFixed(2)}%</div>
                    <div className="kpi-hint">Spends / Overall sales</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">TROAS</div>
                    <div className="kpi-value">{kpis.overallTroas.toFixed(2)}</div>
                    <div className="kpi-hint">Overall sales / Spends</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Spends</div>
                    <div className="kpi-value">
                      ₹{Math.round(kpis.totalAdSpends).toLocaleString('en-US')}
                    </div>
                    <div className="kpi-hint">Estimated budget used</div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="kpi-card">
                    <div className="kpi-label">Ad Sales</div>
                    <div className="kpi-value">
                      ₹{Math.round(kpis.totalAdSales).toLocaleString('en-US')}
                    </div>
                    <div className="kpi-hint">Direct + Indirect</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Spends</div>
                    <div className="kpi-value">
                      ₹{Math.round(kpis.totalAdSpends).toLocaleString('en-US')}
                    </div>
                    <div className="kpi-hint">Estimated budget used</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Ad ROAS</div>
                    <div className="kpi-value text-[#0C831F]">{kpis.overallAdRoas.toFixed(2)}x</div>
                    <div className="kpi-hint">Ad sales / Spends</div>
                  </div>
                </div>
              )}
            </section>

            {/* Analytical Tabs Section */}
            <section ref={analyticsSectionRef} className="scroll-mt-20">
              <DashboardTabs
                adData={adData}
                salesData={salesData}
                selectedMonth={effectiveSelectedMonth}
                availableMonthsAsc={availableMonthsAsc}
                filteredDf={filteredDf}
                hasSalesData={hasSalesData}
                mainTab={mainTab}
                onMainTabChange={handleMainTabChange}
              />
            </section>

            {/* Consolidated Master Workbook Export Section */}
            <section
              ref={exportSectionRef}
              className="surface-panel p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 m-0">
                  Consolidated Master Workbook &amp; Dumps
                </h2>
                <p className="text-xs text-slate-500 mt-1.5 mb-0 leading-relaxed">
                  Included sheets: {masterSheets.map((s) => s.sheetName).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                className="btn-primary shrink-0"
                disabled={isExportingMaster}
                onClick={handleMasterExport}
              >
                <Download size={15} />
                <span>
                  {isExportingMaster
                    ? 'Preparing Workbook...'
                    : 'Download Consolidated Master Workbook (.xlsx)'}
                </span>
              </button>
            </section>
          </>
        ) : uploadedAdFiles.length > 0 && !isParsing ? (
          <div className="notice-info">
            No valid ad campaign rows were detected. Please verify the uploaded spreadsheet sheets and try again.
          </div>
        ) : (
          <section className="surface-panel p-8 text-center flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
              <FileSpreadsheet size={22} />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 m-0">
              Ready to Merge Your Blinkit Reports
            </h2>
            <p className="text-sm text-slate-600 max-w-xl m-0">
              Upload at least one Ad Campaign Report above to generate your performance KPIs,
              Month-on-Month comparison tables, Daily Tracker, Regional product breakdown, and
              consolidated multi-sheet Excel dumps.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                className="btn-primary"
                onClick={() => batchAdInputRef.current?.click()}
              >
                <Upload size={15} />
                <span>Upload Ad Reports</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => batchSalesInputRef.current?.click()}
              >
                <Upload size={15} />
                <span>Upload Sales Reports</span>
              </button>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1360px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Blinkit Merger 2026</span>
          <span>All spreadsheet merging and Excel exports run locally in your browser</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
