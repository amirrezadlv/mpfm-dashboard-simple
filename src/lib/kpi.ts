/**
 * Physics-grade MPFM KPI engine:
 * - Time-weighted (trapezoidal delta-t) averages for rates, P, and T so irregular
 *   sampling intervals or telemetry dropouts never bias averages.
 * - Volume-weighted (flow-weighted) averages for ratio KPIs (Water Cut, GOR, GVF)
 *   per API MPMS Ch. 20.3 / NFOGM multiphase metering practice.
 * - Includes Total Liquid Rate, Window Cumulative Oil Volume, and rolling COV (%).
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import type { MpfmRow } from "../types";
import { mean, stdDev } from "./stats";
import { convertKpiForUnitSystem, type UnitSystem } from "./units";

export type KpiBasis = "Time-Wtd" | "Flow-Wtd" | "Integrated";

export interface KpiValue {
  key: string;
  label: string;
  unit: string;
  current: number;
  total: number;
  deltaPct: number;
  covPct: number;
  basis: KpiBasis;
}

const FT3_PER_BBL = 5.614583333;

/**
 * Returns the "current operating state" subset: rows within the last 10 minutes
 * of data, falling back to the last 10 data points when sparse.
 */
export function getCurrentStateWindow(rows: MpfmRow[]): MpfmRow[] {
  if (rows.length === 0) return [];
  const lastTime = rows[rows.length - 1].minutesFromStart;
  const byTime = rows.filter((r) => lastTime - r.minutesFromStart <= 10);
  if (byTime.length >= 3) return byTime;
  return rows.slice(Math.max(0, rows.length - 10));
}

/**
 * Trapezoidal time-weighted mean over minutesFromStart. Falls back to simple mean
 * when fewer than 2 points exist or total elapsed time is 0.
 */
export function timeWeightedMean(rows: MpfmRow[], getter: (r: MpfmRow) => number): number {
  if (rows.length === 0) return 0;
  if (rows.length === 1) return getter(rows[0]);
  let weightedSum = 0;
  let totalDt = 0;
  for (let i = 1; i < rows.length; i++) {
    const dt = rows[i].minutesFromStart - rows[i - 1].minutesFromStart;
    if (dt > 0) {
      weightedSum += 0.5 * (getter(rows[i - 1]) + getter(rows[i])) * dt;
      totalDt += dt;
    }
  }
  if (totalDt <= 0) return mean(rows.map(getter));
  return weightedSum / totalDt;
}

/**
 * Integrates a daily flowrate (e.g. bbl/d) over elapsed minutesFromStart -> total volume (bbl).
 */
export function integrateDailyRate(rows: MpfmRow[], getter: (r: MpfmRow) => number): number {
  if (rows.length < 2) return 0;
  let vol = 0;
  for (let i = 1; i < rows.length; i++) {
    const dtMin = rows[i].minutesFromStart - rows[i - 1].minutesFromStart;
    if (dtMin > 0) {
      vol += 0.5 * (getter(rows[i - 1]) + getter(rows[i])) * (dtMin / 1440);
    }
  }
  return vol;
}

function flowWeightedWatercut(rows: MpfmRow[]): number {
  if (rows.length === 0) return 0;
  const qOil = timeWeightedMean(rows, (r) => Math.max(0, r.stdOil));
  const qWat = timeWeightedMean(rows, (r) => Math.max(0, r.stdWater));
  const qLiq = qOil + qWat;
  if (qLiq > 1e-6) {
    return (qWat / qLiq) * 100;
  }
  return timeWeightedMean(rows, (r) => r.stdWatercut);
}

function flowWeightedGor(rows: MpfmRow[]): number {
  if (rows.length === 0) return 0;
  const qOil = timeWeightedMean(rows, (r) => Math.max(0, r.stdOil));
  const qGas = timeWeightedMean(rows, (r) => Math.max(0, r.stdGas));
  if (qOil > 1e-6) {
    return qGas / qOil;
  }
  return timeWeightedMean(rows, (r) => r.gor);
}

function flowWeightedGvf(rows: MpfmRow[]): number {
  if (rows.length === 0) return 0;
  const qActOil = timeWeightedMean(rows, (r) => Math.max(0, r.actOil));
  const qActWat = timeWeightedMean(rows, (r) => Math.max(0, r.actWater));
  const qActGasBbl = timeWeightedMean(rows, (r) => Math.max(0, r.actGas) / FT3_PER_BBL);
  const qTot = qActOil + qActWat + qActGasBbl;
  if (qTot > 1e-6 && qActGasBbl > 0) {
    return (qActGasBbl / qTot) * 100;
  }
  return timeWeightedMean(rows, (r) => r.actGVF);
}

function computeCovPct(rows: MpfmRow[], getter: (r: MpfmRow) => number): number {
  if (rows.length < 2) return 0;
  const vals = rows.map(getter).filter((v) => Number.isFinite(v));
  const m = mean(vals);
  if (Math.abs(m) < 1e-9) return 0;
  return (stdDev(vals) / Math.abs(m)) * 100;
}

interface MetricSpec {
  key: string;
  label: string;
  basis: KpiBasis;
  calc: (subset: MpfmRow[]) => number;
  covGetter: (r: MpfmRow) => number;
}

const METRIC_SPECS: MetricSpec[] = [
  {
    key: "oil",
    label: "Net Oil (Std.)",
    basis: "Time-Wtd",
    calc: (s) => timeWeightedMean(s, (r) => r.stdOil),
    covGetter: (r) => r.stdOil,
  },
  {
    key: "gas",
    label: "Gas Rate (Std.)",
    basis: "Time-Wtd",
    calc: (s) => timeWeightedMean(s, (r) => r.stdGas),
    covGetter: (r) => r.stdGas,
  },
  {
    key: "water",
    label: "Water Rate (Std.)",
    basis: "Time-Wtd",
    calc: (s) => timeWeightedMean(s, (r) => r.stdWater),
    covGetter: (r) => r.stdWater,
  },
  {
    key: "liquid",
    label: "Total Liquid (Std.)",
    basis: "Time-Wtd",
    calc: (s) => timeWeightedMean(s, (r) => r.stdOil + r.stdWater),
    covGetter: (r) => r.stdOil + r.stdWater,
  },
  {
    key: "watercut",
    label: "Water Cut",
    basis: "Flow-Wtd",
    calc: flowWeightedWatercut,
    covGetter: (r) => r.stdWatercut,
  },
  {
    key: "gvf",
    label: "Gas Volume Fraction",
    basis: "Flow-Wtd",
    calc: flowWeightedGvf,
    covGetter: (r) => r.actGVF,
  },
  {
    key: "gor",
    label: "GOR (Std.)",
    basis: "Flow-Wtd",
    calc: flowWeightedGor,
    covGetter: (r) => r.gor,
  },
  {
    key: "pressure",
    label: "Line Pressure",
    basis: "Time-Wtd",
    calc: (s) => timeWeightedMean(s, (r) => r.pressureBara),
    covGetter: (r) => r.pressureBara,
  },
  {
    key: "temperature",
    label: "Line Temperature",
    basis: "Time-Wtd",
    calc: (s) => timeWeightedMean(s, (r) => r.temperatureC),
    covGetter: (r) => r.temperatureC,
  },
  {
    key: "cumOil",
    label: "Window Cum. Oil",
    basis: "Integrated",
    calc: (s) => integrateDailyRate(s, (r) => r.stdOil),
    covGetter: (r) => r.stdOil,
  },
];

export function computeKpis(rows: MpfmRow[], unitSystem: UnitSystem = "mixed"): KpiValue[] {
  if (rows.length === 0) {
    return METRIC_SPECS.map((m) => ({
      key: m.key,
      label: m.label,
      unit: convertKpiForUnitSystem(m.key, 0, unitSystem).unit,
      current: 0,
      total: 0,
      deltaPct: 0,
      covPct: 0,
      basis: m.basis,
    }));
  }

  const currentWindow = getCurrentStateWindow(rows);
  return METRIC_SPECS.map((m) => {
    const rawCurrent = m.calc(currentWindow);
    const rawTotal = m.calc(rows);
    const curConv = convertKpiForUnitSystem(m.key, rawCurrent, unitSystem);
    const totConv = convertKpiForUnitSystem(m.key, rawTotal, unitSystem);
    const deltaPct = rawTotal !== 0 ? ((rawCurrent - rawTotal) / Math.abs(rawTotal)) * 100 : 0;
    const covPct = computeCovPct(currentWindow, m.covGetter);

    return {
      key: m.key,
      label: m.label,
      unit: curConv.unit,
      current: curConv.value,
      total: totConv.value,
      deltaPct,
      covPct,
      basis: m.basis,
    };
  });
}
