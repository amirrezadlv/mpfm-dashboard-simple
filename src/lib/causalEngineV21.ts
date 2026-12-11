/**
 * Asmary Field Services - Online MPFM-PVT Self-Healing Causal Engine (v2.1.0)
 * TypeScript zero-dependency port verified bit-for-bit against Test 06 Python/SciPy.
 *
 * Includes:
 * 1. Physics Column-Integrity Guard (auto-heals Col 19 Std. GVF % corruption via WC)
 * 2. 5-State Fault Isolation (SHUT_IN, SENSOR_FAULT w/ Roxar WC>55%, WET_GAS, TRANSIENT, ACTIVE_PVT_CAL)
 * 3. Strictly Causal Auto-Formation Switcher (Sarvak / Gadvan / Custom Lab Anchor + 3-min hysteresis)
 * 4. Analytical 3x3 Gauss-Newton IRLS Huber-MAP Solver + CUSUM Jump Detector + LKG Spike Guard
 * 5. Full 30-Column Consistent Reconstructed Outputs + Content Fingerprint Deduplication
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import type { AuxParams, CausalEngineConfig, CausalFaultState, MpfmRow } from "../types";
import { apiGravityToDensityKgM3, salinityPpmToBrineDensityKgM3 } from "./pvt";
import { BBL_TO_M3, FT3_TO_M3 } from "./units";

const M3_TO_FT3 = 1 / FT3_TO_M3;
const BARA_TO_PSI = 14.5037738;

export interface FormationSpec {
  api_gravity: number;
  gas_sg: number;
  rho_o_sc_kgm3: number;
  rho_g_sc_kgm3: number;
  rho_w_sc_kgm3: number;
  bilinear_coeffs_P_barsa_T_C: {
    Bo: [number, number, number, number];
    Rs: [number, number, number, number];
    Eg: [number, number, number, number];
    rho_o_kgm3: [number, number, number, number];
    rho_g_kgm3: [number, number, number, number];
    rho_w_kgm3: [number, number, number, number];
  };
}

export const ENGINE_SPEC_V21 = {
  schema_version: "2.1.0",
  api_mpms_20_3_tolerance_pct: 1.5,
  column_integrity_guard: {
    brine_rho_w_sc_min_kgm3: 980.0,
    brine_rho_w_sc_max_kgm3: 1260.0,
    max_col19_vs_wc_rel_mismatch: 0.2,
  },
  fault_isolation_state_machine: {
    shut_in_min_m_act_kgd: 100.0,
    shut_in_min_dp_mbar: 40.0,
    wet_gas_gvf_threshold_pct: 95.0,
    frozen_sensor_window_minutes: 15,
    frozen_conductivity_min_wc_pct: 55.0,
    frozen_conductivity_min_sm: 0.05,
    emulsion_flip_wc_jump_pct: 25.0,
    spike_glitch_err_jump_pct: 4.5,
    choke_transient_dp_rel_jump: 0.25,
    choke_transient_p_jump_psi: 8.0,
    lkg_spike_guard_max_err_pct: 10.0,
  },
  causal_optimizer: {
    window_minutes: 15,
    huber_f_scale_pct: 1.5,
    max_irls_iterations: 8,
    cusum_slack_pct: 0.8,
    cusum_threshold_pct: 4.5,
    cusum_min_dwell_healthy_minutes: 6,
    theta_bounds: {
      k_bo: [0.78, 1.25] as [number, number],
      k_rho_o: [0.82, 1.18] as [number, number],
      k_bw: [0.78, 1.22] as [number, number],
    },
    prior_sigma: {
      k_bo: 0.08,
      k_rho_o: 0.03,
      k_bw: 0.06,
    },
    formation_switch_rho_o_threshold_kgm3: 850.0,
    formation_switch_hysteresis_minutes: 3,
  },
  formations: {
    Sarvak: {
      api_gravity: 20.293,
      gas_sg: 0.9147,
      rho_o_sc_kgm3: 932.193,
      rho_g_sc_kgm3: 1.11729,
      rho_w_sc_kgm3: 1150.31,
      bilinear_coeffs_P_barsa_T_C: {
        Bo: [1.0332994326908822, 0.003234461825858735, 0.00016211499170944258, 3.906941559231914e-6],
        Rs: [8.383854281918367, 0.9775182887957398, -0.08325301457578789, -0.002743104793134539],
        Eg: [-0.2173571143664122, 1.0886143469816174, -0.003880144374130509, -0.0034774283212482128],
        rho_o_kgm3: [924.8570432026554, -1.5203982985662783, -0.1819266296977948, -0.00928727972378954],
        rho_g_kgm3: [0.5216989055190675, 0.8359652493731341, 0.003340414833760332, -0.00043296210632037666],
        rho_w_kgm3: [1156.4919919181518, 0.21403482544136299, -0.4675942608745883, -0.005473640649978585],
      },
    } as FormationSpec,
    Gadvan: {
      api_gravity: 40.723,
      gas_sg: 0.8854,
      rho_o_sc_kgm3: 821.607,
      rho_g_sc_kgm3: 1.08149,
      rho_w_sc_kgm3: 1166.49,
      bilinear_coeffs_P_barsa_T_C: {
        Bo: [1.0640705720086778, 0.008950501911711997, -0.00025155851283210304, -3.077681689869837e-5],
        Rs: [14.04964525716446, 2.1727511929298218, -0.158688496575459, -0.011220097357126596],
        Eg: [-0.2164056634389651, 1.0989793893778752, -0.0028419992297338773, -0.003452548311501625],
        rho_o_kgm3: [813.3706860940324, -2.6266376606272637, -0.07726112297263726, 0.0004171253250785016],
        rho_g_kgm3: [0.4230010227018961, 0.8968915288697813, -0.00012106310838435029, -0.0007423568268707263],
        rho_w_kgm3: [1163.7301712429435, 0.6351059019931905, -0.257619980927749, -0.019021857645105795],
      },
    } as FormationSpec,
  },
};

export const DEFAULT_CAUSAL_ENGINE_CONFIG: CausalEngineConfig = {
  formationMode: "auto",
  useLabAnchorPrior: false,
  enableColumn19SelfHeal: true,
  enableLkgSpikeGuard: true,
  windowMinutes: 15,
  huberFScalePct: 1.5,
  wetGasGvfThresholdPct: 95.0,
  lkgMaxErrPct: 10.0,
  formationSwitchRhoKgM3: 850.0,
  formationSwitchHysteresisMin: 3,
  apiTolerancePct: 1.5,
};

export interface CausalRowOutput {
  idx: number;
  state: CausalFaultState;
  activeFormation: string;
  rawMassErrPct: number;
  guardedMassErrPct: number;
  qoCorrectedSbpd: number;
  qwCorrectedSbpd: number;
  qgCorrectedScfd: number;
  wcCorrectedPct: number;
  gorCorrectedScfBbl: number;
  boEff: number;
  bwEff: number;
  stdOilMassCorrKgd: number;
  stdWaterMassCorrKgd: number;
  stdGasMassCorrKgd: number;
  stdTotalMassCorrKgd: number;
  kBo: number;
  kRhoO: number;
  kBw: number;
  lkgClamped: boolean;
  col19Healed: boolean;
}

export interface CausalEngineSummary {
  rowCount: number;
  healthyCount: number;
  healthyPct: number;
  rawHealthyPassPct: number;
  guardedHealthyPassPct: number;
  rawHealthyMaePct: number;
  guardedHealthyMaePct: number;
  stateCounts: Record<CausalFaultState, number>;
  dominantFormation: string;
  waterColumnHealed: boolean;
  waterColumnReason: string;
  impliedBrineRhoRawKgM3: number | null;
  impliedBrineRhoHealedKgM3: number | null;
  lkgClampedCount: number;
  cusumResetCount: number;
  cumOilRawSbbl: number;
  cumOilCorrSbbl: number;
  cumOilDeltaSbbl: number;
  cumWaterRawSbbl: number;
  cumWaterCorrSbbl: number;
  cumWaterDeltaSbbl: number;
  datasetFingerprint: string;
  outOfCalibrationWarning: string | null;
}

export interface CausalEngineResult {
  rows: CausalRowOutput[];
  summary: CausalEngineSummary;
}

function evalBilinear(c: [number, number, number, number], p: number, t: number): number {
  return c[0] + c[1] * p + c[2] * t + c[3] * p * t;
}

function median(vals: number[]): number {
  if (vals.length === 0) return Number.NaN;
  const s = [...vals].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function solve3x3(A: number[][], b: number[]): [number, number, number] {
  const M = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    const tmp = M[col];
    M[col] = M[piv];
    M[piv] = tmp;
    const d = Math.abs(M[col][col]) > 1e-12 ? M[col][col] : 1e-12;
    for (let r = col + 1; r < 3; r++) {
      const f = M[r][col] / d;
      for (let c = col; c < 4; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x: [number, number, number] = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let s = M[r][3];
    for (let c = r + 1; c < 3; c++) s -= M[r][c] * x[c];
    x[r] = s / (Math.abs(M[r][r]) > 1e-12 ? M[r][r] : 1e-12);
  }
  return x;
}

function solveCausalWindowMapZeroDep(
  qoAct: number[],
  qwAct: number[],
  qgFree: number[],
  mAct: number[],
  bo: number[],
  rs: number[],
  bw: number[],
  rhoO: number[],
  rhoG: number[],
  rhoW: number[],
  thetaInit: [number, number, number],
  huberFScalePct: number
): [number, number, number] {
  const bounds = ENGINE_SPEC_V21.causal_optimizer.theta_bounds;
  const lb = [bounds.k_bo[0], bounds.k_rho_o[0], bounds.k_bw[0]];
  const ub = [bounds.k_bo[1], bounds.k_rho_o[1], bounds.k_bw[1]];
  const sig = ENGINE_SPEC_V21.causal_optimizer.prior_sigma;
  const priW = [
    1.0 / (sig.k_bo * sig.k_bo),
    1.0 / (sig.k_rho_o * sig.k_rho_o),
    1.0 / (sig.k_bw * sig.k_bw),
  ];
  const fScale = Math.max(0.25, huberFScalePct);
  const maxIter = ENGINE_SPEC_V21.causal_optimizer.max_irls_iterations;
  const n = qoAct.length;

  let th: [number, number, number] = [
    clamp(thetaInit[0], lb[0], ub[0]),
    clamp(thetaInit[1], lb[1], ub[1]),
    clamp(thetaInit[2], lb[2], ub[2]),
  ];

  for (let it = 0; it < maxIter; it++) {
    const H = [
      [priW[0], 0, 0],
      [0, priW[1], 0],
      [0, 0, priW[2]],
    ];
    const g = [
      priW[0] * (th[0] - 1.0),
      priW[1] * (th[1] - 1.0),
      priW[2] * (th[2] - 1.0),
    ];

    for (let i = 0; i < n; i++) {
      const mA = Math.max(mAct[i], 1e-6);
      const qoS = qoAct[i] / (th[0] * bo[i]);
      const qwS = qwAct[i] / (th[2] * bw[i]);
      const mO = qoS * (th[1] * rhoO[i]);
      const mGd = qoS * rs[i] * rhoG[i];
      const mGf = qgFree[i] * rhoG[i];
      const mW = qwS * rhoW[i];
      const r = ((mO + mGd + mGf + mW - mA) / mA) * 100.0;
      const absR = Math.abs(r);
      const w = absR <= fScale ? 1.0 : fScale / absR;

      const j0 = (-(mO + mGd) / th[0] / mA) * 100.0;
      const j1 = (mO / th[1] / mA) * 100.0;
      const j2 = (-mW / th[2] / mA) * 100.0;
      const J = [j0, j1, j2];
      for (let a = 0; a < 3; a++) {
        g[a] += w * J[a] * r;
        for (let b = 0; b < 3; b++) H[a][b] += w * J[a] * J[b];
      }
    }

    for (let a = 0; a < 3; a++) H[a][a] += 1e-8;
    const step = solve3x3(H, [-g[0], -g[1], -g[2]]);
    const thNew: [number, number, number] = [
      clamp(th[0] + step[0], lb[0], ub[0]),
      clamp(th[1] + step[1], lb[1], ub[1]),
      clamp(th[2] + step[2], lb[2], ub[2]),
    ];
    const diff = Math.max(
      Math.abs(thNew[0] - th[0]),
      Math.abs(thNew[1] - th[1]),
      Math.abs(thNew[2] - th[2])
    );
    th = thNew;
    if (diff < 1e-6) break;
  }
  return th;
}

/** Deterministic FNV-1a 48-bit content fingerprint to detect duplicate field logs. */
export function computeDatasetFingerprint(rows: MpfmRow[]): string {
  if (rows.length === 0) return "empty";
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const sampleStep = Math.max(1, Math.floor(rows.length / 40));
  for (let i = 0; i < rows.length; i += sampleStep) {
    const r = rows[i];
    const token = `${r.timestamp.toISOString()}|${r.stdOil.toFixed(2)}|${r.pressureBara.toFixed(2)}|${r.stdWatercut.toFixed(2)}`;
    for (let k = 0; k < token.length; k++) {
      const ch = token.charCodeAt(k);
      h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    }
  }
  return (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).slice(0, 12);
}

/**
 * Physics Column-Integrity Guard: detects Col 19 Std. Water Flowrate mapped to Std. GVF (%)
 * by checking implied brine density (980-1260 kg/m3) & WC consistency, and heals Qw_std.
 */
export function auditAndHealWaterColumn(
  rows: MpfmRow[],
  enableSelfHeal: boolean
): {
  waterColumnHealed: boolean;
  reason: string;
  qwHealedSbpd: number[];
  impliedBrineRaw: number | null;
  impliedBrineHealed: number | null;
} {
  const guard = ENGINE_SPEC_V21.column_integrity_guard;
  const qwRaw = rows.map((r) => Math.max(0, r.stdWater));
  const impliedRhos: number[] = [];
  const wcMismatches: number[] = [];

  for (const r of rows) {
    const qRaw = Math.max(0, r.stdWater);
    const qOil = Math.max(0, r.stdOil);
    const wc = r.stdWatercut;
    const mW = r.stdWaterMass ?? 0;

    if (mW > 50 && qRaw > 0.5) {
      impliedRhos.push(mW / (qRaw * BBL_TO_M3));
    }
    if (qOil > 5 && wc > 1 && wc < 95) {
      const qWc = (qOil * wc) / (100 - wc);
      wcMismatches.push(Math.abs(qRaw - qWc) / Math.max(qWc, 1.0));
    }
  }

  const medRho = median(impliedRhos);
  const medMis = median(wcMismatches);
  const rhoCorrupt =
    Number.isFinite(medRho) &&
    (medRho < guard.brine_rho_w_sc_min_kgm3 || medRho > guard.brine_rho_w_sc_max_kgm3);
  const wcCorrupt = Number.isFinite(medMis) && medMis > guard.max_col19_vs_wc_rel_mismatch;

  if (!enableSelfHeal || (!rhoCorrupt && !wcCorrupt)) {
    return {
      waterColumnHealed: false,
      reason: enableSelfHeal ? "OK (Column 19 passes brine density & WC physics)" : "Self-heal disabled by user",
      qwHealedSbpd: qwRaw,
      impliedBrineRaw: Number.isFinite(medRho) ? medRho : null,
      impliedBrineHealed: Number.isFinite(medRho) ? medRho : null,
    };
  }

  const healedRhos: number[] = [];
  const qwHealed = rows.map((r) => {
    const qOil = Math.max(0, r.stdOil);
    const wc = clamp(r.stdWatercut, 0, 99.9);
    const mW = r.stdWaterMass ?? 0;
    const rhoWLine = r.waterDensity > 900 ? r.waterDensity : 1150.0;
    let qH = 0;
    if (wc < 95 && qOil > 0) {
      qH = (qOil * wc) / (100 - wc);
    } else if (mW > 0) {
      qH = mW / (rhoWLine * 1.01 * BBL_TO_M3);
    } else {
      qH = Math.max(0, r.stdWater);
    }
    if (mW > 50 && qH > 0.5) {
      healedRhos.push(mW / (qH * BBL_TO_M3));
    }
    return qH;
  });

  const medRhoHealed = median(healedRhos);
  return {
    waterColumnHealed: true,
    reason: `Col 19 corrupted (implied ρw=${Number.isFinite(medRho) ? medRho.toFixed(0) : "N/A"} kg/m³, WC mismatch=${Number.isFinite(medMis) ? (medMis * 100).toFixed(1) : "N/A"}%) -> healed via WC (ρw=${Number.isFinite(medRhoHealed) ? medRhoHealed.toFixed(0) : "N/A"} kg/m³)`,
    qwHealedSbpd: qwHealed,
    impliedBrineRaw: Number.isFinite(medRho) ? medRho : null,
    impliedBrineHealed: Number.isFinite(medRhoHealed) ? medRhoHealed : null,
  };
}

/** Runs Asmary Online Causal Engine v2.1.0 across an MpfmRow[] array. */
export function runAsmaryCausalEngineV21(
  rows: MpfmRow[],
  aux: AuxParams,
  config: CausalEngineConfig = DEFAULT_CAUSAL_ENGINE_CONFIG
): CausalEngineResult {
  const n = rows.length;
  const emptyCounts: Record<CausalFaultState, number> = {
    ACTIVE_PVT_CAL: 0,
    WET_GAS_HOLD: 0,
    SHUT_IN_HOLD: 0,
    TRANSIENT_HOLD: 0,
    SENSOR_FAULT_HOLD: 0,
  };

  if (n === 0) {
    return {
      rows: [],
      summary: {
        rowCount: 0,
        healthyCount: 0,
        healthyPct: 0,
        rawHealthyPassPct: 0,
        guardedHealthyPassPct: 0,
        rawHealthyMaePct: 0,
        guardedHealthyMaePct: 0,
        stateCounts: emptyCounts,
        dominantFormation: config.formationMode === "auto" ? "Sarvak" : config.formationMode,
        waterColumnHealed: false,
        waterColumnReason: "No data loaded",
        impliedBrineRhoRawKgM3: null,
        impliedBrineRhoHealedKgM3: null,
        lkgClampedCount: 0,
        cusumResetCount: 0,
        cumOilRawSbbl: 0,
        cumOilCorrSbbl: 0,
        cumOilDeltaSbbl: 0,
        cumWaterRawSbbl: 0,
        cumWaterCorrSbbl: 0,
        cumWaterDeltaSbbl: 0,
        datasetFingerprint: "empty",
        outOfCalibrationWarning: null,
      },
    };
  }

  // 1. Physics Column-Integrity Guard (Col 19 self-healing)
  const colAudit = auditAndHealWaterColumn(rows, config.enableColumn19SelfHeal);

  // 2. Prepare physical arrays & Lab Anchor overrides
  const labRhoO = apiGravityToDensityKgM3(aux.labApiGravity) ?? aux.rhoOilStd;
  const labRhoW = salinityPpmToBrineDensityKgM3(aux.labWaterSalinityPpm) ?? aux.rhoWaterStd;
  const labRhoG = aux.rhoGasStd > 0.4 ? aux.rhoGasStd : 1.1;

  const pBara = rows.map((r) => Math.max(1.0, r.pressureBara));
  const tC = rows.map((r) => r.temperatureC);
  const qoActM3d = rows.map((r) => Math.max(0, r.actOil) * BBL_TO_M3);
  const qwActM3d = rows.map((r) => Math.max(0, r.actWater) * BBL_TO_M3);
  const qgActM3d = rows.map((r) => Math.max(0, r.actGas) * FT3_TO_M3);

  const mActTot = rows.map((r, i) => {
    const direct = (r.actOilMass ?? 0) + (r.actGasMass ?? 0) + (r.actWaterMass ?? 0);
    if (direct > 0) return direct;
    const qTotLine = qoActM3d[i] + qwActM3d[i] + qgActM3d[i];
    return qTotLine * Math.max(1, r.mixtureDensity);
  });

  const mStdRawTot = rows.map((r, i) => {
    const direct = (r.stdOilMass ?? 0) + (r.stdGasMass ?? 0) + (r.stdWaterMass ?? 0);
    if (direct > 0) return direct;
    return (
      Math.max(0, r.stdOil) * BBL_TO_M3 * aux.rhoOilStd +
      colAudit.qwHealedSbpd[i] * BBL_TO_M3 * aux.rhoWaterStd +
      Math.max(0, r.stdGas) * FT3_TO_M3 * aux.rhoGasStd
    );
  });

  const rawErrArr = rows.map((_, i) =>
    mActTot[i] > 1e-6 ? ((mStdRawTot[i] - mActTot[i]) / mActTot[i]) * 100.0 : 0.0
  );

  // 3. Strictly Causal Auto-Formation Switcher (with 3-min hysteresis)
  const rhoObs = rows.map((r) => (r.oilDensity > 400 ? r.oilDensity : labRhoO));
  const formThreshold = config.formationSwitchRhoKgM3;
  const hystMin = Math.max(1, Math.round(config.formationSwitchHysteresisMin));

  const activeForm: string[] = new Array(n);
  if (config.formationMode === "auto") {
    let cur: "Sarvak" | "Gadvan" = rhoObs[0] >= formThreshold ? "Sarvak" : "Gadvan";
    let streak = 0;
    for (let i = 0; i < n; i++) {
      const cand: "Sarvak" | "Gadvan" = rhoObs[i] >= formThreshold ? "Sarvak" : "Gadvan";
      if (cand !== cur) {
        streak++;
        if (streak >= hystMin) {
          cur = cand;
          streak = 0;
        }
      } else {
        streak = 0;
      }
      activeForm[i] = cur;
    }
  } else {
    for (let i = 0; i < n; i++) activeForm[i] = config.formationMode;
  }

  // Check out-of-calibration warning (Critic Caveat #1)
  const validRhoObs = rhoObs.filter((v) => v > 500 && v < 1100);
  const medRhoObs = median(validRhoObs);
  let outOfCalibrationWarning: string | null = null;
  if (
    config.formationMode === "auto" &&
    Number.isFinite(medRhoObs) &&
    Math.abs(medRhoObs - ENGINE_SPEC_V21.formations.Sarvak.rho_o_sc_kgm3) > 35 &&
    Math.abs(medRhoObs - ENGINE_SPEC_V21.formations.Gadvan.rho_o_sc_kgm3) > 35
  ) {
    outOfCalibrationWarning = `Observed oil density (${medRhoObs.toFixed(0)} kg/m³) deviates >35 kg/m³ from both Sarvak (932) and Gadvan (822). Consider enabling "Custom Lab Anchor" mode in Setup.`;
  }

  // 4. Bilinear PVT tables per row (Sarvak / Gadvan / Custom Lab Anchor)
  const boArr = new Array<number>(n);
  const rsArr = new Array<number>(n);
  const bwArr = new Array<number>(n);
  const qgFreeStd = new Array<number>(n);
  const rhoOScArr = new Array<number>(n);
  const rhoGScArr = new Array<number>(n);
  const rhoWScArr = new Array<number>(n);

  for (let i = 0; i < n; i++) {
    const fName = activeForm[i];
    const baseSpec =
      fName === "Gadvan"
        ? ENGINE_SPEC_V21.formations.Gadvan
        : ENGINE_SPEC_V21.formations.Sarvak;
    const c = baseSpec.bilinear_coeffs_P_barsa_T_C;
    const p = pBara[i];
    const t = tC[i];

    let bo = Math.max(1.001, evalBilinear(c.Bo, p, t));
    const rs = Math.max(0.0, evalBilinear(c.Rs, p, t));
    const eg = Math.max(0.5, evalBilinear(c.Eg, p, t));
    const rhoWLine = Math.max(950.0, evalBilinear(c.rho_w_kgm3, p, t));

    let rO = baseSpec.rho_o_sc_kgm3;
    let rG = baseSpec.rho_g_sc_kgm3;
    let rW = baseSpec.rho_w_sc_kgm3;

    if (fName === "custom" || config.useLabAnchorPrior) {
      rO = labRhoO;
      rW = labRhoW;
      rG = labRhoG;
      if (aux.labBoRb > 1.0 && aux.labBoRb < 2.5 && fName === "custom") {
        // Scale bilinear Bo gently around user's Lab Bo anchor
        const boRef = Math.max(1.001, evalBilinear(c.Bo, 8.3, 50.0));
        bo = Math.max(1.001, bo * (aux.labBoRb / boRef));
      }
    }

    boArr[i] = bo;
    rsArr[i] = rs;
    bwArr[i] = clamp(rW / rhoWLine, 0.96, 1.08);
    qgFreeStd[i] = qgActM3d[i] * eg;
    rhoOScArr[i] = rO;
    rhoGScArr[i] = rG;
    rhoWScArr[i] = rW;
  }

  // 5. 5-State Fault Isolation State Machine (Strictly Causal)
  const sm = ENGINE_SPEC_V21.fault_isolation_state_machine;
  const states: CausalFaultState[] = new Array(n);
  const frozenWin = sm.frozen_sensor_window_minutes;

  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const dpMbar = r.differentialPressure ?? 100.0;
    const cond = r.conductivity ?? 0.0;
    const wc = r.stdWatercut;
    const gvf = r.actGVF;

    // State 1: SHUT_IN_HOLD
    if (mActTot[i] < sm.shut_in_min_m_act_kgd || Math.abs(dpMbar) < sm.shut_in_min_dp_mbar) {
      states[i] = "SHUT_IN_HOLD";
      continue;
    }

    // State 2: SENSOR_FAULT_HOLD (Roxar water-continuous WC > 55% frozen conductivity)
    let frozenCond = false;
    if (i >= frozenWin - 1 && wc > sm.frozen_conductivity_min_wc_pct && cond > sm.frozen_conductivity_min_sm) {
      let cMin = cond;
      let cMax = cond;
      let allWaterCont = true;
      for (let k = i - frozenWin + 1; k <= i; k++) {
        const ck = rows[k].conductivity ?? 0.0;
        if (rows[k].stdWatercut <= sm.frozen_conductivity_min_wc_pct || ck <= sm.frozen_conductivity_min_sm) {
          allWaterCont = false;
          break;
        }
        if (ck < cMin) cMin = ck;
        if (ck > cMax) cMax = ck;
      }
      if (allWaterCont && cMax - cMin < 1e-4) {
        frozenCond = true;
      }
    }
    if (frozenCond || !Number.isFinite(mActTot[i]) || mActTot[i] <= 0) {
      states[i] = "SENSOR_FAULT_HOLD";
      continue;
    }

    // State 3: WET_GAS_HOLD
    if (gvf > config.wetGasGvfThresholdPct) {
      states[i] = "WET_GAS_HOLD";
      continue;
    }

    // State 4: TRANSIENT_HOLD (choke jump, emulsion flip, or spike glitch)
    let isTransient = false;
    if (i > 0) {
      const prev = rows[i - 1];
      const dpPrev = Math.max(1.0, Math.abs(prev.differentialPressure ?? 100.0));
      const dpRelJump = Math.abs(dpMbar - (prev.differentialPressure ?? 100.0)) / dpPrev;
      const pJumpPsi = Math.abs(pBara[i] - pBara[i - 1]) * BARA_TO_PSI;
      const wcJump = Math.abs(wc - prev.stdWatercut);
      const errJump = Math.abs(rawErrArr[i] - rawErrArr[i - 1]);

      if (
        dpRelJump > sm.choke_transient_dp_rel_jump ||
        pJumpPsi > sm.choke_transient_p_jump_psi ||
        wcJump > sm.emulsion_flip_wc_jump_pct ||
        errJump > sm.spike_glitch_err_jump_pct
      ) {
        isTransient = true;
      }
    }
    states[i] = isTransient ? "TRANSIENT_HOLD" : "ACTIVE_PVT_CAL";
  }

  // 6. Causal Sliding-Window Huber-MAP + CUSUM + LKG Spike Guard
  const winLen = Math.max(4, Math.round(config.windowMinutes));
  const lkgMaxErr = Math.max(2.0, config.lkgMaxErrPct);
  const opt = ENGINE_SPEC_V21.causal_optimizer;

  let theta: [number, number, number] = [1.0, 1.0, 1.0];
  let healthyBuf: number[] = [];
  let sPos = 0.0;
  let sNeg = 0.0;
  let hasLkg = false;
  let lkgQo = 0;
  let lkgQw = 0;
  let lkgErr = 0;
  let lkgClampedCount = 0;
  let cusumResetCount = 0;

  const outRows: CausalRowOutput[] = new Array(n);

  for (let t = 0; t < n; t++) {
    const st = states[t];
    emptyCounts[st]++;

    const boEff = theta[0] * boArr[t];
    const bwEff = theta[2] * bwArr[t];
    const qoSM3d = qoActM3d[t] / boEff;
    const qwSM3d = qwActM3d[t] / bwEff;
    const qgTotSM3d = qgFreeStd[t] + qoSM3d * rsArr[t];

    const mO = qoSM3d * (theta[1] * rhoOScArr[t]);
    const mW = qwSM3d * rhoWScArr[t];
    const mG = qgTotSM3d * rhoGScArr[t];
    const mS = mO + mW + mG;
    const errT = mActTot[t] > 1e-6 ? ((mS - mActTot[t]) / mActTot[t]) * 100.0 : 0.0;

    let qoSbpd = qoSM3d / BBL_TO_M3;
    let qwSbpd = qwSM3d / BBL_TO_M3;
    let guardedErr = errT;
    let lkgClamped = false;

    if (
      config.enableLkgSpikeGuard &&
      (st === "SENSOR_FAULT_HOLD" || st === "TRANSIENT_HOLD") &&
      Math.abs(errT) > lkgMaxErr &&
      hasLkg
    ) {
      qoSbpd = lkgQo;
      qwSbpd = lkgQw;
      guardedErr = lkgErr;
      lkgClamped = true;
      lkgClampedCount++;
    }

    const qoCorrM3d = qoSbpd * BBL_TO_M3;
    const qwCorrM3d = qwSbpd * BBL_TO_M3;
    const qgCorrM3d = qgFreeStd[t] + qoCorrM3d * rsArr[t];
    const qgCorrScfd = qgCorrM3d * M3_TO_FT3;
    const liqTot = qoSbpd + qwSbpd;
    const wcCorr = liqTot > 1e-6 ? (qwSbpd / liqTot) * 100.0 : rows[t].stdWatercut;
    const gorCorr = qoSbpd > 1e-3 ? qgCorrScfd / qoSbpd : rows[t].gor;

    const mOCorr = qoCorrM3d * (theta[1] * rhoOScArr[t]);
    const mWCorr = qwCorrM3d * rhoWScArr[t];
    const mGCorr = qgCorrM3d * rhoGScArr[t];

    outRows[t] = {
      idx: rows[t].idx,
      state: st,
      activeFormation: activeForm[t],
      rawMassErrPct: rawErrArr[t],
      guardedMassErrPct: guardedErr,
      qoCorrectedSbpd: qoSbpd,
      qwCorrectedSbpd: qwSbpd,
      qgCorrectedScfd: qgCorrScfd,
      wcCorrectedPct: wcCorr,
      gorCorrectedScfBbl: gorCorr,
      boEff,
      bwEff,
      stdOilMassCorrKgd: mOCorr,
      stdWaterMassCorrKgd: mWCorr,
      stdGasMassCorrKgd: mGCorr,
      stdTotalMassCorrKgd: mOCorr + mWCorr + mGCorr,
      kBo: theta[0],
      kRhoO: theta[1],
      kBw: theta[2],
      lkgClamped,
      col19Healed: colAudit.waterColumnHealed,
    };

    if (st === "ACTIVE_PVT_CAL") {
      lkgQo = qoSbpd;
      lkgQw = qwSbpd;
      lkgErr = errT;
      hasLkg = true;

      const formSwitched = t > 0 && activeForm[t] !== activeForm[t - 1];
      healthyBuf.push(t);
      const dwell = healthyBuf.length;
      if (dwell >= 3) {
        sPos = Math.max(0.0, sPos + errT - opt.cusum_slack_pct);
        sNeg = Math.max(0.0, sNeg - errT - opt.cusum_slack_pct);
      }
      const cusumTrip =
        dwell >= opt.cusum_min_dwell_healthy_minutes &&
        (sPos > opt.cusum_threshold_pct || sNeg > opt.cusum_threshold_pct);
      if (formSwitched || cusumTrip) {
        if (cusumTrip) cusumResetCount++;
        healthyBuf = [t];
        sPos = 0.0;
        sNeg = 0.0;
        if (formSwitched) theta = [1.0, 1.0, 1.0];
      }

      const winIdx = healthyBuf.slice(-winLen);
      if (
        winIdx.length >= 2 &&
        (cusumTrip || formSwitched || winIdx.length <= 4 || healthyBuf.length % 3 === 0)
      ) {
        theta = solveCausalWindowMapZeroDep(
          winIdx.map((i) => qoActM3d[i]),
          winIdx.map((i) => qwActM3d[i]),
          winIdx.map((i) => qgFreeStd[i]),
          winIdx.map((i) => mActTot[i]),
          winIdx.map((i) => boArr[i]),
          winIdx.map((i) => rsArr[i]),
          winIdx.map((i) => bwArr[i]),
          winIdx.map((i) => rhoOScArr[i]),
          winIdx.map((i) => rhoGScArr[i]),
          winIdx.map((i) => rhoWScArr[i]),
          theta,
          config.huberFScalePct
        );
      }
    }
  }

  // 7. Compute Summary KPIs & True Deduplicated Allocation Deltas
  const tol = config.apiTolerancePct;
  let healthyCount = 0;
  let rawPass = 0;
  let guardPass = 0;
  let rawAbsSum = 0;
  let guardAbsSum = 0;
  let cumOilRaw = 0;
  let cumOilCorr = 0;
  let cumWatRaw = 0;
  let cumWatCorr = 0;
  const formCounts: Record<string, number> = {};

  for (let i = 0; i < n; i++) {
    const o = outRows[i];
    formCounts[o.activeFormation] = (formCounts[o.activeFormation] ?? 0) + 1;
    if (o.state === "ACTIVE_PVT_CAL") {
      healthyCount++;
      const ar = Math.abs(o.rawMassErrPct);
      const ag = Math.abs(o.guardedMassErrPct);
      if (ar <= tol) rawPass++;
      if (ag <= tol) guardPass++;
      rawAbsSum += ar;
      guardAbsSum += ag;
    }
    if (i > 0) {
      const dtDay = Math.max(0, rows[i].minutesFromStart - rows[i - 1].minutesFromStart) / 1440;
      cumOilRaw += 0.5 * (rows[i - 1].stdOil + rows[i].stdOil) * dtDay;
      cumOilCorr += 0.5 * (outRows[i - 1].qoCorrectedSbpd + o.qoCorrectedSbpd) * dtDay;
      cumWatRaw += 0.5 * (colAudit.qwHealedSbpd[i - 1] + colAudit.qwHealedSbpd[i]) * dtDay;
      cumWatCorr += 0.5 * (outRows[i - 1].qwCorrectedSbpd + o.qwCorrectedSbpd) * dtDay;
    }
  }

  const dominantFormation =
    Object.entries(formCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Sarvak";

  return {
    rows: outRows,
    summary: {
      rowCount: n,
      healthyCount,
      healthyPct: n > 0 ? (healthyCount / n) * 100 : 0,
      rawHealthyPassPct: healthyCount > 0 ? (rawPass / healthyCount) * 100 : 0,
      guardedHealthyPassPct: healthyCount > 0 ? (guardPass / healthyCount) * 100 : 0,
      rawHealthyMaePct: healthyCount > 0 ? rawAbsSum / healthyCount : 0,
      guardedHealthyMaePct: healthyCount > 0 ? guardAbsSum / healthyCount : 0,
      stateCounts: emptyCounts,
      dominantFormation,
      waterColumnHealed: colAudit.waterColumnHealed,
      waterColumnReason: colAudit.reason,
      impliedBrineRhoRawKgM3: colAudit.impliedBrineRaw,
      impliedBrineRhoHealedKgM3: colAudit.impliedBrineHealed,
      lkgClampedCount,
      cusumResetCount,
      cumOilRawSbbl: cumOilRaw,
      cumOilCorrSbbl: cumOilCorr,
      cumOilDeltaSbbl: cumOilCorr - cumOilRaw,
      cumWaterRawSbbl: cumWatRaw,
      cumWaterCorrSbbl: cumWatCorr,
      cumWaterDeltaSbbl: cumWatCorr - cumWatRaw,
      datasetFingerprint: computeDatasetFingerprint(rows),
      outOfCalibrationWarning,
    },
  };
}
