/**
 * Honest Physics & External QC Upgrade Tests (v4.4 / v4.4.1 / v4.5 / v5.0 - TDD RED -> GREEN).
 * Verifies Roxar 2600MV defaults, total-std gas basis, API MPMS Ch. 20.3
 * Act-vs-Std mass-balance closure, partial-null mass channel symmetry,
 * GOR < Rs physical violation flag & diagnostic escalation, CSV export parity,
 * 7-gate diagnostic scope tagging, external lab-anchor conversions, and
 * v5.0 lab-anchored Bo / oil density drift summary.
 */
import { describe, expect, it } from "vitest";
import { computeDerivedRow } from "../pvt";
import { computeMeterDiagnostics } from "../diagnostics";
import { exportDerivedRowsToCsv } from "../exportAndFilter";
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

  it("ignores unpaired direct mass channels instead of creating a fake mass-balance error", () => {
    const partialNullRow = makeRow({
      stdOilMass: 100,
      actOilMass: 100,
      stdWaterMass: 50,
      actWaterMass: null, // missing actual water mass channel
      stdGasMass: null,
      actGasMass: 10, // missing std gas mass channel
    });
    const d = computeDerivedRow(partialNullRow, defaultAuxParams);
    expect(d.totalStdMass).toBeCloseTo(100, 4);
    expect(d.totalActMass).toBeCloseTo(100, 4);
    expect(d.massBalanceErrorPct).toBeCloseTo(0, 4);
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

  it("escalates PVT_MASS gate to WARN when GOR < Rs physical violation occurs despite balanced mass", () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      makeRow({
        idx: i,
        minutesFromStart: i,
        pressureBara: 80,
        temperatureC: 50,
        gor: 1, // < Rs (~20 scf/bbl) -> physical violation
        stdOilMass: 100,
        stdWaterMass: 50,
        stdGasMass: 10,
        actOilMass: 100,
        actWaterMass: 50,
        actGasMass: 10,
      })
    );
    const derived = rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const report = computeMeterDiagnostics(rows, derived, defaultAuxParams);
    const massGate = report.checks.find((c) => c.id === "mass_balance");
    expect(massGate?.status).toBe("WARN");
    expect(massGate?.detail).toContain("GOR < Rs");
  });

  it("exports API 20.3 mass-balance closure and GOR < Rs flag columns to CSV", () => {
    const row = makeRow({
      pressureBara: 80,
      temperatureC: 50,
      gor: 1,
      stdOilMass: 100,
      stdWaterMass: 50,
      stdGasMass: 10,
      actOilMass: 108,
      actWaterMass: 50,
      actGasMass: 10,
    });
    const derived = [computeDerivedRow(row, defaultAuxParams)];
    const csv = exportDerivedRowsToCsv(derived);
    const [headerLine, dataLine] = csv.trim().split("\n");
    const headers = headerLine.split(",");
    const values = dataLine.split(",");

    expect(headers).toContain("Total_Std_Mass");
    expect(headers).toContain("Total_Act_Mass");
    expect(headers).toContain("Mass_Balance_Error_Pct");
    expect(headers).toContain("GOR_Below_Rs_Flag");

    const errIdx = headers.indexOf("Mass_Balance_Error_Pct");
    const gorFlagIdx = headers.indexOf("GOR_Below_Rs_Flag");
    expect(Number(values[errIdx])).toBeCloseTo(5.0, 2);
    expect(values[gorFlagIdx]).toBe("TRUE");
  });
});

describe("v4.5 External Lab-Anchor Engine (API, Salinity, Sample Age & Benchmark)", () => {
  it("converts Lab API gravity and brine salinity (ppm) to standard densities", async () => {
    const pvt = await import("../pvt");
    const rhoOil275 = pvt.apiGravityToDensityKgM3(27.5);
    expect(rhoOil275).toBeCloseTo(889.06, 1);
    expect(pvt.apiGravityToDensityKgM3(0)).toBeNull();

    const rhoFresh = pvt.salinityPpmToBrineDensityKgM3(0);
    const rhoBrine = pvt.salinityPpmToBrineDensityKgM3(65000);
    expect(rhoFresh).toBeCloseTo(999.0, 1);
    expect(rhoBrine).toBeGreaterThan(1040);
    expect(rhoBrine).toBeLessThan(1060);
  });

  it("computes external lab benchmark deviations and flags stale lab samples (> 90 days)", async () => {
    const pvt = await import("../pvt");
    const rows = Array.from({ length: 4 }, (_, i) =>
      makeRow({
        idx: i,
        minutesFromStart: i,
        oilDensity: 889.06,
        waterDensity: 1045.8,
        stdWatercut: 0.3,
        gor: 24,
        stdOil: 1000,
        actOil: 1050, // boMeasured = 1.05
      })
    );
    const derived = rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const auxWithOldLab = { ...defaultAuxParams, labSampleDate: "2026-01-01" };
    const nowMs = new Date("2026-12-10T12:00:00Z").getTime();

    const bench = pvt.computeLabBenchmark(derived, auxWithOldLab, nowMs);
    expect(bench.sampleAgeDays).toBeGreaterThan(300);
    expect(bench.isSampleStale).toBe(true);
    expect(bench.metrics.find((m: { id: string }) => m.id === "oil_density")?.devPct).toBeCloseTo(0, 1);
    expect(bench.metrics.find((m: { id: string }) => m.id === "gor")?.devPct).toBeCloseTo(0, 1);
    expect(bench.metrics.find((m: { id: string }) => m.id === "bo")?.devPct).toBeCloseTo(0, 1);
    expect(bench.metrics.find((m: { id: string }) => m.id === "bsw")?.devPct).toBeCloseTo(0, 1);
  });
});

describe("v5.0 Scientific Purification & Lab-Anchored Bo/Density Drift", () => {
  it("summarizes measured Bo and oil density drift against external lab anchors", async () => {
    const pvt = await import("../pvt");
    const rows = [
      makeRow({ idx: 0, stdOil: 1000, actOil: 1000, oilDensity: 904 }), // Bo_meas = 1.000
      makeRow({ idx: 1, stdOil: 1000, actOil: 1000, oilDensity: 904 }),
    ];
    const derived = rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const aux = {
      ...defaultAuxParams,
      labBoRb: 1.05,
      labApiGravity: 27.5, // ~889.06 kg/m3
    };
    const drift = pvt.summarizeBoAndDensityDrift(derived, aux);
    expect(drift.meanBoMeasured).toBeCloseTo(1.0, 4);
    expect(drift.labBoRef).toBeCloseTo(1.05, 4);
    expect(drift.boDevPct).toBeCloseTo(((1.0 - 1.05) / 1.05) * 100, 2);
    expect(drift.meanOilDensity).toBeCloseTo(904, 1);
    expect(drift.labOilDensityRef).toBeCloseTo(889.06, 1);
    expect(drift.oilDensityDevPct).toBeCloseTo(((904 - 889.06) / 889.06) * 100, 1);
  });

  it("handles missing/zero oilDensity and zero labBoRb safely without NaN", async () => {
    const pvt = await import("../pvt");
    const rows = [makeRow({ idx: 0, stdOil: 0, actOil: 0, oilDensity: 0 })];
    const derived = rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const aux = { ...defaultAuxParams, labBoRb: 0, labApiGravity: 0 };
    const drift = pvt.summarizeBoAndDensityDrift(derived, aux);
    expect(drift.meanBoMeasured).toBeNull();
    expect(drift.boDevPct).toBeNull();
    expect(drift.meanOilDensity).toBeNull();
    expect(drift.labOilDensityRef).toBeNull();
    expect(drift.oilDensityDevPct).toBeNull();
  });
});
