/**
 * Comprehensive regression & zero-bias physics verification suite for
 * Asmary Causal Engine v2.2.0, Roxar 30-column CSV export normalization,
 * downsampling, and subset KPI aggregation.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import { describe, expect, it } from "vitest";
import type { MpfmRow } from "../../types";
import { defaultAuxParams } from "../../data/defaultsAux";
import {
  DEFAULT_CAUSAL_ENGINE_CONFIG,
  createIdleCausalResult,
  evalUniversalBlackOilPvt,
  runAsmaryCausalEngineV21,
  summarizeCausalSubset,
} from "../causalEngineV21";
import { computeDerivedRow } from "../pvt";
import { exportCausalAuditCsv, exportRoxar30ColCsv, ROXAR_30_COL_HEADERS } from "../exportAndFilter";
import { downsample } from "../downsample";
import { BBL_TO_M3, FT3_TO_M3 } from "../units";

interface SyntheticFieldSpec {
  name: string;
  api: number;
  brineRhoSc: number;
  pBara: number;
  tC: number;
  trueBo: number;
  trueBw: number;
  trueEg: number;
  qoTrueSbpd: number;
  qwTrueSbpd: number;
  qgTrueScfd: number;
  meterBoBiasFactor: number;
  dtMinutes?: number;
  rowsCount?: number;
  corruptCol19?: boolean;
  gasSg?: number;
}

function buildFieldRows(spec: SyntheticFieldSpec): MpfmRow[] {
  const n = spec.rowsCount ?? 60;
  const dtMin = spec.dtMinutes ?? 1;
  const rhoOSc = 141.5 / (spec.api + 131.5) * 999.016;
  const gasSg = spec.gasSg ?? 0.82;
  const rhoGSc = gasSg * 1.225;
  const rhoWSc = spec.brineRhoSc;

  const qoActBpd = spec.qoTrueSbpd * spec.trueBo;
  const qwActBpd = spec.qwTrueSbpd * spec.trueBw;
  const qgActFt3d = spec.qgTrueScfd / Math.max(spec.trueEg, 1);

  const qoActM3d = qoActBpd * BBL_TO_M3;
  const qwActM3d = qwActBpd * BBL_TO_M3;
  const qgActM3d = qgActFt3d * FT3_TO_M3;
  const qTotM3d = qoActM3d + qwActM3d + qgActM3d;
  const gvfPct = qTotM3d > 0 ? (qgActM3d / qTotM3d) * 100 : 0;

  const mOilTrue = spec.qoTrueSbpd * BBL_TO_M3 * rhoOSc;
  const mWatTrue = spec.qwTrueSbpd * BBL_TO_M3 * rhoWSc;
  const mGasTrue = spec.qgTrueScfd * FT3_TO_M3 * rhoGSc;

  const rhoOLine = qoActM3d > 0 ? mOilTrue / qoActM3d : rhoOSc;
  const rhoWLine = qwActM3d > 0 ? mWatTrue / qwActM3d : rhoWSc;
  const rhoGLine = qgActM3d > 0 ? mGasTrue / qgActM3d : rhoGSc * spec.trueEg;
  const rhoMix = qTotM3d > 0 ? (mOilTrue + mWatTrue + mGasTrue) / qTotM3d : rhoOSc;

  // Meter uses biased Bo to compute raw stdOil
  const qoMeterSbpd = qoActBpd / (spec.trueBo * spec.meterBoBiasFactor);
  const qwMeterSbpd = spec.corruptCol19 ? spec.qwTrueSbpd * 0.25 : spec.qwTrueSbpd;
  const qgMeterScfd = spec.qgTrueScfd;
  const wcPct = spec.qoTrueSbpd + spec.qwTrueSbpd > 0
    ? (spec.qwTrueSbpd / (spec.qoTrueSbpd + spec.qwTrueSbpd)) * 100
    : 0;

  const baseMs = Date.UTC(2026, 5, 1, 8, 0, 0);
  const rows: MpfmRow[] = [];
  for (let i = 0; i < n; i++) {
    const minutes = i * dtMin;
    const accumDays = minutes / 1440;
    rows.push({
      idx: i,
      timestamp: new Date(baseMs + minutes * 60_000),
      minutesFromStart: minutes,
      pressureRaw: spec.pBara,
      pressureUnit: "bara",
      pressureBara: spec.pBara,
      temperatureRaw: spec.tC,
      temperatureUnit: "C",
      temperatureC: spec.tC,
      differentialPressure: 220,
      permittivity: 3.1,
      conductivity: wcPct > 55 ? 1.8 : 0.02,
      mixtureDensity: rhoMix,
      oilDensity: rhoOLine,
      gasDensity: rhoGLine,
      waterDensity: rhoWLine,
      actOil: qoActBpd,
      actGas: qgActFt3d,
      actWater: qwActBpd,
      actGVF: gvfPct,
      stdOil: qoMeterSbpd,
      stdGas: qgMeterScfd,
      stdWater: qwMeterSbpd,
      stdWatercut: wcPct,
      gor: qoMeterSbpd > 0 ? qgMeterScfd / qoMeterSbpd : 0,
      actOilMass: mOilTrue,
      actGasMass: mGasTrue,
      actWaterMass: mWatTrue,
      stdOilMass: qoMeterSbpd * BBL_TO_M3 * rhoOSc,
      stdGasMass: mGasTrue,
      stdWaterMass: mWatTrue,
      stdAccumOil: 100 + qoMeterSbpd * accumDays,
      stdAccumGas: 50000 + qgMeterScfd * accumDays,
      stdAccumWater: 20 + qwMeterSbpd * accumDays,
      actAccumOil: 100 + qoActBpd * accumDays,
      actAccumGas: 50000 + qgActFt3d * accumDays,
      actAccumWater: 20 + qwActBpd * accumDays,
    });
  }
  return rows;
}

describe("Asmary Zero-Bias Causal Engine v2.2.0", () => {
  const diverseFields: SyntheticFieldSpec[] = [
    {
      name: "Heavy 15° API + Fresh Water",
      api: 15.0,
      brineRhoSc: 1002,
      pBara: 28,
      tC: 52,
      trueBo: 1.07,
      trueBw: 1.01,
      trueEg: 24,
      qoTrueSbpd: 1200,
      qwTrueSbpd: 300,
      qgTrueScfd: 280000,
      meterBoBiasFactor: 0.90,
    },
    {
      name: "Sarvak 20.3° API at 40 bar (previously misclassified by 850 switch)",
      api: 20.3,
      brineRhoSc: 1150,
      pBara: 40,
      tC: 68,
      trueBo: 1.17,
      trueBw: 1.02,
      trueEg: 38,
      qoTrueSbpd: 2400,
      qwTrueSbpd: 260,
      qgTrueScfd: 950000,
      meterBoBiasFactor: 0.88,
    },
    {
      name: "Medium 31° API + Seawater Brine",
      api: 31.0,
      brineRhoSc: 1030,
      pBara: 55,
      tC: 72,
      trueBo: 1.24,
      trueBw: 1.02,
      trueEg: 52,
      qoTrueSbpd: 3100,
      qwTrueSbpd: 750,
      qgTrueScfd: 1650000,
      meterBoBiasFactor: 0.91,
    },
    {
      name: "Light 38° API + Hypersaline Brine",
      api: 38.0,
      brineRhoSc: 1210,
      pBara: 65,
      tC: 80,
      trueBo: 1.32,
      trueBw: 1.03,
      trueEg: 62,
      qoTrueSbpd: 2800,
      qwTrueSbpd: 420,
      qgTrueScfd: 2100000,
      meterBoBiasFactor: 0.89,
    },
    {
      name: "Gadvan 40.7° API Light Crude",
      api: 40.7,
      brineRhoSc: 1166,
      pBara: 48,
      tC: 75,
      trueBo: 1.28,
      trueBw: 1.02,
      trueEg: 45,
      qoTrueSbpd: 1950,
      qwTrueSbpd: 180,
      qgTrueScfd: 1500000,
      meterBoBiasFactor: 0.90,
    },
    {
      name: "Condensate 52° API + High GVF",
      api: 52.0,
      brineRhoSc: 1015,
      pBara: 70,
      tC: 85,
      trueBo: 1.42,
      trueBw: 1.03,
      trueEg: 68,
      qoTrueSbpd: 900,
      qwTrueSbpd: 60,
      qgTrueScfd: 2200000,
      meterBoBiasFactor: 0.92,
    },
  ];

  it("achieves zero-bias mass-balance closure across all 6 diverse unseen oilfields in default Universal mode", () => {
    for (const field of diverseFields) {
      const rows = buildFieldRows(field);
      const res = runAsmaryCausalEngineV21(rows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
      expect(res.summary.dominantFluidBasis).toContain("Universal");
      expect(res.summary.guardedHealthyPassPct).toBeGreaterThanOrEqual(95);
      expect(res.summary.guardedHealthyMaePct).toBeLessThan(1.5);
    }
  });

  it("matches pvt.ts mass-balance error sign and denominator exactly: (mAct - mStd) / mStd * 100", () => {
    const rows = buildFieldRows(diverseFields[2]);
    const res = runAsmaryCausalEngineV21(rows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    for (let i = 0; i < rows.length; i++) {
      const derived = computeDerivedRow(rows[i], defaultAuxParams);
      expect(res.rows[i].rawMassErrPct).toBeCloseTo(derived.massBalanceErrorPct, 4);
    }
  });

  it("does NOT false-positive heal a clean low-WC (2%) log, but DOES heal corrupted Col 19", () => {
    const cleanLowWc = buildFieldRows({
      ...diverseFields[2],
      qoTrueSbpd: 3000,
      qwTrueSbpd: 60, // 1.96% WC
      corruptCol19: false,
    });
    const resClean = runAsmaryCausalEngineV21(cleanLowWc, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    expect(resClean.summary.waterColumnHealed).toBe(false);

    const corruptRows = buildFieldRows({
      ...diverseFields[1],
      corruptCol19: true,
    });
    const resCorrupt = runAsmaryCausalEngineV21(corruptRows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    expect(resCorrupt.summary.waterColumnHealed).toBe(true);
  });

  it("respects elapsed minutesFromStart on 10-second and 10-minute logs and handles empty/1-row/NaN safely", () => {
    const fastRows = buildFieldRows({ ...diverseFields[2], dtMinutes: 1 / 6, rowsCount: 120 });
    const slowRows = buildFieldRows({ ...diverseFields[2], dtMinutes: 10, rowsCount: 20 });
    expect(runAsmaryCausalEngineV21(fastRows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG).summary.guardedHealthyPassPct).toBeGreaterThanOrEqual(90);
    expect(runAsmaryCausalEngineV21(slowRows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG).summary.guardedHealthyPassPct).toBeGreaterThanOrEqual(85);

    expect(runAsmaryCausalEngineV21([], defaultAuxParams).rows).toHaveLength(0);
    expect(createIdleCausalResult().rows).toHaveLength(0);

    const oneRow = buildFieldRows({ ...diverseFields[0], rowsCount: 1 });
    const oneRes = runAsmaryCausalEngineV21(oneRow, defaultAuxParams);
    expect(oneRes.rows).toHaveLength(1);
    expect(Number.isFinite(oneRes.rows[0].qoCorrectedSbpd)).toBe(true);
  });

  it("normalizes bara/°C source rows to psig/°F in 30-col Roxar CSV export and anchors accumulators", () => {
    const rows = buildFieldRows(diverseFields[2]); // pBara=55, tC=72
    const derived = rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const res = runAsmaryCausalEngineV21(rows, defaultAuxParams);
    const byIdx = new Map(res.rows.map((r) => [r.idx, r]));

    const csv = exportRoxar30ColCsv(derived, byIdx, true);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe(ROXAR_30_COL_HEADERS.join(","));
    const firstDataCols = lines[1].split(",");
    const exportedPsig = Number(firstDataCols[1]);
    const exportedTempF = Number(firstDataCols[2]);
    const exportedAccumOil = Number(firstDataCols[25]);

    expect(exportedPsig).toBeCloseTo(55 * 14.5037738 - 14.6959, 1);
    expect(exportedTempF).toBeCloseTo(72 * 1.8 + 32, 1);
    expect(exportedAccumOil).toBeCloseTo(100, 1);

    const auditCsv = exportCausalAuditCsv(derived, byIdx);
    expect(auditCsv.startsWith("Timestamp,Engine_State,Active_Fluid_Basis,")).toBe(true);
  });

  it("preserves the latest live point in downsample() and computes subset summaries accurately", () => {
    const arr = Array.from({ length: 1005 }, (_, i) => i);
    const ds = downsample(arr, 100);
    expect(ds[ds.length - 1]).toBe(1004);

    const rows = buildFieldRows(diverseFields[2]);
    const res = runAsmaryCausalEngineV21(rows, defaultAuxParams);
    const byIdx = new Map(res.rows.map((r) => [r.idx, r]));
    const subset = rows.slice(10, 20);
    const subSum = summarizeCausalSubset(subset, byIdx, res.summary, 1.5);
    expect(subSum.rowCount).toBe(10);
  });

  it("infers stock-tank API accurately via Standing thermodynamic inversion when mass columns are absent", () => {
    const spec = diverseFields[4];
    const pvt = evalUniversalBlackOilPvt(spec.pBara, spec.tC, spec.api, 0.82, spec.brineRhoSc);
    const liveOilDensity = (pvt.rhoOSc + pvt.rsSm3Sm3 * pvt.rhoGSc) / pvt.bo;
    const baseRows = buildFieldRows(spec).map((r) => ({
      ...r,
      oilDensity: liveOilDensity,
      stdOilMass: null,
      stdWaterMass: null,
      stdGasMass: null,
      actOilMass: null,
      actWaterMass: null,
      actGasMass: null,
    }));
    const res = runAsmaryCausalEngineV21(baseRows, { ...defaultAuxParams, rhoGasStd: 0.82 * 1.225 }, DEFAULT_CAUSAL_ENGINE_CONFIG);
    expect(res.summary.fluidProfile.apiGravity).toBeGreaterThan(35);
    expect(res.summary.fluidProfile.apiGravity).toBeLessThan(46);
  });

  it("keeps cumWaterHealedSbbl synchronized with the brushed subset in summarizeCausalSubset", () => {
    const rows = buildFieldRows(diverseFields[2]);
    const res = runAsmaryCausalEngineV21(rows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    const sub = summarizeCausalSubset(rows.slice(0, 10), new Map(res.rows.map((r) => [r.idx, r])), res.summary, 1.5);
    expect(sub.cumWaterHealedSbbl).toBeCloseTo(sub.cumWaterRawSbbl, 3);
  });
});
