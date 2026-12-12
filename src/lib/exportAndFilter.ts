/**
 * Time-window filtering, brush-range filtering, and RFC-4180 CSV export for
 * reconciled + derived MPFM data, plus Roxar 30-Column Original/Corrected CSV
 * (strictly normalized to psig / °F matching headers for lossless re-import)
 * and Full Causal Engine v2.2 Audit CSV exports.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import type { MpfmRow } from "../types";
import type { DerivedRow } from "./pvt";
import type { CausalRowOutput } from "./causalEngineV21";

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

function safeIsoTimestamp(d: Date): string {
  return Number.isFinite(d.getTime()) ? d.toISOString() : "";
}

function escapeCsvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s =
    typeof v === "number"
      ? Number.isFinite(v)
        ? String(Number(v.toFixed(6)))
        : ""
      : String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadCsvString(csv: string, filename: string): void {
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
      safeIsoTimestamp(r.timestamp),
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

/** Exact 30-column Roxar panel-import-ready CSV headers (strictly psig & °F). */
export const ROXAR_30_COL_HEADERS = [
  "Date & Time",
  "Pressure (psig)",
  "Temperature (°F)",
  "Differential Pressure (mbar)",
  "Permittivity",
  "Conductivity (S/m)",
  "Mixture Density (kg/m3)",
  "Oil Density (kg/m3)",
  "Gas Density (kg/m3)",
  "Water Density (kg/m3)",
  "Act. Oil Flowrate (bpd)",
  "Act. Gas Flowrate (ft3/d)",
  "Act. Water Flowrate (bpd)",
  "Act. GVF (%)",
  "Act. Oil Mass Rate (kg/d)",
  "Act. Gas Mass Rate (kg/d)",
  "Act. Water Mass Rate (kg/d)",
  "Std. Oil Flowrate (SBPD)",
  "Std. Water Flowrate (SBPD)",
  "Std. Gas Flowrate (SCFD)",
  "Std. Watercut (%)",
  "GOR (scf/bbl)",
  "Std. Oil Mass Rate (kg/d)",
  "Std. Gas Mass Rate (kg/d)",
  "Std. Water Mass Rate (kg/d)",
  "Std. Accum. Oil (SBBL)",
  "Std. Accum. Gas (SCF)",
  "Std. Accum. Water (SBBL)",
  "Act. Accum. Oil (bbl)",
  "Act. Accum. Water (bbl)",
];

/**
 * Exports an exact 30-column Roxar panel-import-ready CSV.
 * Always normalizes Pressure to psig and Temperature to °F to match ROXAR_30_COL_HEADERS
 * so re-importing a bara/°C source file never suffers a 14.5× unit corruption.
 */
export function exportRoxar30ColCsv(
  derived: DerivedRow[],
  causalByIdx: Map<number, CausalRowOutput>,
  useEngineCorrected: boolean
): string {
  const lines = [ROXAR_30_COL_HEADERS.join(",")];
  let accumOilCorr = derived[0]?.row.stdAccumOil ?? 0;
  let accumGasCorr = derived[0]?.row.stdAccumGas ?? 0;
  let accumWaterCorr = derived[0]?.row.stdAccumWater ?? 0;

  for (let i = 0; i < derived.length; i++) {
    const r = derived[i].row;
    const c = useEngineCorrected ? causalByIdx.get(r.idx) : undefined;

    if (useEngineCorrected && c && i > 0) {
      const prevRow = derived[i - 1].row;
      const prevC = causalByIdx.get(prevRow.idx);
      const dtDay = Math.max(0, r.minutesFromStart - prevRow.minutesFromStart) / 1440;
      accumOilCorr += 0.5 * ((prevC?.qoCorrectedSbpd ?? prevRow.stdOil) + c.qoCorrectedSbpd) * dtDay;
      accumGasCorr += 0.5 * ((prevC?.qgCorrectedScfd ?? prevRow.stdGas) + c.qgCorrectedScfd) * dtDay;
      accumWaterCorr += 0.5 * ((prevC?.qwCorrectedSbpd ?? prevRow.stdWater) + c.qwCorrectedSbpd) * dtDay;
    }

    const pressurePsig = Number.isFinite(r.pressureBara)
      ? r.pressureBara * 14.5037738 - 14.6959
      : r.pressureRaw;
    const tempF = Number.isFinite(r.temperatureC)
      ? r.temperatureC * 1.8 + 32
      : r.temperatureRaw;

    const vals = [
      safeIsoTimestamp(r.timestamp),
      pressurePsig,
      tempF,
      r.differentialPressure,
      r.permittivity,
      r.conductivity,
      r.mixtureDensity,
      r.oilDensity,
      r.gasDensity,
      r.waterDensity,
      r.actOil,
      r.actGas,
      r.actWater,
      r.actGVF,
      r.actOilMass,
      r.actGasMass,
      r.actWaterMass,
      c ? c.qoCorrectedSbpd : r.stdOil,
      c ? c.qwCorrectedSbpd : r.stdWater,
      c ? c.qgCorrectedScfd : r.stdGas,
      c ? c.wcCorrectedPct : r.stdWatercut,
      c ? c.gorCorrectedScfBbl : r.gor,
      c ? c.stdOilMassCorrKgd : r.stdOilMass,
      c ? c.stdGasMassCorrKgd : r.stdGasMass,
      c ? c.stdWaterMassCorrKgd : r.stdWaterMass,
      c ? accumOilCorr : r.stdAccumOil,
      c ? accumGasCorr : r.stdAccumGas,
      c ? accumWaterCorr : r.stdAccumWater,
      r.actAccumOil,
      r.actAccumWater,
    ];
    lines.push(vals.map(escapeCsvCell).join(","));
  }
  return lines.join("\n") + "\n";
}

/**
 * Exports a side-by-side Raw vs. Causal Engine v2.2 Audit CSV containing both
 * untouched meter measurements and engine-corrected values, 5-state flags, and multipliers.
 */
export function exportCausalAuditCsv(
  derived: DerivedRow[],
  causalByIdx: Map<number, CausalRowOutput>
): string {
  const headers = [
    "Timestamp",
    "Engine_State",
    "Active_Fluid_Basis",
    "Col19_Healed",
    "LKG_Clamped",
    "Raw_Std_Oil_SBPD",
    "Engine_Std_Oil_SBPD",
    "Raw_Std_Water_SBPD",
    "Engine_Std_Water_SBPD",
    "Raw_Std_Gas_SCFD",
    "Engine_Std_Gas_SCFD",
    "Raw_Watercut_Pct",
    "Engine_Watercut_Pct",
    "Raw_Mass_Err_Pct",
    "Engine_Guarded_Mass_Err_Pct",
    "Bo_Eff",
    "Bw_Eff",
    "k_Bo",
    "k_RhoO",
    "k_Bw",
    "Act_GVF_Pct",
    "Pressure_bara",
    "Temperature_C",
    "Engine_Version",
    "Status_Badge",
    "k_Rs",
    "k_Eg",
    "k_Bo_Res",
    "Qo_CI90_Pct",
    "Qg_CI90_Pct",
    "Gas_Density_Mismatch_Pct",
  ];
  const lines = [headers.join(",")];
  for (const d of derived) {
    const r = d.row;
    const c = causalByIdx.get(r.idx);
    const vals = [
      safeIsoTimestamp(r.timestamp),
      c?.state ?? "N/A",
      c?.activeFluidBasis ?? "N/A",
      c?.col19Healed ? "TRUE" : "FALSE",
      c?.lkgClamped ? "TRUE" : "FALSE",
      r.stdOil,
      c?.qoCorrectedSbpd ?? r.stdOil,
      r.stdWater,
      c?.qwCorrectedSbpd ?? r.stdWater,
      r.stdGas,
      c?.qgCorrectedScfd ?? r.stdGas,
      r.stdWatercut,
      c?.wcCorrectedPct ?? r.stdWatercut,
      c?.rawMassErrPct ?? d.massBalanceErrorPct,
      c?.guardedMassErrPct ?? d.massBalanceErrorPct,
      c?.boEff ?? d.boModel,
      c?.bwEff ?? 1.0,
      c?.kBo ?? 1.0,
      c?.kRhoO ?? 1.0,
      c?.kBw ?? 1.0,
      r.actGVF,
      r.pressureBara,
      r.temperatureC,
      c?.engineVersion ?? "v2.2",
      c?.statusBadge ?? "N/A",
      c?.kRs ?? "",
      c?.kEg ?? "",
      c?.kBoRes ?? "",
      c?.qoCi90Pct ?? "",
      c?.qgCi90Pct ?? "",
      c?.gasDensityMismatchPct ?? "",
    ];
    lines.push(vals.map(escapeCsvCell).join(","));
  }
  return lines.join("\n") + "\n";
}

export function triggerCsvDownload(derived: DerivedRow[], filename = "mpfm_derived_export.csv"): void {
  downloadCsvString(exportDerivedRowsToCsv(derived), filename);
}

export function triggerRoxar30ColDownload(
  derived: DerivedRow[],
  causalByIdx: Map<number, CausalRowOutput>,
  useEngineCorrected: boolean,
  filename?: string
): void {
  const defaultName = useEngineCorrected
    ? "mpfm_roxar_30col_engine_corrected.csv"
    : "mpfm_roxar_30col_raw_original.csv";
  downloadCsvString(exportRoxar30ColCsv(derived, causalByIdx, useEngineCorrected), filename ?? defaultName);
}

export function triggerCausalAuditDownload(
  derived: DerivedRow[],
  causalByIdx: Map<number, CausalRowOutput>,
  filename = "mpfm_causal_engine_v4_1_audit_comparison.csv"
): void {
  downloadCsvString(exportCausalAuditCsv(derived, causalByIdx), filename);
}
