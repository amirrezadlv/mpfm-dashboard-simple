/**
 * Industrial Engineering Top Ribbon: section title, 1-Click Live MPFM Sheet
 * connect button, Causal Engine v2.1 Master ON/OFF Toggle, time-window selector,
 * persistent Brush Range Lock badge, 3-mode Unit System switch, Light/Charcoal
 * theme toggle, live refresh controls, and 4-mode CSV export menu.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useState } from "react";
import {
  Radio,
  Menu,
  Download,
  RefreshCw,
  Pause,
  Play,
  Clock,
  Sun,
  Moon,
  Zap,
  Lock,
  X,
  Cpu,
  ChevronDown,
  ShieldCheck,
} from "lucide-react";
import { useAppData } from "../../context/AppDataContext";
import {
  triggerCausalAuditDownload,
  triggerCsvDownload,
  triggerRoxar30ColDownload,
  type TimeWindowMinutes,
} from "../../lib/exportAndFilter";
import { formatTimeLabel } from "../../lib/downsample";
import { DEFAULT_LIVE_SHEET_ID } from "../../lib/presets";
import type { UnitSystem } from "../../lib/units";

const TITLES: Record<string, { title: string; subtitle: string }> = {
  overview: { title: "Overview & Telemetry QC", subtitle: "Flow-weighted KPIs, meter health diagnostics, and live production trends" },
  production: { title: "Production & Venturi", subtitle: "Standard vs actual rates, pressure-quartile analytics, ISO 5167 momentum flux" },
  fluid: { title: "Fluid & Impedance", subtitle: "Impedance response, densitometer closure, GVF cross-checks" },
  pvt: { title: "PVT Audit", subtitle: "Black-oil model diagnostics: API 20.3 closure, Lab Anchor & Causal Engine v2.1" },
  correlation: { title: "Correlation Matrix", subtitle: "Cross-variable Pearson correlation heatmap" },
  setup: { title: "Data & Auxiliary Setup", subtitle: "Live well presets, file import, Lab Anchors, and Causal Engine v2.1 parameters" },
};

const WINDOW_OPTIONS: { label: string; value: TimeWindowMinutes }[] = [
  { label: "All", value: null },
  { label: "24h", value: 1440 },
  { label: "6h", value: 360 },
  { label: "1h", value: 60 },
];

const UNIT_OPTIONS: { label: string; value: UnitSystem; title: string }[] = [
  { label: "Field", value: "oilfield", title: "psig / °F / SBPD / MSCFD" },
  { label: "Mixed", value: "mixed", title: "bar(a) / °C / SBPD / SCFD" },
  { label: "SI", value: "si", title: "bar(a) / °C / Sm³/d" },
];

export const TopBar: React.FC<{ tab: string; onOpenMobileMenu?: () => void }> = ({ tab, onOpenMobileMenu }) => {
  const {
    meta,
    rows,
    filteredRows,
    filteredDerived,
    causalEngineEnabled,
    toggleCausalEngine,
    causalResult,
    causalByIdx,
    unitSystem,
    setUnitSystem,
    themeMode,
    toggleThemeMode,
    timeWindowMinutes,
    setTimeWindowMinutes,
    brushRangeMs,
    clearBrushRange,
    autoRefreshEnabled,
    setAutoRefreshEnabled,
    lastRefreshedAt,
    refreshNow,
    connectDefaultLiveSheet,
    isLoading,
  } = useAppData();

  const [exportOpen, setExportOpen] = useState(false);

  const info = TITLES[tab];
  const isLiveSheet = meta?.source === "google-sheet";
  const isPrimaryConnected = isLiveSheet && (meta?.label ?? "").includes(DEFAULT_LIVE_SHEET_ID);
  const sum = causalResult.summary;

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#cbd2d9] bg-[#f4f6f9] px-4 py-2 dark:border-slate-700 dark:bg-[#1e252e] sm:px-5">
      <div className="flex items-center gap-2.5">
        {onOpenMobileMenu && (
          <button
            onClick={onOpenMobileMenu}
            className="rounded-sm border border-[#cbd2d9] bg-white p-1.5 text-[#334e68] hover:border-[#1d5fa7] hover:text-[#102a43] dark:border-slate-600 dark:bg-[#28313c] dark:text-slate-200 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu size={16} />
          </button>
        )}
        <div>
          <h1 className="text-sm font-bold tracking-tight text-[#102a43] dark:text-slate-100 sm:text-base">
            {info.title}
          </h1>
          <p className="text-[11px] text-[#52606d] dark:text-slate-400">{info.subtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {/* Causal Engine v2.1 Master Toggle */}
        {rows.length > 0 && (
          <button
            onClick={toggleCausalEngine}
            className={`flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-semibold transition ${
              causalEngineEnabled
                ? "border-[#0f766e] bg-[#0f766e] text-white shadow-sm hover:bg-[#115e59]"
                : "border-[#cbd2d9] bg-white text-[#334e68] hover:border-[#0f766e] hover:text-[#0f766e] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-200"
            }`}
            title={
              causalEngineEnabled
                ? `Engine v2.1 ON (${sum.dominantFormation} · Healthy Pass ${sum.guardedHealthyPassPct.toFixed(1)}%${sum.waterColumnHealed ? " · Col19 Healed" : ""}). Click to hide corrected overlays.`
                : "Enable Asmary Causal Engine v2.1 overlays alongside original meter data"
            }
          >
            <Cpu size={12} />
            <span>Engine v2.1: {causalEngineEnabled ? "ON" : "OFF"}</span>
            {causalEngineEnabled && (
              <span className="hidden rounded bg-white/20 px-1.5 py-0.2 font-mono text-[10px] md:inline">
                {sum.dominantFormation} · {sum.guardedHealthyPassPct.toFixed(1)}%
              </span>
            )}
            {causalEngineEnabled && sum.waterColumnHealed && (
              <span title={sum.waterColumnReason} className="inline-flex items-center">
                <ShieldCheck size={12} className="text-amber-200" />
              </span>
            )}
          </button>
        )}

        {/* 1-Click Connect Live MPFM Sheet */}
        <button
          onClick={() => void connectDefaultLiveSheet()}
          disabled={isLoading}
          className={`flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
            isPrimaryConnected
              ? "border-[#15803d] bg-[#15803d]/10 text-[#15803d] dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300"
              : "border-[#1d5fa7] bg-[#1d5fa7] text-white hover:bg-[#164b85]"
          }`}
          title="Connect directly to MPFM_Live_Telemetry_Sheet with one click"
        >
          <Zap size={12} />
          <span>{isPrimaryConnected ? "Live Sheet Connected" : "Connect Live Sheet"}</span>
        </button>

        {/* Unit System Switch */}
        <div className="flex items-center rounded-sm border border-[#cbd2d9] bg-white p-0.5 text-[11px] dark:border-slate-600 dark:bg-[#262f3a]">
          {UNIT_OPTIONS.map((opt) => {
            const active = unitSystem === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setUnitSystem(opt.value)}
                title={opt.title}
                className={`rounded-[2px] px-2 py-0.5 font-medium transition ${
                  active
                    ? "bg-[#2b3440] text-white dark:bg-slate-200 dark:text-[#102a43]"
                    : "text-[#52606d] hover:bg-[#e4e7ec] hover:text-[#102a43] dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Time Window Selector */}
        {rows.length > 0 && (
          <div className="flex items-center rounded-sm border border-[#cbd2d9] bg-white p-0.5 text-[11px] dark:border-slate-600 dark:bg-[#262f3a]">
            <span className="hidden items-center gap-1 px-1.5 text-[#52606d] dark:text-slate-400 sm:flex">
              <Clock size={11} />
            </span>
            {WINDOW_OPTIONS.map((opt) => {
              const active = timeWindowMinutes === opt.value && !brushRangeMs;
              return (
                <button
                  key={opt.label}
                  onClick={() => setTimeWindowMinutes(opt.value)}
                  className={`rounded-[2px] px-2 py-0.5 font-medium transition ${
                    active
                      ? "bg-[#1d5fa7] text-white"
                      : "text-[#52606d] hover:bg-[#e4e7ec] hover:text-[#102a43] dark:text-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Active Brush Lock Indicator */}
        {brushRangeMs && (
          <button
            onClick={clearBrushRange}
            title="Custom chart time range is locked across live refreshes. Click to reset."
            className="flex items-center gap-1 rounded-sm border border-[#b45309]/50 bg-[#b45309]/10 px-2 py-1 font-mono text-[11px] font-semibold text-[#92400e] hover:bg-[#b45309]/20 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-300"
          >
            <Lock size={11} />
            <span>
              {formatTimeLabel(new Date(brushRangeMs.startMs))}–{formatTimeLabel(new Date(brushRangeMs.endMs))}
            </span>
            <X size={11} />
          </button>
        )}

        {/* Live Polling Controls */}
        {isLiveSheet && (
          <div className="flex items-center gap-1 rounded-sm border border-[#15803d]/40 bg-[#15803d]/10 px-2 py-1 text-[11px] text-[#15803d] dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300">
            <button
              onClick={() => setAutoRefreshEnabled(!autoRefreshEnabled)}
              className="flex items-center gap-1 font-semibold hover:underline"
              title={autoRefreshEnabled ? "Pause 30s auto-refresh" : "Resume 30s auto-refresh"}
            >
              {autoRefreshEnabled ? <Pause size={11} /> : <Play size={11} />}
              <span>{autoRefreshEnabled ? "LIVE" : "PAUSED"}</span>
            </button>
            <button
              onClick={() => void refreshNow()}
              disabled={isLoading}
              className="rounded p-0.5 hover:bg-[#15803d]/15 disabled:opacity-50"
              title="Refresh now"
            >
              <RefreshCw size={11} className={isLoading ? "animate-spin" : ""} />
            </button>
            {lastRefreshedAt && (
              <span className="hidden font-mono text-[10px] md:inline">
                {lastRefreshedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            )}
          </div>
        )}

        {/* Multi-Mode CSV Export Menu */}
        {filteredDerived.length > 0 && (
          <div className="relative">
            <button
              onClick={() => setExportOpen((o) => !o)}
              className="flex items-center gap-1 rounded-sm border border-[#cbd2d9] bg-white px-2 py-1 text-[11px] font-medium text-[#334e68] hover:border-[#334e68] hover:text-[#102a43] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-200"
              title="Export CSV: Raw 30-Col, Engine v2.1 Corrected 30-Col, Derived, or Full Audit"
            >
              <Download size={12} />
              <span className="hidden sm:inline">Export CSV</span>
              <ChevronDown size={11} />
            </button>
            {exportOpen && (
              <div
                onMouseLeave={() => setExportOpen(false)}
                className="absolute right-0 z-50 mt-1 w-64 rounded-sm border border-[#cbd2d9] bg-white py-1 shadow-lg dark:border-slate-600 dark:bg-[#222933]"
              >
                <button
                  onClick={() => {
                    triggerRoxar30ColDownload(filteredDerived, causalByIdx, false);
                    setExportOpen(false);
                  }}
                  className="block w-full px-3 py-1.5 text-left text-[11px] text-[#102a43] hover:bg-[#f4f6f9] dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <div className="font-semibold">Roxar 30-Col (Raw Original)</div>
                  <div className="text-[10px] text-[#52606d] dark:text-slate-400">Untouched meter channels in 30-col format</div>
                </button>
                <button
                  onClick={() => {
                    triggerRoxar30ColDownload(filteredDerived, causalByIdx, true);
                    setExportOpen(false);
                  }}
                  className="block w-full border-t border-[#e4e7ec] px-3 py-1.5 text-left text-[11px] text-[#0f766e] hover:bg-[#f0fdfa] dark:border-slate-700 dark:text-teal-300 dark:hover:bg-slate-700"
                >
                  <div className="font-semibold">Roxar 30-Col (Engine v2.1 Corrected)</div>
                  <div className="text-[10px] text-[#52606d] dark:text-slate-400">Consistent corrected Qo, Qw (Col19 healed), Qg, WC &amp; masses</div>
                </button>
                <button
                  onClick={() => {
                    triggerCausalAuditDownload(filteredDerived, causalByIdx);
                    setExportOpen(false);
                  }}
                  className="block w-full border-t border-[#e4e7ec] px-3 py-1.5 text-left text-[11px] text-[#1d5fa7] hover:bg-[#eff6ff] dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-700"
                >
                  <div className="font-semibold">Full Audit Comparison CSV</div>
                  <div className="text-[10px] text-[#52606d] dark:text-slate-400">Side-by-side Raw vs Engine v2.1 + 5-State &amp; multipliers</div>
                </button>
                <button
                  onClick={() => {
                    triggerCsvDownload(filteredDerived);
                    setExportOpen(false);
                  }}
                  className="block w-full border-t border-[#e4e7ec] px-3 py-1.5 text-left text-[11px] text-[#334e68] hover:bg-[#f4f6f9] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <div className="font-semibold">Derived Diagnostics CSV (v5.0)</div>
                  <div className="text-[10px] text-[#52606d] dark:text-slate-400">Original reconciled + Venturi diagnostics export</div>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Light Gray / Control-Room Charcoal Switch */}
        <button
          onClick={toggleThemeMode}
          className="rounded-sm border border-[#cbd2d9] bg-white p-1.5 text-[#334e68] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-200"
          title={themeMode === "light" ? "Switch to Control-Room Charcoal mode" : "Switch to Engineering Light Gray mode"}
          aria-label="Toggle color theme"
        >
          {themeMode === "light" ? <Moon size={13} /> : <Sun size={13} />}
        </button>

        {/* Dataset Status Chip */}
        <div className="hidden items-center gap-1.5 rounded-sm border border-[#cbd2d9] bg-white px-2.5 py-1 font-mono text-[11px] text-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-300 xl:flex">
          <Radio size={12} className={rows.length > 0 ? "text-[#15803d] animate-pulse-slow" : "text-[#9aa5b1]"} />
          {rows.length > 0 ? (
            <span className="max-w-[190px] truncate">
              {filteredRows.length === rows.length ? `${rows.length} rows` : `${filteredRows.length}/${rows.length} rows`}
            </span>
          ) : (
            <span>No data</span>
          )}
        </div>
      </div>
    </header>
  );
};

export default TopBar;
