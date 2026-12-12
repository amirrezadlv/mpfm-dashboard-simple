/**
 * Asmary Engine v4.1.0 (Production-Guarded) Zero-Dependency Node QC Gate Runner.
 * Compiles src/lib/engineV41Production.ts via TypeScript to CommonJS in a temp dir
 * and executes all physics, guard, edge-case, and dashboard-adapter assertions.
 *
 * Usage: node scripts/run-v41-parity-qc.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "asmary-v41-qc-"));

try {
  execFileSync(
    process.execPath,
    [
      path.resolve("node_modules/typescript/bin/tsc"),
      "src/lib/engineV41Production.ts",
      "src/lib/causalEngineV21.ts",
      "src/lib/exportAndFilter.ts",
      "src/lib/pvt.ts",
      "src/data/defaultsAux.ts",
      "--outDir",
      tmpDir,
      "--module",
      "commonjs",
      "--target",
      "es2020",
      "--moduleResolution",
      "node",
      "--esModuleInterop",
      "--skipLibCheck",
    ],
    { stdio: "inherit" }
  );

  const v41 = require(path.join(tmpDir, "lib/engineV41Production.js"));
  const v22 = require(path.join(tmpDir, "lib/causalEngineV21.js"));
  const auxMod = require(path.join(tmpDir, "data/defaultsAux.js"));
  const exp = require(path.join(tmpDir, "lib/exportAndFilter.js"));

  let passed = 0;
  const gate = (name, fn) => {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  };

  console.log("=== ASMARY ENGINE v4.1.0 PRODUCTION-GUARDED QC SUITE ===");

  gate("G1: Dual-SG Free-Gas Condensation & Wet-Gas Taper (> 95% GVF)", () => {
    const sgStd = v41.computeLineFreeGasSgV41(40, 0.92, 0.02, 0.03, "stock_tank_total", 0.07, 60);
    const sg965 = v41.computeLineFreeGasSgV41(40, 0.92, 0.02, 0.03, "stock_tank_total", 0.07, 96.5);
    const sg990 = v41.computeLineFreeGasSgV41(40, 0.92, 0.02, 0.03, "stock_tank_total", 0.07, 99.0);
    assert.ok(sgStd < 0.92 && sgStd > 0.62);
    assert.ok(sg965 > sgStd && sg965 < 0.92);
    assert.ok(Math.abs(sg990 - 0.92) < 1e-12);
  });

  gate("G2: Unified Bo(Rs) Internal Consistency (Standing & Vasquez-Beggs < 1e-12)", () => {
    for (const corr_model of ["standing", "vasquez_beggs"]) {
      for (const api of [16.5, 22.0, 36.0]) {
        const fluid = { api, sg_g_sc: 0.86, corr_model };
        const base = v41.evalBlackOilPvtV41(450, 140, fluid, 55);
        const boCheck = v41.evalBoFromRs(base.rs0, 140, fluid);
        assert.ok(Math.abs(boCheck - base.bo0) < 1e-12);
      }
    }
  });

  gate("G3: Laplace MAP Mass Closure (< 0.5%), CI Hierarchy (Gas > Oil >> Water), 0% Water Bleed", () => {
    const fluid = { api: 28.0, sg_g_sc: 0.85, salinity_ppm: 120000 };
    const base = v41.evalBlackOilPvtV41(400, 130, fluid, 55);
    const mHcTrue =
      (350 / base.bo0) * (base.rho_o_sc + base.rs0 * 0.178107606679 * base.rho_g_sc) +
      450 * base.eg0 * base.rho_g_free_sc;

    const r1 = v41.solveHcLaplaceMapV41({
      p_psia: 400,
      t_f: 130,
      qo_act_m3d: 350,
      qg_act_m3d: 450,
      qw_act_m3d: 60,
      m_hc_obs_kgd: mHcTrue * 1.03,
      fluid,
    });
    const r2 = v41.solveHcLaplaceMapV41({
      p_psia: 400,
      t_f: 130,
      qo_act_m3d: 350,
      qg_act_m3d: 450,
      qw_act_m3d: 60,
      m_hc_obs_kgd: mHcTrue * 0.94,
      fluid,
    });
    assert.equal(r1.status_badge, "GREEN_VALID");
    assert.ok(Math.abs(r1.diagnostics.hc_mass_res_pct) < 0.5);
    assert.ok(r1.rates.qg_ci90_pct > r1.rates.qo_ci90_pct);
    assert.ok(r1.rates.qo_ci90_pct > r1.rates.qw_ci90_pct);
    assert.ok(r1.rates.qo_p05_stbd >= 0 && r1.rates.qg_p05_scfd >= 0);
    assert.ok(Math.abs(r1.rates.qw_p50_stbd - r2.rates.qw_p50_stbd) < 1e-12);
  });

  gate("G4: Guard 1 Wet-Gas Regime (GVF > 95% AMBER_WET_GAS, GVF > 98% EXTREME_WET_GAS_LOCKED)", () => {
    const fluid = { api: 38.0, sg_g_sc: 0.82 };
    const b1 = v41.evalBlackOilPvtV41(650, 120, fluid, 96.8);
    const m1 = (25 / b1.bo0) * (b1.rho_o_sc + b1.rs0 * 0.178107606679 * b1.rho_g_sc) + 755 * b1.eg0 * b1.rho_g_free_sc;
    const r1 = v41.solveHcLaplaceMapV41({ p_psia: 650, t_f: 120, qo_act_m3d: 25, qg_act_m3d: 755, qw_act_m3d: 0, m_hc_obs_kgd: m1 * 1.02, fluid });
    assert.equal(r1.regime_status, "WET_GAS_REGIME_WARNING");
    assert.equal(r1.status_badge, "AMBER_WET_GAS");
    assert.equal(r1.diagnostics.bound_hit, false);

    const b2 = v41.evalBlackOilPvtV41(650, 120, fluid, 98.7);
    const m2 = (10 / b2.bo0) * (b2.rho_o_sc + b2.rs0 * 0.178107606679 * b2.rho_g_sc) + 780 * b2.eg0 * b2.rho_g_free_sc;
    const r2 = v41.solveHcLaplaceMapV41({ p_psia: 650, t_f: 120, qo_act_m3d: 10, qg_act_m3d: 780, qw_act_m3d: 0, m_hc_obs_kgd: m2 * 1.01, fluid });
    assert.equal(r2.regime_status, "EXTREME_WET_GAS_LOCKED");
    assert.equal(r2.status_badge, "AMBER_WET_GAS");
  });

  gate("G5: Guard 2 Rolling Stability & Oil Phase-Lag Transient Hold (Freezes theta_MAP)", () => {
    const stab = v41.assessWindowStabilityV41([400, 410, 520, 390, 550], [50, 52, 51, 50, 53], [300, 310, 305, 302, 308]);
    assert.equal(stab.is_steady, false);
    const fluid = { api: 30.0, sg_g_sc: 0.85 };
    const base = v41.evalBlackOilPvtV41(400, 130, fluid, 50);
    const mHc = (300 / base.bo0) * (base.rho_o_sc + base.rs0 * 0.178107606679 * base.rho_g_sc) + 300 * base.eg0 * base.rho_g_free_sc;
    const mOilExp = (300 / base.bo0) * base.rho_o_sc;
    const seq = v41.solveSeriesV41(
      [
        { p_psia: 400, t_f: 130, qo_act_m3d: 300, qg_act_m3d: 300, m_hc_obs_kgd: mHc * 1.02, m_oil_obs_kgd: mOilExp },
        { p_psia: 400, t_f: 130, qo_act_m3d: 300, qg_act_m3d: 300, m_hc_obs_kgd: mHc * 1.02, m_oil_obs_kgd: mOilExp * 1.25 },
      ],
      fluid,
      5
    );
    assert.equal(seq[0].status_badge, "GREEN_VALID");
    assert.equal(seq[1].status_badge, "AMBER_TRANSIENT_HOLD");
    assert.ok(Math.abs(seq[1].theta_map.k_rs - seq[0].theta_map.k_rs) < 1e-12);
  });

  gate("G6: Guard 3 Non-Circular Gas-Density Guard (> 5.5% -> RED_GAS_DENSITY_GUARD)", () => {
    const fluid = { api: 30.0, sg_g_sc: 0.85 };
    const base = v41.evalBlackOilPvtV41(400, 130, fluid, 50);
    const res = v41.solveHcLaplaceMapV41({
      p_psia: 400,
      t_f: 130,
      qo_act_m3d: 300,
      qg_act_m3d: 300,
      qw_act_m3d: 20,
      m_hc_obs_kgd: 250000,
      fluid,
      rho_g_mpfm_line: base.rho_g_line * 1.12,
    });
    assert.equal(res.diagnostics.gas_density_guard_flag, true);
    assert.equal(res.status_badge, "RED_GAS_DENSITY_GUARD");
  });

  gate("G7: Guard 4 Multi-Choke PVT vs. Hydrodynamic Slip Decomposer (P > 90% -> RED_SLIP_DETECTED)", () => {
    const fluid = { api: 20.5, sg_g_sc: 0.91 };
    const slip = v41.decomposeMultichokePvtVsSlipV41(
      [
        { choke_64: 24, qg_mpfm: 420, qg_mos: 340, qo_mpfm: 1450, qo_mos: 1420, p_bara: 28, t_c: 50 },
        { choke_64: 32, qg_mpfm: 680, qg_mos: 610, qo_mpfm: 2250, qo_mos: 2210, p_bara: 24, t_c: 52 },
        { choke_64: 40, qg_mpfm: 890, qg_mos: 870, qo_mpfm: 2950, qo_mos: 2910, p_bara: 19, t_c: 54 },
      ],
      fluid
    );
    assert.equal(slip.status_badge, "RED_SLIP_DETECTED");
    assert.ok(slip.prob_non_pvt_slip_gt_6pct > 90.0);
  });

  gate("G8: Dashboard Adapter (Empty, No-Mass, Col-19, Brush Subset, 30-Col & Audit CSV)", () => {
    const emptyRes = v41.runAsmaryCausalEngineV41([], auxMod.defaultAuxParams, v22.DEFAULT_CAUSAL_ENGINE_CONFIG);
    assert.equal(emptyRes.rows.length, 0);

    const rows = Array.from({ length: 15 }, (_, idx) => ({
      idx,
      timestamp: new Date(Date.UTC(2026, 0, 1, 0, idx)),
      minutesFromStart: idx,
      pressureRaw: 350,
      pressureBara: 25.15,
      temperatureRaw: 120,
      temperatureC: 48.89,
      differentialPressure: 250,
      permittivity: 2.4,
      conductivity: 0.01,
      mixtureDensity: 420,
      oilDensity: 830,
      gasDensity: 21.5,
      waterDensity: 1080,
      actOil: 2500,
      actGas: 12000,
      actWater: 150,
      actGVF: 45.0,
      actOilMass: null,
      actGasMass: null,
      actWaterMass: null,
      stdOil: 2200,
      stdWater: 45.0, // Corrupted Col 19 mirroring Act.GVF!
      stdGas: 1450000,
      stdWatercut: 6.3,
      gor: 659,
      stdOilMass: null,
      stdGasMass: null,
      stdWaterMass: null,
      stdAccumOil: idx * 1.5,
      stdAccumGas: idx * 1000,
      stdAccumWater: idx * 0.1,
      actAccumOil: idx * 1.7,
      actAccumWater: idx * 0.1,
    }));

    const res = v41.runAsmaryCausalEngineV41(rows, auxMod.defaultAuxParams, {
      ...v22.DEFAULT_CAUSAL_ENGINE_CONFIG,
      engineVersion: "v4.1",
    });
    assert.equal(res.rows.length, 15);
    assert.equal(res.summary.waterColumnHealed, true);
    assert.equal(res.summary.engineVersion, "v4.1");
    for (const o of res.rows) {
      assert.ok(Number.isFinite(o.qoCorrectedSbpd) && o.qoCorrectedSbpd > 0);
      assert.ok(Number.isFinite(o.qgCorrectedScfd) && o.qgCorrectedScfd > 0);
      assert.ok(Number.isFinite(o.qwCorrectedSbpd) && o.qwCorrectedSbpd > 0);
    }

    const byIdx = new Map(res.rows.map((o) => [o.idx, o]));
    const sub = v22.summarizeCausalSubset(rows.slice(3, 10), byIdx, res.summary, 1.5);
    assert.equal(sub.rowCount, 7);
    assert.equal(sub.engineVersion, "v4.1");

    const derived = rows.map((row) => ({ row, massBalanceErrorPct: 0, boModel: 1.15 }));
    const csv30 = exp.exportRoxar30ColCsv(derived, byIdx, true);
    const hdr30 = csv30.split("\n")[0].split(",");
    assert.equal(hdr30.length, 30);

    const csvAudit = exp.exportCausalAuditCsv(derived, byIdx);
    const hdrAudit = csvAudit.split("\n")[0].split(",");
    assert.ok(hdrAudit.includes("Engine_Version") && hdrAudit.includes("Status_Badge") && hdrAudit.includes("Qo_CI90_Pct"));
  });

  gate("G9: HP 110-bar Live-Oil Phase-Lag Zero-False-Positive & Dual-SG Mass Closure", () => {
    const BBL_TO_M3 = 0.158987294928;
    const FT3_TO_M3 = 0.028316846592;
    const pBara = 110.0;
    const tC = 90.0;
    const pvtHp = v41.evalBlackOilPvtV41(pBara * 14.5037738, tC * 1.8 + 32.0, {
      api: 52.0,
      sg_g_sc: 0.78,
      sg_g_basis: "stock_tank_total",
    });
    const qoTrue = 600.0;
    const qwTrue = 40.0;
    const qoActM3d = qoTrue * BBL_TO_M3 * pvtHp.bo0;
    const qwActM3d = qwTrue * BBL_TO_M3 * pvtHp.bw;
    const qgActM3d = 350.0;
    const qTot = qoActM3d + qwActM3d + qgActM3d;
    const mOilLive = qoTrue * BBL_TO_M3 * (pvtHp.rho_o_sc + pvtHp.rs0 * 0.178107606679 * pvtHp.rho_g_sc);
    const mGasFree = qgActM3d * pvtHp.eg0 * pvtHp.rho_g_free_sc;
    const mWat = qwTrue * BBL_TO_M3 * 1015.0;
    const qgTotScfd = qoTrue * pvtHp.rs0 + (qgActM3d * pvtHp.eg0) / FT3_TO_M3;

    const hpRows = Array.from({ length: 12 }, (_, i) => ({
      idx: i,
      timestamp: new Date(Date.UTC(2026, 6, 1, 8, i, 0)),
      minutesFromStart: i,
      pressureRaw: pBara, pressureUnit: "bara", pressureBara: pBara,
      temperatureRaw: tC, temperatureUnit: "C", temperatureC: tC,
      differentialPressure: 220, permittivity: 3.0, conductivity: 0.02,
      mixtureDensity: (mOilLive + mGasFree + mWat) / qTot,
      oilDensity: mOilLive / qoActM3d,
      gasDensity: pvtHp.rho_g_line,
      waterDensity: mWat / qwActM3d,
      actOil: qoActM3d / BBL_TO_M3,
      actGas: qgActM3d / FT3_TO_M3,
      actWater: qwActM3d / BBL_TO_M3,
      actGVF: (qgActM3d / qTot) * 100.0,
      stdOil: qoTrue * 1.1,
      stdGas: qgTotScfd,
      stdWater: qwTrue,
      stdWatercut: (qwTrue / (qoTrue * 1.1 + qwTrue)) * 100.0,
      gor: qgTotScfd / (qoTrue * 1.1),
      actOilMass: mOilLive,
      actGasMass: mGasFree,
      actWaterMass: mWat,
      stdOilMass: qoTrue * 1.1 * BBL_TO_M3 * pvtHp.rho_o_sc,
      stdGasMass: qgTotScfd * FT3_TO_M3 * pvtHp.rho_g_sc,
      stdWaterMass: mWat,
      stdAccumOil: 100 + i, stdAccumGas: 5000 + i, stdAccumWater: 20 + i,
      actAccumOil: 100 + i, actAccumGas: 5000 + i, actAccumWater: 20 + i,
    }));

    const hpRes = v41.runAsmaryCausalEngineV41(hpRows, auxMod.defaultAuxParams, {
      ...v22.DEFAULT_CAUSAL_ENGINE_CONFIG,
      engineVersion: "v4.1",
    });
    assert.strictEqual(hpRes.summary.stateCounts.TRANSIENT_HOLD, 0);
    assert.strictEqual(hpRes.summary.overallStatusBadge, "GREEN_VALID");
    const lastRow = hpRes.rows[hpRes.rows.length - 1];
    assert.ok(Math.abs(lastRow.phaseLagMismatchPct ?? 99) < 0.5);
    const hcMassErrPct = (Math.abs((lastRow.stdOilMassCorrKgd + lastRow.stdGasMassCorrKgd) - (mOilLive + mGasFree)) / (mOilLive + mGasFree)) * 100.0;
    assert.ok(hcMassErrPct < 0.1);
  });

  console.log(`\nALL ${passed}/${passed} ASMARY ENGINE v4.1.0 QC GATES PASSED!`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
