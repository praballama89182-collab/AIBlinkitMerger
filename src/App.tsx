import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { DashboardTabs } from './components/DashboardTabs';
import { copyTextSafe } from './components/DataTable';
import { CompactUploadGroup } from './components/FileUploadSlot';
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
  const [copiedSummary, setCopiedSummary] = useState(false);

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

  const handleCopySummary = async () => {
    const lines = [
      `Blinkit Merger 2026 — Summary (${effectiveSelectedMonth})`,
      `Metric\tValue`,
      `Ad Sales\t₹${Math.round(kpis.totalAdSales).toLocaleString('en-US')}`,
    ];
    if (hasSalesData) {
      lines.push(`Overall Sales\t₹${Math.round(kpis.totalOverallSales).toLocaleString('en-US')}`);
    }
    lines.push(`Ad ROAS\t${kpis.overallAdRoas.toFixed(2)}x`);
    if (hasSalesData) {
      lines.push(`TACOS\t${kpis.overallTacos.toFixed(2)}%`);
      lines.push(`TROAS\t${kpis.overallTroas.toFixed(2)}`);
    }
    lines.push(`Spends\t₹${Math.round(kpis.totalAdSpends).toLocaleString('en-US')}`);

    const ok = await copyTextSafe(lines.join('\n'));
    if (ok) {
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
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
    } else if (section === 'trends') {
      setMainTab(1);
      analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (section === 'mom') {
      setMainTab(2);
      analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (section === 'insights') {
      setMainTab(6);
      analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleMainTabChange = (idx: number) => {
    setMainTab(idx);
    if (idx === 1) setActiveNav('trends');
    else if (idx === 2) setActiveNav('mom');
    else if (idx === 6) setActiveNav('insights');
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

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-6 py-7 space-y-6">
        {/* Hero Header */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="max-w-2xl">
            <h1
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1E3A8A] m-0"
              style={{ textWrap: 'balance' }}
            >
              Blinkit Merger 2026
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 mb-0 leading-relaxed">
              Merge monthly Ad Campaign &amp; Sales Reports into copy-ready Arial dashboards, MoM
              pivots, trend charts, SKU insights, and bordered Excel workbooks.
            </p>
          </div>
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 shrink-0">
            <span>5 Ad + 5 Sales slots</span>
            <span aria-hidden="true">·</span>
            <span>CSV, XLSX, XLS, XLSB, XLSM</span>
            <span aria-hidden="true">·</span>
            <span>Local browser engine</span>
          </div>
        </section>

        {/* Compact Boxed Upload Panels */}
        <section ref={uploadsSectionRef} className="grid grid-cols-1 lg:grid-cols-2 gap-4 scroll-mt-20">
          <CompactUploadGroup
            title="Ad Campaign Reports"
            subtitle="Drop or select up to 5 monthly Blinkit Ads files"
            accentColor="cobalt"
            slotPrefix="Ad"
            slots={adSlots}
            accept={FILE_ACCEPT}
            batchInputRef={batchAdInputRef}
            onAssignSlot={(idx, files) =>
              setAdSlots((prev) => assignFilesIntoSlots(prev, idx, files))
            }
            onBatchAssign={(files) => handleBatchAssign(setAdSlots, files)}
            onClearSlot={(idx) =>
              setAdSlots((prev) => {
                const next = [...prev];
                next[idx] = null;
                return next;
              })
            }
            onClearAll={() => setAdSlots([null, null, null, null, null])}
          />

          <CompactUploadGroup
            title="Overall Sales Reports"
            subtitle="Unlock TACOS, TROAS, Daily Tracker, SKU & Region insights"
            accentColor="sky"
            slotPrefix="Sales"
            slots={salesSlots}
            accept={FILE_ACCEPT}
            batchInputRef={batchSalesInputRef}
            onAssignSlot={(idx, files) =>
              setSalesSlots((prev) => assignFilesIntoSlots(prev, idx, files))
            }
            onBatchAssign={(files) => handleBatchAssign(setSalesSlots, files)}
            onClearSlot={(idx) =>
              setSalesSlots((prev) => {
                const next = [...prev];
                next[idx] = null;
                return next;
              })
            }
            onClearAll={() => setSalesSlots([null, null, null, null, null])}
          />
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
                  <h2 className="font-display text-lg font-bold text-[#1E3A8A] m-0">
                    Overall Campaign Performance
                  </h2>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums selectable-text">
                    {filteredDf.length.toLocaleString('en-US')} Ad rows
                    {hasSalesData && (
                      <>
                        <span aria-hidden="true"> · </span>
                        {salesData.masterSalesDf.length.toLocaleString('en-US')} Sales rows
                      </>
                    )}
                    <span aria-hidden="true"> · </span>
                    {availableMonthsAsc.length}{' '}
                    {availableMonthsAsc.length === 1 ? 'Month' : 'Months'}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 w-full md:w-auto">
                  <div className="w-full sm:w-64">
                    <label className="form-label">Dashboard Month Filter</label>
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
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: '36px' }}
                    onClick={handleCopySummary}
                  >
                    {copiedSummary ? (
                      <Check size={14} className="text-[#1D4ED8]" />
                    ) : (
                      <Copy size={14} />
                    )}
                    <span>{copiedSummary ? 'Copied Summary' : 'Copy Summary'}</span>
                  </button>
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
                    <div className="kpi-value text-[#0891B2]">{kpis.overallAdRoas.toFixed(2)}x</div>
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
                    <div className="kpi-value text-[#0891B2]">{kpis.overallAdRoas.toFixed(2)}x</div>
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
                <h2 className="font-display text-lg font-bold text-[#1E3A8A] m-0">
                  Consolidated Master Workbook &amp; Dumps
                </h2>
                <p className="text-xs text-slate-500 mt-1.5 mb-0 leading-relaxed selectable-text">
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
            No valid ad campaign rows were detected. Please verify the uploaded spreadsheet sheets and
            try again.
          </div>
        ) : (
          <section className="surface-panel p-7 text-center flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8]">
              <FileSpreadsheet size={22} />
            </div>
            <h2 className="font-display text-lg font-bold text-[#1E3A8A] m-0">
              Ready to Merge Your Blinkit Reports
            </h2>
            <p className="text-sm text-slate-600 max-w-xl m-0">
              Drop files into the compact boxes above to generate KPIs, trend charts, Month-on-Month
              pivots, SKU &amp; category analytics, and bordered Excel exports.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                className="btn-accent"
                onClick={() => batchAdInputRef.current?.click()}
              >
                <Upload size={15} />
                <span>Upload Ad Reports</span>
              </button>
              <button
                type="button"
                className="btn-primary"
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
