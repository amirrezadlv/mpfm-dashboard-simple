/**
 * Precision 2x5 Engineering Readout Tiles:
 * Displays Current (10m) vs. Flow/Time-Weighted Total Average, averaging basis,
 * delta %, and rolling COV (%) with crisp, legible engineering units.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo } from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import { computeKpis } from "../lib/kpi";
import { round } from "../lib/stats";

function formatValue(v: number): string {
  if (!Number.isFinite(v)) return "0";
  if (Math.abs(v) >= 1000) return v.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return round(v, 2).toString();
}

const PHASE_ACCENT: Record<string, string> = {
  oil: "border-t-[#1b7f4c]",
  gas: "border-t-[#c83232]",
  water: "border-t-[#1d5fa7]",
  liquid: "border-t-[#0f766e]",
  watercut: "border-t-[#1d5fa7]",
  gvf: "border-t-[#b45309]",
  gor: "border-t-[#c83232]",
  pressure: "border-t-[#334e68]",
  temperature: "border-t-[#616e7c]",
  cumOil: "border-t-[#1b7f4c]",
};

const ENGINE_KPI_KEYS = new Set(["oil", "gas", "water", "liquid", "watercut", "gor", "cumOil"]);

export const KpiSection: React.FC = () => {
  const { filteredRows: rows, unitSystem, causalEngineEnabled, causalByIdx, causalConfig, filteredCausalSummary } = useAppData();
  const kpis = useMemo(() => computeKpis(rows, unitSystem), [rows, unitSystem]);
  const engineKpiMap = useMemo(() => {
    if (!causalEngineEnabled || causalByIdx.size === 0 || rows.length === 0) return null;
    const correctedRows = rows.map((r) => {
      const c = causalByIdx.get(r.idx);
      if (!c) return r;
      return {
        ...r,
        stdOil: c.qoCorrectedSbpd,
        stdGas: c.qgCorrectedScfd,
        stdWater: c.qwCorrectedSbpd,
        stdWatercut: c.wcCorrectedPct,
        gor: c.gorCorrectedScfBbl,
      };
    });
    const list = computeKpis(correctedRows, unitSystem);
    return new Map(list.map((item) => [item.key, item]));
  }, [causalEngineEnabled, causalByIdx, rows, unitSystem]);

  if (rows.length === 0) {
    return (
      <div className="rounded-sm border border-dashed border-[#9aa5b1] bg-[#f4f6f9] p-6 text-center text-xs text-[#52606d] dark:border-slate-600 dark:bg-[#222933] dark:text-slate-400">
        No dataset loaded yet. Click <strong>Connect Live Sheet</strong> in the top ribbon or open the Setup tab.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
      {kpis.map((k) => {
        const isUp = k.deltaPct > 0.5;
        const isDown = k.deltaPct < -0.5;
        const topBorder = PHASE_ACCENT[k.key] ?? "border-t-[#334e68]";
        const isIntegrated = k.basis === "Integrated";
        const ek = engineKpiMap && ENGINE_KPI_KEYS.has(k.key) ? engineKpiMap.get(k.key) : undefined;

        return (
          <div
            key={k.key}
            className={`rounded-sm border border-[#cbd2d9] border-t-2 ${topBorder} bg-white p-3 dark:border-slate-700 dark:bg-[#222933]`}
          >
            <div className="flex items-center justify-between gap-1">
              <p className="truncate text-[11px] font-bold uppercase tracking-wider text-[#334e68] dark:text-slate-300">
                {k.label}
              </p>
              <span className="shrink-0 rounded-[2px] bg-[#eef2f6] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#52606d] dark:bg-slate-700 dark:text-slate-300">
                {k.basis}
              </span>
            </div>

            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="font-mono text-xl font-bold tabular-nums text-[#102a43] dark:text-slate-100">
                {formatValue(isIntegrated ? k.total : k.current)}
              </span>
              <span className="font-mono text-[12px] font-semibold text-[#334e68] dark:text-slate-300">
                {k.unit}
              </span>
            </div>

            <p className="text-[11px] text-[#616e7c] dark:text-slate-400">
              {isIntegrated ? "Selected window total" : "Current 10m state"}
            </p>
            {ek && (
              <div className="mt-1 flex items-center justify-between rounded-[2px] border border-[#0f766e]/30 bg-[#0f766e]/10 px-1.5 py-0.5 font-mono text-[10.5px] text-[#0f766e] dark:border-teal-400/30 dark:bg-teal-900/30 dark:text-teal-300">
                <span className="font-semibold">
                  {causalConfig.engineVersion ?? "v4.1"}
                  {(causalConfig.engineVersion ?? "v4.1") === "v4.1" && k.key === "oil" && filteredCausalSummary.avgOilCi90Pct
                    ? ` (±${filteredCausalSummary.avgOilCi90Pct.toFixed(1)}%)`
                    : (causalConfig.engineVersion ?? "v4.1") === "v4.1" && k.key === "gas" && filteredCausalSummary.avgGasCi90Pct
                      ? ` (±${filteredCausalSummary.avgGasCi90Pct.toFixed(1)}%)`
                      : ""}
                </span>
                <span className="font-bold tabular-nums">
                  {formatValue(isIntegrated ? ek.total : ek.current)} {ek.unit}
                </span>
              </div>
            )}

            <div className="mt-2 flex items-center justify-between border-t border-[#e4e7ec] pt-1.5 dark:border-slate-700">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wide text-[#616e7c] dark:text-slate-400">
                  {isIntegrated ? "Last 10m" : "Window Avg"}
                </p>
                <p className="truncate font-mono text-xs font-semibold tabular-nums text-[#334e68] dark:text-slate-200">
                  {formatValue(isIntegrated ? k.current : k.total)}{" "}
                  <span className="text-[11px] font-medium text-[#52606d] dark:text-slate-400">{k.unit}</span>
                </p>
              </div>

              <div className="flex flex-col items-end gap-0.5">
                {!isIntegrated && (
                  <span
                    className={`flex items-center gap-0.5 font-mono text-[11px] font-semibold ${
                      isUp
                        ? "text-[#15803d] dark:text-emerald-400"
                        : isDown
                        ? "text-[#b91c1c] dark:text-red-400"
                        : "text-[#616e7c] dark:text-slate-400"
                    }`}
                  >
                    {isUp ? <TrendingUp size={11} /> : isDown ? <TrendingDown size={11} /> : <Minus size={11} />}
                    {round(Math.abs(k.deltaPct), 1)}%
                  </span>
                )}
                <span
                  className="font-mono text-[10px] text-[#616e7c] dark:text-slate-400"
                  title="Rolling Coefficient of Variation (sigma / mean)"
                >
                  COV {round(k.covPct, 1)}%
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default KpiSection;
