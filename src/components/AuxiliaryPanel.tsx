/**
 * Auxiliary Input & External Reference Panel - Precision Gray Engineering Workbench (v5.2).
 * 4 field-practical, non-circular sections:
 * 1. Laboratory Test Data (External Ground-Truth Anchor: API, Salinity, BS&W, GOR, Bo, Date)
 * 2. Zero-Bias Asmary Causal Engine v2.2.0 Parameters, Fluid Basis & Self-Healing Controls
 * 3. Venturi & Pipe Geometry (ISO 5167 presets & spool dimensions)
 * 4. Standard Fluid Densities & Operational Thresholds (single Wet-Gas GVF threshold)
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useEffect, useState } from "react";
import { RotateCcw, Droplets, Gauge, Beaker, RefreshCw, Cpu, ShieldCheck, AlertTriangle } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import { VENTURI_PRESETS } from "../data/defaultsAux";
import { apiGravityToDensityKgM3, salinityPpmToBrineDensityKgM3 } from "../lib/pvt";
import { BBL_TO_M3, FT3_TO_M3 } from "../lib/units";
import type { AuxParams, CausalEngineConfig, CausalFormationMode } from "../types";

interface FieldDef { key: string; label: string; step?: number; }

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
    <div className="p-3.5">{children}</div>
  </div>
);

const FLUID_BASIS_MODES: { value: CausalFormationMode; label: string; hint: string }[] = [
  {
    value: "universal",
    label: "Universal Physics (Auto-Fluid)",
    hint: "Zero-bias Standing + Sutton/Papay + McCain EOS auto-calibrated from live telemetry (10°–60° API)",
  },
  {
    value: "lab_anchored",
    label: "Lab-Anchored Universal",
    hint: "Universal thermodynamics locked to your Setup Lab API, Salinity, Bo, and GOR",
  },
  {
    value: "Sarvak",
    label: "Preset: Sarvak (20.3° API)",
    hint: "Optional regional EOS preset for Sarvak heavy/medium oil",
  },
  {
    value: "Gadvan",
    label: "Preset: Gadvan (40.7° API)",
    hint: "Optional regional EOS preset for Gadvan light oil",
  },
];

export const AuxiliaryPanel: React.FC = () => {
  const {
    aux,
    setAux,
    resetAux,
    causalEngineEnabled,
    toggleCausalEngine,
    causalConfig,
    setCausalConfig,
    resetCausalConfig,
    filteredCausalSummary,
    unitSystem,
  } = useAppData();

  const bind = (key: keyof AuxParams) => ({
    def: { key, label: key },
    value: aux[key] as number | string,
    onCommit: (v: string) => setAux((prev) => ({ ...prev, [key]: key === "labSampleDate" ? v : Number.isFinite(Number(v)) ? Number(v) : prev[key] })),
  });

  const bindCausalNum = (key: keyof CausalEngineConfig, label: string) => ({
    def: { key, label },
    value: causalConfig[key] as number,
    onCommit: (v: string) => {
      const num = Number(v);
      if (Number.isFinite(num)) {
        setCausalConfig((prev) => ({ ...prev, [key]: num }));
      }
    },
  });

  const derivedLabOil = apiGravityToDensityKgM3(aux.labApiGravity);
  const derivedLabWater = salinityPpmToBrineDensityKgM3(aux.labWaterSalinityPpm);
  const sum = filteredCausalSummary;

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
          <p className="text-xs text-[#52606d] dark:text-slate-400">Enter independent wellhead/separator lab measurements, Venturi spool geometry, and Zero-Bias Causal Engine v2.2 inputs.</p>
        </div>
        <button onClick={resetAux} className="flex items-center gap-1.5 rounded-sm border border-[#cbd2d9] bg-white px-2.5 py-1 text-xs font-medium text-[#334e68] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-200"><RotateCcw size={12} /> Reset Defaults</button>
      </div>

      <Section
        icon={<Beaker size={14} />}
        title="Laboratory Test Data (External Ground-Truth Anchor)"
        description="Directly drives External Lab Benchmark, Measured GOR, Bo drift audit, and Lab-Anchored Universal PVT mode"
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumberField {...bind("labApiGravity")} def={{ key: "labApiGravity", label: "API gravity (°API)" }} />
          <NumberField {...bind("labWaterSalinityPpm")} def={{ key: "labWaterSalinityPpm", label: "Water salinity (ppm)" }} />
          <NumberField {...bind("labBswPercent")} def={{ key: "labBswPercent", label: "Lab BS&W (%)" }} />
          <NumberField {...bind("labGorScfBbl")} def={{ key: "labGorScfBbl", label: "Lab GOR (scf/bbl)" }} />
          <NumberField {...bind("labBoRb")} def={{ key: "labBoRb", label: "Lab Bo (rb/stb)" }} />
          <NumberField {...bind("labSampleDate")} def={{ key: "labSampleDate", label: "Sample date" }} />
        </div>
      </Section>

      <Section
        icon={<Cpu size={14} />}
        title={`Asmary Production-Guarded Causal Engine ${(causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "v2.2.0 (Legacy)" : "v4.1.0"} Controls`}
        description="v4.1.0 Dual-SG Free-Gas Condensation + Laplace MAP 90% CI + Wet-Gas/Transient/Gas-Density Guards (with live v2.2.0 Legacy A/B toggle)"
        extra={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleCausalEngine}
              className={`rounded-sm border px-2.5 py-1 text-[10.5px] font-semibold transition ${
                causalEngineEnabled
                  ? "border-[#0f766e] bg-[#0f766e] text-white"
                  : "border-[#cbd2d9] bg-white text-[#334e68] hover:border-[#0f766e] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-200"
              }`}
            >
              Overlays: {causalEngineEnabled ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              onClick={resetCausalConfig}
              className="flex items-center gap-1 rounded-sm border border-[#cbd2d9] bg-white px-2 py-1 text-[10.5px] font-medium text-[#334e68] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-200"
            >
              <RotateCcw size={11} /> v4.1 Defaults
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {/* Engine Version & PVT Correlation Selector */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-[#52606d] dark:text-slate-400">Engine:</span>
              {([
                { value: "v4.1", label: "v4.1.0 Production-Guarded (Default)" },
                { value: "v2.2", label: "v2.2.0 Legacy" },
              ] as const).map((ver) => (
                <button
                  key={ver.value}
                  type="button"
                  aria-pressed={(causalConfig.engineVersion ?? "v4.1") === ver.value}
                  onClick={() => setCausalConfig((prev) => ({ ...prev, engineVersion: ver.value }))}
                  className={`rounded-sm border px-2.5 py-1 text-[11px] font-semibold transition ${
                    (causalConfig.engineVersion ?? "v4.1") === ver.value
                      ? "border-[#0f766e] bg-[#0f766e] text-white"
                      : "border-[#cbd2d9] bg-white text-[#52606d] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-300"
                  }`}
                >
                  {ver.label}
                </button>
              ))}
            </div>
            {(causalConfig.engineVersion ?? "v4.1") === "v4.1" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-[#52606d] dark:text-slate-400">PVT Corr:</span>
                {([
                  { value: "standing", label: "Standing" },
                  { value: "vasquez_beggs", label: "Vasquez-Beggs" },
                ] as const).map((cm) => (
                  <button
                    key={cm.value}
                    type="button"
                    aria-pressed={(causalConfig.corrModel ?? "standing") === cm.value}
                    onClick={() => setCausalConfig((prev) => ({ ...prev, corrModel: cm.value }))}
                    className={`rounded-sm border px-2 py-1 text-[11px] font-medium transition ${
                      (causalConfig.corrModel ?? "standing") === cm.value
                        ? "border-[#0f766e] bg-[#f0fdfa] text-[#0f766e] dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-300"
                        : "border-[#cbd2d9] bg-white text-[#52606d] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-300"
                    }`}
                  >
                    {cm.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Fluid Basis Mode Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-[#52606d] dark:text-slate-400">Fluid Basis:</span>
            {FLUID_BASIS_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={causalConfig.formationMode === m.value}
                title={m.hint}
                onClick={() => setCausalConfig((prev) => ({ ...prev, formationMode: m.value }))}
                className={`rounded-sm border px-2.5 py-1 text-[11px] font-medium transition ${
                  causalConfig.formationMode === m.value
                    ? "border-[#0f766e] bg-[#f0fdfa] text-[#0f766e] dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-300"
                    : "border-[#cbd2d9] bg-white text-[#52606d] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-300"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Safety & Self-Healing Toggles */}
          <div className="flex flex-wrap gap-4 rounded-sm border border-[#e4e7ec] bg-[#f8fafc] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#1a2028]">
            <label className="flex cursor-pointer items-center gap-1.5 text-[#102a43] dark:text-slate-200">
              <input
                type="checkbox"
                checked={causalConfig.enableColumn19SelfHeal}
                onChange={(e) => setCausalConfig((prev) => ({ ...prev, enableColumn19SelfHeal: e.target.checked }))}
                className="accent-[#0f766e]"
              />
              <span>Auto-Heal Col 19 Water (WC Physics)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-[#102a43] dark:text-slate-200">
              <input
                type="checkbox"
                checked={causalConfig.enableLkgSpikeGuard}
                onChange={(e) => setCausalConfig((prev) => ({ ...prev, enableLkgSpikeGuard: e.target.checked }))}
                className="accent-[#0f766e]"
              />
              <span>LKG Transient Spike Guard</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-[#102a43] dark:text-slate-200">
              <input
                type="checkbox"
                checked={causalConfig.useLabAnchorPrior}
                onChange={(e) => setCausalConfig((prev) => ({ ...prev, useLabAnchorPrior: e.target.checked }))}
                className="accent-[#0f766e]"
              />
              <span>Anchor Universal Fluid to Setup Lab Data</span>
            </label>
          </div>

          {/* Numeric Solver Inputs (Wet-Gas GVF threshold unified in Section 4) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <NumberField {...bindCausalNum("windowMinutes", "Causal Window (min)")} />
            <NumberField {...bindCausalNum("huberFScalePct", "Huber f_scale (%)")} />
            <NumberField {...bindCausalNum("lkgMaxErrPct", "LKG Guard Max Err (%)")} />
            <NumberField {...bindCausalNum("apiTolerancePct", "API 20.3 Pass Band (%)")} />
          </div>

          {/* Live Engine Diagnostics Summary Strip */}
          {causalEngineEnabled && sum.rowCount > 0 ? (
            <div className="space-y-1.5 rounded-sm border border-[#cbd2d9] bg-[#f4f6f9] p-2.5 text-[11px] dark:border-slate-700 dark:bg-[#1a2028]">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[#102a43] dark:text-slate-200">
                <span>
                  Basis: <strong>{sum.dominantFluidBasis}</strong> · Healthy Pass: <strong>{sum.rawHealthyPassPct.toFixed(1)}% → {sum.guardedHealthyPassPct.toFixed(1)}%</strong> · MAE: <strong>{sum.rawHealthyMaePct.toFixed(2)}% → {sum.guardedHealthyMaePct.toFixed(2)}%</strong>
                </span>
                <span className="text-[#52606d] dark:text-slate-400">
                  Fingerprint: <strong>{sum.datasetFingerprint}</strong> · LKG Clamps: <strong>{sum.lkgClampedCount}</strong>
                </span>
              </div>
              <div className="font-mono text-[10.5px] text-[#334e68] dark:text-slate-300">
                Fluid Profile ({sum.fluidProfile.sourceLabel}): <strong>{sum.fluidProfile.apiGravity.toFixed(1)}° API</strong> · γg = <strong>{sum.fluidProfile.gasSg.toFixed(3)}</strong> · ρo_sc = <strong>{sum.fluidProfile.rhoOilScKgM3.toFixed(0)} kg/m³</strong> · ρw_sc = <strong>{sum.fluidProfile.rhoWaterScKgM3.toFixed(0)} kg/m³</strong>
              </div>
              <div className="font-mono text-[10.5px] text-[#334e68] dark:text-slate-300">
                Window Allocation Δ: Oil <strong>{sum.cumOilDeltaSbbl >= 0 ? "+" : ""}{(sum.cumOilDeltaSbbl * (unitSystem === "si" ? BBL_TO_M3 : 1)).toFixed(2)} {unitSystem === "si" ? "Sm³" : "SBBL"}</strong> · Water <strong>{sum.cumWaterDeltaSbbl >= 0 ? "+" : ""}{(sum.cumWaterDeltaSbbl * (unitSystem === "si" ? BBL_TO_M3 : 1)).toFixed(2)} {unitSystem === "si" ? "Sm³" : "SBBL"}</strong> · Gas <strong>{sum.cumGasDeltaMscf >= 0 ? "+" : ""}{(sum.cumGasDeltaMscf * (unitSystem === "si" ? FT3_TO_M3 : 1)).toFixed(2)} {unitSystem === "si" ? "kSm³" : "MSCF"}</strong>
              </div>
              {sum.engineVersion === "v4.1" && (
                <div className="font-mono text-[10.5px] text-[#102a43] dark:text-slate-200">
                  v4.1 Laplace 90% CI: Gas <strong>±{(sum.avgGasCi90Pct ?? 0).toFixed(2)}%</strong> · Oil <strong>±{(sum.avgOilCi90Pct ?? 0).toFixed(2)}%</strong> · Water <strong>±0.25%</strong> (0.00% HC bleed) · Guards: Wet-Gas <strong>{sum.wetGasCount ?? 0}</strong> | Transient Hold <strong>{sum.transientHoldCount ?? 0}</strong> | Gas-Dens <strong>{sum.gasDensityGuardCount ?? 0}</strong> | Bound Hits <strong>{sum.boundHitCount ?? 0}</strong>
                </div>
              )}
              <div className="flex items-center gap-1.5 text-[#0f766e] dark:text-teal-300">
                <ShieldCheck size={13} />
                <span>{sum.waterColumnReason}</span>
              </div>
              {sum.outOfCalibrationWarning && (
                <div className="flex items-center gap-1.5 text-[#b45309] dark:text-amber-300">
                  <AlertTriangle size={13} />
                  <span>{sum.outOfCalibrationWarning}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-sm border border-dashed border-[#cbd2d9] bg-[#f8fafc] px-3 py-2 text-[11px] text-[#52606d] dark:border-slate-700 dark:bg-[#1a2028] dark:text-slate-400">
              Causal Engine is currently idle (0 ms overhead). Toggle <strong>Engine {(causalConfig.engineVersion ?? "v4.1")}: ON</strong> in the top bar or above to inspect live Zero-Bias fluid inference and guarded mass-balance KPIs.
            </div>
          )}
        </div>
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumberField {...bind("pipeInternalDiameterMm")} def={{ key: "pipeInternalDiameterMm", label: "Pipe ID (mm)" }} />
          <NumberField {...bind("throatDiameterMm")} def={{ key: "throatDiameterMm", label: "Throat diameter (mm)" }} />
          <NumberField {...bind("dischargeCoefficient")} def={{ key: "dischargeCoefficient", label: "Discharge coeff. Cq" }} />
        </div>
      </Section>

      <Section
        icon={<Droplets size={14} />}
        title="Standard Fluid Densities &amp; Operational Thresholds"
        description="Reference densities for API MPMS 20.3 mass-balance fallback and unified Wet-Gas GVF hold/alert limit"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumberField {...bind("rhoOilStd")} def={{ key: "rhoOilStd", label: "Std oil density (kg/m³)" }} />
          <NumberField {...bind("rhoWaterStd")} def={{ key: "rhoWaterStd", label: "Std water density (kg/m³)" }} />
          <NumberField {...bind("rhoGasStd")} def={{ key: "rhoGasStd", label: "Std gas density (kg/m³)" }} />
          <NumberField {...bind("wetGasGvfThreshold")} def={{ key: "wetGasGvfThreshold", label: "Wet-gas GVF threshold (%)" }} />
        </div>
      </Section>
    </div>
  );
};

export default AuxiliaryPanel;
