/**
 * Auxiliary Input & Deciphering Panel — Precision Gray Engineering Workbench.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useEffect, useState } from "react";
import { RotateCcw, FlaskConical, Droplets, Gauge, Beaker } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import type { AuxParams, GasBasisMode } from "../types";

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

const Section: React.FC<{ icon: React.ReactNode; title: string; description: string; children: React.ReactNode }> = ({ icon, title, description, children }) => (
  <div className="rounded-sm border border-[#cbd2d9] bg-white dark:border-slate-700 dark:bg-[#222933]">
    <div className="flex items-center gap-2 border-b border-[#e4e7ec] bg-[#f4f6f9] px-3.5 py-2 dark:border-slate-700 dark:bg-[#1c222b]">
      <span className="text-[#334e68] dark:text-slate-300">{icon}</span>
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wide text-[#102a43] dark:text-slate-100">{title}</h3>
        <p className="text-[11px] text-[#52606d] dark:text-slate-400">{description}</p>
      </div>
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

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#102a43] dark:text-slate-100">Auxiliary Input &amp; Deciphering Parameters</h2>
          <p className="text-xs text-[#52606d] dark:text-slate-400">Configure Black-Oil PVT correlations, fluid densities, ISO 5167 Venturi geometry, and lab benchmarks.</p>
        </div>
        <button onClick={resetAux} className="flex items-center gap-1.5 rounded-sm border border-[#cbd2d9] bg-white px-2.5 py-1 text-xs font-medium text-[#334e68] hover:border-[#334e68] dark:border-slate-600 dark:bg-[#262f3a] dark:text-slate-200"><RotateCcw size={12} /> Reset Defaults</button>
      </div>
      <Section icon={<FlaskConical size={14} />} title="Shrinkage Factor — Bo(T, P)" description="Bo = A0 + A1·T + (B0 + B1·T)·P">
        <NumberField {...bind("boA0")} def={{ key: "boA0", label: "A0" }} />
        <NumberField {...bind("boA1")} def={{ key: "boA1", label: "A1 (per °C)" }} />
        <NumberField {...bind("boB0")} def={{ key: "boB0", label: "B0 (per bar)" }} />
        <NumberField {...bind("boB1")} def={{ key: "boB1", label: "B1 (per °C·bar)" }} />
      </Section>
      <Section icon={<FlaskConical size={14} />} title="Solution Gas — Rs(T, P)" description="Rs = max(0, D0 + D1·T + (E0 + E1·T)·P)">
        <NumberField {...bind("rsD0")} def={{ key: "rsD0", label: "D0 (scf/bbl)" }} />
        <NumberField {...bind("rsD1")} def={{ key: "rsD1", label: "D1 (per °C)" }} />
        <NumberField {...bind("rsE0")} def={{ key: "rsE0", label: "E0 (per bar)" }} />
        <NumberField {...bind("rsE1")} def={{ key: "rsE1", label: "E1 (per °C·bar)" }} />
      </Section>
      <Section icon={<FlaskConical size={14} />} title="Gas Compressibility — Z(T, P)" description="Z = F0 + F1·T + (G0 + G1·T)·P">
        <NumberField {...bind("zF0")} def={{ key: "zF0", label: "F0" }} />
        <NumberField {...bind("zF1")} def={{ key: "zF1", label: "F1 (per °C)" }} />
        <NumberField {...bind("zG0")} def={{ key: "zG0", label: "G0 (per bar)" }} />
        <NumberField {...bind("zG1")} def={{ key: "zG1", label: "G1 (per °C·bar)" }} />
      </Section>
      <Section icon={<Droplets size={14} />} title="Standard Fluid Densities &amp; Reference Conditions" description="Used for homogeneous mixture density modelling and Bg conversion">
        <NumberField {...bind("rhoOilStd")} def={{ key: "rhoOilStd", label: "Oil density (kg/m³)" }} />
        <NumberField {...bind("rhoWaterStd")} def={{ key: "rhoWaterStd", label: "Water density (kg/m³)" }} />
        <NumberField {...bind("rhoGasStd")} def={{ key: "rhoGasStd", label: "Gas density (kg/m³)" }} />
        <NumberField {...bind("wetGasGvfThreshold")} def={{ key: "wetGasGvfThreshold", label: "Wet-gas GVF threshold (%)" }} />
        <NumberField {...bind("pSc")} def={{ key: "pSc", label: "Standard pressure (bar a)" }} />
        <NumberField {...bind("tSc")} def={{ key: "tSc", label: "Standard temperature (°C)" }} />
        <label className="block col-span-2">
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-[#52606d] dark:text-slate-400">Std. Gas Basis (PVT Audit)</span>
          <select value={aux.gasBasis} onChange={(e) => setAux((prev) => ({ ...prev, gasBasis: e.target.value as GasBasisMode }))} className="w-full rounded-sm border border-[#cbd2d9] bg-[#f8fafc] px-2.5 py-1.5 text-xs text-[#102a43] focus:border-[#1d5fa7] focus:outline-none dark:border-slate-600 dark:bg-[#1a2028] dark:text-slate-100">
            <option value="free-only">Free Gas Only (Q_act = Q_std · Bg)</option>
            <option value="total-std">Total Std. Gas (Q_act = max(0, Q_std − Rs·Qo) · Bg)</option>
          </select>
        </label>
      </Section>
      <Section icon={<Gauge size={14} />} title="Venturi &amp; Pipe Geometry" description="ISO 5167: Δp = (ρ_mix / 2) · (Q_total / (Cq · A_throat))² · (1 − β⁴)">
        <NumberField {...bind("pipeInternalDiameterMm")} def={{ key: "pipeInternalDiameterMm", label: "Pipe ID (mm)" }} />
        <NumberField {...bind("throatDiameterMm")} def={{ key: "throatDiameterMm", label: "Throat diameter (mm)" }} />
        <NumberField {...bind("dischargeCoefficient")} def={{ key: "dischargeCoefficient", label: "Discharge coeff. Cq" }} />
      </Section>
      <Section icon={<Beaker size={14} />} title="Laboratory Test Data (Calibration Reference)" description="Reference values from PVT / fluid lab reports (plotted as benchmarks on PVT audit charts)">
        <NumberField {...bind("labApiGravity")} def={{ key: "labApiGravity", label: "API gravity (°API)" }} />
        <NumberField {...bind("labWaterSalinityPpm")} def={{ key: "labWaterSalinityPpm", label: "Water salinity (ppm)" }} />
        <NumberField {...bind("labBswPercent")} def={{ key: "labBswPercent", label: "Lab BS&W (%)" }} />
        <NumberField {...bind("labGorScfBbl")} def={{ key: "labGorScfBbl", label: "Lab GOR (scf/bbl)" }} />
        <NumberField {...bind("labBoRb")} def={{ key: "labBoRb", label: "Lab Bo (rb/stb)" }} />
        <NumberField {...bind("labSampleDate")} def={{ key: "labSampleDate", label: "Sample date" }} />
      </Section>
    </div>
  );
};

export default AuxiliaryPanel;
