/**
 * 7-Gate MPFM Meter Health & Well-Test QC Diagnostic Engine (v4.4.1).
 * Evaluates telemetry freshness, API/NFOGM stabilization (COV), WC data integrity,
 * API MPMS Ch. 20.3 Act-vs-Std mass-balance closure (+ GOR < Rs physical violation),
 * gamma-density GVF slip/closure, Venturi dP health, and impedance phase-inversion
 * proximity — with explicit QC scope tagging (INTERNAL vs SENSOR vs PVT_MASS).
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import type { AuxParams, MpfmRow } from "../types";
import type { DerivedRow } from "./pvt";
import { mean, stdDev } from "./stats";
import { getCurrentStateWindow } from "./kpi";

export type CheckStatus = "PASS" | "WARN" | "FAIL";
export type StabilizationStatus = "STABILIZED" | "TRANSIENT" | "UNSTABLE";
export type DiagnosticScope = "INTERNAL" | "SENSOR" | "PVT_MASS" | "EXTERNAL";

export interface DiagnosticCheck {
  id:
    | "freshness"
    | "stabilization"
    | "wc_consistency"
    | "mass_balance"
    | "gvf_closure"
    | "venturi_dp"
    | "phase_inversion";
  label: string;
  scope: DiagnosticScope;
  status: CheckStatus;
  valueText: string;
  detail: string;
}

export interface MeterDiagnosticsReport {
  overallStatus: CheckStatus;
  stabilizationStatus: StabilizationStatus;
  passCount: number;
  warnCount: number;
  failCount: number;
  checks: DiagnosticCheck[];
}

function covPercent(values: number[]): number {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length < 2) return 0;
  const m = mean(valid);
  if (Math.abs(m) < 1e-9) return 0;
  return (stdDev(valid) / Math.abs(m)) * 100;
}

export function computeMeterDiagnostics(
  rows: MpfmRow[],
  derived: DerivedRow[],
  _aux: AuxParams,
  nowMs: number = Date.now()
): MeterDiagnosticsReport {
  if (rows.length === 0) {
    const emptyChecks: DiagnosticCheck[] = [
      { id: "freshness", label: "Telemetry Freshness", scope: "INTERNAL", status: "FAIL", valueText: "No Data", detail: "No telemetry rows loaded." },
      { id: "stabilization", label: "Well-Test Stability", scope: "SENSOR", status: "FAIL", valueText: "N/A", detail: "Awaiting live or uploaded dataset." },
      { id: "wc_consistency", label: "WC Data Integrity", scope: "INTERNAL", status: "FAIL", valueText: "N/A", detail: "No rate data." },
      { id: "mass_balance", label: "API 20.3 Mass Bal.", scope: "PVT_MASS", status: "FAIL", valueText: "N/A", detail: "No mass/rate data." },
      { id: "gvf_closure", label: "Gamma-GVF Slip", scope: "SENSOR", status: "FAIL", valueText: "N/A", detail: "No density data." },
      { id: "venturi_dp", label: "Venturi dP Health", scope: "SENSOR", status: "FAIL", valueText: "N/A", detail: "No dP channel." },
      { id: "phase_inversion", label: "Phase Regime", scope: "SENSOR", status: "FAIL", valueText: "N/A", detail: "No WC data." },
    ];
    return {
      overallStatus: "FAIL",
      stabilizationStatus: "UNSTABLE",
      passCount: 0,
      warnCount: 0,
      failCount: 7,
      checks: emptyChecks,
    };
  }

  const lastRow = rows[rows.length - 1];
  const recentRows = getCurrentStateWindow(rows);
  const recentDerived = derived.slice(Math.max(0, derived.length - recentRows.length));

  // 1. Telemetry Freshness (INTERNAL)
  const ageSec = Math.max(0, Math.round((nowMs - lastRow.timestamp.getTime()) / 1000));
  let freshnessStatus: CheckStatus = "PASS";
  let freshnessValue = ageSec < 60 ? `${ageSec}s ago` : `${Math.round(ageSec / 60)}m ago`;
  let freshnessDetail = "Telemetry stream updating within live threshold (< 2 min).";
  if (ageSec > 600) {
    freshnessStatus = "FAIL";
    freshnessValue = ageSec >= 3600 ? `${(ageSec / 3600).toFixed(1)}h ago` : `${Math.round(ageSec / 60)}m ago`;
    freshnessDetail = "Latest timestamp is > 10 min old (historical archive or stalled sync).";
  } else if (ageSec > 120) {
    freshnessStatus = "WARN";
    freshnessDetail = "Latest sample is 2-10 min old; verify PC sync heartbeat.";
  }

  // 2. Well-Test Stabilization (SENSOR)
  const oilCov = covPercent(recentRows.map((r) => r.stdOil));
  const gasCov = covPercent(recentRows.map((r) => r.stdGas));
  const pCov = covPercent(recentRows.map((r) => r.pressureBara));
  const maxCov = Math.max(oilCov, gasCov, pCov);
  let stabilizationStatus: StabilizationStatus = "STABILIZED";
  let stabCheckStatus: CheckStatus = "PASS";
  let stabDetail = `Rolling COV: Oil ${oilCov.toFixed(1)}%, Gas ${gasCov.toFixed(1)}%, P ${pCov.toFixed(1)}%.`;
  if (maxCov > 6.0) {
    stabilizationStatus = "UNSTABLE";
    stabCheckStatus = "FAIL";
    stabDetail += " Exceeds 6% threshold (active slugging or choke transient).";
  } else if (maxCov > 2.5) {
    stabilizationStatus = "TRANSIENT";
    stabCheckStatus = "WARN";
    stabDetail += " Mild variation (2.5-6%); monitor before locking well-test average.";
  }

  // 3. Water Cut Data Integrity (INTERNAL — verifies CSV/Modbus column coherence, NOT external BS&W)
  const wcDiffs = recentRows
    .filter((r) => r.stdOil + r.stdWater > 1e-3)
    .map((r) => Math.abs(r.stdWatercut - (r.stdWater / (r.stdOil + r.stdWater)) * 100));
  const meanWcDiff = wcDiffs.length > 0 ? mean(wcDiffs) : 0;
  let wcStatus: CheckStatus = "PASS";
  let wcDetail = "[INTERNAL] Meter-reported WC aligns with Qw/(Qo+Qw) within 2.0% (file/channel integrity only; verify against Lab BS&W).";
  if (meanWcDiff > 5.0) {
    wcStatus = "FAIL";
    wcDetail = `[INTERNAL] Reported WC diverges from Qw/(Qo+Qw) by ${meanWcDiff.toFixed(2)}% (> 5%). Check telemetry mapping or water channel.`;
  } else if (meanWcDiff > 2.0) {
    wcStatus = "WARN";
    wcDetail = `[INTERNAL] Reported WC differs from Qw/(Qo+Qw) by ${meanWcDiff.toFixed(2)}% (2-5% advisory).`;
  }

  // 4. API MPMS Ch. 20.3 Act-vs-Std Mass Balance & Physical GOR >= Rs Check (PVT_MASS)
  const massErrors = recentDerived
    .map((d) => Math.abs(d.massBalanceErrorPct))
    .filter((v) => Number.isFinite(v));
  const meanAbsMassErr = massErrors.length > 0 ? mean(massErrors) : 0;
  const signedMassErr =
    recentDerived.length > 0 ? mean(recentDerived.map((d) => d.massBalanceErrorPct)) : 0;
  const gorViolationCount = recentDerived.filter((d) => d.gorBelowRsFlag).length;
  let massStatus: CheckStatus = "PASS";
  let massDetail = `[API 20.3] Actual vs Standard total mass closure within ±3.0% (mean ${signedMassErr >= 0 ? "+" : ""}${signedMassErr.toFixed(2)}%).`;
  if (meanAbsMassErr > 5.0) {
    massStatus = "FAIL";
    massDetail = `[API 20.3] Mean |Act−Std mass| is ${meanAbsMassErr.toFixed(2)}% (> 5% Roxar/API limit). Strong indicator of PVT/EOS density or Bo/Rs mismatch.`;
  } else if (meanAbsMassErr > 3.0) {
    massStatus = "WARN";
    massDetail = `[API 20.3] Mean |Act−Std mass| is ${meanAbsMassErr.toFixed(2)}% (3-5% advisory). Check PVT shrinkage and reference densities.`;
  }
  if (gorViolationCount > 0) {
    if (massStatus === "PASS") massStatus = "WARN";
    massDetail += ` Physical violation: ${gorViolationCount}/${recentDerived.length} recent samples have GOR < Rs (verify Rs correlation or gas metering).`;
  }

  // 5. Gamma-Density GVF Slip / Closure (SENSOR — diagnoses slip & gamma, NOT PVT density accuracy)
  const gvfOffsets = recentDerived.map((d) => Math.abs(d.gvfOffset)).filter((v) => Number.isFinite(v));
  const meanGvfOffset = gvfOffsets.length > 0 ? mean(gvfOffsets) : 0;
  let gvfStatus: CheckStatus = "PASS";
  let gvfDetail = "[SENSOR] Reported GVF agrees with homogeneous gamma density within 3.0% (low gas-liquid slip).";
  if (meanGvfOffset > 6.0) {
    gvfStatus = "FAIL";
    gvfDetail = `[SENSOR] Mean |GVF offset| is ${meanGvfOffset.toFixed(1)}% (> 6%). High gas-liquid slip or gamma calibration/wax drift.`;
  } else if (meanGvfOffset > 3.0) {
    gvfStatus = "WARN";
    gvfDetail = `[SENSOR] Mean |GVF offset| is ${meanGvfOffset.toFixed(1)}% (3-6% slip or gamma drift).`;
  }

  // 6. Venturi dP Health (SENSOR)
  const dps = recentRows
    .map((r) => r.differentialPressure)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  let dpStatus: CheckStatus = "PASS";
  const dpValue = dps.length > 0 ? `${mean(dps).toFixed(1)} mbar` : "N/A";
  let dpDetail = "[SENSOR] Venturi dP channel positive and responsive.";
  if (dps.length === 0) {
    dpStatus = "WARN";
    dpDetail = "[SENSOR] No differential pressure (dP) channel present in dataset.";
  } else {
    const nonPositiveCount = dps.filter((v) => v <= 0).length;
    const latestDp = dps[dps.length - 1];
    if (latestDp <= 0 || nonPositiveCount / dps.length > 0.1) {
      dpStatus = "FAIL";
      dpDetail = `[SENSOR] Zero or negative Venturi dP detected (${nonPositiveCount}/${dps.length} samples; check impulse line / zero drift).`;
    } else if (nonPositiveCount > 0) {
      dpStatus = "WARN";
      dpDetail = `[SENSOR] Isolated transient dP <= 0 spike (${nonPositiveCount}/${dps.length} samples); latest reading is positive.`;
    } else if (dps.length >= 5 && stdDev(dps) < 1e-6) {
      dpStatus = "WARN";
      dpDetail = "[SENSOR] Venturi dP signal appears frozen (zero variance across recent window).";
    }
  }

  // 7. Impedance Phase-Inversion Proximity (45-65% WC) (SENSOR)
  const avgWc = mean(recentRows.map((r) => r.stdWatercut));
  let phaseStatus: CheckStatus = "PASS";
  const phaseValue =
    avgWc < 45
      ? `Oil-Cont (${avgWc.toFixed(1)}%)`
      : avgWc > 65
        ? `Water-Cont (${avgWc.toFixed(1)}%)`
        : `Inversion (${avgWc.toFixed(1)}%)`;
  let phaseDetail = "[SENSOR] Flow operating safely away from 45-65% oil/water emulsion inversion band.";
  if (avgWc >= 45 && avgWc <= 65) {
    phaseStatus = "WARN";
    phaseDetail = "[SENSOR] Watercut is inside 45-65% emulsion inversion zone; watch permittivity/conductivity switching.";
  }

  const checks: DiagnosticCheck[] = [
    { id: "freshness", label: "Telemetry Freshness", scope: "INTERNAL", status: freshnessStatus, valueText: freshnessValue, detail: freshnessDetail },
    { id: "stabilization", label: "Well-Test Stability", scope: "SENSOR", status: stabCheckStatus, valueText: `${stabilizationStatus} (${maxCov.toFixed(1)}%)`, detail: stabDetail },
    { id: "wc_consistency", label: "WC Data Integrity", scope: "INTERNAL", status: wcStatus, valueText: `Δ ${meanWcDiff.toFixed(2)}%`, detail: wcDetail },
    { id: "mass_balance", label: "API 20.3 Mass Bal.", scope: "PVT_MASS", status: massStatus, valueText: `${signedMassErr >= 0 ? "+" : ""}${signedMassErr.toFixed(2)}%`, detail: massDetail },
    { id: "gvf_closure", label: "Gamma-GVF Slip", scope: "SENSOR", status: gvfStatus, valueText: `Δ ${meanGvfOffset.toFixed(1)}%`, detail: gvfDetail },
    { id: "venturi_dp", label: "Venturi dP Health", scope: "SENSOR", status: dpStatus, valueText: dpValue, detail: dpDetail },
    { id: "phase_inversion", label: "Phase Regime", scope: "SENSOR", status: phaseStatus, valueText: phaseValue, detail: phaseDetail },
  ];

  const failCount = checks.filter((c) => c.status === "FAIL").length;
  const warnCount = checks.filter((c) => c.status === "WARN").length;
  const passCount = checks.filter((c) => c.status === "PASS").length;
  const overallStatus: CheckStatus = failCount > 0 ? "FAIL" : warnCount > 0 ? "WARN" : "PASS";

  return {
    overallStatus,
    stabilizationStatus,
    passCount,
    warnCount,
    failCount,
    checks,
  };
}
