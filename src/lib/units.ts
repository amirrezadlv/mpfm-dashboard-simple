/**
 * Unit detection, normalization, and 3-mode display unit system conversion.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */

export type UnitSystem = "oilfield" | "mixed" | "si";

const ATM_BAR = 1.01325;
const ATM_PSI = 14.6959;
export const BBL_TO_M3 = 0.158987294928;
const M3_TO_BBL = 1 / BBL_TO_M3;
export const FT3_TO_M3 = 0.028316846592;
const M3_TO_FT3 = 1 / FT3_TO_M3;
export const SCF_BBL_TO_SM3_SM3 = FT3_TO_M3 / BBL_TO_M3;

/** Detects pressure unit hints from a header string and normalizes a raw value to bar(a). */
export function normalizePressureToBara(value: number, header: string): { bara: number; unitLabel: string } {
  const h = header.toLowerCase();
  if (h.includes("psi")) {
    const gauge = h.includes("psig") || !h.includes("psia");
    const psia = gauge ? value + ATM_PSI : value;
    return { bara: psia * 0.0689476, unitLabel: gauge ? "psig" : "psia" };
  }
  if (h.includes("kpa")) {
    const gauge = h.includes("g)") || h.includes(" g") || !h.includes("a)");
    const kpaa = gauge ? value + 101.325 : value;
    return { bara: kpaa / 100, unitLabel: gauge ? "kPag" : "kPaa" };
  }
  if (h.includes("mpa")) {
    return { bara: value * 10, unitLabel: "MPa" };
  }
  if (h.includes("mbar")) {
    const gauge = h.includes("mbarg") || !h.includes("mbara");
    const bara = gauge ? value / 1000 + ATM_BAR : value / 1000;
    return { bara, unitLabel: gauge ? "mbarg" : "mbara" };
  }
  if (h.includes("bar")) {
    const gauge = h.includes("barg") || !h.includes("bara");
    const bara = gauge ? value + ATM_BAR : value;
    return { bara, unitLabel: gauge ? "barg" : "bara" };
  }
  return { bara: (value + ATM_PSI) * 0.0689476, unitLabel: "psig (assumed)" };
}

/** Detects temperature unit hints from a header string and normalizes a raw value to °C. */
export function normalizeTemperatureToC(value: number, header: string): { celsius: number; unitLabel: string } {
  const h = header.toLowerCase();
  if (h.includes("deg f") || h.includes("°f") || h.includes("(f)") || /\bf\b/.test(h)) {
    return { celsius: ((value - 32) * 5) / 9, unitLabel: "°F" };
  }
  if (h.includes("deg c") || h.includes("°c") || h.includes("(c)") || /\bc\b/.test(h)) {
    return { celsius: value, unitLabel: "°C" };
  }
  if ((h.includes("k") && h.includes("deg")) || h.includes("kelvin") || h.includes("(k)")) {
    return { celsius: value - 273.15, unitLabel: "K" };
  }
  return { celsius: ((value - 32) * 5) / 9, unitLabel: "°F (assumed)" };
}

/** Normalizes liquid flow rate to bbl/d based on header unit hints. */
export function normalizeLiquidRateToBpd(value: number, header: string): number {
  if (!Number.isFinite(value)) return value;
  const h = header.toLowerCase();
  if (h.includes("m3/h") || h.includes("m^3/h") || h.includes("sm3/h") || h.includes("m³/h")) {
    return value * 24 * M3_TO_BBL;
  }
  if (h.includes("m3/d") || h.includes("m^3/d") || h.includes("sm3/d") || h.includes("m³/d")) {
    return value * M3_TO_BBL;
  }
  if (h.includes("bbl/h") || h.includes("bph")) {
    return value * 24;
  }
  return value;
}

/** Normalizes gas flow rate to scf/d (or ft3/d for actual gas) based on header unit hints. */
export function normalizeGasRateToScfd(value: number, header: string): number {
  if (!Number.isFinite(value)) return value;
  const h = header.toLowerCase();
  if (h.includes("mmscfd") || h.includes("mmscf/d")) {
    return value * 1_000_000;
  }
  if (h.includes("mscfd") || h.includes("mscf/d") || h.includes("kscfd")) {
    return value * 1_000;
  }
  if (h.includes("mmscmd") || h.includes("msm3/d")) {
    return value * 1_000_000 * M3_TO_FT3;
  }
  if (h.includes("ksm3/d") || h.includes("km3/d")) {
    return value * 1_000 * M3_TO_FT3;
  }
  if (h.includes("m3/h") || h.includes("m^3/h") || h.includes("sm3/h") || h.includes("m³/h")) {
    return value * 24 * M3_TO_FT3;
  }
  if (h.includes("m3/d") || h.includes("m^3/d") || h.includes("sm3/d") || h.includes("m³/d")) {
    return value * M3_TO_FT3;
  }
  return value;
}

/** Normalizes mass flow rate to kg/d based on header unit hints (t/d, kg/h, kg/s, lb/d, etc.). */
export function normalizeMassRateToKgd(value: number, header: string): number {
  if (!Number.isFinite(value)) return value;
  const h = header.toLowerCase();
  if (h.includes("t/h") || h.includes("ton/h") || h.includes("tonne/h") || h.includes("mt/h")) {
    return value * 24_000;
  }
  if (h.includes("t/d") || h.includes("ton/d") || h.includes("tonne/d") || h.includes("mt/d") || h.includes("tpd")) {
    return value * 1_000;
  }
  if (h.includes("kg/s")) {
    return value * 86_400;
  }
  if (h.includes("kg/min") || h.includes("kg/m)")) {
    return value * 1_440;
  }
  if (h.includes("kg/h") || h.includes("kgh")) {
    return value * 24;
  }
  if (h.includes("lb/s")) {
    return value * 0.45359237 * 86_400;
  }
  if (h.includes("lb/h") || h.includes("lbm/h")) {
    return value * 0.45359237 * 24;
  }
  if (h.includes("lb/d") || h.includes("lbm/d")) {
    return value * 0.45359237;
  }
  return value;
}

export function celsiusToF(c: number): number {
  return (c * 9) / 5 + 32;
}

export function baraToPsig(bara: number): number {
  return bara / 0.0689476 - ATM_PSI;
}

/**
 * Converts internal canonical KPI values (bbl/d, scf/d, bar(a), °C, scf/bbl, bbl)
 * into the selected display unit system:
 *  - oilfield: psig, °F, SBPD, MSCFD, scf/bbl, SBBL
 *  - mixed:    bar(a), °C, SBPD, SCFD, scf/bbl, SBBL
 *  - si:       bar(a), °C, Sm³/d, Sm³/d, Sm³/Sm³, Sm³
 */
export function convertKpiForUnitSystem(
  key: string,
  value: number,
  system: UnitSystem
): { value: number; unit: string } {
  if (key === "oil" || key === "water" || key === "liquid") {
    if (system === "si") return { value: value * BBL_TO_M3, unit: "Sm³/d" };
    return { value, unit: "SBPD" };
  }
  if (key === "gas") {
    if (system === "si") return { value: value * FT3_TO_M3, unit: "Sm³/d" };
    if (system === "oilfield") return { value: value / 1000, unit: "MSCFD" };
    return { value, unit: "SCFD" };
  }
  if (key === "gor") {
    if (system === "si") return { value: value * SCF_BBL_TO_SM3_SM3, unit: "Sm³/Sm³" };
    return { value, unit: "scf/bbl" };
  }
  if (key === "pressure") {
    if (system === "oilfield") return { value: baraToPsig(value), unit: "psig" };
    return { value, unit: "bar(a)" };
  }
  if (key === "temperature") {
    if (system === "oilfield") return { value: celsiusToF(value), unit: "°F" };
    return { value, unit: "°C" };
  }
  if (key === "cumOil") {
    if (system === "si") return { value: value * BBL_TO_M3, unit: "Sm³" };
    return { value, unit: "SBBL" };
  }
  if (key === "watercut" || key === "gvf") {
    return { value, unit: "%" };
  }
  return { value, unit: "" };
}
