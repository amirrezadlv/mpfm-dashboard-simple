/**
 * Compact 7-Gate Meter Health & Well-Test QC Strip (v4.4.1).
 * Explicitly badges each check with its validation scope (INTERNAL, SENSOR, API 20.3)
 * so engineers never confuse CSV sanity checks with external PVT validation.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React from "react";
import { ShieldCheck, AlertTriangle, XCircle } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import type { CheckStatus, DiagnosticScope } from "../lib/diagnostics";

function statusStyles(status: CheckStatus): { dot: string; badge: string } {
  if (status === "PASS") return { dot: "bg-[#15803d]", badge: "text-[#15803d] dark:text-emerald-400" };
  if (status === "WARN") return { dot: "bg-[#b45309]", badge: "text-[#b45309] dark:text-amber-400" };
  return { dot: "bg-[#b91c1c]", badge: "text-[#b91c1c] dark:text-red-400" };
}

function scopeLabel(scope: DiagnosticScope): { text: string; cls: string } {
  switch (scope) {
    case "PVT_MASS":
      return { text: "API 20.3", cls: "bg-[#fff7ed] text-[#c2410c] border-[#fdba74] dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60" };
    case "SENSOR":
      return { text: "SENSOR", cls: "bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe] dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60" };
    case "EXTERNAL":
      return { text: "EXTERNAL", cls: "bg-[#f0fdf4] text-[#15803d] border-[#bbf7d0] dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60" };
    default:
      return { text: "INTERNAL", cls: "bg-[#f1f5f9] text-[#475569] border-[#cbd5e1] dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600" };
  }
}

export const MeterHealthStrip: React.FC = () => {
  const { diagnostics, filteredRows } = useAppData();
  if (filteredRows.length === 0) return null;

  const overallIcon =
    diagnostics.overallStatus === "PASS" ? (
      <ShieldCheck size={14} className="text-[#15803d] dark:text-emerald-400" />
    ) : diagnostics.overallStatus === "WARN" ? (
      <AlertTriangle size={14} className="text-[#b45309] dark:text-amber-400" />
    ) : (
      <XCircle size={14} className="text-[#b91c1c] dark:text-red-400" />
    );

  return (
    <div className="rounded-sm border border-[#cbd2d9] bg-[#ffffff] dark:border-slate-700 dark:bg-[#222933]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d8dee6] bg-[#f4f6f9] px-3 py-1.5 dark:border-slate-700 dark:bg-[#1c222b]">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#102a43] dark:text-slate-200">
          {overallIcon}
          <span>MPFM Meter Health &amp; Well-Test QC (7-Gate)</span>
          <span className="font-mono text-[10px] font-normal text-[#52606d] dark:text-slate-400">
            ({diagnostics.passCount} PASS · {diagnostics.warnCount} WARN · {diagnostics.failCount} FAIL)
          </span>
        </div>
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#334e68] dark:text-slate-300">
          Regime: {diagnostics.stabilizationStatus}
        </span>
      </div>
      <div className="grid grid-cols-2 divide-x divide-y divide-[#e4e7ec] sm:grid-cols-4 xl:grid-cols-7 xl:divide-y-0 dark:divide-slate-700">
        {diagnostics.checks.map((chk) => {
          const st = statusStyles(chk.status);
          const sc = scopeLabel(chk.scope);
          return (
            <div key={chk.id} title={chk.detail} className="flex flex-col justify-between px-2.5 py-2 transition-colors hover:bg-[#f4f6f9] dark:hover:bg-[#29323e]">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-[#52606d] dark:text-slate-400">{chk.label}</span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`} />
              </div>
              <div className="mt-1 flex items-center justify-between gap-1">
                <span className={`truncate font-mono text-xs font-bold tabular-nums ${st.badge}`}>{chk.valueText}</span>
                <span className={`shrink-0 rounded-sm border px-1 py-[1px] text-[8.5px] font-semibold tracking-tight ${sc.cls}`}>{sc.text}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default MeterHealthStrip;
