/**
 * Honest Physics & External QC Upgrade Tests (v4.4 — TDD RED -> GREEN).
 * Verifies Roxar 2600MV defaults, total-std gas basis, API MPMS Ch. 20.3
 * Act-vs-Std mass-balance closure, GOR < Rs physical violation flag,
 * and 7-gate diagnostic scope tagging.
 */
import { describe, expect, it } from "vitest";
import { computeDerivedRow } from "../pvt";
import { computeMeterDiagnostics } from "../diagnostics";
import { defaultAuxParams } from "../../data/defaultsAux";
import type { MpfmRow } from "../../types";

function makeRow(overrides: Partial<MpfmRow> = {}): MpfmRow {
  return {
    idx: 0,
    timestamp: new Date("2026-12-10T12:00:00Z"),
    minutesFromStart: 0,
    pressureRaw: 30,
    pressureUnit: "bar(a)",
    pressureBara: 30,
    temperatureRaw: 55,
    temperatureUnit: "°C",
    temperatureC: 55,
    stdOil: 1000,
    stdGas: 25000,
    stdWater: 200,
    stdWatercut: 16.67,
    gor: 25,
    actOil: 1070,
    actGas: 500,
    actWater: 200,
    actGVF: 40,
    mixtureDensity: 600,
    oilDensity: 830,
    gasDensity: 25,
    waterDensity: 1080,
    permittivity: 10,
    conductivity: 0.3,
    differentialPressure: 250,
    stdOilMass: null,
    stdGasMass: null,
    stdWaterMass: null,
    actOilMass: null,
    actGasMass: null,
    actWaterMass: null,
    stdAccumOil: null,
    stdAccumGas: null,
    stdAccumWater: null,
    actAccumOil: null,
    actAccumGas: null,
    actAccumWater: null,
    ...overrides,
  };
}

describe("v4.4 Honest Physics & External QC Upgrade", () => {
  it("defaults to total-std gas basis and Roxar 2600MV 50mm (beta=0.55) Venturi geometry", () => {
    expect(defaultAuxParams.gasBasis).toBe("total-std");
    expect(defaultAuxParams.pipeInternalDiameterMm).toBe(50);
    expect(defaultAuxParams.throatDiameterMm).toBeCloseTo(27.5, 2);
  });

  it("computes API MPMS Ch. 20.3 Act-vs-Std mass-balance error (%) from direct mass channels", () => {
    const balancedRow = makeRow({
      stdOilMass: 100,
      stdWaterMass: 50,
      stdGasMass: 10,
      actOilMass: 100,
      actWaterMass: 50,
      actGasMass: 10,
    });
    const dBalanced = computeDerivedRow(balancedRow, defaultAuxParams);
    expect(dBalanced.massBalanceErrorPct).toBeCloseTo(0, 4);

    const mismatchedRow = makeRow({
      stdOilMass: 100,
      stdWaterMass: 50,
      stdGasMass: 10, // total std = 160
      actOilMass: 108,
      actWaterMass: 50,
      actGasMass: 10, // total act = 168 -> +5.0%
    });
    const dMismatch = computeDerivedRow(mismatchedRow, defaultAuxParams);
    expect(dMismatch.massBalanceErrorPct).toBeCloseTo(5.0, 2);
  });

  it("falls back to rate * density mass-balance when direct mass channels are null", () => {
    const row = makeRow({
      stdOilMass: null,
      actOilMass: null,
      stdOil: 1000,
      actOil: 1000,
      stdWater: 0,
      actWater: 0,
      stdGas: 0,
      actGas: 0,
      oilDensity: defaultAuxParams.rhoOilStd,
    });
    const d = computeDerivedRow(row, defaultAuxParams);
    expect(d.massBalanceErrorPct).toBeCloseTo(0, 3);
  });

  it("flags physically impossible Measured GOR < Model Rs", () => {
    const okRow = makeRow({ gor: 500 });
    const badRow = makeRow({ gor: 1, pressureBara: 80, temperatureC: 50 });
    expect(computeDerivedRow(okRow, defaultAuxParams).gorBelowRsFlag).toBe(false);
    expect(computeDerivedRow(badRow, defaultAuxParams).gorBelowRsFlag).toBe(true);
  });

  it("includes 7th API 20.3 Mass Balance diagnostic gate with explicit scope metadata", () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      makeRow({
        idx: i,
        minutesFromStart: i,
        stdOilMass: 100,
        stdWaterMass: 50,
        stdGasMass: 10,
        actOilMass: 112, // +7.5% mass mismatch -> FAIL (> 5%)
        actWaterMass: 50,
        actGasMass: 10,
      })
    );
    const derived = rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const report = computeMeterDiagnostics(rows, derived, defaultAuxParams);
    expect(report.checks).toHaveLength(7);

    const massGate = report.checks.find((c) => c.id === "mass_balance");
    expect(massGate).toBeDefined();
    expect(massGate?.status).toBe("FAIL");
    expect(massGate?.scope).toBe("PVT_MASS");

    const wcGate = report.checks.find((c) => c.id === "wc_consistency");
    expect(wcGate?.scope).toBe("INTERNAL");
  });
});
