/**
 * Unit & physical QC tests for Asmary Online MPFM-PVT Self-Healing Causal Engine v2.1.0
 * and 30-Column Roxar CSV exports (Raw vs Engine v2.1 Corrected vs Audit).
 */
import { describe, expect, it } from "vitest";
import type { MpfmRow } from "../../types";
import { defaultAuxParams } from "../../data/defaultsAux";
import { computeDerivedRow } from "../pvt";
import {
  DEFAULT_CAUSAL_ENGINE_CONFIG,
  runAsmaryCausalEngineV21,
} from "../causalEngineV21";
import {
  ROXAR_30_COL_HEADERS,
  exportCausalAuditCsv,
  exportRoxar30ColCsv,
} from "../exportAndFilter";

function makeSyntheticRow(
  idx: number,
  overrides: Partial<MpfmRow> = {}
): MpfmRow {
  const baseTs = new Date("2026-08-10T08:00:00Z").getTime() + idx * 60_000;
  return {
    idx,
    timestamp: new Date(baseTs),
    minutesFromStart: idx,
    pressureRaw: 652.7,
    pressureUnit: "psig",
    pressureBara: 45.0,
    temperatureRaw: 149.0,
    temperatureUnit: "°F",
    temperatureC: 65.0,
    differentialPressure: 220.0,
    permittivity: 2.35,
    conductivity: 0.42,
    actOil: 1650,
    actWater: 550,
    actGas: 12000,
    actGVF: 28.0,
    stdOil: 1500,
    stdWater: 500,
    stdGas: 600000,
    stdWatercut: 25.0,
    gor: 400,
    oilDensity: 895.0,
    waterDensity: 1145.0,
    gasDensity: 38.0,
    mixtureDensity: 720.0,
    stdOilMass: 222_000,
    stdWaterMass: 91_500,
    stdGasMass: 19_000,
    actOilMass: 234_000,
    actWaterMass: 99_800,
    actGasMass: 19_000,
    stdAccumOil: 100 + idx * 1.04,
    stdAccumWater: 30 + idx * 0.35,
    stdAccumGas: 40000 + idx * 416.7,
    actAccumOil: 110 + idx * 1.15,
    actAccumWater: 32 + idx * 0.38,
    actAccumGas: 800 + idx * 8.33,
    ...overrides,
  };
}

describe("Asmary Causal Engine v2.1.0", () => {
  it("detects and self-heals corrupted Column 19 (Std. Water replaced by GVF %)", () => {
    const rows = Array.from({ length: 25 }, (_, i) =>
      makeSyntheticRow(i, {
        stdOil: 1500,
        stdWatercut: 25.0,
        stdWater: 88.2,
        stdWaterMass: 91_500,
      })
    );
    const res = runAsmaryCausalEngineV21(rows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    expect(res.summary.waterColumnHealed).toBe(true);
    expect(res.rows.every((r) => r.col19Healed)).toBe(true);
    expect(res.rows[20].qwCorrectedSbpd).toBeGreaterThan(350);
    expect(res.rows[20].qwCorrectedSbpd).toBeLessThan(650);
  });

  it("auto-switches between Sarvak (heavy) and Gadvan (light) based on line oil density", () => {
    const sarvakRows = Array.from({ length: 12 }, (_, i) =>
      makeSyntheticRow(i, { oilDensity: 895.0 })
    );
    const gadvanRows = Array.from({ length: 12 }, (_, i) =>
      makeSyntheticRow(i, { oilDensity: 785.0 })
    );
    const resS = runAsmaryCausalEngineV21(sarvakRows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    const resG = runAsmaryCausalEngineV21(gadvanRows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    expect(resS.summary.dominantFormation).toBe("Sarvak");
    expect(resG.summary.dominantFormation).toBe("Gadvan");
  });

  it("isolates SHUT_IN_HOLD, WET_GAS_HOLD, and Roxar WC>55% frozen conductivity SENSOR_FAULT_HOLD", () => {
    const rows: MpfmRow[] = [
      makeSyntheticRow(0, { actOilMass: 0, actWaterMass: 0, actGasMass: 0, differentialPressure: 5 }),
      makeSyntheticRow(1, { actGVF: 97.5 }),
      ...Array.from({ length: 18 }, (_, i) =>
        makeSyntheticRow(i + 2, { stdWatercut: 68.0, conductivity: 2.5 })
      ),
    ];
    const res = runAsmaryCausalEngineV21(rows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    expect(res.rows[0].state).toBe("SHUT_IN_HOLD");
    expect(res.rows[1].state).toBe("WET_GAS_HOLD");
    expect(res.summary.stateCounts.SENSOR_FAULT_HOLD).toBeGreaterThan(0);
  });

  it("exports exact 30-column Roxar Raw & Engine v2.1 Corrected CSVs plus Audit CSV", () => {
    const rows = Array.from({ length: 10 }, (_, i) => makeSyntheticRow(i));
    const derived = rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const res = runAsmaryCausalEngineV21(rows, defaultAuxParams, DEFAULT_CAUSAL_ENGINE_CONFIG);
    const byIdx = new Map(res.rows.map((r) => [r.idx, r]));

    expect(ROXAR_30_COL_HEADERS.length).toBe(30);

    const rawCsv = exportRoxar30ColCsv(derived, byIdx, false);
    const corrCsv = exportRoxar30ColCsv(derived, byIdx, true);
    const auditCsv = exportCausalAuditCsv(derived, byIdx);

    const rawLines = rawCsv.trim().split("\n");
    const corrLines = corrCsv.trim().split("\n");
    expect(rawLines.length).toBe(11);
    expect(corrLines.length).toBe(11);
    expect(rawLines[0].split(",").length).toBe(30);
    expect(rawLines[5].split(",").length).toBe(30);
    expect(corrLines[5].split(",").length).toBe(30);
    expect(auditCsv.trim().split("\n").length).toBe(11);
  });
});
