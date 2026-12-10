import { computeKpis, getCurrentStateWindow } from "../kpi";
import { pearsonCorrelation, quartileEdges, histogram } from "../stats";
import { toGoogleSheetCsvUrl, extractSheetParamFromSearch } from "../ingest";
import { filterRowsByWindow, exportDerivedRowsToCsv } from "../exportAndFilter";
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
      rows: [[new Date(2026, 6, 15, 0, 0, 0), new Date(1899, 11, 30, 14, 30, 15), 200, 150, 1000]],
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
    const table: RawTable = { headers: ["Date Time", "Pressure (psig)", "Std. Oil Flowrate (SBPD)"], rows: [[46218.5, 200, 1000]] };
    const ts = classifyAndBuild(table).data[0].timestamp;
    expect(ts.getFullYear()).toBe(2026);
    expect(ts.getMonth()).toBe(6);
    expect(ts.getDate()).toBe(15);
    expect(ts.getHours()).toBe(12);
    expect(ts.getMinutes()).toBe(0);
  });

  it("normalizes flow rate units (m3/d -> bbl/d, MSCFD -> scf/d)", () => {
    const table: RawTable = {
      headers: ["Date Time", "Pressure (bara)", "Temperature (deg C)", "Std. Oil Flowrate (m3/d)", "Std. Gas Flowrate (MSCFD)", "Std. Water Flowrate (m3/d)"],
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
    expect(classifyAndBuild(table).data[0].actGas).toBe(0);
  });

  it("reconciles corrupted 10x-low Std.WaterFlowrate channel in sample dataset using Act.Water / Std.Watercut", () => {
    const r = loadSampleDataset().rows[4];
    expect(r.stdWater).toBeGreaterThan(700);
    expect(r.stdWater).toBeLessThan(780);
  });
});

describe("pvt.ts - ISO 5167 Venturi, in-situ WLR density, and Black-Oil gas", () => {
  it("applies ISO 5167 (1 - beta^4) velocity-of-approach factor in Venturi dP", () => {
    const r = loadSampleDataset().rows[4];
    const derived = computeDerivedRow(r, defaultAuxParams);
    const qTot = (r.actOil * 0.158987294928 + r.actWater * 0.158987294928 + r.actGas * 0.028316846592) / 86400;
    const beta = defaultAuxParams.throatDiameterMm / defaultAuxParams.pipeInternalDiameterMm;
    const aThroat = Math.PI * (defaultAuxParams.throatDiameterMm / 1000 / 2) ** 2;
    const vThroat = qTot / (defaultAuxParams.dischargeCoefficient * aThroat);
    const expectedBar = ((r.mixtureDensity / 2) * vThroat ** 2 * (1 - beta ** 4)) / 100000;
    expect(derived.ventilDpInferred!).toBeCloseTo(expectedBar, 6);
  });

  it("uses in-situ WLR (not stdWatercut) for homogeneous mixture density", () => {
    const base = loadSampleDataset().rows[0];
    const row = { ...base, stdOil: 1000, stdGas: 20000, stdWater: 1000, stdWatercut: 50, actOil: 1500, actGas: 1000, actWater: 1000, actGVF: 20, mixtureDensity: 750, oilDensity: 800, gasDensity: 20, waterDensity: 1000 };
    const d = computeDerivedRow(row, defaultAuxParams);
    expect(d.wlr).toBeCloseTo(40, 4);
    expect(d.waterFraction).toBeCloseTo(0.32, 4);
    expect(d.oilFraction).toBeCloseTo(0.48, 4);
    expect(d.rhoMixModel).toBeCloseTo(708, 2);
  });

  it("accounts for solution gas Rs in actGasImplied when gasBasis is total-std", () => {
    const r = loadSampleDataset().rows[4];
    const auxTotal = { ...defaultAuxParams, gasBasis: "total-std" as const };
    const bg = computeBg(r.temperatureC, r.pressureBara, auxTotal);
    const rs = computeRs(r.temperatureC, r.pressureBara, auxTotal);
    const d = computeDerivedRow(r, auxTotal);
    expect(d.actGasImplied).toBeCloseTo(Math.max(0, r.stdGas - rs * r.stdOil) * bg, 4);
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
    expect(formatTimeLabelForSpan(d1, 120)).toBe("08:45");
    expect(formatTimeLabelForSpan(d1, 1500)).not.toBe(formatTimeLabelForSpan(d2, 1500));
  });
});

describe("kpi.ts, stats.ts, and ingest URL helper", () => {
  it("computes dual-state KPIs with non-zero sample averages", () => {
    const sample = loadSampleDataset();
    expect(getCurrentStateWindow(sample.rows).length).toBeGreaterThanOrEqual(3);
    const kpis = computeKpis(sample.rows);
    expect(kpis).toHaveLength(10);
    const oil = kpis.find((k) => k.key === "oil")!;
    expect(oil.total).toBeGreaterThan(1000);
    expect(oil.current).toBeGreaterThan(1000);
  });

  it("computes Pearson correlation, quartile edges, and histogram bins accurately", () => {
    expect(pearsonCorrelation([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1.0, 6);
    expect(pearsonCorrelation([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1.0, 6);
    expect(quartileEdges([10, 20, 30, 40, 50])).toEqual([10, 20, 30, 40, 50]);
    expect(histogram([1, 2, 3, 4, 5], 5).reduce((acc, b) => acc + b.count, 0)).toBe(5);
  });

  it("converts Google Sheets share links with gid to CSV export URLs", () => {
    const url = "https://docs.google.com/spreadsheets/d/1kbDbt9_zeCoeY_mMu9BMTa0AZqQhXYqsXHV-RiKScYk/edit#gid=12345";
    expect(toGoogleSheetCsvUrl(url)).toBe("https://docs.google.com/spreadsheets/d/1kbDbt9_zeCoeY_mMu9BMTa0AZqQhXYqsXHV-RiKScYk/gviz/tq?tqx=out:csv&gid=12345");
  });
});

describe("exportAndFilter - time window filtering and CSV export", () => {
  it("filters rows to the last N minutes relative to the latest timestamp", () => {
    const sample = loadSampleDataset();
    const last10 = filterRowsByWindow(sample.rows, 10);
    expect(last10.length).toBeGreaterThan(0);
    expect(last10.length).toBeLessThan(sample.rows.length);
    expect(filterRowsByWindow(sample.rows, null)).toHaveLength(sample.rows.length);
  });

  it("exports reconciled and derived PVT metrics to valid CSV with headers", () => {
    const sample = loadSampleDataset();
    const derived = sample.rows.slice(0, 3).map((r) => computeDerivedRow(r, defaultAuxParams));
    const lines = exportDerivedRowsToCsv(derived).trim().split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("Venturi_dP_Inferred_mbar");
  });
});

describe("One-Click ?sheet= URL auto-load", () => {
  it("accepts a bare Google Sheet ID in toGoogleSheetCsvUrl", () => {
    expect(toGoogleSheetCsvUrl("1kbDbt9_zeCoeY_mMu9BMTa0AZqQhXYqsXHV-RiKScYk")).toBe("https://docs.google.com/spreadsheets/d/1kbDbt9_zeCoeY_mMu9BMTa0AZqQhXYqsXHV-RiKScYk/gviz/tq?tqx=out:csv&gid=0");
  });

  it("extracts ?sheet= query param cleanly", () => {
    expect(extractSheetParamFromSearch("?sheet=1kbDbt9_zeCoeY_mMu9BMTa0AZqQhXYqsXHV-RiKScYk")).toBe("1kbDbt9_zeCoeY_mMu9BMTa0AZqQhXYqsXHV-RiKScYk");
    expect(extractSheetParamFromSearch("")).toBeNull();
  });
});

describe("v4.0 MPFM Physics: Volume-weighted & Time-weighted KPIs, Diagnostics, Units, Presets", () => {
  it("computes volume-weighted GOR and Water Cut instead of biased arithmetic means", () => {
    const baseRow = loadSampleDataset().rows[0];
    const r1 = { ...baseRow, idx: 0, minutesFromStart: 0, stdOil: 100, stdWater: 900, stdGas: 100_000, stdWatercut: 90, gor: 1000 };
    const r2 = { ...baseRow, idx: 1, minutesFromStart: 1, stdOil: 1900, stdWater: 100, stdGas: 19_000, stdWatercut: 5, gor: 10 };
    const kpis = computeKpis([r1, r2]);
    expect(kpis.find((k) => k.key === "watercut")!.total).toBeCloseTo(33.333, 1);
    expect(kpis.find((k) => k.key === "gor")!.total).toBeCloseTo(59.5, 1);
    expect(kpis.find((k) => k.key === "liquid")!.total).toBeCloseTo(1500, 1);
  });

  it("applies time-weighted (delta-t) averaging for irregular sampling intervals", () => {
    const baseRow = loadSampleDataset().rows[0];
    const rows = [
      { ...baseRow, idx: 0, minutesFromStart: 0, stdOil: 1000 },
      { ...baseRow, idx: 1, minutesFromStart: 1, stdOil: 1000 },
      { ...baseRow, idx: 2, minutesFromStart: 11, stdOil: 2000 },
    ];
    expect(computeKpis(rows).find((k) => k.key === "oil")!.total).toBeCloseTo(1454.55, 1);
  });

  it("converts display metrics accurately across oilfield, mixed, and SI unit systems", async () => {
    const { convertKpiForUnitSystem } = await import("../units");
    const pOilfield = convertKpiForUnitSystem("pressure", 14.35, "oilfield");
    expect(pOilfield.unit).toBe("psig");
    expect(pOilfield.value).toBeCloseTo(193.43, 0);
    const tOilfield = convertKpiForUnitSystem("temperature", 77.222, "oilfield");
    expect(tOilfield.unit).toBe("°F");
    expect(tOilfield.value).toBeCloseTo(171.0, 0);
    const qSi = convertKpiForUnitSystem("oil", 1000, "si");
    expect(qSi.unit).toBe("Sm³/d");
    expect(qSi.value).toBeCloseTo(158.99, 1);
  });

  it("evaluates 7-gate MPFM meter health diagnostics and detects phase inversion / freshness", async () => {
    const { computeMeterDiagnostics } = await import("../diagnostics");
    const sample = loadSampleDataset();
    const derived = sample.rows.map((r) => computeDerivedRow(r, defaultAuxParams));
    const lastTs = sample.rows[sample.rows.length - 1].timestamp.getTime();
    const report = computeMeterDiagnostics(sample.rows, derived, defaultAuxParams, lastTs + 30_000);
    expect(report.checks).toHaveLength(7);
    expect(report.checks.find((c) => c.id === "freshness")!.status).toBe("PASS");
  });

  it("exposes one-click preset pre-wired to MPFM_Live_Telemetry_Sheet", async () => {
    const { DEFAULT_LIVE_SHEET_PRESET } = await import("../presets");
    expect(DEFAULT_LIVE_SHEET_PRESET.sheetId).toBe("1jw6nDDPPaWTWYa8mt60qVxY0O7yYixpF18A8wDOTeFQ");
    expect(DEFAULT_LIVE_SHEET_PRESET.url).toContain("1jw6nDDPPaWTWYa8mt60qVxY0O7yYixpF18A8wDOTeFQ");
  });
});
