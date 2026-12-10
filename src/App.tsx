/**
 * Multiphase Flow Meter (MPFM) Engineering Workbench — Application Root (v4.5).
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useEffect, useState } from "react";
import { AppDataProvider, useAppData } from "./context/AppDataContext";
import Sidebar, { type TabKey } from "./components/layout/Sidebar";
import TopBar from "./components/layout/TopBar";
import KpiSection from "./components/KpiSection";
import MeterHealthStrip from "./components/MeterHealthStrip";
import DataSourcePanel from "./components/DataSourcePanel";
import AuxiliaryPanel from "./components/AuxiliaryPanel";
import { ProductionTimelineChart, GvfWatercutChart, ProcessEnvelopeChart } from "./components/charts/OverviewCharts";
import { ActualVsStandardOilChart, PressureQuartileChart, VenturiMomentumChart } from "./components/charts/ProductionCharts";
import { CumulativeVolumeChart, MassBalanceChart } from "./components/charts/MassAndAccumCharts";
import { ImpedanceWlrChart, DensitometerScatter, GvfOffsetChart } from "./components/charts/FluidCharts";
import {
  MassBalanceClosureChart,
  ExternalLabBenchmarkChart,
  GasExpansionAndRsChart,
  GasResidualChart,
  BoResidualHistogram,
} from "./components/charts/PvtAuditCharts";
import CorrelationHeatmap from "./components/charts/CorrelationHeatmap";
import { Mail, Phone, Gauge } from "lucide-react";
import { extractSheetParamFromSearch } from "./lib/ingest";

const EmptyState: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex h-56 items-center justify-center rounded-sm border border-dashed border-[#9aa5b1] bg-[#f4f6f9] text-xs text-[#52606d] dark:border-slate-600 dark:bg-[#222933] dark:text-slate-400">
    Click "Connect Live Sheet" in the top ribbon or load a dataset from Setup to view {label}.
  </div>
);

const OverviewTab: React.FC = () => {
  const { windowedDerived, filteredDerived, filteredRows } = useAppData();
  return (
    <div className="space-y-3.5">
      <MeterHealthStrip />
      <KpiSection />
      {filteredRows.length > 0 ? (
        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
          <ProductionTimelineChart data={windowedDerived} />
          <GvfWatercutChart data={filteredDerived} />
          <div className="xl:col-span-2">
            <ProcessEnvelopeChart data={filteredDerived} />
          </div>
        </div>
      ) : (
        <EmptyState label="production charts" />
      )}
    </div>
  );
};

const ProductionTab: React.FC = () => {
  const { windowedDerived, filteredDerived, filteredRows } = useAppData();
  if (filteredRows.length === 0) return <EmptyState label="production analytics" />;
  return (
    <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
      <CumulativeVolumeChart data={filteredDerived} />
      <MassBalanceChart data={filteredDerived} />
      <ActualVsStandardOilChart data={filteredDerived} />
      <PressureQuartileChart data={filteredDerived} />
      <div className="xl:col-span-2">
        <VenturiMomentumChart data={windowedDerived} />
      </div>
    </div>
  );
};

const FluidTab: React.FC = () => {
  const { filteredDerived, filteredRows } = useAppData();
  if (filteredRows.length === 0) return <EmptyState label="fluid & impedance charts" />;
  return (
    <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
      <ImpedanceWlrChart data={filteredDerived} />
      <DensitometerScatter data={filteredDerived} />
      <div className="xl:col-span-2">
        <GvfOffsetChart data={filteredDerived} />
      </div>
    </div>
  );
};

const PvtTab: React.FC = () => {
  const { filteredDerived, filteredRows } = useAppData();
  if (filteredRows.length === 0) return <EmptyState label="PVT audit charts" />;
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
        <MassBalanceClosureChart data={filteredDerived} />
        <ExternalLabBenchmarkChart data={filteredDerived} />
        <GasExpansionAndRsChart data={filteredDerived} />
        <GasResidualChart data={filteredDerived} />
        <div className="xl:col-span-2">
          <BoResidualHistogram data={filteredDerived} />
        </div>
      </div>
    </div>
  );
};

const CorrelationTab: React.FC = () => {
  const { filteredDerived, filteredRows } = useAppData();
  if (filteredRows.length === 0) return <EmptyState label="the correlation matrix" />;
  return <CorrelationHeatmap data={filteredDerived} />;
};

const SetupTab: React.FC = () => (
  <div className="space-y-4">
    <DataSourcePanel />
    <AuxiliaryPanel />
  </div>
);

const TAB_CONTENT: Record<TabKey, React.FC> = {
  overview: OverviewTab,
  production: ProductionTab,
  fluid: FluidTab,
  pvt: PvtTab,
  correlation: CorrelationTab,
  setup: SetupTab,
};

const DashboardShell: React.FC = () => {
  const [tab, setTab] = useState<TabKey>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const { loadSample, loadGoogleSheetUrl, rows } = useAppData();

  useEffect(() => {
    if (rows.length > 0) return;
    const sheetParam = extractSheetParamFromSearch(window.location.search);
    if (sheetParam) {
      void loadGoogleSheetUrl(sheetParam);
    } else {
      loadSample();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ActiveTab = TAB_CONTENT[tab];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#e4e7ec] text-[#102a43] dark:bg-[#181d23] dark:text-slate-100">
      <Sidebar
        active={tab}
        onChange={setTab}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar tab={tab} onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto px-4 py-3.5 sm:px-5">
          <ActiveTab />
        </main>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#cbd2d9] bg-[#f4f6f9] px-4 py-2 text-[11px] text-[#52606d] dark:border-slate-700 dark:bg-[#1e252e] dark:text-slate-400 sm:px-5">
          <div className="flex items-center gap-1.5">
            <Gauge size={12} className="text-[#334e68] dark:text-slate-300" />
            <span>MPFM Engineering Workbench v4.5 — Client-Side Multiphase Telemetry &amp; Lab-Anchored PVT QC</span>
          </div>
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="font-semibold text-[#334e68] dark:text-slate-200">Amirreza Dalvand</span>
            <span className="flex items-center gap-1">
              <Mail size={11} /> a.rezadalvand@gmail.com
            </span>
            <span className="flex items-center gap-1">
              <Phone size={11} /> +989375166637
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <AppDataProvider>
      <DashboardShell />
    </AppDataProvider>
  );
}
