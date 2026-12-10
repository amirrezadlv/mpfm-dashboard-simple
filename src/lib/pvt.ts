/**
 * Black-oil PVT engine, external lab-anchor conversions & multiphase flow physics (v5.0).
 *
 * Conversion factors are modeled as bilinear functions of line temperature T (deg C)
 * and line pressure P (bar(a)):
 *   Bo = clamp(A0 + A1*T + (B0 + B1*T) * P, 0.5, 5.0)
 *   Rs = max(0, D0 + D1*T + (E0 + E1*T) * P)
 *   Z  = clamp(F0 + F1*T + (G0 + G1*T) * P, 0.2, 1.5)
 *
 * ISO 5167 Venturi momentum flux consistency check:
 *   dP = (rho_mix / 2) * (Q_total / (Cq * A_throat))^2 * (1 - beta^4)
 *
 * API MPMS Ch. 20.3 Mass-Balance Closure:
 *   massBalanceErrorPct = ((m_act - m_std) / m_std) * 100
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */

import type { AuxParams, MpfmRow } from "../types";
import { mean } from "./stats";

export function computeBo(t: number, p: number, aux: AuxParams): number {
  const raw = aux.boA0 + aux.boA1 * t + (aux.boB0 + aux.boB1 * t) * p;
  return Math.min(5.0, Math.max(0.5, raw));
}

export function computeRs(t: number, p: number, aux: AuxParams): number {
  return Math.max(0, aux.rsD0 + aux.rsD1 * t + (aux.rsE0 + aux.rsE1 * t) * p);
}

export function computeZ(t: number, p: number, aux: AuxParams): number {
  const raw = aux.zF0 + aux.zF1 * t + (aux.zG0 + aux.zG1 * t) * p;
  return Math.min(1.5, Math.max(0.2, raw));
}

/** Gas formation volume factor (real-gas law), dimensionless volume ratio act/std. */
export function computeBg(t: number, p: number, aux: AuxParams): number {
  const z = computeZ(t, p, aux);
  const tK = Math.max(1, t + 273.15);
  const tScK = Math.max(1, aux.tSc + 273.15);
  if (p <= 0) return 0;
  return (z * tK * aux.pSc) / (p * tScK);
}

/** Converts standard API oil gravity (at 60 F / 15.56 C) to density in kg/m3. */
export function apiGravityToDensityKgM3(apiGravity: number): number | null {
  if (!Number.isFinite(apiGravity) || apiGravity <= 0) return null;
  const sg = 141.5 / (apiGravity + 131.5);
  return sg * 999.016;
}

/** Estimates formation brine density (kg/m3 at 15 C) from NaCl salinity in ppm. */
export function salinityPpmToBrineDensityKgM3(salinityPpm: number): number | null {
  if (!Number.isFinite(salinityPpm) || salinityPpm < 0) return null;
  const wtPct = Math.min(30, salinityPpm / 10000);
  return 999.0 + 7.2 * wtPct;
}

/** Homogeneous mixture density from in-situ phase fractions and densities. */
export function homogeneousMixtureDensity(
  gasFraction: number, // alpha
  waterFraction: number, // beta
  oilFraction: number, // gamma
  rhoGas: number,
  rhoWater: number,
  rhoOil: number,
): number {
  return gasFraction * rhoGas + waterFraction * rhoWater + oilFraction * rhoOil;
}

export interface DerivedRow {
  row: MpfmRow;
  boModel: number;
  boMeasured: number;
  boResidual: number;
  rsModel: number;
  zModel: number;
  bgModel: number;
  wlr: number; // %
  gasFraction: number; // 0..1
  waterFraction: number; // 0..1
  oilFraction: number; // 0..1
  rhoMixModel: number;
  rhoMixResidual: number; // measured - model
  gvfDensityImplied: number; // %
  gvfOffset: number; // reported - density implied
  ventilDpInferred: number | null; // bar
  mixtureVelocity: number | null; // m/s
  superficialLiquidVelocity: number | null; // m/s
  superficialGasVelocity: number | null; // m/s
  actGasImplied: number; // ft3/d implied from std gas via Bg
  gasRateResidual: number; // measured act gas - implied act gas
  /** API MPMS Ch. 20.3 total standard mass rate (same unit basis as totalActMass) */
  totalStdMass: number;
  /** API MPMS Ch. 20.3 total actual (line-condition) mass rate */
  totalActMass: number;
  /** API MPMS Ch. 20.3 mass-balance closure error: ((act - std) / std) * 100 (%) */
  massBalanceErrorPct: number;
  /** Physical violation flag: true when reported GOR > 0 is below model solution gas Rs */
  gorBelowRsFlag: boolean;
}

const BBL_TO_M3 = 0.158987294928;
const FT3_TO_M3 = 0.028316846592;

function isFiniteNumber(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function computeDerivedRow(row: MpfmRow, aux: AuxParams): DerivedRow {
  const t = row.temperatureC;
  const p = row.pressureBara;

  const boModel = computeBo(t, p, aux);
  const boMeasured = row.stdOil > 0 ? row.actOil / row.stdOil : boModel;
  const boResidual = boMeasured - boModel;

  const rsModel = computeRs(t, p, aux);
  const zModel = computeZ(t, p, aux);
  const bgModel = computeBg(t, p, aux);

  const liquidTotal = row.actOil + row.actWater;
  const wlr = liquidTotal > 0 ? (row.actWater / liquidTotal) * 100 : row.stdWatercut;

  const gasFraction = Math.min(1, Math.max(0, row.actGVF / 100));
  const liquidFraction = 1 - gasFraction;
  // Use in-situ Water Liquid Ratio (WLR) for in-situ phase holdups, falling back to stdWatercut
  const inSituWlrFrac = Math.min(1, Math.max(0, wlr / 100));
  const waterFraction = liquidFraction * inSituWlrFrac;
  const oilFraction = liquidFraction * (1 - inSituWlrFrac);

  // Convert standard gas density to in-situ line gas density via Bg when meter gas density is absent
  const rhoGasLineFallback = bgModel > 0 ? aux.rhoGasStd / bgModel : aux.rhoGasStd;
  const rhoGasSafe = row.gasDensity > 0 ? row.gasDensity : rhoGasLineFallback;
  const rhoWaterSafe = row.waterDensity > 0 ? row.waterDensity : aux.rhoWaterStd;
  const rhoOilSafe = row.oilDensity > 0 ? row.oilDensity : aux.rhoOilStd;

  const rhoMixModel = homogeneousMixtureDensity(
    gasFraction,
    waterFraction,
    oilFraction,
    rhoGasSafe,
    rhoWaterSafe,
    rhoOilSafe
  );
  const rhoMixResidual = row.mixtureDensity - rhoMixModel;

  const rhoLiquid =
    liquidFraction > 0
      ? (waterFraction / liquidFraction) * rhoWaterSafe + (oilFraction / liquidFraction) * rhoOilSafe
      : rhoOilSafe;
  const rhoLiquidSafe = Number.isFinite(rhoLiquid) && rhoLiquid > 0 ? rhoLiquid : rhoOilSafe;
  const denomDensity = rhoLiquidSafe - rhoGasSafe;
  const gvfDensityImplied =
    denomDensity > 1e-6
      ? Math.min(100, Math.max(0, ((rhoLiquidSafe - row.mixtureDensity) / denomDensity) * 100))
      : 0;
  const gvfOffset = row.actGVF - gvfDensityImplied;

  // ISO 5167 Venturi momentum: total actual volumetric flow (m3/s)
  const qOilM3s = (row.actOil * BBL_TO_M3) / 86400;
  const qWaterM3s = (row.actWater * BBL_TO_M3) / 86400;
  const qGasM3s = (row.actGas * FT3_TO_M3) / 86400;
  const qTotalM3s = qOilM3s + qWaterM3s + qGasM3s;

  const throatAreaM2 = Math.PI * (aux.throatDiameterMm / 1000 / 2) ** 2;
  const pipeAreaM2 = Math.PI * (aux.pipeInternalDiameterMm / 1000 / 2) ** 2;
  const cq = aux.dischargeCoefficient > 0 ? aux.dischargeCoefficient : 0.98;
  const beta = aux.pipeInternalDiameterMm > 0 ? aux.throatDiameterMm / aux.pipeInternalDiameterMm : 0;
  const betaFactor = beta > 0 && beta < 1 ? 1 - beta ** 4 : 1;

  let ventilDpInferred: number | null = null;
  let mixtureVelocity: number | null = null;
  let superficialLiquidVelocity: number | null = null;
  let superficialGasVelocity: number | null = null;

  if (throatAreaM2 > 0 && pipeAreaM2 > 0 && row.mixtureDensity > 0) {
    const vThroat = qTotalM3s / (cq * throatAreaM2);
    const dpPa = (row.mixtureDensity / 2) * vThroat ** 2 * betaFactor;
    ventilDpInferred = dpPa / 100000; // Pa -> bar
    mixtureVelocity = qTotalM3s / pipeAreaM2;
    superficialLiquidVelocity = (qOilM3s + qWaterM3s) / pipeAreaM2;
    superficialGasVelocity = qGasM3s / pipeAreaM2;
  }

  // Free gas at standard conditions: subtract solution gas Rs*Qo when gasBasis is "total-std"
  const freeStdGas =
    aux.gasBasis === "total-std" ? Math.max(0, row.stdGas - rsModel * row.stdOil) : row.stdGas;
  const actGasImplied = bgModel > 0 ? freeStdGas * bgModel : row.actGas;
  const gasRateResidual = row.actGas - actGasImplied;

  // API MPMS Ch. 20.3 Mass-Balance Closure (Actual line mass vs Standard mass).
  // Evaluate direct mass channels symmetrically per phase so an unpaired/null
  // channel on one side never poisons the mass-balance closure error.
  const hasOilMassPair = isFiniteNumber(row.stdOilMass) && isFiniteNumber(row.actOilMass);
  const hasWaterMassPair = isFiniteNumber(row.stdWaterMass) && isFiniteNumber(row.actWaterMass);
  const hasGasMassPair = isFiniteNumber(row.stdGasMass) && isFiniteNumber(row.actGasMass);
  const hasAnyDirectMassPair = hasOilMassPair || hasWaterMassPair || hasGasMassPair;

  let totalStdMass = 0;
  let totalActMass = 0;
  if (hasAnyDirectMassPair) {
    if (hasOilMassPair) {
      totalStdMass += row.stdOilMass as number;
      totalActMass += row.actOilMass as number;
    }
    if (hasWaterMassPair) {
      totalStdMass += row.stdWaterMass as number;
      totalActMass += row.actWaterMass as number;
    }
    if (hasGasMassPair) {
      totalStdMass += row.stdGasMass as number;
      totalActMass += row.actGasMass as number;
    }
  } else {
    // Fallback to volumetric rates (m3/d) * phase densities (kg/m3) -> kg/d
    totalStdMass =
      row.stdOil * BBL_TO_M3 * aux.rhoOilStd +
      row.stdWater * BBL_TO_M3 * aux.rhoWaterStd +
      row.stdGas * FT3_TO_M3 * aux.rhoGasStd;
    totalActMass =
      row.actOil * BBL_TO_M3 * rhoOilSafe +
      row.actWater * BBL_TO_M3 * rhoWaterSafe +
      row.actGas * FT3_TO_M3 * rhoGasSafe;
  }
  const massBalanceErrorPct =
    totalStdMass > 1e-6 ? ((totalActMass - totalStdMass) / totalStdMass) * 100 : 0;

  // Physical violation: total producing GOR cannot be lower than dissolved gas Rs at line P, T
  const gorBelowRsFlag = row.gor > 0 && rsModel > 0 && row.gor < rsModel;

  return {
    row,
    boModel,
    boMeasured,
    boResidual,
    rsModel,
    zModel,
    bgModel,
    wlr,
    gasFraction,
    waterFraction,
    oilFraction,
    rhoMixModel,
    rhoMixResidual,
    gvfDensityImplied,
    gvfOffset,
    ventilDpInferred,
    mixtureVelocity,
    superficialLiquidVelocity,
    superficialGasVelocity,
    actGasImplied,
    gasRateResidual,
    totalStdMass,
    totalActMass,
    massBalanceErrorPct,
    gorBelowRsFlag,
  };
}

export interface LabBenchmarkMetric {
  id: "oil_density" | "water_density" | "bsw" | "gor" | "bo";
  label: string;
  unit: string;
  meterAvg: number;
  labRef: number;
  devPct: number;
}

export interface LabBenchmarkSummary {
  sampleAgeDays: number | null;
  isSampleStale: boolean;
  metrics: LabBenchmarkMetric[];
}

/**
 * Compares MPFM window averages directly against external laboratory anchors
 * (Lab API -> oil density, Lab salinity -> brine density, Lab BS&W, Lab GOR, Lab Bo).
 */
export function computeLabBenchmark(
  derived: DerivedRow[],
  aux: AuxParams,
  nowMs: number = Date.now()
): LabBenchmarkSummary {
  let sampleAgeDays: number | null = null;
  if (aux.labSampleDate) {
    const parsedMs = Date.parse(aux.labSampleDate);
    if (Number.isFinite(parsedMs)) {
      sampleAgeDays = Math.max(0, Math.floor((nowMs - parsedMs) / 86_400_000));
    }
  }
  const isSampleStale = sampleAgeDays !== null && sampleAgeDays > 90;

  if (derived.length === 0) {
    return { sampleAgeDays, isSampleStale, metrics: [] };
  }

  const metrics: LabBenchmarkMetric[] = [];
  const labRhoOil = apiGravityToDensityKgM3(aux.labApiGravity);
  const meterOilDens = derived.map((d) => d.row.oilDensity).filter((v) => v > 0);
  if (labRhoOil !== null && meterOilDens.length > 0) {
    const avg = mean(meterOilDens);
    metrics.push({
      id: "oil_density",
      label: "Oil Density (vs API)",
      unit: "kg/m³",
      meterAvg: avg,
      labRef: labRhoOil,
      devPct: ((avg - labRhoOil) / labRhoOil) * 100,
    });
  }

  const labRhoWater = salinityPpmToBrineDensityKgM3(aux.labWaterSalinityPpm);
  const meterWatDens = derived.map((d) => d.row.waterDensity).filter((v) => v > 0);
  if (labRhoWater !== null && meterWatDens.length > 0) {
    const avg = mean(meterWatDens);
    metrics.push({
      id: "water_density",
      label: "Water Density (vs Sal.)",
      unit: "kg/m³",
      meterAvg: avg,
      labRef: labRhoWater,
      devPct: ((avg - labRhoWater) / labRhoWater) * 100,
    });
  }

  if (aux.labBswPercent >= 0) {
    const avgWc = mean(derived.map((d) => d.row.stdWatercut));
    const devPct =
      aux.labBswPercent > 0.1
        ? ((avgWc - aux.labBswPercent) / aux.labBswPercent) * 100
        : avgWc - aux.labBswPercent;
    metrics.push({
      id: "bsw",
      label: "Watercut (vs BS&W)",
      unit: "%",
      meterAvg: avgWc,
      labRef: aux.labBswPercent,
      devPct,
    });
  }

  if (aux.labGorScfBbl > 0) {
    const avgGor = mean(derived.map((d) => d.row.gor));
    metrics.push({
      id: "gor",
      label: "GOR (vs Lab)",
      unit: "scf/bbl",
      meterAvg: avgGor,
      labRef: aux.labGorScfBbl,
      devPct: ((avgGor - aux.labGorScfBbl) / aux.labGorScfBbl) * 100,
    });
  }

  if (aux.labBoRb > 0) {
    const avgBo = mean(derived.map((d) => d.boMeasured));
    metrics.push({
      id: "bo",
      label: "Oil FVF Bo (vs Lab)",
      unit: "rb/stb",
      meterAvg: avgBo,
      labRef: aux.labBoRb,
      devPct: ((avgBo - aux.labBoRb) / aux.labBoRb) * 100,
    });
  }

  return { sampleAgeDays, isSampleStale, metrics };
}

export interface BoAndDensityDriftSummary {
  meanBoMeasured: number | null;
  labBoRef: number | null;
  boDevPct: number | null;
  meanOilDensity: number | null;
  labOilDensityRef: number | null;
  oilDensityDevPct: number | null;
}

/**
 * Summarizes time-window MPFM measured Bo (Act Oil / Std Oil) and line oil density
 * against external laboratory anchors (Lab Bo and Lab API gravity -> kg/m3).
 */
export function summarizeBoAndDensityDrift(
  derived: DerivedRow[],
  aux: AuxParams
): BoAndDensityDriftSummary {
  const validBo = derived
    .filter((d) => d.row.stdOil > 0 && Number.isFinite(d.boMeasured))
    .map((d) => d.boMeasured);
  const meanBoMeasured = validBo.length > 0 ? mean(validBo) : null;
  const labBoRef = Number.isFinite(aux.labBoRb) && aux.labBoRb > 0 ? aux.labBoRb : null;
  const boDevPct =
    meanBoMeasured !== null && labBoRef !== null
      ? ((meanBoMeasured - labBoRef) / labBoRef) * 100
      : null;

  const validDens = derived
    .map((d) => d.row.oilDensity)
    .filter((v) => Number.isFinite(v) && v > 0);
  const meanOilDensity = validDens.length > 0 ? mean(validDens) : null;
  const labOilDensityRef = apiGravityToDensityKgM3(aux.labApiGravity);
  const oilDensityDevPct =
    meanOilDensity !== null && labOilDensityRef !== null
      ? ((meanOilDensity - labOilDensityRef) / labOilDensityRef) * 100
      : null;

  return {
    meanBoMeasured,
    labBoRef,
    boDevPct,
    meanOilDensity,
    labOilDensityRef,
    oilDensityDevPct,
  };
}
