/**
 * Auxiliary Input & External Reference Panel - Precision Gray Engineering Workbench (v5.0).
 * Purified to 3 field-practical, non-circular sections:
 * 1. Laboratory Test Data (External Ground-Truth Anchor: API, Salinity, BS&W, GOR, Bo, Date)
 * 2. Venturi & Pipe Geometry (ISO 5167 presets & spool dimensions)
 * 3. Standard Fluid Densities & Operational Thresholds
 *
 * Legacy 12-parameter Black-Oil regression fields were removed from the UI to eliminate
 * circular self-QC confusion when engineers copy meter-configured coefficients.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useEffect, useState } from "react";
import { RotateCcw, Droplets, Gauge, Beaker, RefreshCw } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import { VENTURI_PRESETS } from "../data/defaultsAux";
import { apiGravityToDensityKgM3, salinityPpmToBrineDensityKgM3 } from "../lib/pvt";
import type { AuxParams } from "../types";

interface FieldDef { key: keyof AuxParams; label: string; step?: number; }

const NumberField: React.FC<{ def: FieldDef; value: number | string; onCommit: (v: string) => void }> = ({ def, value, onCommit }) => {
  const isDate = def.key === "labSampleDate";
  const [draft, setDraft] = useState<string>(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);

  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-[#52606d] dark:text-slate-400">{def.label}</span>
      <input
        type={isDate ? "date" : "text"}
        inputMode={isDate ? undefined : "decimal"}
        value={draft}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (isDate) { onCommit(next); return; }
          if (next !== "" && next !== "-" && !next.endsWith(".") && Number.isFinite(Number(next))) onCommit(next);
        }}
        onBlur={() => {
          if (isDate) return;
          const parsed = Number(draft);
          if (draft === "" || !Number.isFinite(parsed)) setDraft(String(value));
          else onCommit(String(parsed));
        }}
        className="w-full rounded-sm border border-[#cbd2d9] bg-[#f8fafc] px-2.5 py-1.5 font-mono text-xs text-[#102a43] tabular-nums focus:border-[#1d5fa7] focus:outline-none dark:border-slate-600 dark:bg-[#1a2028] dark:text-slate-100"
      />
    </label>
  );
};

const Section: React.FC<{ icon: React.ReactNode; title: string; description: string; extra?: React.ReactNode; children: React.ReactNode }> = ({ icon, title, description, extra, children }) => (
  <div className="rounded-sm border border-[#cbd2d9] bg-white dark:border-slate-700 dark:bg-[#222933]">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4e7ec] bg-[#f4f6f9] px-3.5 py-2 dark:border-slate-700 dark:bg-[#1c222b]">
      <div className="flex items-center gap-2">
        <span className="text-[#334e68] dark:text-slate-300">{icon}</span>
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#102a43] dark:text-slate-100">{title}</h3>
          <p className="text-[11px] text-[#52606d] dark:text-slate-400">{description}</p>
        </div>
      </div>
      {extra}
    </div>
    <div className="grid grid-cols-2 gap-3 p-3.5 sm:grid-cols-4">{children}</div>
  </div>
);

export const AuxiliaryPanel: React.FC = () => {
  const { aux, setAux, resetAux } = useAppData();

  const bind = (key: keyof AuxParams) => ({
    def: { key, label: key },
    value: aux[key] as number | string,
    onCommit: (v: string) => setAux((prev) => ({ ...prev, [key]: key === "labSampleDate" ? v : Number.isFinite(Number(v)) ? Number(v) : prev[key] })),
  });

  const derivedLabOil = apiGravityToDensityKgM3(aux.labApiGravity);
  const derivedLabWater = salinityPpmToBrineDensityKgM3(aux.labWaterSalinityPpm);

  const syncLabDensities = () => {
    setAux((prev) => ({
      ...prev,
      rhoOilStd: derivedLabOil !== null ? Number(derivedLabOil.toFixed(1)) : prev.rhoOilStd,
      rhoWaterStd: derivedLabWater !== null ? Number(derivedLabWater.toFixed(1)) : prev.rhoWaterStd,
    }));
  };

  const applyVenturiPreset = (presetId: string) => {
    const preset = VENTURI_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setAux((prev) => ({
      ...prev,
      pipeInternalDiameterMm: preset.pipeInternalDiameterMm,
      throatDiameterMm: preset.throatDiameterMm,
      dischargeCoefficient: preset.dischargeCoefficient,
    }));
  };

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#102a43] dark:text-slate-100">External Lab Anchors &amp; Meter Parameters</h2>
          <p className="text-xs text-[#52606d] dark:text-slate-400">Enter independent wellhead/separator lab measurements, Venturi spool geometry, and standard reference densities.</p>
        </div>
        <button onClick={resetAux} className="flex items-center gap-1.5 rounded-sm border border-[#cbd2d9] bg-white px-2.5 py-1 text-xs font-medium text-[#334e68] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-200"><RotateCcw size={12} /> Reset Defaults</button>
      </div>

      <Section
        icon={<Beaker size={14} />}
        title="Laboratory Test Data (External Ground-Truth Anchor)"
        description="Directly drives the External Lab Benchmark, Measured GOR, and Bo / Oil Density drift audit"
        extra={
          <button
            type="button"
            onClick={syncLabDensities}
            className="flex items-center gap-1.5 rounded-sm border border-[#1d5fa7] bg-[#eff6ff] px-2.5 py-1 text-[10.5px] font-semibold text-[#1d4ed8] hover:bg-[#dbeafe] dark:border-blue-600 dark:bg-blue-950/40 dark:text-blue-300"
          >
            <RefreshCw size={11} />
            Sync Lab ρo ({derivedLabOil ? derivedLabOil.toFixed(0) : "-"}) &amp; ρw ({derivedLabWater ? derivedLabWater.toFixed(0) : "-"}) → Std Densities
          </button>
        }
      >
        <NumberField {...bind("labApiGravity")} def={{ key: "labApiGravity", label: "API gravity (°API)" }} />
        <NumberField {...bind("labWaterSalinityPpm")} def={{ key: "labWaterSalinityPpm", label: "Water salinity (ppm)" }} />
        <NumberField {...bind("labBswPercent")} def={{ key: "labBswPercent", label: "Lab BS&W (%)" }} />
        <NumberField {...bind("labGorScfBbl")} def={{ key: "labGorScfBbl", label: "Lab GOR (scf/bbl)" }} />
        <NumberField {...bind("labBoRb")} def={{ key: "labBoRb", label: "Lab Bo (rb/stb)" }} />
        <NumberField {...bind("labSampleDate")} def={{ key: "labSampleDate", label: "Sample date" }} />
      </Section>

      <Section
        icon={<Gauge size={14} />}
        title="Venturi &amp; Pipe Geometry"
        description="ISO 5167: Δp = (ρ_mix / 2) · (Q_total / (Cq · A_throat))² · (1 − β⁴)"
        extra={
          <div className="flex flex-wrap items-center gap-1.5">
            {VENTURI_PRESETS.map((p) => {
              const active =
                Math.abs(aux.pipeInternalDiameterMm - p.pipeInternalDiameterMm) < 0.1 &&
                Math.abs(aux.throatDiameterMm - p.throatDiameterMm) < 0.1;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyVenturiPreset(p.id)}
                  className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    active
                      ? "border-[#1d5fa7] bg-[#eff6ff] text-[#1d5fa7] dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300"
                      : "border-[#cbd2d9] bg-white text-[#52606d] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-300"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        }
      >
        <NumberField {...bind("pipeInternalDiameterMm")} def={{ key: "pipeInternalDiameterMm", label: "Pipe ID (mm)" }} />
        <NumberField {...bind("throatDiameterMm")} def={{ key: "throatDiameterMm", label: "Throat diameter (mm)" }} />
        <NumberField {...bind("dischargeCoefficient")} def={{ key: "dischargeCoefficient", label: "Discharge coeff. Cq" }} />
      </Section>

      <Section
        icon={<Droplets size={14} />}
        title="Standard Fluid Densities &amp; Operational Thresholds"
        description="Reference densities for API MPMS 20.3 mass-balance fallback and wet-gas regime alert limit"
      >
        <NumberField {...bind("rhoOilStd")} def={{ key: "rhoOilStd", label: "Std oil density (kg/m³)" }} />
        <NumberField {...bind("rhoWaterStd")} def={{ key: "rhoWaterStd", label: "Std water density (kg/m³)" }} />
        <NumberField {...bind("rhoGasStd")} def={{ key: "rhoGasStd", label: "Std gas density (kg/m³)" }} />
        <NumberField {...bind("wetGasGvfThreshold")} def={{ key: "wetGasGvfThreshold", label: "Wet-gas GVF threshold (%)" }} />
      </Section>
    </div>
  );
};

export default AuxiliaryPanel;
