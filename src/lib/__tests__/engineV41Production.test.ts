import { describe, expect, it } from "vitest";
import {
  assessWindowStabilityV41,
  computeLineFreeGasSgV41,
  decomposeMultichokePvtVsSlipV41,
  detectCol19WaterCorruption,
  evalBlackOilPvtV41,
  evalBoFromRs,
  runAsmaryCausalEngineV41,
  solveHcLaplaceMapV41,
  solveSeriesV41,
  type FluidSpecV41,
} from "../engineV41Production";
import { DEFAULT_CAUSAL_ENGINE_CONFIG, summarizeCausalSubset } from "../causalEngineV21";
import { defaultAuxParams } from "../../data/defaultsAux";
import { BBL_TO_M3, FT3_TO_M3 } from "../units";
import type { MpfmRow } from "../../types";

function makeRow(idx: number, overrides: Partial<MpfmRow> = {}): MpfmRow {
  return {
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
    actOilMass: 330000,
    actGasMass: 7300,
    actWaterMass: 25750,
    stdOil: 2200,
    stdWater: 148,
    stdGas: 1450000,
    stdWatercut: 6.3,
    gor: 659,
    stdOilMass: 325000,
    stdGasMass: 12300,
    stdWaterMass: 25750,
    stdAccumOil: idx * 1.5,
    stdAccumGas: idx * 1000,
    stdAccumWater: idx * 0.1,
    actAccumOil: idx * 1.7,
    actAccumWater: idx * 0.1,
    ...overrides,
  };
}

describe("Asmary Engine v4.1.0 (Production-Guarded)", () => {
  it("preserves Dual-SG free-gas condensation for GVF <= 95% and smoothly tapers above 95%", () => {
    const sgStandard = computeLineFreeGasSgV41(40, 0.92, 0.02, 0.03, "stock_tank_total", 0.07, 60);
    const sgWet965 = computeLineFreeGasSgV41(40, 0.92, 0.02, 0.03, "stock_tank_total", 0.07, 96.5);
    const sgWet99 = computeLineFreeGasSgV41(40, 0.92, 0.02, 0.03, "stock_tank_total", 0.07, 99.0);
    expect(sgStandard).toBeLessThan(0.92);
    expect(sgWet965).toBeGreaterThan(sgStandard);
    expect(sgWet99).toBeCloseTo(0.92, 6);
  });

  it("maintains zero internal Bo(Rs) inconsistency for both Standing and Vasquez-Beggs", () => {
    for (const corr_model of ["standing", "vasquez_beggs"] as const) {
      for (const api of [22, 36]) {
        const fluid: FluidSpecV41 = { api, sg_g_sc: 0.85, corr_model };
        const pvt = evalBlackOilPvtV41(450, 140, fluid, 55);
        expect(evalBoFromRs(pvt.rs0, 140, fluid)).toBeCloseTo(pvt.bo0, 10);
      }
    }
  });

  it("enforces empirical uncertainty hierarchy (CI_Gas > CI_Oil >> CI_Water) and 0% water bleed", () => {
    const fluid: FluidSpecV41 = { api: 28.0, sg_g_sc: 0.85, salinity_ppm: 120000 };
    const pvt = evalBlackOilPvtV41(400, 130, fluid, 55);
    const qoAct = 350.0;
    const qgAct = 450.0;
    const qwAct = 60.0;
    const mHcTrue =
      (qoAct / pvt.bo0) * (pvt.rho_o_sc + pvt.rs0 * 0.178107606679 * pvt.rho_g_sc) +
      qgAct * pvt.eg0 * pvt.rho_g_free_sc;

    const r1 = solveHcLaplaceMapV41({
      p_psia: 400,
      t_f: 130,
      qo_act_m3d: qoAct,
      qg_act_m3d: qgAct,
      qw_act_m3d: qwAct,
      m_hc_obs_kgd: mHcTrue * 1.03,
      fluid,
    });
    const r2 = solveHcLaplaceMapV41({
      p_psia: 400,
      t_f: 130,
      qo_act_m3d: qoAct,
      qg_act_m3d: qgAct,
      qw_act_m3d: qwAct,
      m_hc_obs_kgd: mHcTrue * 0.94,
      fluid,
    });

    expect(r1.status_badge).toBe("GREEN_VALID");
    expect(Math.abs(r1.diagnostics.hc_mass_res_pct)).toBeLessThan(0.5);
    expect(r1.rates.qg_ci90_pct).toBeGreaterThan(r1.rates.qo_ci90_pct);
    expect(r1.rates.qo_ci90_pct).toBeGreaterThan(r1.rates.qw_ci90_pct);
    expect(r1.rates.qo_p05_stbd).toBeGreaterThanOrEqual(0);
    expect(r1.rates.qg_p05_scfd).toBeGreaterThanOrEqual(0);
    // Decoupled water: 0.000000% hydrocarbon bleed
    expect(Math.abs(r1.rates.qw_p50_stbd - r2.rates.qw_p50_stbd)).toBeLessThan(1e-12);
  });

  it("activates Guard 1 (Wet-Gas > 95% & Extreme > 98%) without bound hits", () => {
    const fluid: FluidSpecV41 = { api: 38.0, sg_g_sc: 0.82 };
    const pvt = evalBlackOilPvtV41(650, 120, fluid, 96.8);
    const qoAct = 25.0;
    const qgAct = 755.0;
    const mHc =
      (qoAct / pvt.bo0) * (pvt.rho_o_sc + pvt.rs0 * 0.178107606679 * pvt.rho_g_sc) +
      qgAct * pvt.eg0 * pvt.rho_g_free_sc;

    const res = solveHcLaplaceMapV41({
      p_psia: 650,
      t_f: 120,
      qo_act_m3d: qoAct,
      qg_act_m3d: qgAct,
      qw_act_m3d: 0.0,
      m_hc_obs_kgd: mHc * 1.02,
      fluid,
    });
    expect(res.regime_status).toBe("WET_GAS_REGIME_WARNING");
    expect(res.status_badge).toBe("AMBER_WET_GAS");
    expect(res.diagnostics.bound_hit).toBe(false);
  });

  it("activates Guard 2 (Rolling Stability & Phase-Lag Transient Hold) and freezes theta_MAP", () => {
    const stab = assessWindowStabilityV41([400, 410, 520, 390, 550], [50, 52, 51, 50, 53], [300, 310, 305, 302, 308]);
    expect(stab.is_steady).toBe(false);
    expect(stab.status).toBe("TRANSIENT_HOLD_LAST_THETA");

    const fluid: FluidSpecV41 = { api: 30.0, sg_g_sc: 0.85 };
    const pvt = evalBlackOilPvtV41(400, 130, fluid, 50);
    const mHcSteady =
      (300 / pvt.bo0) * (pvt.rho_o_sc + pvt.rs0 * 0.178107606679 * pvt.rho_g_sc) +
      300 * pvt.eg0 * pvt.rho_g_free_sc;
    const mOilExpected = (300 / pvt.bo0) * pvt.rho_o_sc;

    const series = solveSeriesV41(
      [
        { p_psia: 400, t_f: 130, qo_act_m3d: 300, qg_act_m3d: 300, m_hc_obs_kgd: mHcSteady * 1.02, m_oil_obs_kgd: mOilExpected },
        { p_psia: 400, t_f: 130, qo_act_m3d: 300, qg_act_m3d: 300, m_hc_obs_kgd: mHcSteady * 1.02, m_oil_obs_kgd: mOilExpected * 1.25 },
      ],
      fluid,
      5
    );
    expect(series[0].status_badge).toBe("GREEN_VALID");
    expect(series[1].status_badge).toBe("AMBER_TRANSIENT_HOLD");
    expect(series[1].theta_map.k_rs).toBeCloseTo(series[0].theta_map.k_rs, 10);
  });

  it("activates Guard 3 (Non-Circular Gas-Density Guard) when |mismatch| > 5.5%", () => {
    const fluid: FluidSpecV41 = { api: 30.0, sg_g_sc: 0.85 };
    const pvt = evalBlackOilPvtV41(400, 130, fluid, 50);
    const res = solveHcLaplaceMapV41({
      p_psia: 400,
      t_f: 130,
      qo_act_m3d: 300,
      qg_act_m3d: 300,
      qw_act_m3d: 20,
      m_hc_obs_kgd: 250000,
      fluid,
      rho_g_mpfm_line: pvt.rho_g_line * 1.12,
    });
    expect(res.diagnostics.gas_density_guard_flag).toBe(true);
    expect(res.status_badge).toBe("RED_GAS_DENSITY_GUARD");
  });

  it("activates Guard 4 (Multi-Choke Slip Decomposer) on real 3-choke MOS data (P > 90%)", () => {
    const fluid: FluidSpecV41 = { api: 20.5, sg_g_sc: 0.91 };
    const slip = decomposeMultichokePvtVsSlipV41(
      [
        { choke_64: 24, qg_mpfm: 420, qg_mos: 340, qo_mpfm: 1450, qo_mos: 1420, p_bara: 28, t_c: 50 },
        { choke_64: 32, qg_mpfm: 680, qg_mos: 610, qo_mpfm: 2250, qo_mos: 2210, p_bara: 24, t_c: 52 },
        { choke_64: 40, qg_mpfm: 890, qg_mos: 870, qo_mpfm: 2950, qo_mos: 2910, p_bara: 19, t_c: 54 },
      ],
      fluid
    );
    expect(slip.status_badge).toBe("RED_SLIP_DETECTED");
    expect(slip.prob_non_pvt_slip_gt_6pct).toBeGreaterThan(90);
  });

  it("detects Col-19 GVF mirror corruption and runs full dashboard adapter cleanly", () => {
    expect(
      detectCol19WaterCorruption(
        [45.1, 45.2, 45.0, 45.3, 45.1, 45.2],
        [45.1, 45.2, 45.0, 45.3, 45.1, 45.2],
        [150, 151, 149, 150, 152, 150]
      )
    ).toBe(true);

    const rows = Array.from({ length: 12 }, (_, i) => makeRow(i));
    const res = runAsmaryCausalEngineV41(rows, defaultAuxParams, {
      ...DEFAULT_CAUSAL_ENGINE_CONFIG,
      engineVersion: "v4.1",
    });
    expect(res.rows.length).toBe(12);
    expect(res.summary.engineVersion).toBe("v4.1");
    expect(res.summary.boundHitCount).toBe(0);
    for (const o of res.rows) {
      expect(Number.isFinite(o.qoCorrectedSbpd)).toBe(true);
      expect(Number.isFinite(o.qgCorrectedScfd)).toBe(true);
      expect(Number.isFinite(o.qwCorrectedSbpd)).toBe(true);
    }

    const byIdx = new Map(res.rows.map((o) => [o.idx, o]));
    const sub = summarizeCausalSubset(rows.slice(2, 8), byIdx, res.summary, 1.5);
    expect(sub.rowCount).toBe(6);
    expect(sub.engineVersion).toBe("v4.1");
  });

  it("G9: avoids false-positive TRANSIENT_HOLD on HP 110-bar live oil and closes Dual-SG HC mass < 0.1%", () => {
    const pBara = 110.0;
    const tC = 90.0;
    const pvtHp = evalBlackOilPvtV41(pBara * 14.5037738, tC * 1.8 + 32.0, {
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

    const hpRows: MpfmRow[] = Array.from({ length: 12 }, (_, i) => ({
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

    const hpRes = runAsmaryCausalEngineV41(hpRows, defaultAuxParams, {
      ...DEFAULT_CAUSAL_ENGINE_CONFIG,
      engineVersion: "v4.1",
    });
    expect(hpRes.summary.stateCounts.TRANSIENT_HOLD).toBe(0);
    expect(hpRes.summary.overallStatusBadge).toBe("GREEN_VALID");
    const lastRow = hpRes.rows[hpRes.rows.length - 1];
    expect(Math.abs(lastRow.phaseLagMismatchPct ?? 99)).toBeLessThan(0.5);
    const hcMassErrPct = (Math.abs((lastRow.stdOilMassCorrKgd + lastRow.stdGasMassCorrKgd) - (mOilLive + mGasFree)) / (mOilLive + mGasFree)) * 100.0;
    expect(hcMassErrPct).toBeLessThan(0.1);
  });
});
