/**
 * Zero-dependency Node.js QC & regression runner for Asmary Causal Engine v2.2.0.
 * Runs cleanly with only TypeScript + Node 18+ (no vitest required).
 */
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const outDir = path.resolve(".qc_tmp");
fs.rmSync(outDir, { recursive: true, force: true });

try {
  execFileSync(
    process.execPath,
    [
      "./node_modules/typescript/bin/tsc",
      "--outDir",
      outDir,
      "--module",
      "commonjs",
      "--target",
      "es2022",
      "--moduleResolution",
      "node",
      "--esModuleInterop",
      "--skipLibCheck",
      "src/lib/causalEngineV21.ts",
      "src/lib/pvt.ts",
      "src/lib/exportAndFilter.ts",
      "src/lib/classify.ts",
      "src/lib/downsample.ts",
      "src/data/defaultsAux.ts",
    ],
    { stdio: "pipe" }
  );
} catch {
  // Ignore vitest missing type error if only testing core modules; check outputs exist
}

fs.writeFileSync(path.join(outDir, "package.json"), JSON.stringify({ type: "commonjs" }));
const ce = require(path.join(outDir, "lib/causalEngineV21.js"));
const { defaultAuxParams } = require(path.join(outDir, "data/defaultsAux.js"));
const { computeDerivedRow } = require(path.join(outDir, "lib/pvt.js"));
const { exportRoxar30ColCsv, exportCausalAuditCsv, ROXAR_30_COL_HEADERS } = require(
  path.join(outDir, "lib/exportAndFilter.js")
);
const { classifyAndBuild } = require(path.join(outDir, "lib/classify.js"));
const { downsample } = require(path.join(outDir, "lib/downsample.js"));

const BBL_TO_M3 = 0.158987294928;
const FT3_TO_M3 = 0.028316846592;

function buildFieldRows(spec) {
  const n = spec.rowsCount ?? 60;
  const dtMin = spec.dtMinutes ?? 1;
  const rhoOSc = (141.5 / (spec.api + 131.5)) * 999.016;
  const rhoGSc = (spec.gasSg ?? 0.82) * 1.225;
  const rhoWSc = spec.brineRhoSc;
  const qoActBpd = spec.qoTrueSbpd * spec.trueBo;
  const qwActBpd = spec.qwTrueSbpd * spec.trueBw;
  const qgActFt3d = spec.qgTrueScfd / Math.max(spec.trueEg, 1);
  const qoActM3d = qoActBpd * BBL_TO_M3;
  const qwActM3d = qwActBpd * BBL_TO_M3;
  const qgActM3d = qgActFt3d * FT3_TO_M3;
  const qTotM3d = qoActM3d + qwActM3d + qgActM3d;
  const gvfPct = qTotM3d > 0 ? (qgActM3d / qTotM3d) * 100 : 0;
  const mOil = spec.qoTrueSbpd * BBL_TO_M3 * rhoOSc;
  const mWat = spec.qwTrueSbpd * BBL_TO_M3 * rhoWSc;
  const mGas = spec.qgTrueScfd * FT3_TO_M3 * rhoGSc;
  const rhoOLine = spec.noMass && spec.trueRsSm3 ? (rhoOSc + spec.trueRsSm3 * rhoGSc) / spec.trueBo : (qoActM3d > 0 ? mOil / qoActM3d : rhoOSc);
  const rhoWLine = qwActM3d > 0 ? mWat / qwActM3d : rhoWSc;
  const rhoGLine = qgActM3d > 0 ? mGas / qgActM3d : rhoGSc * spec.trueEg;
  const rhoMix = qTotM3d > 0 ? (mOil + mWat + mGas) / qTotM3d : rhoOSc;
  const qoMeter = qoActBpd / (spec.trueBo * spec.meterBoBiasFactor);
  const qwMeter = spec.corruptCol19 ? spec.qwTrueSbpd * 0.25 : spec.qwTrueSbpd;
  const wcPct = (spec.qwTrueSbpd / (spec.qoTrueSbpd + spec.qwTrueSbpd)) * 100;
  const baseMs = Date.UTC(2026, 5, 1, 8, 0, 0);
  return Array.from({ length: n }, (_, i) => {
    const minutes = i * dtMin;
    const days = minutes / 1440;
    return {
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
      stdOil: qoMeter,
      stdGas: spec.qgTrueScfd,
      stdWater: qwMeter,
      stdWatercut: wcPct,
      gor: spec.qgTrueScfd / qoMeter,
      actOilMass: spec.noMass ? null : mOil,
      actGasMass: spec.noMass ? null : mGas,
      actWaterMass: spec.noMass ? null : mWat,
      stdOilMass: spec.noMass ? null : qoMeter * BBL_TO_M3 * rhoOSc,
      stdGasMass: spec.noMass ? null : mGas,
      stdWaterMass: spec.noMass ? null : mWat,
      stdAccumOil: 100 + qoMeter * days,
      stdAccumGas: 50000 + spec.qgTrueScfd * days,
      stdAccumWater: 20 + qwMeter * days,
      actAccumOil: 100 + qoActBpd * days,
      actAccumGas: 50000 + qgActFt3d * days,
      actAccumWater: 20 + qwActBpd * days,
    };
  });
}

// 1. 6-field zero-bias check
const fields = [
  { name: "15° Heavy", api: 15, brineRhoSc: 1002, pBara: 28, tC: 52, trueBo: 1.07, trueBw: 1.01, trueEg: 24, qoTrueSbpd: 1200, qwTrueSbpd: 300, qgTrueScfd: 280000, meterBoBiasFactor: 0.9 },
  { name: "20.3° Sarvak", api: 20.3, brineRhoSc: 1150, pBara: 40, tC: 68, trueBo: 1.17, trueBw: 1.02, trueEg: 38, qoTrueSbpd: 2400, qwTrueSbpd: 260, qgTrueScfd: 950000, meterBoBiasFactor: 0.88 },
  { name: "31° Medium", api: 31, brineRhoSc: 1030, pBara: 55, tC: 72, trueBo: 1.24, trueBw: 1.02, trueEg: 52, qoTrueSbpd: 3100, qwTrueSbpd: 750, qgTrueScfd: 1650000, meterBoBiasFactor: 0.91 },
  { name: "38° Light", api: 38, brineRhoSc: 1210, pBara: 65, tC: 80, trueBo: 1.32, trueBw: 1.03, trueEg: 62, qoTrueSbpd: 2800, qwTrueSbpd: 420, qgTrueScfd: 2100000, meterBoBiasFactor: 0.89 },
  { name: "40.7° Gadvan", api: 40.7, brineRhoSc: 1166, pBara: 48, tC: 75, trueBo: 1.28, trueBw: 1.02, trueEg: 45, qoTrueSbpd: 1950, qwTrueSbpd: 180, qgTrueScfd: 1500000, meterBoBiasFactor: 0.9 },
  { name: "52° Condensate", api: 52, brineRhoSc: 1015, pBara: 70, tC: 85, trueBo: 1.42, trueBw: 1.03, trueEg: 68, qoTrueSbpd: 900, qwTrueSbpd: 60, qgTrueScfd: 2200000, meterBoBiasFactor: 0.92 },
];
for (const f of fields) {
  const res = ce.runAsmaryCausalEngineV21(buildFieldRows(f), defaultAuxParams, ce.DEFAULT_CAUSAL_ENGINE_CONFIG);
  assert(res.summary.guardedHealthyPassPct >= 95, `${f.name} pass < 95%`);
  assert(res.summary.guardedHealthyMaePct < 1.5, `${f.name} MAE >= 1.5%`);
}

// 2. No-mass-column Standing inversion check
const u40 = ce.evalUniversalBlackOilPvt(50, 75, 40.7, 0.82, 1050);
const noMassRows = buildFieldRows({
  api: 40.7, brineRhoSc: 1050, pBara: 50, tC: 75,
  trueBo: u40.bo, trueBw: u40.bw, trueEg: u40.eg, trueRsSm3: u40.rsSm3Sm3,
  qoTrueSbpd: 2000, qwTrueSbpd: 200, qgTrueScfd: 1500000,
  meterBoBiasFactor: 0.9, noMass: true,
});
const resNoMass = ce.runAsmaryCausalEngineV21(noMassRows, { ...defaultAuxParams, rhoGasStd: 0.82 * 1.225 }, ce.DEFAULT_CAUSAL_ENGINE_CONFIG);
assert(Math.abs(resNoMass.summary.fluidProfile.apiGravity - 40.7) < 3.0, "No-mass API inference drifted");

// 3. pvt.ts sign parity, Col 19 low-WC guard, subset healed water, Roxar 30-col round-trip, downsample
const rows31 = buildFieldRows(fields[2]);
const res31 = ce.runAsmaryCausalEngineV21(rows31, defaultAuxParams, ce.DEFAULT_CAUSAL_ENGINE_CONFIG);
assert(Math.abs(res31.rows[0].rawMassErrPct - computeDerivedRow(rows31[0], defaultAuxParams).massBalanceErrorPct) < 1e-6);

const cleanLowWc = buildFieldRows({ ...fields[2], qoTrueSbpd: 3000, qwTrueSbpd: 60, corruptCol19: false });
assert.equal(ce.runAsmaryCausalEngineV21(cleanLowWc, defaultAuxParams, ce.DEFAULT_CAUSAL_ENGINE_CONFIG).summary.waterColumnHealed, false);

const corruptRows = buildFieldRows({ ...fields[1], corruptCol19: true });
assert.equal(ce.runAsmaryCausalEngineV21(corruptRows, defaultAuxParams, ce.DEFAULT_CAUSAL_ENGINE_CONFIG).summary.waterColumnHealed, true);

const sub = ce.summarizeCausalSubset(rows31.slice(0, 10), new Map(res31.rows.map((r) => [r.idx, r])), res31.summary, 1.5);
assert(Math.abs(sub.cumWaterHealedSbbl - sub.cumWaterRawSbbl) < 1e-6, "Subset cumWaterHealedSbbl mismatch");
assert(res31.rows.every((r) => Number.isFinite(r.qgCorrectedScfd) && r.qgCorrectedScfd > 0), "qgCorrectedScfd must be finite and positive");
assert(res31.summary.cumGasCorrMscf > 0 && Number.isFinite(res31.summary.cumGasDeltaMscf), "cumGas summary invalid");
assert(sub.cumGasCorrMscf > 0 && sub.cumGasCorrMscf < res31.summary.cumGasCorrMscf, "Subset cumGasCorrMscf mismatch");

// 4. Missing actGas channel fallback via non-circular GVF geometry
const missingActGasRows = rows31.map((r) => ({ ...r, actGas: 0 }));
const resMissingActGas = ce.runAsmaryCausalEngineV21(missingActGasRows, defaultAuxParams, ce.DEFAULT_CAUSAL_ENGINE_CONFIG);
const gasRelDiffPct = Math.abs(resMissingActGas.rows[20].qgCorrectedScfd - res31.rows[20].qgCorrectedScfd) / Math.max(1, res31.rows[20].qgCorrectedScfd) * 100;
assert(gasRelDiffPct < 5.0, `Missing actGas GVF fallback drifted by ${gasRelDiffPct.toFixed(2)}%`);

const derived31 = rows31.map((r) => computeDerivedRow(r, defaultAuxParams));
const csv = exportRoxar30ColCsv(derived31, new Map(res31.rows.map((r) => [r.idx, r])), true);
const lines = csv.trim().split("\n").map((l) => l.split(","));
assert.equal(lines[0].length, ROXAR_30_COL_HEADERS.length);
const reimp = classifyAndBuild({ headers: lines[0], rows: lines.slice(1) });
assert(Math.abs(reimp.data[0].pressureBara - rows31[0].pressureBara) < 1e-4);
assert(Math.abs(reimp.data[0].temperatureC - rows31[0].temperatureC) < 1e-4);

const auditCsv = exportCausalAuditCsv(derived31, new Map(res31.rows.map((r) => [r.idx, r])));
assert(auditCsv.includes("Active_Fluid_Basis"));

const arr = Array.from({ length: 1000 }, (_, i) => i);
assert.equal(downsample(arr, 300).at(-1), 999);

// 5. Optimizer non-freeze gate on 90-row 1-min log (windowMinutes=15 -> bufLen=16 used to freeze forever!)
const stepRowsA = buildFieldRows({ ...fields[2], rowsCount: 40, meterBoBiasFactor: 0.90 });
const stepRowsB = buildFieldRows({ ...fields[2], rowsCount: 50, meterBoBiasFactor: 1.12, trueBo: 1.38 }).map((r, idx) => ({
  ...r,
  idx: 40 + idx,
  minutesFromStart: 40 + idx,
  timestamp: new Date(Date.UTC(2026, 5, 1, 8, 40 + idx, 0)),
}));
const stepRes = ce.runAsmaryCausalEngineV21([...stepRowsA, ...stepRowsB], defaultAuxParams, ce.DEFAULT_CAUSAL_ENGINE_CONFIG);
const kBoBefore = stepRes.rows[35].kBo;
const kBoAfter = stepRes.rows[85].kBo;
assert(Math.abs(kBoAfter - kBoBefore) > 0.02, `Optimizer froze after window filled: kBoBefore=${kBoBefore}, kBoAfter=${kBoAfter}`);
assert(Math.abs(stepRes.rows[85].guardedMassErrPct) < 2.0, `Optimizer failed to track regime shift: err=${stepRes.rows[85].guardedMassErrPct}`);

// 6. Mass-rate unit normalization gate (t/d, kg/h, lb/d -> kg/d) + pressure mbar & temp K
const unitTable = {
  headers: [
    "Timestamp", "Pressure (mbara)", "Temperature (K)",
    "Std. Oil Flowrate (SBPD)", "Std. Gas Flowrate (SCFD)", "Std. Water Flowrate (SBPD)",
    "Act. Oil Mass Rate (t/d)", "Std. Oil Mass Rate (kg/h)", "Act. Water Mass Rate (lb/d)"
  ],
  rows: [[
    "2026-09-25T02:31:00.000Z", 40000, 341.15,
    1000, 500000, 200,
    140, 5833.333333, 100000
  ]],
};
const unitParsed = classifyAndBuild(unitTable);
assert(Math.abs(unitParsed.data[0].pressureBara - 40.0) < 1e-3, "mbara pressure normalization failed");
assert(Math.abs(unitParsed.data[0].temperatureC - 68.0) < 1e-3, "Kelvin temperature normalization failed");
assert(Math.abs(unitParsed.data[0].actOilMass - 140000) < 1e-2, "t/d mass normalization failed");
assert(Math.abs(unitParsed.data[0].stdOilMass - 140000) < 1.0, "kg/h mass normalization failed");
assert(Math.abs(unitParsed.data[0].actWaterMass - 45359.237) < 1.0, "lb/d mass normalization failed");
// ISO-8601 Z timezone preservation (must NOT strip Z and shift by local offset)
assert.equal(unitParsed.data[0].timestamp.toISOString(), "2026-09-25T02:31:00.000Z", "ISO-8601 Z timestamp shifted on parse");

// 7. No-mass + zero mixtureDensity fallback gate (must use phase densities, NOT 1 kg/m3 / SHUT_IN_HOLD)
const zeroMixRows = noMassRows.map((r) => ({ ...r, mixtureDensity: 0 }));
const resZeroMix = ce.runAsmaryCausalEngineV21(zeroMixRows, { ...defaultAuxParams, rhoGasStd: 0.82 * 1.225 }, ce.DEFAULT_CAUSAL_ENGINE_CONFIG);
assert(resZeroMix.summary.healthyCount > 50, `Zero mixtureDensity collapsed into SHUT_IN_HOLD: healthy=${resZeroMix.summary.healthyCount}`);
assert(resZeroMix.summary.guardedHealthyPassPct >= 95, `Zero mixtureDensity fallback pass=${resZeroMix.summary.guardedHealthyPassPct}`);

fs.rmSync(outDir, { recursive: true, force: true });
console.log("ALL ASMARY CAUSAL ENGINE v2.2.0 QC GATES PASSED (6 fields + no-mass + zero-rhoMix + optimizer non-freeze + mass/mbar/K units + ISO-Z round-trip + Col19 + stdGas/GVF + subset + 30-col)");
