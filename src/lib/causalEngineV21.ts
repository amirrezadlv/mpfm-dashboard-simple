/**
 * Asmary Field Services - Zero-Bias Online MPFM-PVT Self-Healing Causal Engine (v2.2.0)
 *
 * Upgraded from v2.1.0 to eliminate regional field bias (Sarvak/Gadvan hardcoding):
 * 1. DEFAULT "universal" mode: Field-agnostic Standing (1947) Bo/Rs + Sutton/Papay real-gas Z/Eg
 *    + McCain Bw(P,T), continuously valid from 10° to 60° API and 0 to 300,000 ppm brine,
 *    with causal self-calibrating fluid inference (API, gas SG, brine density) from healthy telemetry.
 * 2. "lab_anchored" mode: Locks user's Setup Lab Test Data (API, Salinity, Lab Bo, Lab GOR)
 *    directly into universal thermodynamics with zero regional EOS leakage.
 * 3. Opt-in Regional Presets ("Sarvak", "Gadvan"): Strictly optional, never forced as default.
 * 4. Hardened Engineering QC:
 *    - Mass-balance error sign & denominator strictly aligned with pvt.ts: (mAct - mStd) / mStd * 100
 *    - True elapsed-minutes (`minutesFromStart`) for sliding windows, frozen-sensor lookback, & CUSUM dwell
 *    - Low-WC false-positive guard on Col 19 water self-healing
 *    - Full NaN / invalid-Date / partial-mass / dP-unit / LKG-gas-consistency protection
 *    - Subset summary aggregator (`summarizeCausalSubset`) for Brush & Time-Window parity
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import type { AuxParams, CausalEngineConfig, CausalEngineVersion, CausalFaultState, EngineV41StatusBadge, MpfmRow } from "../types";
import { apiGravityToDensityKgM3, salinityPpmToBrineDensityKgM3 } from "./pvt";
import { BBL_TO_M3, FT3_TO_M3 } from "./units";

const M3_TO_FT3 = 1 / FT3_TO_M3;
const BARA_TO_PSI = 14.5037738;
const SCF_BBL_TO_SM3_SM3 = 0.178107606679;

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

export const ENGINE_SPEC_V22 = {
  schema_version: "2.2.0",
  api_mpms_20_3_tolerance_pct: 1.5,
  column_integrity_guard: {
    brine_rho_w_sc_min_kgm3: 980.0,
    brine_rho_w_sc_max_kgm3: 1280.0,
    max_col19_vs_wc_rel_mismatch: 0.25,
    min_col19_abs_mismatch_sbpd: 10.0,
  },
  fault_isolation_state_machine: {
    shut_in_min_m_act_kgd: 100.0,
    shut_in_min_dp_mbar: 40.0,
    frozen_sensor_window_minutes: 15.0,
    frozen_conductivity_min_wc_pct: 55.0,
    frozen_conductivity_min_sm: 0.05,
    emulsion_flip_wc_jump_pct: 25.0,
    spike_glitch_err_jump_pct: 4.5,
    choke_transient_dp_rel_jump: 0.25,
    choke_transient_p_jump_psi: 8.0,
    lkg_spike_guard_max_err_pct: 10.0,
  },
  causal_optimizer: {
    window_minutes: 15.0,
    huber_f_scale_pct: 1.5,
    max_irls_iterations: 8,
    cusum_slack_pct: 0.8,
    cusum_threshold_pct: 4.5,
    cusum_min_dwell_healthy_minutes: 6.0,
    theta_bounds: {
      k_bo: [0.78, 1.25] as [number, number],
      k_rho_o: [0.85, 1.15] as [number, number],
      k_bw: [0.85, 1.15] as [number, number],
    },
    prior_sigma: {
      k_bo: 0.08,
      k_rho_o: 0.03,
      k_bw: 0.05,
    },
  },
  /** Opt-in regional EOS presets (never used unless explicitly selected by engineer). */
  regional_presets: {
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
  formationMode: "universal",
  useLabAnchorPrior: false,
  enableColumn19SelfHeal: true,
  enableLkgSpikeGuard: true,
  windowMinutes: 15,
  huberFScalePct: 1.5,
  lkgMaxErrPct: 10.0,
  apiTolerancePct: 1.5,
  engineVersion: "v4.1",
  corrModel: "standing",
  yH2s: 0.0,
  yCo2: 0.0,
};

export interface CausalRowOutput {
  idx: number;
  state: CausalFaultState;
  activeFluidBasis: string;
  /** (mAct - mStdRaw) / mStdRaw * 100 — aligned with pvt.ts massBalanceErrorPct */
  rawMassErrPct: number;
  /** (mAct - mStdCorr) / mStdCorr * 100 — aligned with pvt.ts massBalanceErrorPct */
  guardedMassErrPct: number;
  qoCorrectedSbpd: number;
  qwHealedSbpd: number;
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
  // Optional Engine v4.1.0 Production-Guarded diagnostics & 90% credible intervals
  engineVersion?: CausalEngineVersion;
  statusBadge?: EngineV41StatusBadge;
  regimeStatus?: string;
  kRs?: number;
  kEg?: number;
  kBoRes?: number;
  qoP05Sbpd?: number;
  qoP95Sbpd?: number;
  qoCi90Pct?: number;
  qgP05Scfd?: number;
  qgP95Scfd?: number;
  qgCi90Pct?: number;
  qwCi90Pct?: number;
  gasDensityMismatchPct?: number | null;
  gasDensityGuardFlag?: boolean;
  phaseLagMismatchPct?: number | null;
  warnings?: string[];
}

export interface InferredFluidProfile {
  sourceLabel: string;
  apiGravity: number;
  gasSg: number;
  rhoOilScKgM3: number;
  rhoWaterScKgM3: number;
  rhoGasScKgM3: number;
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
  dominantFluidBasis: string;
  fluidProfile: InferredFluidProfile;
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
  cumWaterHealedSbbl: number;
  cumWaterCorrSbbl: number;
  cumWaterDeltaSbbl: number;
  cumGasRawMscf: number;
  cumGasCorrMscf: number;
  cumGasDeltaMscf: number;
  datasetFingerprint: string;
  outOfCalibrationWarning: string | null;
  // Optional Engine v4.1.0 Production-Guarded summary telemetry
  engineVersion?: CausalEngineVersion;
  wetGasCount?: number;
  transientHoldCount?: number;
  gasDensityGuardCount?: number;
  boundHitCount?: number;
  avgGasCi90Pct?: number;
  avgOilCi90Pct?: number;
  overallStatusBadge?: EngineV41StatusBadge;
}

export interface CausalEngineResult {
  rows: CausalRowOutput[];
  summary: CausalEngineSummary;
}

function safeFinite(v: number | null | undefined, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function safeIso(d: Date): string {
  return d instanceof Date && Number.isFinite(d.getTime()) ? d.toISOString() : "1970-01-01T00:00:00.000Z";
}

function evalBilinear(c: [number, number, number, number], p: number, t: number): number {
  return c[0] + c[1] * p + c[2] * t + c[3] * p * t;
}

function median(vals: number[]): number {
  const clean = vals.filter((v) => Number.isFinite(v));
  if (clean.length === 0) return Number.NaN;
  clean.sort((a, b) => a - b);
  const m = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? clean[m] : 0.5 * (clean[m - 1] + clean[m]);
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
}

function densityKgM3ToApi(rhoKgM3: number): number {
  const sg = clamp(rhoKgM3 / 999.016, 0.65, 1.06);
  return 141.5 / sg - 131.5;
}

/**
 * Field-agnostic Universal Black-Oil PVT evaluator:
 * - Standing (1947) Rs and Bo
 * - Sutton (1985) pseudocritical + Papay (1968) Z-factor -> Eg = (P/Psc)(Tsc/T)/Z
 * - McCain (1990) brine formation volume factor Bw(P, T)
 */
export function evalUniversalBlackOilPvt(
  pBara: number,
  tC: number,
  apiGravity: number,
  gasSg: number,
  rhoWScKgM3: number,
  labBoOverride?: number,
  labGorScfBbl?: number
): { bo: number; rsSm3Sm3: number; eg: number; bw: number; rhoOSc: number; rhoGSc: number; rhoWSc: number } {
  const pPsia = Math.max(14.7, pBara * BARA_TO_PSI);
  const tF = clamp(tC, -10, 220) * 1.8 + 32.0;
  const tR = tF + 459.67;

  const api = clamp(apiGravity, 8.0, 65.0);
  const sgG = clamp(gasSg, 0.55, 1.4);
  const sgO = 141.5 / (api + 131.5);
  const rhoOSc = sgO * 999.016;
  const rhoGSc = sgG * 1.225;
  const rhoWSc = clamp(rhoWScKgM3, 985.0, 1280.0);

  // Standing (1947) solution GOR (scf/stb) & oil FVF Bo (rb/stb)
  const x = 0.0125 * api - 0.00091 * tF;
  let rsScfStb = sgG * Math.pow(Math.max(0.01, (pPsia / 18.2 + 1.4) * Math.pow(10, x)), 1.2048);
  if (typeof labGorScfBbl === "number" && Number.isFinite(labGorScfBbl) && labGorScfBbl > 0) {
    // Cap dissolved gas so Rs never exceeds total producing lab GOR
    rsScfStb = Math.min(rsScfStb, labGorScfBbl);
  }
  const rsSm3Sm3 = Math.max(0.0, rsScfStb * SCF_BBL_TO_SM3_SM3);
  const f = rsScfStb * Math.sqrt(sgG / sgO) + 1.25 * tF;
  let bo = clamp(0.9759 + 0.00012 * Math.pow(Math.max(1.0, f), 1.2), 1.005, 2.5);

  if (typeof labBoOverride === "number" && Number.isFinite(labBoOverride) && labBoOverride > 1.001 && labBoOverride < 2.5) {
    bo = clamp(labBoOverride, 1.005, 2.5);
  }

  // Sutton (1985) pseudocritical + Papay (1968) Z-factor
  const pPc = Math.max(200, 756.8 - 131.0 * sgG - 3.6 * sgG * sgG);
  const tPc = Math.max(200, 169.2 + 349.5 * sgG - 74.0 * sgG * sgG);
  const pPr = clamp(pPsia / pPc, 0.01, 15.0);
  const tPr = clamp(tR / tPc, 1.05, 4.0);
  const z = clamp(
    1.0 - (3.52 * pPr) / Math.pow(10, 0.9813 * tPr) + (0.274 * pPr * pPr) / Math.pow(10, 0.8157 * tPr),
    0.35,
    1.35
  );
  const eg = clamp((pPsia / 14.6959) * (519.67 / tR) / z, 0.5, 600.0);

  // McCain (1990) brine FVF Bw(P, T) — purely relative to well's own rhoWSc (never divides by Sarvak brine!)
  const dT = tF - 60.0;
  const dVwT = -1.0001e-2 + 1.33391e-4 * tF + 5.50654e-7 * tF * tF;
  const dVwP = (-1.95301e-9 * pPsia * tF) - (1.72834e-13 * pPsia * pPsia * tF) - (3.58922e-7 * pPsia) - (2.25341e-10 * pPsia * pPsia);
  const bwRaw = (1.0 + dVwP) * (1.0 + dVwT);
  const bw = Number.isFinite(bwRaw) ? clamp(bwRaw, 0.99, 1.08) : clamp(1.0 + 1.2e-4 * dT, 0.99, 1.08);

  return { bo, rsSm3Sm3, eg, bw, rhoOSc, rhoGSc, rhoWSc };
}

/**
 * Self-calibrating causal fluid profile inference from dataset telemetry (zero hardcoded fields).
 * Uses implied standard densities (`stdMass / stdVol`) when available, falling back to
 * line-density + thermal/shrinkage inversion, then user Setup `aux` defaults.
 */
export function inferFieldAgnosticFluidProfile(
  rows: MpfmRow[],
  qwHealedSbpd: number[],
  aux: AuxParams,
  config: CausalEngineConfig
): InferredFluidProfile {
  const labRhoO = apiGravityToDensityKgM3(aux.labApiGravity) ?? aux.rhoOilStd;
  const labRhoW = salinityPpmToBrineDensityKgM3(aux.labWaterSalinityPpm) ?? aux.rhoWaterStd;
  const labRhoG = aux.rhoGasStd > 0.5 && aux.rhoGasStd < 1.8 ? aux.rhoGasStd : 0.95;

  if (config.formationMode === "Sarvak" || config.formationMode === "Gadvan") {
    const p = ENGINE_SPEC_V22.regional_presets[config.formationMode];
    const rO = config.useLabAnchorPrior ? labRhoO : p.rho_o_sc_kgm3;
    const rW = config.useLabAnchorPrior ? labRhoW : p.rho_w_sc_kgm3;
    const rG = config.useLabAnchorPrior ? labRhoG : p.rho_g_sc_kgm3;
    return {
      sourceLabel: config.useLabAnchorPrior ? `Preset: ${config.formationMode} + Lab ρ` : `Preset: ${config.formationMode}`,
      apiGravity: densityKgM3ToApi(rO),
      gasSg: clamp(rG / 1.225, 0.55, 1.35),
      rhoOilScKgM3: rO,
      rhoWaterScKgM3: rW,
      rhoGasScKgM3: rG,
    };
  }

  if (config.formationMode === "lab_anchored") {
    const api = clamp(aux.labApiGravity > 5 ? aux.labApiGravity : densityKgM3ToApi(labRhoO), 8, 65);
    const rO = apiGravityToDensityKgM3(api) ?? labRhoO;
    return {
      sourceLabel: "Lab-Anchored Universal",
      apiGravity: api,
      gasSg: clamp(labRhoG / 1.225, 0.55, 1.35),
      rhoOilScKgM3: rO,
      rhoWaterScKgM3: clamp(labRhoW, 985, 1280),
      rhoGasScKgM3: labRhoG,
    };
  }

  // DEFAULT: "universal" (Auto-Fluid Inference from well telemetry — zero regional bias!)
  const impliedRhoO: number[] = [];
  const impliedRhoW: number[] = [];
  const impliedRhoG: number[] = [];
  const lineRhoOEstSc: number[] = [];
  const lineRhoWEstSc: number[] = [];

  // Pass 1: collect direct mass/vol ratios for oil, water, and gas
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const qo = safeFinite(r.stdOil, 0);
    const qw = safeFinite(qwHealedSbpd[i], 0);
    const qg = safeFinite(r.stdGas, 0);
    const mO = safeFinite(r.stdOilMass, 0);
    const mW = safeFinite(r.stdWaterMass, 0);
    const mG = safeFinite(r.stdGasMass, 0);

    if (mO > 50 && qo > 5) {
      const ro = mO / (qo * BBL_TO_M3);
      if (ro > 680 && ro < 1040) impliedRhoO.push(ro);
    }
    if (mW > 50 && qw > 5) {
      const rw = mW / (qw * BBL_TO_M3);
      if (rw > 985 && rw < 1280) impliedRhoW.push(rw);
    }
    if (mG > 5 && qg > 500) {
      const rg = mG / (qg * FT3_TO_M3);
      if (rg > 0.65 && rg < 1.65) impliedRhoG.push(rg);
    }
    if (r.waterDensity > 970 && r.waterDensity < 1280) {
      lineRhoWEstSc.push(r.waterDensity * (1.0 + Math.max(0, r.temperatureC - 15) * 0.0003));
    }
  }

  const medRhoG = median(impliedRhoG);
  const provisionalGasSg = clamp((Number.isFinite(medRhoG) ? medRhoG : labRhoG) / 1.225, 0.55, 1.35);

  // Pass 2: thermodynamic line-density -> stock-tank inversion:
  // rho_o_sc = rho_o_line * Bo - Rs * rho_g_sc (3 fixed-point Standing iterations, independent of biased stdOil)
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.oilDensity > 580 && r.oilDensity < 1030) {
      const pB = Math.max(1.0, safeFinite(r.pressureBara, 10.0));
      const tC = safeFinite(r.temperatureC, 45.0);
      let rhoEst = clamp(r.oilDensity * 1.05, 680, 1020);
      for (let it = 0; it < 3; it++) {
        const apiEst = clamp(densityKgM3ToApi(rhoEst), 8.0, 65.0);
        const u = evalUniversalBlackOilPvt(pB, tC, apiEst, provisionalGasSg, 1050);
        rhoEst = clamp(r.oilDensity * u.bo - u.rsSm3Sm3 * u.rhoGSc, 680, 1040);
      }
      if (rhoEst > 680 && rhoEst < 1040) lineRhoOEstSc.push(rhoEst);
    }
  }

  const medRhoO = median(impliedRhoO);
  const medLineRhoO = median(lineRhoOEstSc);
  const medRhoW = median(impliedRhoW);
  const medLineRhoW = median(lineRhoWEstSc);

  const rhoOSc = config.useLabAnchorPrior
    ? labRhoO
    : Number.isFinite(medRhoO)
      ? medRhoO
      : Number.isFinite(medLineRhoO)
        ? medLineRhoO
        : labRhoO;

  const rhoWSc = config.useLabAnchorPrior
    ? labRhoW
    : Number.isFinite(medRhoW)
      ? medRhoW
      : Number.isFinite(medLineRhoW)
        ? clamp(medLineRhoW, 990, 1280)
        : labRhoW;

  const rhoGSc = config.useLabAnchorPrior
    ? labRhoG
    : Number.isFinite(medRhoG)
      ? medRhoG
      : labRhoG;

  const api = clamp(densityKgM3ToApi(rhoOSc), 8.0, 65.0);
  const gasSg = clamp(rhoGSc / 1.225, 0.55, 1.35);

  return {
    sourceLabel: config.useLabAnchorPrior ? "Universal + Lab ρ" : "Universal Auto",
    apiGravity: api,
    gasSg,
    rhoOilScKgM3: rhoOSc,
    rhoWaterScKgM3: rhoWSc,
    rhoGasScKgM3: rhoGSc,
  };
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
  const bounds = ENGINE_SPEC_V22.causal_optimizer.theta_bounds;
  const lb = [bounds.k_bo[0], bounds.k_rho_o[0], bounds.k_bw[0]];
  const ub = [bounds.k_bo[1], bounds.k_rho_o[1], bounds.k_bw[1]];
  const sig = ENGINE_SPEC_V22.causal_optimizer.prior_sigma;
  const priW = [
    1.0 / (sig.k_bo * sig.k_bo),
    1.0 / (sig.k_rho_o * sig.k_rho_o),
    1.0 / (sig.k_bw * sig.k_bw),
  ];
  const fScale = Math.max(0.25, safeFinite(huberFScalePct, 1.5));
  const maxIter = ENGINE_SPEC_V22.causal_optimizer.max_irls_iterations;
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
      const mA = Math.max(safeFinite(mAct[i], 0), 1e-6);
      const qoS = safeFinite(qoAct[i], 0) / (th[0] * bo[i]);
      const qwS = safeFinite(qwAct[i], 0) / (th[2] * bw[i]);
      const mO = qoS * (th[1] * rhoO[i]);
      const mGd = qoS * rs[i] * rhoG[i];
      const mGf = safeFinite(qgFree[i], 0) * rhoG[i];
      const mW = qwS * rhoW[i];
      const mS = Math.max(mO + mGd + mGf + mW, 1e-6);
      // IRLS objective residual r = (mS - mA) / mA * 100 (Jacobian signs j0, j1, j2 match r directly)
      const r = ((mS - mA) / mA) * 100.0;
      const absR = Math.abs(r);
      const w = absR <= fScale ? 1.0 : fScale / absR;

      const j0 = (-(mO + mGd) / th[0] / mA) * 100.0;
      const j1 = (mO / th[1] / mA) * 100.0;
      const j2 = (-mW / th[2] / mA) * 100.0;
      if (!Number.isFinite(r) || !Number.isFinite(j0) || !Number.isFinite(j1) || !Number.isFinite(j2) || !Number.isFinite(mS)) {
        continue;
      }
      const J = [j0, j1, j2];
      for (let a = 0; a < 3; a++) {
        g[a] += w * J[a] * r;
        for (let b = 0; b < 3; b++) H[a][b] += w * J[a] * J[b];
      }
    }

    for (let a = 0; a < 3; a++) H[a][a] += 1e-8;
    const step = solve3x3(H, [-g[0], -g[1], -g[2]]);
    if (!step.every((v) => Number.isFinite(v))) break;

    const thNew: [number, number, number] = [
      clamp(th[0] + step[0], lb[0], ub[0]),
      clamp(th[1] + step[1], lb[1], ub[1]),
      clamp(th[2] + step[2], lb[2], ub[2]),
    ];
    if (!thNew.every((v) => Number.isFinite(v))) break;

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
    const token = `${safeIso(r.timestamp)}|${safeFinite(r.stdOil).toFixed(2)}|${safeFinite(r.pressureBara).toFixed(2)}|${safeFinite(r.stdWatercut).toFixed(2)}`;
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
 * with a low-WC false-positive floor so clean low-watercut logs are NEVER overwritten.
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
  const guard = ENGINE_SPEC_V22.column_integrity_guard;
  const qwRaw = rows.map((r) => Math.max(0, safeFinite(r.stdWater, 0)));
  const impliedRhos: number[] = [];
  const wcRelMismatches: number[] = [];
  const wcAbsMismatches: number[] = [];

  for (const r of rows) {
    const qRaw = Math.max(0, safeFinite(r.stdWater, 0));
    const qOil = Math.max(0, safeFinite(r.stdOil, 0));
    const wc = safeFinite(r.stdWatercut, 0);
    const mW = safeFinite(r.stdWaterMass, 0);

    if (mW > 50 && qRaw > 0.5) {
      impliedRhos.push(mW / (qRaw * BBL_TO_M3));
    }
    if (qOil > 5 && wc > 2 && wc < 95) {
      const qWc = (qOil * wc) / (100 - wc);
      wcRelMismatches.push(Math.abs(qRaw - qWc) / Math.max(qWc, 1.0));
      wcAbsMismatches.push(Math.abs(qRaw - qWc));
    }
  }

  const medRho = median(impliedRhos);
  const medRelMis = median(wcRelMismatches);
  const medAbsMis = median(wcAbsMismatches);

  const hasMassCheck = Number.isFinite(medRho);
  const rhoCorrupt =
    hasMassCheck &&
    (medRho < guard.brine_rho_w_sc_min_kgm3 || medRho > guard.brine_rho_w_sc_max_kgm3);
  const wcCorrupt =
    Number.isFinite(medRelMis) &&
    Number.isFinite(medAbsMis) &&
    medRelMis > guard.max_col19_vs_wc_rel_mismatch &&
    medAbsMis > guard.min_col19_abs_mismatch_sbpd;

  // Guard: If mass-derived brine density IS healthy (980..1280), do NOT overwrite clean water unless mismatch is extreme (>60%)
  const shouldHeal =
    enableSelfHeal &&
    (rhoCorrupt || (!hasMassCheck && wcCorrupt) || (wcCorrupt && Number.isFinite(medRelMis) && medRelMis > 0.6));

  if (!shouldHeal) {
    return {
      waterColumnHealed: false,
      reason: enableSelfHeal ? "OK (Column 19 passes brine density & WC physics)" : "Self-heal disabled by user",
      qwHealedSbpd: qwRaw,
      impliedBrineRaw: hasMassCheck ? medRho : null,
      impliedBrineHealed: hasMassCheck ? medRho : null,
    };
  }

  const healedRhos: number[] = [];
  const qwHealed = rows.map((r) => {
    const qOil = Math.max(0, safeFinite(r.stdOil, 0));
    const wc = clamp(safeFinite(r.stdWatercut, 0), 0, 99.9);
    const mW = safeFinite(r.stdWaterMass, 0);
    const rhoWLine = r.waterDensity > 950 && r.waterDensity < 1300 ? r.waterDensity : 1080.0;
    let qH = 0;
    if (wc < 95 && qOil > 0) {
      qH = (qOil * wc) / (100 - wc);
    } else if (mW > 0) {
      // Convert standard mass using estimated standard brine density (rhoWLine * Bw ~ 1.02)
      qH = mW / (rhoWLine * 1.02 * BBL_TO_M3);
    } else {
      qH = Math.max(0, safeFinite(r.stdWater, 0));
    }
    if (mW > 50 && qH > 0.5) {
      healedRhos.push(mW / (qH * BBL_TO_M3));
    }
    return qH;
  });

  const medRhoHealed = median(healedRhos);
  return {
    waterColumnHealed: true,
    reason: `Col 19 corrupted (implied ρw=${hasMassCheck ? medRho.toFixed(0) : "N/A"} kg/m³, WC mismatch=${Number.isFinite(medRelMis) ? (medRelMis * 100).toFixed(1) : "N/A"}%) → healed via WC (ρw=${Number.isFinite(medRhoHealed) ? medRhoHealed.toFixed(0) : "N/A"} kg/m³)`,
    qwHealedSbpd: qwHealed,
    impliedBrineRaw: hasMassCheck ? medRho : null,
    impliedBrineHealed: Number.isFinite(medRhoHealed) ? medRhoHealed : null,
  };
}

/** Symmetric paired mass total helper matching pvt.ts so partial mass columns never distort balance. */
function computeSymmetricMassTotals(
  r: MpfmRow,
  qwHealed: number,
  qoActM3d: number,
  qwActM3d: number,
  qgActM3d: number,
  rhoOSc: number,
  rhoWSc: number,
  rhoGSc: number
): { mActTot: number; mStdRawTot: number } {
  const hasOilPair = r.stdOilMass !== null && r.actOilMass !== null;
  const hasGasPair = r.stdGasMass !== null && r.actGasMass !== null;
  const hasWatPair = r.stdWaterMass !== null && r.actWaterMass !== null;

  if (hasOilPair || hasGasPair || hasWatPair) {
    const mStd =
      (hasOilPair ? safeFinite(r.stdOilMass, 0) : 0) +
      (hasGasPair ? safeFinite(r.stdGasMass, 0) : 0) +
      (hasWatPair ? safeFinite(r.stdWaterMass, 0) : 0);
    const mAct =
      (hasOilPair ? safeFinite(r.actOilMass, 0) : 0) +
      (hasGasPair ? safeFinite(r.actGasMass, 0) : 0) +
      (hasWatPair ? safeFinite(r.actWaterMass, 0) : 0);
    if (mAct > 0 && mStd > 0) {
      return { mActTot: mAct, mStdRawTot: mStd };
    }
  }

  const mStdFallback =
    Math.max(0, safeFinite(r.stdOil, 0)) * BBL_TO_M3 * rhoOSc +
    Math.max(0, qwHealed) * BBL_TO_M3 * rhoWSc +
    Math.max(0, safeFinite(r.stdGas, 0)) * FT3_TO_M3 * rhoGSc;
  const qTotLine = qoActM3d + qwActM3d + qgActM3d;
  const rhoMixObs = safeFinite(r.mixtureDensity, 0);
  let mActFallback = 0;
  if (rhoMixObs > 10) {
    mActFallback = qTotLine * rhoMixObs;
  } else {
    const rhoOLine = r.oilDensity > 400 && r.oilDensity < 1100 ? r.oilDensity : rhoOSc;
    const rhoWLine = r.waterDensity > 900 && r.waterDensity < 1300 ? r.waterDensity : rhoWSc;
    const rhoGLine = r.gasDensity > 0.5 && r.gasDensity < 500 ? r.gasDensity : rhoGSc * Math.max(1, safeFinite(r.pressureBara, 10));
    mActFallback = qoActM3d * rhoOLine + qwActM3d * rhoWLine + qgActM3d * rhoGLine;
  }
  return { mActTot: mActFallback, mStdRawTot: mStdFallback };
}

/** Empty/idle result returned with 0 ms overhead when Causal Engine toggle is OFF. */
export function createIdleCausalResult(config: CausalEngineConfig = DEFAULT_CAUSAL_ENGINE_CONFIG): CausalEngineResult {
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
      stateCounts: {
        ACTIVE_PVT_CAL: 0,
        WET_GAS_HOLD: 0,
        SHUT_IN_HOLD: 0,
        TRANSIENT_HOLD: 0,
        SENSOR_FAULT_HOLD: 0,
      },
      dominantFluidBasis: config.formationMode === "universal" ? "Universal Auto" : config.formationMode,
      fluidProfile: {
        sourceLabel: "Idle",
        apiGravity: 30,
        gasSg: 0.8,
        rhoOilScKgM3: 876,
        rhoWaterScKgM3: 1050,
        rhoGasScKgM3: 0.98,
      },
      waterColumnHealed: false,
      waterColumnReason: "Engine idle (toggle ON to run)",
      impliedBrineRhoRawKgM3: null,
      impliedBrineRhoHealedKgM3: null,
      lkgClampedCount: 0,
      cusumResetCount: 0,
      cumOilRawSbbl: 0,
      cumOilCorrSbbl: 0,
      cumOilDeltaSbbl: 0,
      cumWaterRawSbbl: 0,
      cumWaterHealedSbbl: 0,
      cumWaterCorrSbbl: 0,
      cumWaterDeltaSbbl: 0,
      cumGasRawMscf: 0,
      cumGasCorrMscf: 0,
      cumGasDeltaMscf: 0,
      datasetFingerprint: "idle",
      outOfCalibrationWarning: null,
    },
  };
}

/** Aggregates engine KPIs strictly over a filtered/brushed subset of rows. */
export function summarizeCausalSubset(
  subsetRows: MpfmRow[],
  causalByIdx: Map<number, CausalRowOutput>,
  baseSummary: CausalEngineSummary,
  apiTolerancePct: number
): CausalEngineSummary {
  if (subsetRows.length === 0 || causalByIdx.size === 0) return baseSummary;
  const counts: Record<CausalFaultState, number> = {
    ACTIVE_PVT_CAL: 0,
    WET_GAS_HOLD: 0,
    SHUT_IN_HOLD: 0,
    TRANSIENT_HOLD: 0,
    SENSOR_FAULT_HOLD: 0,
  };
  let healthyCount = 0;
  let rawPass = 0;
  let guardPass = 0;
  let rawAbsSum = 0;
  let guardAbsSum = 0;
  let lkgCount = 0;
  let cumOilRaw = 0;
  let cumOilCorr = 0;
  let cumWatRaw = 0;
  let cumWatHealed = 0;
  let cumWatCorr = 0;
  let cumGasRawMscf = 0;
  let cumGasCorrMscf = 0;
  let wetGasCount = 0;
  let transientHoldCount = 0;
  let gasDensityGuardCount = 0;
  let boundHitCount = 0;
  let gasCiSum = 0;
  let oilCiSum = 0;
  let ciCount = 0;

  let prevRow: MpfmRow | null = null;
  let prevOut: CausalRowOutput | null = null;
  for (const r of subsetRows) {
    const o = causalByIdx.get(r.idx);
    if (!o) continue;
    counts[o.state]++;
    if (o.lkgClamped) lkgCount++;
    if (o.gasDensityGuardFlag) gasDensityGuardCount++;
    if (o.state === "WET_GAS_HOLD") wetGasCount++;
    if (o.state === "TRANSIENT_HOLD") transientHoldCount++;
    if (o.warnings && o.warnings.includes("SOLVER_BOUND_HIT")) boundHitCount++;
    if (typeof o.qgCi90Pct === "number" && typeof o.qoCi90Pct === "number" && Number.isFinite(o.qgCi90Pct) && Number.isFinite(o.qoCi90Pct)) {
      gasCiSum += o.qgCi90Pct;
      oilCiSum += o.qoCi90Pct;
      ciCount++;
    }
    if (o.state === "ACTIVE_PVT_CAL") {
      healthyCount++;
      const ar = Math.abs(o.rawMassErrPct);
      const ag = Math.abs(o.guardedMassErrPct);
      if (ar <= apiTolerancePct) rawPass++;
      if (ag <= apiTolerancePct) guardPass++;
      rawAbsSum += ar;
      guardAbsSum += ag;
    }
    if (prevRow && prevOut) {
      const dtDay = Math.max(0, r.minutesFromStart - prevRow.minutesFromStart) / 1440;
      cumOilRaw += 0.5 * (safeFinite(prevRow.stdOil) + safeFinite(r.stdOil)) * dtDay;
      cumOilCorr += 0.5 * (prevOut.qoCorrectedSbpd + o.qoCorrectedSbpd) * dtDay;
      cumWatRaw += 0.5 * (safeFinite(prevRow.stdWater) + safeFinite(r.stdWater)) * dtDay;
      cumWatHealed += 0.5 * (prevOut.qwHealedSbpd + o.qwHealedSbpd) * dtDay;
      cumWatCorr += 0.5 * (prevOut.qwCorrectedSbpd + o.qwCorrectedSbpd) * dtDay;
      cumGasRawMscf += 0.5 * (safeFinite(prevRow.stdGas) + safeFinite(r.stdGas)) * dtDay / 1000.0;
      cumGasCorrMscf += 0.5 * (prevOut.qgCorrectedScfd + o.qgCorrectedScfd) * dtDay / 1000.0;
    }
    prevRow = r;
    prevOut = o;
  }

  const n = subsetRows.length;
  return {
    ...baseSummary,
    rowCount: n,
    healthyCount,
    healthyPct: n > 0 ? (healthyCount / n) * 100 : 0,
    rawHealthyPassPct: healthyCount > 0 ? (rawPass / healthyCount) * 100 : 0,
    guardedHealthyPassPct: healthyCount > 0 ? (guardPass / healthyCount) * 100 : 0,
    rawHealthyMaePct: healthyCount > 0 ? rawAbsSum / healthyCount : 0,
    guardedHealthyMaePct: healthyCount > 0 ? guardAbsSum / healthyCount : 0,
    stateCounts: counts,
    lkgClampedCount: lkgCount,
    cumOilRawSbbl: cumOilRaw,
    cumOilCorrSbbl: cumOilCorr,
    cumOilDeltaSbbl: cumOilCorr - cumOilRaw,
    cumWaterRawSbbl: cumWatRaw,
    cumWaterHealedSbbl: cumWatHealed,
    cumWaterCorrSbbl: cumWatCorr,
    cumWaterDeltaSbbl: cumWatCorr - cumWatHealed,
    cumGasRawMscf,
    cumGasCorrMscf,
    cumGasDeltaMscf: cumGasCorrMscf - cumGasRawMscf,
    ...(baseSummary.engineVersion === "v4.1"
      ? {
          wetGasCount,
          transientHoldCount,
          gasDensityGuardCount,
          boundHitCount,
          avgGasCi90Pct: ciCount > 0 ? gasCiSum / ciCount : 0,
          avgOilCi90Pct: ciCount > 0 ? oilCiSum / ciCount : 0,
          overallStatusBadge: (gasDensityGuardCount > 0
            ? "RED_GAS_DENSITY_GUARD"
            : transientHoldCount > n * 0.25
              ? "AMBER_TRANSIENT_HOLD"
              : wetGasCount > 0
                ? "AMBER_WET_GAS"
                : "GREEN_VALID") as EngineV41StatusBadge,
        }
      : {}),
  };
}

/** Runs Asmary Zero-Bias Online Causal Engine v2.2.0 across an MpfmRow[] array. */
export function runAsmaryCausalEngineV21(
  rows: MpfmRow[],
  aux: AuxParams,
  config: CausalEngineConfig = DEFAULT_CAUSAL_ENGINE_CONFIG
): CausalEngineResult {
  const n = rows.length;
  if (n === 0) return createIdleCausalResult(config);

  const emptyCounts: Record<CausalFaultState, number> = {
    ACTIVE_PVT_CAL: 0,
    WET_GAS_HOLD: 0,
    SHUT_IN_HOLD: 0,
    TRANSIENT_HOLD: 0,
    SENSOR_FAULT_HOLD: 0,
  };

  // 1. Physics Column-Integrity Guard (Col 19 self-healing with low-WC false-positive guard)
  const colAudit = auditAndHealWaterColumn(rows, config.enableColumn19SelfHeal);

  // 2. Field-Agnostic Fluid Profile Inference (Zero regional hardcoding in default "universal" mode!)
  const fluidProfile = inferFieldAgnosticFluidProfile(rows, colAudit.qwHealedSbpd, aux, config);

  const pBara = rows.map((r) => Math.max(1.0, safeFinite(r.pressureBara, 10.0)));
  const tC = rows.map((r) => safeFinite(r.temperatureC, 45.0));
  const mins = rows.map((r, i) => safeFinite(r.minutesFromStart, i));
  const qoActM3d = rows.map((r) => Math.max(0, safeFinite(r.actOil, 0)) * BBL_TO_M3);
  const qwActM3d = rows.map((r) => Math.max(0, safeFinite(r.actWater, 0)) * BBL_TO_M3);
  const qgActM3d = rows.map((r, i) => {
    const rawActGasM3d = Math.max(0, safeFinite(r.actGas, 0)) * FT3_TO_M3;
    if (rawActGasM3d > 0) return rawActGasM3d;
    // Non-circular GVF geometry fallback when Act. Gas channel is absent/zero but free gas GVF is measured:
    // Q_g,act = (Q_o,act + Q_w,act) * GVF / (100 - GVF)
    const gvf = safeFinite(r.actGVF, 0);
    const liqAct = qoActM3d[i] + qwActM3d[i];
    if (gvf > 0.5 && gvf < 99.5 && liqAct > 0) {
      return liqAct * (gvf / (100.0 - gvf));
    }
    return 0;
  });

  const mActTot = new Array<number>(n);
  const mStdRawTot = new Array<number>(n);
  const rawErrArr = new Array<number>(n);

  for (let i = 0; i < n; i++) {
    const pair = computeSymmetricMassTotals(
      rows[i],
      colAudit.qwHealedSbpd[i],
      qoActM3d[i],
      qwActM3d[i],
      qgActM3d[i],
      fluidProfile.rhoOilScKgM3,
      fluidProfile.rhoWaterScKgM3,
      fluidProfile.rhoGasScKgM3
    );
    mActTot[i] = pair.mActTot;
    mStdRawTot[i] = pair.mStdRawTot;
    // Aligned strictly with pvt.ts: (Actual - Standard) / Standard * 100
    rawErrArr[i] = pair.mStdRawTot > 1e-6 ? ((pair.mActTot - pair.mStdRawTot) / pair.mStdRawTot) * 100.0 : 0.0;
  }

  // 3. Per-row PVT tables (Universal Physics default vs opt-in Regional Preset)
  const boArr = new Array<number>(n);
  const rsArr = new Array<number>(n);
  const bwArr = new Array<number>(n);
  const qgFreeStd = new Array<number>(n);
  const rhoOScArr = new Array<number>(n);
  const rhoGScArr = new Array<number>(n);
  const rhoWScArr = new Array<number>(n);

  const isRegionalPreset = config.formationMode === "Sarvak" || config.formationMode === "Gadvan";
  const presetSpec = isRegionalPreset ? ENGINE_SPEC_V22.regional_presets[config.formationMode as "Sarvak" | "Gadvan"] : null;

  for (let i = 0; i < n; i++) {
    const p = pBara[i];
    const t = tC[i];
    if (presetSpec) {
      const c = presetSpec.bilinear_coeffs_P_barsa_T_C;
      const bo = Math.max(1.001, evalBilinear(c.Bo, p, t));
      const rs = Math.max(0.0, evalBilinear(c.Rs, p, t));
      const eg = Math.max(0.5, evalBilinear(c.Eg, p, t));
      const rhoWLine = Math.max(950.0, evalBilinear(c.rho_w_kgm3, p, t));
      // Use preset brine ratio when not overridden, else McCain thermal ratio relative to user's rW
      const bw = config.useLabAnchorPrior
        ? evalUniversalBlackOilPvt(p, t, fluidProfile.apiGravity, fluidProfile.gasSg, fluidProfile.rhoWaterScKgM3).bw
        : clamp(presetSpec.rho_w_sc_kgm3 / rhoWLine, 0.99, 1.08);
      boArr[i] = bo;
      rsArr[i] = rs;
      bwArr[i] = bw;
      qgFreeStd[i] = qgActM3d[i] * eg;
      rhoOScArr[i] = fluidProfile.rhoOilScKgM3;
      rhoGScArr[i] = fluidProfile.rhoGasScKgM3;
      rhoWScArr[i] = fluidProfile.rhoWaterScKgM3;
    } else {
      const useLabBo = config.formationMode === "lab_anchored" && aux.labBoRb > 1.001 ? aux.labBoRb : undefined;
      const useLabGor = config.formationMode === "lab_anchored" && aux.labGorScfBbl > 0 ? aux.labGorScfBbl : undefined;
      const u = evalUniversalBlackOilPvt(
        p,
        t,
        fluidProfile.apiGravity,
        fluidProfile.gasSg,
        fluidProfile.rhoWaterScKgM3,
        useLabBo,
        useLabGor
      );
      boArr[i] = u.bo;
      rsArr[i] = u.rsSm3Sm3;
      bwArr[i] = u.bw;
      qgFreeStd[i] = qgActM3d[i] * u.eg;
      rhoOScArr[i] = u.rhoOSc;
      rhoGScArr[i] = u.rhoGSc;
      rhoWScArr[i] = u.rhoWSc;
    }
  }

  // Line-to-line out-of-calibration warning ONLY if user explicitly picked a regional preset that disagrees with observed line oil density
  let outOfCalibrationWarning: string | null = null;
  if (presetSpec) {
    const medP = median(pBara);
    const medT = median(tC);
    const expectedLineRhoO = evalBilinear(presetSpec.bilinear_coeffs_P_barsa_T_C.rho_o_kgm3, medP, medT);
    const medObsLineRhoO = median(rows.map((r) => r.oilDensity).filter((v) => v > 500 && v < 1100));
    if (Number.isFinite(medObsLineRhoO) && Math.abs(medObsLineRhoO - expectedLineRhoO) > 35) {
      outOfCalibrationWarning = `Selected preset "${config.formationMode}" expects line ρo ≈ ${expectedLineRhoO.toFixed(0)} kg/m³ at (${medP.toFixed(1)} bar, ${medT.toFixed(0)}°C), but meter reads ${medObsLineRhoO.toFixed(0)} kg/m³. Switch to "Universal Physics (Auto-Fluid)" for zero-bias inference.`;
    }
  }

  // 4. 5-State Fault Isolation State Machine (Strictly Causal, Elapsed-Minutes Timing)
  const sm = ENGINE_SPEC_V22.fault_isolation_state_machine;
  const wetGasThreshold = clamp(safeFinite(aux.wetGasGvfThreshold, 95.0), 50.0, 99.9);
  const dpSamples = rows.map((r) => Math.abs(safeFinite(r.differentialPressure, 0))).filter((v) => v > 0);
  const dpLooksLikeMbar = dpSamples.length === 0 || median(dpSamples) > 5.0;
  const states: CausalFaultState[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const dpVal = r.differentialPressure !== null && Number.isFinite(r.differentialPressure) ? r.differentialPressure : 100.0;
    const cond = safeFinite(r.conductivity, 0);
    const wc = safeFinite(r.stdWatercut, 0);
    const gvf = safeFinite(r.actGVF, 0);

    // State 1: SHUT_IN_HOLD (only apply 40 mbar dP floor if dP channel is in mbar, not bar)
    const lowDp = dpLooksLikeMbar && Math.abs(dpVal) < sm.shut_in_min_dp_mbar;
    if (mActTot[i] < sm.shut_in_min_m_act_kgd || lowDp) {
      states[i] = "SHUT_IN_HOLD";
      continue;
    }

    // State 2: SENSOR_FAULT_HOLD (Roxar water-continuous WC > 55% frozen conductivity over >= 15 elapsed minutes)
    let frozenCond = false;
    if (wc > sm.frozen_conductivity_min_wc_pct && cond > sm.frozen_conductivity_min_sm) {
      let cMin = cond;
      let cMax = cond;
      let allWaterCont = true;
      let spanElapsed = 0;
      let countInWin = 0;
      for (let k = i; k >= 0; k--) {
        const dt = mins[i] - mins[k];
        const ck = safeFinite(rows[k].conductivity, 0);
        if (safeFinite(rows[k].stdWatercut, 0) <= sm.frozen_conductivity_min_wc_pct || ck <= sm.frozen_conductivity_min_sm) {
          allWaterCont = false;
          break;
        }
        if (ck < cMin) cMin = ck;
        if (ck > cMax) cMax = ck;
        spanElapsed = dt;
        countInWin++;
        if (dt >= sm.frozen_sensor_window_minutes) break;
      }
      if (allWaterCont && countInWin >= 3 && spanElapsed >= sm.frozen_sensor_window_minutes && cMax - cMin < 1e-4) {
        frozenCond = true;
      }
    }
    if (frozenCond || !Number.isFinite(mActTot[i]) || mActTot[i] <= 0) {
      states[i] = "SENSOR_FAULT_HOLD";
      continue;
    }

    // State 3: WET_GAS_HOLD (unified with Setup aux.wetGasGvfThreshold)
    if (gvf > wetGasThreshold) {
      states[i] = "WET_GAS_HOLD";
      continue;
    }

    // State 4: TRANSIENT_HOLD (choke jump, emulsion flip, or spike glitch)
    let isTransient = false;
    if (i > 0) {
      const prev = rows[i - 1];
      const prevDp = prev.differentialPressure !== null && Number.isFinite(prev.differentialPressure) ? prev.differentialPressure : 100.0;
      const dpRelJump = Math.abs(dpVal - prevDp) / Math.max(1.0, Math.abs(prevDp));
      const pJumpPsi = Math.abs(pBara[i] - pBara[i - 1]) * BARA_TO_PSI;
      const wcJump = Math.abs(wc - safeFinite(prev.stdWatercut, wc));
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

  // 5. Causal Sliding-Window Huber-MAP + CUSUM + LKG Spike Guard (True Elapsed-Minutes Window)
  const winMinutes = Math.max(2.0, safeFinite(config.windowMinutes, 15.0));
  const lkgMaxErr = Math.max(2.0, safeFinite(config.lkgMaxErrPct, 10.0));
  const opt = ENGINE_SPEC_V22.causal_optimizer;

  let theta: [number, number, number] = [1.0, 1.0, 1.0];
  let healthyBuf: number[] = [];
  let healthySteps = 0;
  let sPos = 0.0;
  let sNeg = 0.0;
  let hasLkg = false;
  let lkgQo = 0;
  let lkgQw = 0;
  let lkgQgScfd = 0;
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
    // Aligned with pvt.ts: (mAct - mStd) / mStd * 100
    const errT = mS > 1e-6 ? ((mActTot[t] - mS) / mS) * 100.0 : 0.0;

    let qoSbpd = qoSM3d / BBL_TO_M3;
    let qwSbpd = qwSM3d / BBL_TO_M3;
    let qgCorrScfd = qgTotSM3d * M3_TO_FT3;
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
      qgCorrScfd = lkgQgScfd;
      guardedErr = lkgErr;
      lkgClamped = true;
      lkgClampedCount++;
    }

    const qoCorrM3d = qoSbpd * BBL_TO_M3;
    const qwCorrM3d = qwSbpd * BBL_TO_M3;
    const qgCorrM3d = qgCorrScfd * FT3_TO_M3;
    const liqTot = qoSbpd + qwSbpd;
    const wcCorr = liqTot > 1e-6 ? (qwSbpd / liqTot) * 100.0 : safeFinite(rows[t].stdWatercut, 0);
    const gorCorr = qoSbpd > 1e-3 ? qgCorrScfd / qoSbpd : safeFinite(rows[t].gor, 0);

    const mOCorr = qoCorrM3d * (theta[1] * rhoOScArr[t]);
    const mWCorr = qwCorrM3d * rhoWScArr[t];
    const mGCorr = qgCorrM3d * rhoGScArr[t];

    outRows[t] = {
      idx: rows[t].idx,
      state: st,
      activeFluidBasis: fluidProfile.sourceLabel,
      rawMassErrPct: rawErrArr[t],
      guardedMassErrPct: guardedErr,
      qoCorrectedSbpd: qoSbpd,
      qwHealedSbpd: colAudit.qwHealedSbpd[t],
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
      lkgQgScfd = qgCorrScfd;
      lkgErr = errT;
      hasLkg = true;

      healthySteps++;
      healthyBuf.push(t);
      const dwellMinutes = healthyBuf.length > 1 ? mins[t] - mins[healthyBuf[0]] : 0;
      if (healthyBuf.length >= 3) {
        sPos = Math.max(0.0, sPos + errT - opt.cusum_slack_pct);
        sNeg = Math.max(0.0, sNeg - errT - opt.cusum_slack_pct);
      }
      const cusumTrip =
        dwellMinutes >= opt.cusum_min_dwell_healthy_minutes &&
        (sPos > opt.cusum_threshold_pct || sNeg > opt.cusum_threshold_pct);
      if (cusumTrip) {
        cusumResetCount++;
        healthyBuf = [t];
        sPos = 0.0;
        sNeg = 0.0;
      }

      // True elapsed-minutes sliding window (works identically on 10-sec, 1-min, or 10-min logs!)
      const cutoffMin = mins[t] - winMinutes;
      while (healthyBuf.length > 2 && mins[healthyBuf[0]] < cutoffMin) {
        healthyBuf.shift();
      }

      // Use monotonic healthySteps cadence (never healthyBuf.length % 3, which freezes when window fills!)
      if (
        (cusumTrip && healthyBuf.length >= 1) ||
        (healthyBuf.length >= 2 && (healthySteps <= 4 || healthySteps % 3 === 0))
      ) {
        theta = solveCausalWindowMapZeroDep(
          healthyBuf.map((i) => qoActM3d[i]),
          healthyBuf.map((i) => qwActM3d[i]),
          healthyBuf.map((i) => qgFreeStd[i]),
          healthyBuf.map((i) => mActTot[i]),
          healthyBuf.map((i) => boArr[i]),
          healthyBuf.map((i) => rsArr[i]),
          healthyBuf.map((i) => bwArr[i]),
          healthyBuf.map((i) => rhoOScArr[i]),
          healthyBuf.map((i) => rhoGScArr[i]),
          healthyBuf.map((i) => rhoWScArr[i]),
          theta,
          config.huberFScalePct
        );
      }
    }
  }

  // 6. Compute Summary KPIs & Separate Raw vs Healed vs Corrected Cumulative Volumes
  const tol = clamp(safeFinite(config.apiTolerancePct, 1.5), 0.1, 25.0);
  let healthyCount = 0;
  let rawPass = 0;
  let guardPass = 0;
  let rawAbsSum = 0;
  let guardAbsSum = 0;
  let cumOilRaw = 0;
  let cumOilCorr = 0;
  let cumWatRaw = 0;
  let cumWatHealed = 0;
  let cumWatCorr = 0;
  let cumGasRawMscf = 0;
  let cumGasCorrMscf = 0;

  for (let i = 0; i < n; i++) {
    const o = outRows[i];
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
      const dtDay = Math.max(0, mins[i] - mins[i - 1]) / 1440;
      cumOilRaw += 0.5 * (safeFinite(rows[i - 1].stdOil) + safeFinite(rows[i].stdOil)) * dtDay;
      cumOilCorr += 0.5 * (outRows[i - 1].qoCorrectedSbpd + o.qoCorrectedSbpd) * dtDay;
      cumWatRaw += 0.5 * (safeFinite(rows[i - 1].stdWater) + safeFinite(rows[i].stdWater)) * dtDay;
      cumWatHealed += 0.5 * (colAudit.qwHealedSbpd[i - 1] + colAudit.qwHealedSbpd[i]) * dtDay;
      cumWatCorr += 0.5 * (outRows[i - 1].qwCorrectedSbpd + o.qwCorrectedSbpd) * dtDay;
      cumGasRawMscf += 0.5 * (safeFinite(rows[i - 1].stdGas) + safeFinite(rows[i].stdGas)) * dtDay / 1000.0;
      cumGasCorrMscf += 0.5 * (outRows[i - 1].qgCorrectedScfd + o.qgCorrectedScfd) * dtDay / 1000.0;
    }
  }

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
      dominantFluidBasis: fluidProfile.sourceLabel,
      fluidProfile,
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
      cumWaterHealedSbbl: cumWatHealed,
      cumWaterCorrSbbl: cumWatCorr,
      cumWaterDeltaSbbl: cumWatCorr - cumWatHealed,
      cumGasRawMscf,
      cumGasCorrMscf,
      cumGasDeltaMscf: cumGasCorrMscf - cumGasRawMscf,
      datasetFingerprint: computeDatasetFingerprint(rows),
      outOfCalibrationWarning,
    },
  };
}
