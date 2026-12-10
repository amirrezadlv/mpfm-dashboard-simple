/**
 * Time-window filtering, brush-range filtering, and RFC-4180 CSV export for
 * reconciled + derived MPFM data (v4.4.1 with API 20.3 mass-balance & GOR < Rs flags).
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import type { MpfmRow } from "../types";
import type { DerivedRow } from "./pvt";

export type TimeWindowMinutes = number | null;

/** Filters rows to the last `windowMinutes` relative to the latest sample. */
export function filterRowsByWindow(rows: MpfmRow[], windowMinutes: TimeWindowMinutes): MpfmRow[] {
  if (windowMinutes === null || rows.length === 0) return rows;
  const maxMin = rows[rows.length - 1].minutesFromStart;
  return rows.filter((r) => maxMin - r.minutesFromStart <= windowMinutes);
}

/**
 * Restricts rows to an active timestamp-anchored brush range `[startMs, endMs]`.
 * Falls back safely to the full input slice when range is null or yields 0 rows.
 */
export function filterRowsByBrushRange(
  rows: MpfmRow[],
  brushRangeMs: { startMs: number; endMs: number } | null
): MpfmRow[] {
  if (!brushRangeMs || rows.length === 0) return rows;
  const lo = Math.min(brushRangeMs.startMs, brushRangeMs.endMs);
  const hi = Math.max(brushRangeMs.startMs, brushRangeMs.endMs);
  const subset = rows.filter((r) => {
    const ms = r.timestamp.getTime();
    return ms >= lo && ms <= hi;
  });
  return subset.length > 0 ? subset : rows;
}

function escapeCsvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isFinite(v) ? String(Number(v.toFixed(6))) : "") : String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Serializes reconciled MPFM measurements and derived PVT diagnostics to CSV. */
export function exportDerivedRowsToCsv(derived: DerivedRow[]): string {
  const headers = [
    "Timestamp",
    "Pressure_bara",
    "Temperature_C",
    "Std_Oil_bpd",
    "Std_Gas_scfd",
    "Std_Water_bpd",
    "Std_Watercut_pct",
    "GOR_scfbbl",
    "Act_Oil_bpd",
    "Act_Gas_ft3d",
    "Act_Water_bpd",
    "Act_GVF_pct",
    "WLR_insitu_pct",
    "Mix_Density_kgm3",
    "Mix_Density_Model_kgm3",
    "Bo_Model",
    "Bo_Measured",
    "Bo_Residual",
    "Rs_Model_scfbbl",
    "Bg_Model",
    "Gas_Residual_ft3d",
    "Total_Std_Mass",
    "Total_Act_Mass",
    "Mass_Balance_Error_Pct",
    "GOR_Below_Rs_Flag",
    "Venturi_dP_Measured_mbar",
    "Venturi_dP_Inferred_mbar",
    "Mixture_Velocity_ms",
  ];
  const lines = [headers.join(",")];
  for (const d of derived) {
    const r = d.row;
    const vals = [
      r.timestamp.toISOString(),
      r.pressureBara,
      r.temperatureC,
      r.stdOil,
      r.stdGas,
      r.stdWater,
      r.stdWatercut,
      r.gor,
      r.actOil,
      r.actGas,
      r.actWater,
      r.actGVF,
      d.wlr,
      r.mixtureDensity,
      d.rhoMixModel,
      d.boModel,
      d.boMeasured,
      d.boResidual,
      d.rsModel,
      d.bgModel,
      d.gasRateResidual,
      d.totalStdMass,
      d.totalActMass,
      d.massBalanceErrorPct,
      d.gorBelowRsFlag ? "TRUE" : "FALSE",
      r.differentialPressure,
      d.ventilDpInferred !== null ? d.ventilDpInferred * 1000 : null,
      d.mixtureVelocity,
    ];
    lines.push(vals.map(escapeCsvCell).join(","));
  }
  return lines.join("\n") + "\n";
}

export function triggerCsvDownload(derived: DerivedRow[], filename = "mpfm_derived_export.csv"): void {
  const csv = exportDerivedRowsToCsv(derived);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
