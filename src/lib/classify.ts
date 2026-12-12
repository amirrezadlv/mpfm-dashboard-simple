/**
 * Header-agnostic ingestion engine.
 *
 * This module inspects raw column headers (whatever names/order they arrive in)
 * and, failing that, the shape of the raw row data, to classify each column into
 * a canonical MPFM field. No reliance on file naming conventions is made anywhere.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */

import type { MpfmRow } from "../types";
import {
  normalizeGasRateToScfd,
  normalizeLiquidRateToBpd,
  normalizeMassRateToKgd,
  normalizePressureToBara,
  normalizeTemperatureToC,
} from "./units";

export type CanonicalField =
  | "timestamp"
  | "pressure"
  | "differentialPressure"
  | "temperature"
  | "stdOil"
  | "actOil"
  | "stdGas"
  | "actGas"
  | "stdWater"
  | "actWater"
  | "stdWatercut"
  | "gor"
  | "actGVF"
  | "mixtureDensity"
  | "oilDensity"
  | "gasDensity"
  | "waterDensity"
  | "permittivity"
  | "conductivity"
  | "stdOilMass"
  | "stdGasMass"
  | "stdWaterMass"
  | "actOilMass"
  | "actGasMass"
  | "actWaterMass"
  | "stdAccumOil"
  | "stdAccumGas"
  | "stdAccumWater"
  | "actAccumOil"
  | "actAccumGas"
  | "actAccumWater"
  | "ignore";

function hasAny(h: string, ...tokens: string[]): boolean {
  return tokens.some((t) => h.includes(t));
}

/**
 * Classifies a single header string into a canonical field. Order of checks matters:
 * more specific patterns (accumulation, mass rate) are evaluated before generic
 * rate/flow patterns to avoid misclassification.
 */
export function classifyHeader(rawHeader: string): CanonicalField {
  const h = (rawHeader || "").toLowerCase().trim();
  if (!h) return "ignore";

  if (hasAny(h, "date", "time", "timestamp", "clock")) return "timestamp";

  // Cumulative / accumulated volumes
  if (hasAny(h, "accum", "cumul", "totalizer", "total vol")) {
    const isStd = hasAny(h, "std", "standard", "sc") && !hasAny(h, "actual", "act.");
    if (h.includes("oil")) return isStd ? "stdAccumOil" : "actAccumOil";
    if (h.includes("gas")) return isStd ? "stdAccumGas" : "actAccumGas";
    if (h.includes("water")) return isStd ? "stdAccumWater" : "actAccumWater";
    return "ignore";
  }

  // Mass rates
  if (h.includes("mass")) {
    const isStd = hasAny(h, "std", "standard") && !hasAny(h, "actual", "act.");
    if (h.includes("oil")) return isStd ? "stdOilMass" : "actOilMass";
    if (h.includes("gas")) return isStd ? "stdGasMass" : "actGasMass";
    if (h.includes("water")) return isStd ? "stdWaterMass" : "actWaterMass";
    return "ignore";
  }

  // Differential pressure (must be checked before generic pressure)
  if (
    h === "dp" ||
    /^dp\b/.test(h) ||
    hasAny(h, "differential", "delta p", "dp)", " dp", "d/p") ||
    (h.includes("pressure") && h.includes("diff"))
  ) {
    return "differentialPressure";
  }

  // Line / static pressure
  if (h.includes("pressure")) return "pressure";

  if (h.includes("temp")) return "temperature";

  if (hasAny(h, "watercut", "water cut", "wc (", "wc(%") || (h.includes("wc") && h.includes("%"))) return "stdWatercut";

  if (h.includes("gor")) return "gor";

  if (h.includes("gvf")) return "actGVF";

  if (h.includes("permitt")) return "permittivity";
  if (h.includes("conduct")) return "conductivity";

  if (h.includes("density") || h.includes("kg/m3") || h.includes("kg/m^3")) {
    if (h.includes("mix")) return "mixtureDensity";
    if (h.includes("oil")) return "oilDensity";
    if (h.includes("gas")) return "gasDensity";
    if (h.includes("water")) return "waterDensity";
    // Bare "Density" or "Density (Kg/m3)" in Roxar / MPFM logs denotes mixture density
    return "mixtureDensity";
  }

  // Generic flow / rate columns
  if (hasAny(h, "flow", "rate", "bpd", "scfd", "cfd", "bbl/d", "scf/d", "m3/d", "sm3/d", "m^3/d")) {
    const isStd = hasAny(h, "std", "standard", "sc.", "sc ") && !hasAny(h, "actual", "act.", " act");
    const isAct = hasAny(h, "act", "actual") && !isStd;
    if (h.includes("oil")) return isAct ? "actOil" : "stdOil";
    if (h.includes("gas")) return isAct ? "actGas" : "stdGas";
    if (h.includes("water")) return isAct ? "actWater" : "stdWater";
    return "ignore";
  }

  return "ignore";
}

export type RawCell = string | number | Date | null | undefined;

export interface RawTable {
  headers: string[];
  rows: RawCell[][];
}

export interface ClassifiedResult {
  data: MpfmRow[];
  unmatchedHeaders: string[];
  matchedFieldCount: number;
  warnings: string[];
}

function toNum(v: unknown): number {
  if (typeof v === "number") return v;
  if (v === null || v === undefined || v === "") return NaN;
  const cleaned = String(v).replace(/,/g, "").trim();
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

/** DST-safe Excel / Sheets serial date converter anchored at local wall clock. */
function excelSerialToLocalDate(serial: number): Date {
  const wholeDays = Math.floor(serial);
  const fracSeconds = Math.round((serial - wholeDays) * 86400);
  return new Date(1899, 11, 30 + wholeDays, 0, 0, fracSeconds);
}

function parseTimestamp(v: unknown, fallbackIdx: number, baseTime: Date): Date {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v;

  // Excel / Sheets serial date (DST-safe local calendar arithmetic)
  if (typeof v === "number" && v > 20000 && v < 80000) {
    return excelSerialToLocalDate(v);
  }

  if (typeof v === "string" && v.trim() !== "") {
    const s = v.trim();

    // "2026-09-25" -> local midnight (do NOT let JS treat as UTC)
    const dateOnly = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (dateOnly) {
      return new Date(+dateOnly[1], +dateOnly[2] - 1, +dateOnly[3]);
    }

    // "2026-09-25 02:31:00" or "2026-09-25T02:31" (no timezone suffix) -> local wall clock
    // Explicit timezone strings (e.g. "...Z" or "+03:30") fall through to native Date(s) below.
    const dt = s.match(
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/
    );
    if (dt) {
      return new Date(
        +dt[1],
        +dt[2] - 1,
        +dt[3],
        +dt[4],
        +dt[5],
        +(dt[6] ?? 0)
      );
    }

    // "02:31:00" -> today at that time (used only if no date column exists)
    const timeOnly = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (timeOnly) {
      const d = new Date(baseTime);
      d.setHours(+timeOnly[1], +timeOnly[2], +(timeOnly[3] ?? 0), 0);
      return d;
    }

    // Anything with an explicit timezone falls through to native parsing.
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d;
  }

  console.warn("Unparseable timestamp, using synthetic fallback:", v);
  return new Date(baseTime.getTime() + fallbackIdx * 60000);
}

/** Transforms a generic raw header/row table into the canonical MpfmRow[] structure. */
export function classifyAndBuild(table: RawTable): ClassifiedResult {
  const fieldMap: CanonicalField[] = table.headers.map(classifyHeader);
  const unmatchedHeaders = table.headers.filter((_, i) => fieldMap[i] === "ignore");
  const matchedFieldCount = fieldMap.filter((f) => f !== "ignore").length;
  const warnings: string[] = [];

  const colIndex = (field: CanonicalField): number => fieldMap.findIndex((f) => f === field);
  const headerOf = (field: CanonicalField, fallback = ""): string => {
    const c = colIndex(field);
    return c >= 0 ? table.headers[c] : fallback;
  };

  const tsCols = fieldMap
    .map((f, i) => (f === "timestamp" ? i : -1))
    .filter((i) => i >= 0);
  const pHeader = headerOf("pressure", "psig");
  const tHeader = headerOf("temperature", "deg F");
  const stdOilHeader = headerOf("stdOil");
  const actOilHeader = headerOf("actOil");
  const stdWaterHeader = headerOf("stdWater");
  const actWaterHeader = headerOf("actWater");
  const stdGasHeader = headerOf("stdGas");
  const actGasHeader = headerOf("actGas");
  const stdOilMassHeader = headerOf("stdOilMass");
  const stdGasMassHeader = headerOf("stdGasMass");
  const stdWaterMassHeader = headerOf("stdWaterMass");
  const actOilMassHeader = headerOf("actOilMass");
  const actGasMassHeader = headerOf("actGasMass");
  const actWaterMassHeader = headerOf("actWaterMass");

  let reconciledWaterRows = 0;

  const baseTime = new Date();
  const data: MpfmRow[] = table.rows.map((row, idx) => {
    const get = (field: CanonicalField): number => {
      const c = colIndex(field);
      return c >= 0 ? toNum(row[c]) : NaN;
    };
    const getOrNull = (field: CanonicalField): number | null => {
      const v = get(field);
      return Number.isFinite(v) ? v : null;
    };

    const pressureRaw = get("pressure");
    const temperatureRaw = get("temperature");
    const pNorm = normalizePressureToBara(Number.isFinite(pressureRaw) ? pressureRaw : 0, pHeader);
    const tNorm = normalizeTemperatureToC(Number.isFinite(temperatureRaw) ? temperatureRaw : 0, tHeader);

    let stdOil = normalizeLiquidRateToBpd(get("stdOil"), stdOilHeader);
    let stdGas = normalizeGasRateToScfd(get("stdGas"), stdGasHeader);
    let stdWater = normalizeLiquidRateToBpd(get("stdWater"), stdWaterHeader);
    const actOil = normalizeLiquidRateToBpd(get("actOil"), actOilHeader);
    const actGas = normalizeGasRateToScfd(get("actGas"), actGasHeader);
    const actWater = normalizeLiquidRateToBpd(get("actWater"), actWaterHeader);
    let stdWatercut = get("stdWatercut");
    let gor = get("gor");

    // Reconcile corrupted/mis-scaled Std.WaterFlowrate channel against Act.Water & Std.Watercut
    if (
      Number.isFinite(stdWater) &&
      Number.isFinite(actWater) &&
      actWater > 1 &&
      Number.isFinite(stdOil) &&
      stdOil > 0 &&
      Number.isFinite(stdWatercut) &&
      stdWatercut > 0 &&
      stdWatercut < 99.5
    ) {
      const wcImpliedWater = (stdOil * stdWatercut) / (100 - stdWatercut);
      const actErr = Math.abs(actWater - wcImpliedWater) / Math.max(wcImpliedWater, 1);
      const stdErr = Math.abs(stdWater - wcImpliedWater) / Math.max(wcImpliedWater, 1);
      // If Std.Water contradicts WC by >50% while Act.Water agrees within 25%, use Act.Water (Bw ~ 1.0)
      if (stdErr > 0.5 && actErr < 0.25) {
        stdWater = actWater;
        reconciledWaterRows++;
      }
    }

    // Derive missing standard fields where physically reasonable
    if (!Number.isFinite(stdWater) && Number.isFinite(actWater)) stdWater = actWater;
    if (!Number.isFinite(stdWatercut) && Number.isFinite(stdOil) && Number.isFinite(stdWater)) {
      const total = stdOil + stdWater;
      stdWatercut = total > 0 ? (stdWater / total) * 100 : 0;
    }
    if (!Number.isFinite(gor) && Number.isFinite(stdGas) && Number.isFinite(stdOil) && stdOil > 0) {
      gor = stdGas / stdOil;
    }
    if (!Number.isFinite(stdOil)) stdOil = 0;
    if (!Number.isFinite(stdGas)) stdGas = 0;
    if (!Number.isFinite(stdWater)) stdWater = 0;
    if (!Number.isFinite(stdWatercut)) stdWatercut = 0;
    if (!Number.isFinite(gor)) gor = 0;

    let timestamp: Date;
    if (tsCols.length >= 2) {
      const a = row[tsCols[0]];
      const b = row[tsCols[1]];
      if (a instanceof Date && b instanceof Date) {
        timestamp = new Date(
          a.getFullYear(),
          a.getMonth(),
          a.getDate(),
          b.getHours(),
          b.getMinutes(),
          b.getSeconds()
        );
      } else {
        const combined = `${String(a ?? "").trim()} ${String(b ?? "").trim()}`.trim();
        timestamp = parseTimestamp(combined, idx, baseTime);
      }
    } else if (tsCols.length === 1) {
      timestamp = parseTimestamp(row[tsCols[0]], idx, baseTime);
    } else {
      timestamp = parseTimestamp(undefined, idx, baseTime);
    }

    return {
      idx,
      timestamp,
      minutesFromStart: 0, // filled in after full array is built
      pressureRaw: Number.isFinite(pressureRaw) ? pressureRaw : 0,
      pressureUnit: pNorm.unitLabel,
      pressureBara: pNorm.bara,
      temperatureRaw: Number.isFinite(temperatureRaw) ? temperatureRaw : 0,
      temperatureUnit: tNorm.unitLabel,
      temperatureC: tNorm.celsius,
      stdOil,
      stdGas,
      stdWater,
      stdWatercut,
      gor,
      actOil: Number.isFinite(actOil) ? actOil : stdOil,
      actGas: Number.isFinite(actGas) ? actGas : 0,
      actWater: Number.isFinite(actWater) ? actWater : stdWater,
      actGVF: get("actGVF") || 0,
      mixtureDensity: get("mixtureDensity") || 0,
      oilDensity: get("oilDensity") || 0,
      gasDensity: get("gasDensity") || 0,
      waterDensity: get("waterDensity") || 0,
      permittivity: getOrNull("permittivity"),
      conductivity: getOrNull("conductivity"),
      differentialPressure: getOrNull("differentialPressure"),
      stdOilMass: (() => { const v = getOrNull("stdOilMass"); return v !== null ? normalizeMassRateToKgd(v, stdOilMassHeader) : null; })(),
      stdGasMass: (() => { const v = getOrNull("stdGasMass"); return v !== null ? normalizeMassRateToKgd(v, stdGasMassHeader) : null; })(),
      stdWaterMass: (() => { const v = getOrNull("stdWaterMass"); return v !== null ? normalizeMassRateToKgd(v, stdWaterMassHeader) : null; })(),
      actOilMass: (() => { const v = getOrNull("actOilMass"); return v !== null ? normalizeMassRateToKgd(v, actOilMassHeader) : null; })(),
      actGasMass: (() => { const v = getOrNull("actGasMass"); return v !== null ? normalizeMassRateToKgd(v, actGasMassHeader) : null; })(),
      actWaterMass: (() => { const v = getOrNull("actWaterMass"); return v !== null ? normalizeMassRateToKgd(v, actWaterMassHeader) : null; })(),
      stdAccumOil: getOrNull("stdAccumOil"),
      stdAccumGas: getOrNull("stdAccumGas"),
      stdAccumWater: getOrNull("stdAccumWater"),
      actAccumOil: getOrNull("actAccumOil"),
      actAccumGas: getOrNull("actAccumGas"),
      actAccumWater: getOrNull("actAccumWater"),
    };
  });

  if (reconciledWaterRows > 0) {
    warnings.push(
      `Reconciled ${reconciledWaterRows} row(s) where Std. Water Flowrate contradicted Std. Watercut by >50% (used Act. Water Flowrate instead).`
    );
  }

  data.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  const t0 = data.length > 0 ? data[0].timestamp.getTime() : 0;
  data.forEach((d, i) => {
    d.idx = i;
    d.minutesFromStart = (d.timestamp.getTime() - t0) / 60000;
  });

  return { data, unmatchedHeaders, matchedFieldCount, warnings };
}
