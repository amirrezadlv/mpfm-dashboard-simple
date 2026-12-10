/**
 * 4-Hat QC Audit Regression Tests (PVT Physics, Backend/State, Diagnostics, Stats).
 * Written TDD-first to reproduce each confirmed defect before applying fixes.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import { describe, expect, it } from "vitest";
import { computeBo, computeDerivedRow, computeZ } from "../pvt";
import { computeKpis } from "../kpi";
import { computeMeterDiagnostics } from "../diagnostics";
import { pearsonCorrelation } from "../stats";
import { toGoogleSheetCsvUrl } from "../ingest";
import { filterRowsByBrushRange } from "../exportAndFilter";
import { defaultAuxParams } from "../../data/defaultsAux";
import type { MpfmRow } from "../../types";

function makeRow(overrides: Partial<MpfmRow> = {}): MpfmRow {
  return {
    idx: 0,
    timestamp: new Date("2026-12-10T12:00:00Z"),
    minutesFromStart: 0,
    pressureRaw: 50,
    pressureUnit: "bar(a)",
    pressureBara: 50,
    temperatureRaw: 60,
    temperatureUnit: "°C",
    temperatureC: 60,
    stdOil: 1200,
    stdGas: 30000,
    stdWater: 300,
    stdWatercut: 20,
    gor: 25,
    actOil: 1260,
    actGas: 700,
    actWater: 300,
    actGVF: 50,
    mixtureDensity: 500,
    oilDensity: 850,
    gasDensity: 0,
    waterDensity: 1050,
    permittivity: 12,
    conductivity: 0.4,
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

describe("PVT Physics QC (pvt.ts)", () => {
  it("uses in-situ line gas density (rhoGasStd / Bg) when row.gasDensity is missing", () => {
    const row = makeRow({
      pressureBara: 50,
      temperatureC: 60,
      gasDensity: 0,
      oilDensity: 850,
      waterDensity: 1050,
      actGVF: 50,
      actOil: 1000,
      actWater: 0,
      mixtureDensity: 450,
    });
    const derived = computeDerivedRow(row, defaultAuxParams);
    const expectedRhoGasLine = defaultAuxParams.rhoGasStd / derived.bgModel;
    const expectedRhoMix = 0.5 * 850 + 0.5 * expectedRhoGasLine;
    expect(expectedRhoGasLine).toBeGreaterThan(20);
    expect(derived.rhoMixModel).toBeCloseTo(expectedRhoMix, 1);
  });

  it("clamps Z-factor to physically valid bounds [0.2, 1.5] and Bo >= 0.5 at extreme P/T", () => {
    const zExtremeHighP = computeZ(20, 5000, defaultAuxParams);
    expect(zExtremeHighP).toBeGreaterThanOrEqual(0.2);
    expect(zExtremeHighP).toBeLessThanOrEqual(1.5);

    const boExtreme = computeBo(-1000, -1000, defaultAuxParams);
    expect(boExtreme).toBeGreaterThanOrEqual(0.5);

    const derived = computeDerivedRow(makeRow({ pressureBara: 5000, temperatureC: 20 }), defaultAuxParams);
    expect(derived.bgModel).toBeGreaterThan(0);
    expect(Number.isFinite(derived.gasRateResidual)).toBe(true);
  });
});

describe("KPI & Diagnostics Edge Cases (kpi.ts & diagnostics.ts)", () => {
  it("computes flow-weighted watercut = 0% for dry-oil wells instead of arithmetic fallback", () => {
    const dryRows = [
      makeRow({ idx: 0, minutesFromStart: 0, stdOil: 1000, stdWater: 0, stdWatercut: 5 }),
      makeRow({ idx: 1, minutesFromStart: 1, stdOil: 1200, stdWater: 0, stdWatercut: 5 }),
    ];
    const kpis = computeKpis(dryRows, "oilfield");
    const wc = kpis.find((k) => k.key === "watercut");
    expect(wc).toBeDefined();
    expect(wc?.total).toBe(0);
    expect(wc?.current).toBe(0);
  });

  it("evaluates watercut consistency on dry-oil wells (stdWater === 0) instead of skipping", () => {
    const dryRows = Array.from({ length: 5 }, (_, i) =>
      makeRow({ idx: i, minutesFromStart: i, stdOil: 1000, stdWater: 0, stdWatercut: 12 })
    );
    const derived = dryRows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const report = computeMeterDiagnostics(dryRows, derived, defaultAuxParams);
    const wcCheck = report.checks.find((c) => c.id === "wc_consistency");
    expect(wcCheck).toBeDefined();
    expect(wcCheck?.status).toBe("FAIL");
  });

  it("treats a single isolated transient Venturi dP = 0 as WARN (not FAIL) and includes mbar unit", () => {
    const rows = Array.from({ length: 25 }, (_, i) =>
      makeRow({
        idx: i,
        minutesFromStart: i * 0.25,
        differentialPressure: i === 5 ? 0 : 220,
      })
    );
    const derived = rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const report = computeMeterDiagnostics(rows, derived, defaultAuxParams);
    const dpCheck = report.checks.find((c) => c.id === "venturi_dp");
    expect(dpCheck).toBeDefined();
    expect(dpCheck?.status).toBe("WARN");
    expect(dpCheck?.valueText).toContain("mbar");
  });
});

describe("Statistics & Live Data Integrity (stats.ts, ingest.ts, exportAndFilter.ts)", () => {
  it("computes Pearson correlation cleanly when input arrays contain NaN pairs", () => {
    const r = pearsonCorrelation([1, 2, Number.NaN, 4, 5], [2, 4, 6, 8, 10]);
    expect(Number.isFinite(r)).toBe(true);
    expect(r).toBeCloseTo(1.0, 6);
  });

  it("appends cache-busting query parameter for live Google Sheets CSV URLs", () => {
    const url = "https://docs.google.com/spreadsheets/d/1jw6nDDPPaWTWYa8mt60qVxY0O7yYixpF18A8wDOTeFQ/edit#gid=0";
    const csvUrl = toGoogleSheetCsvUrl(url, true);
    expect(csvUrl).toContain("gviz/tq?tqx=out:csv");
    expect(csvUrl).toMatch(/[?&]_ts=\d+/);
  });

  it("filters rows to the locked brush timestamp range and falls back safely when null or empty", () => {
    const rows = [0, 1, 2, 3, 4].map((i) =>
      makeRow({
        idx: i,
        timestamp: new Date(1_700_000_000_000 + i * 60_000),
        minutesFromStart: i,
      })
    );
    const locked = filterRowsByBrushRange(rows, {
      startMs: 1_700_000_060_000,
      endMs: 1_700_000_180_000,
    });
    expect(locked.map((r) => r.idx)).toEqual([1, 2, 3]);
    expect(filterRowsByBrushRange(rows, null)).toHaveLength(5);
    expect(filterRowsByBrushRange(rows, { startMs: 9_999_999_999_999, endMs: 9_999_999_999_999 })).toHaveLength(5);
  });
});
