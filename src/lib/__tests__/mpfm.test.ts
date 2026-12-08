import { describe, expect, it } from "vitest";
import { classifyHeader, classifyAndBuild, type RawTable } from "../classify";
import { computeDerivedRow, computeBg, computeBo, computeRs } from "../pvt";
import { defaultAuxParams } from "../../data/defaultsAux";
import { loadSampleDataset } from "../ingest";
import { formatTimeLabelForSpan } from "../downsample";

describe("classifyHeader - raw log & legacy header support", () => {
  it("recognizes Clock, bare Density, and bare dP headers", () => {
    expect(classifyHeader("Clock")).toBe("timestamp");
    expect(classifyHeader("Density")).toBe("mixtureDensity");
    expect(classifyHeader("Density (Kg/m3)")).toBe("mixtureDensity");
    expect(classifyHeader("dP")).toBe("differentialPressure");
    expect(classifyHeader("dP (mbar)")).toBe("differentialPressure");
  });
});

describe("classifyAndBuild - timestamps, units, and data integrity", () => {
  it("combines Excel cellDates Date objects cleanly without TS or runtime errors", () => {
    const table: RawTable = {
      headers: ["Date", "Time", "Pressure (psig)", "Temperature (deg F)", "Std. Oil Flowrate (SBPD)"],
      rows: [
        [new Date(2026, 6, 15, 0, 0, 0), new Date(1899, 11, 30, 14, 30, 15), 200, 150, 1000],
      ],
    };
    const res = classifyAndBuild(table);
    expect(res.data).toHaveLength(1);
    const ts = res.data[0].timestamp;
    expect(ts.getFullYear()).toBe(2026);
    expect(ts.getMonth()).toBe(6);
    expect(ts.getDate()).toBe(15);
    expect(ts.getHours()).toBe(14);
    expect(ts.getMinutes()).toBe(30);
    expect(ts.getSeconds()).toBe(15);
  });

  it("parses Excel serial dates without DST 1-hour drift", () => {
    // 2026-07-15 12:00:00 -> days since 1899-12-30 is 46218, + 0.5 day = 46218.5
    const serial = 46218.5;
    const table: RawTable = {
      headers: ["Date Time", "Pressure (psig)", "Std. Oil Flowrate (SBPD)"],
      rows: [[serial, 200, 1000]],
    };
    const res = classifyAndBuild(table);
    const ts = res.data[0].timestamp;
    expect(ts.getFullYear()).toBe(2026);
    expect(ts.getMonth()).toBe(6);
    expect(ts.getDate()).toBe(15);
    expect(ts.getHours()).toBe(12);
    expect(ts.getMinutes()).toBe(0);
  });

  it("normalizes flow rate units (m3/d -> bbl/d, MSCFD -> scf/d)", () => {
    const table: RawTable = {
      headers: [
        "Date Time",
        "Pressure (bara)",
        "Temperature (deg C)",
        "Std. Oil Flowrate (m3/d)",
        "Std. Gas Flowrate (MSCFD)",
        "Std. Water Flowrate (m3/d)",
      ],
      rows: [["2026-07-15 08:00:00", 15, 70, 158.987, 30, 79.4935]],
    };
    const res = classifyAndBuild(table);
    expect(res.data[0].stdOil).toBeCloseTo(1000, 0);
    expect(res.data[0].stdGas).toBeCloseTo(30000, 0);
    expect(res.data[0].stdWater).toBeCloseTo(500, 0);
  });

  it("does not silently copy stdGas (scf/d) into actGas (ft3/d) when actGas is absent", () => {
    const table: RawTable = {
      headers: ["Date Time", "Pressure (bara)", "Temperature (deg C)", "Std. Oil Flowrate (SBPD)", "Std. Gas Flowrate (SCFD)"],
      rows: [["2026-07-15 08:00:00", 20, 70, 1000, 50000]],
    };
    const res = classifyAndBuild(table);
    expect(res.data[0].actGas).toBe(0);
  });

  it("reconciles corrupted 10x-low Std.WaterFlowrate channel in sample dataset using Act.Water / Std.Watercut", () => {
    const sample = loadSampleDataset();
    // Row 5 (index 4, 08:49:00): Std.Oil=1468.03, Std.Watercut=33.40%, Act.Water=736.17
    const r = sample.rows[4];
    expect(r.stdWater).toBeGreaterThan(700);
    expect(r.stdWater).toBeLessThan(780);
  });
});

describe("pvt.ts - ISO 5167 Venturi, in-situ WLR density, and Black-Oil gas", () => {
  it("applies ISO 5167 (1 - beta^4) velocity-of-approach factor in Venturi dP", () => {
    const sample = loadSampleDataset();
    const r = sample.rows[4]; // 08:49:00
    const derived = computeDerivedRow(r, defaultAuxParams);

    const BBL_TO_M3 = 0.158987;
    const FT3_TO_M3 = 0.0283168;
    const qTot = (r.actOil * BBL_TO_M3 + r.actWater * BBL_TO_M3 + r.actGas * FT3_TO_M3) / 86400;
    const beta = defaultAuxParams.throatDiameterMm / defaultAuxParams.pipeInternalDiameterMm;
    const aThroat = Math.PI * (defaultAuxParams.throatDiameterMm / 1000 / 2) ** 2;
    const vThroat = qTot / (defaultAuxParams.dischargeCoefficient * aThroat);
    const expectedBar = ((r.mixtureDensity / 2) * vThroat ** 2 * (1 - beta ** 4)) / 100000;

    expect(derived.ventilDpInferred).not.toBeNull();
    expect(derived.ventilDpInferred!).toBeCloseTo(expectedBar, 6);
  });

  it("uses in-situ WLR (not stdWatercut) for homogeneous mixture density", () => {
    const row = {
      idx: 0,
      timestamp: new Date(2026, 6, 15, 8, 0, 0),
      minutesFromStart: 0,
      pressureRaw: 20,
      pressureUnit: "bara",
      pressureBara: 20,
      temperatureRaw: 70,
      temperatureUnit: "°C",
      temperatureC: 70,
      stdOil: 1000,
      stdGas: 20000,
      stdWater: 1000,
      stdWatercut: 50, // standard WC = 50%
      gor: 20,
      actOil: 1500, // Bo = 1.5 -> in-situ WLR = 1000 / 2500 = 40%
      actGas: 1000,
      actWater: 1000,
      actGVF: 20,
      mixtureDensity: 750,
      oilDensity: 800,
      gasDensity: 20,
      waterDensity: 1000,
      permittivity: null,
      conductivity: null,
      differentialPressure: null,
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
    };
    const d = computeDerivedRow(row, defaultAuxParams);
    // alpha=0.20, liquid=0.80, in-situ WLR=0.40 -> waterFrac=0.32, oilFrac=0.48
    // expected rhoMixModel = 0.20*20 + 0.32*1000 + 0.48*800 = 4 + 320 + 384 = 708
    expect(d.wlr).toBeCloseTo(40, 4);
    expect(d.waterFraction).toBeCloseTo(0.32, 4);
    expect(d.oilFraction).toBeCloseTo(0.48, 4);
    expect(d.rhoMixModel).toBeCloseTo(708, 2);
  });

  it("accounts for solution gas Rs in actGasImplied when gasBasis is total-std", () => {
    const sample = loadSampleDataset();
    const r = sample.rows[4];
    const auxTotal = { ...defaultAuxParams, gasBasis: "total-std" as const };
    const bg = computeBg(r.temperatureC, r.pressureBara, auxTotal);
    const rs = computeRs(r.temperatureC, r.pressureBara, auxTotal);
    const d = computeDerivedRow(r, auxTotal);
    const expectedFreeAct = Math.max(0, r.stdGas - rs * r.stdOil) * bg;
    expect(d.actGasImplied).toBeCloseTo(expectedFreeAct, 4);
  });

  it("computes positive Bo and Bg for valid conditions", () => {
    expect(computeBo(70, 15, defaultAuxParams)).toBeGreaterThan(1.0);
    expect(computeBg(70, 15, defaultAuxParams)).toBeGreaterThan(0);
  });
});

describe("downsample - multi-day time label formatting", () => {
  it("includes date prefix when dataset spans more than 24 hours", () => {
    const d1 = new Date(2026, 6, 15, 8, 45, 0);
    const d2 = new Date(2026, 6, 16, 8, 45, 0);
    const shortLabel = formatTimeLabelForSpan(d1, 120); // 2 hours
    const multiDay1 = formatTimeLabelForSpan(d1, 1500); // 25 hours
    const multiDay2 = formatTimeLabelForSpan(d2, 1500);
    expect(shortLabel).toBe("08:45");
    expect(multiDay1).not.toBe(multiDay2);
  });
});
