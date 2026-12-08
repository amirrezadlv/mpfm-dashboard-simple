/**
 * Fluid-property charts: Impedance response vs WLR, Gamma densitometer closure
 * scatter, and Reported vs Density-implied GVF offset.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo } from "react";
import { ResponsiveContainer, ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ScatterChart, Scatter, ReferenceLine } from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { round } from "../../lib/stats";
import ChartCard from "../ChartCard";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 3)) : String(v ?? ""));

export const ImpedanceWlrChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const chartData = useMemo(() => {
    const sorted = [...data].sort((a, b) => a.wlr - b.wlr);
    return downsample(sorted).map((d) => ({ wlr: round(d.wlr, 1), permittivity: d.row.permittivity, conductivity: d.row.conductivity }));
  }, [data]);
  const hasImpedance = chartData.some((d) => d.permittivity !== null || d.conductivity !== null);
  if (!hasImpedance) {
    return (
      <ChartCard title="Impedance Response vs Water Liquid Ratio" subtitle="Permittivity & conductivity channels not present in the loaded dataset">
        <div className="flex h-[300px] items-center justify-center text-xs text-[#52606d] dark:text-slate-400">No permittivity or conductivity columns detected in this dataset.</div>
      </ChartCard>
    );
  }
  return (
    <ChartCard title="Impedance Response vs Water Liquid Ratio" subtitle="Permittivity (insulator regime) & conductivity (conductor regime) - watch for phase-inversion discontinuity">
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="wlr" type="number" domain={[0, 100]} stroke={CHART.axis} fontSize={11} label={{ value: "WLR (%)", fill: CHART.axis, fontSize: 11, position: "insideBottom", offset: -2 }} />
          <YAxis yAxisId="perm" stroke={CHART.accent} fontSize={11} label={{ value: "Permittivity", angle: -90, fill: CHART.accent, fontSize: 11, position: "insideLeft" }} />
          <YAxis yAxisId="cond" orientation="right" stroke={CHART.water} fontSize={11} label={{ value: "Conductivity (S/m)", angle: 90, fill: CHART.water, fontSize: 11, position: "insideRight" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "10px" }} />
          <ReferenceLine x={45} stroke={CHART.danger} strokeDasharray="6 3" label={{ value: "Phase inversion zone", fill: CHART.danger, fontSize: 10, position: "top" }} />
          <Line yAxisId="perm" type="monotone" dataKey="permittivity" name="Permittivity (insulator)" stroke={CHART.accent} strokeWidth={1.5} dot={{ r: 2.5, fill: CHART.accent, strokeWidth: 0 }} />
          <Line yAxisId="cond" type="monotone" dataKey="conductivity" name="Conductivity (conductor)" stroke={CHART.water} strokeWidth={1.5} dot={{ r: 2.5, fill: CHART.water, strokeWidth: 0 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const DensitometerScatter: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const chartData = useMemo(() => downsample(data).map((d) => ({ measured: d.row.mixtureDensity, model: d.rhoMixModel })), [data]);
  const domain = useMemo(() => {
    const all = chartData.flatMap((d) => [d.measured, d.model]).filter((v) => Number.isFinite(v));
    if (all.length === 0) return [0, 1000];
    return [Math.min(...all) * 0.97, Math.max(...all) * 1.03];
  }, [chartData]);
  return (
    <ChartCard title="Gamma Densitometer Closure" subtitle="Measured mixture density vs homogeneous model ρmix = α·ρgas + β·ρwater + γ·ρoil">
      <ResponsiveContainer width="100%" height={300}>
        <ScatterChart margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} />
          <XAxis dataKey="model" type="number" domain={domain} stroke={CHART.axis} fontSize={11} name="Model density" unit=" kg/m³" label={{ value: "Homogeneous model ρmix (kg/m³)", fill: CHART.axis, fontSize: 11, position: "insideBottom", offset: -2 }} />
          <YAxis dataKey="measured" type="number" domain={domain} stroke={CHART.axis} fontSize={11} name="Measured density" unit=" kg/m³" label={{ value: "Measured mixture density (kg/m³)", angle: -90, fill: CHART.axis, fontSize: 11, position: "insideLeft" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} cursor={{ strokeDasharray: "3 3" }} />
          <ReferenceLine segment={[{ x: domain[0], y: domain[0] }, { x: domain[1], y: domain[1] }]} stroke={CHART.accent} strokeDasharray="4 4" ifOverflow="extendDomain" />
          <Scatter name="Sample" data={chartData} fill={CHART.water} fillOpacity={0.85} shape="circle" />
        </ScatterChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const GvfOffsetChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const spanMin = data.length > 1 ? data[data.length - 1].row.minutesFromStart : 0;
  const chartData = useMemo(() => downsample(data).map((d) => ({ t: formatTimeLabelForSpan(d.row.timestamp, spanMin), reported: d.row.actGVF, implied: d.gvfDensityImplied, offset: d.gvfOffset })), [data, spanMin]);
  return (
    <ChartCard title="Reported GVF vs Density-Implied GVF" subtitle="Offsets highlight potential liquid-density misallocation">
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11} minTickGap={30} />
          <YAxis yAxisId="gvf" stroke={CHART.axis} fontSize={11} domain={[0, 100]} label={{ value: "GVF (%)", angle: -90, fill: CHART.axis, fontSize: 11, position: "insideLeft" }} />
          <YAxis yAxisId="offset" orientation="right" stroke={CHART.danger} fontSize={11} domain={["auto", "auto"]} label={{ value: "Offset (%)", angle: 90, fill: CHART.danger, fontSize: 11, position: "insideRight" }} />
          <ReferenceLine yAxisId="offset" y={0} stroke={CHART.axis} strokeDasharray="3 3" />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "10px" }} />
          <Line type="monotone" yAxisId="gvf" dataKey="reported" name="Reported Act. GVF (%)" stroke={CHART.accent} strokeWidth={1.75} dot={false} />
          <Line type="monotone" yAxisId="gvf" dataKey="implied" name="Density-Implied GVF (%)" stroke={CHART.water} strokeWidth={1.75} dot={false} />
          <Line type="monotone" yAxisId="offset" dataKey="offset" name="Offset (Reported − Implied)" stroke={CHART.danger} strokeWidth={1.5} strokeDasharray="4 2" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
