/**
 * Fluid-property charts: Impedance response vs WLR (point-by-point), Gamma
 * densitometer closure scatter, and Reported vs Density-implied GVF offset
 * (point-by-point), with clean non-clipping axes and horizontal unit headers.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ScatterChart,
  Scatter,
  ReferenceLine,
} from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { round } from "../../lib/stats";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 3)) : String(v ?? ""));
const densityTickFmt = (v: number): string => (Number.isFinite(v) ? String(Math.round(v)) : "");

export const ImpedanceWlrChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const chartData = useMemo(() => {
    const sorted = [...data].sort((a, b) => a.wlr - b.wlr);
    return downsample(sorted, 300).map((d) => ({
      wlr: round(d.wlr, 1),
      permittivity: d.row.permittivity,
      conductivity: d.row.conductivity,
    }));
  }, [data]);
  const hasImpedance = chartData.some((d) => d.permittivity !== null || d.conductivity !== null);
  if (!hasImpedance) {
    return (
      <ChartCard
        title="Impedance Response vs Water Liquid Ratio"
        subtitle="Permittivity & conductivity channels not present in the loaded dataset"
      >
        <div className="flex h-[305px] items-center justify-center text-xs text-[#52606d] dark:text-slate-400">
          No permittivity or conductivity columns detected in this dataset.
        </div>
      </ChartCard>
    );
  }
  return (
    <ChartCard
      title="Impedance Response vs Water Liquid Ratio"
      subtitle="Point-by-point permittivity (insulator) & conductivity (conductor) — watch for phase-inversion discontinuity"
    >
      <ResponsiveContainer width="100%" height={305}>
        <ComposedChart data={chartData} margin={{ top: 26, right: 16, left: 10, bottom: 24 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis
            dataKey="wlr"
            type="number"
            domain={[0, 100]}
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            label={{ value: "WLR (%)", fill: CHART.axis, fontSize: 11.5, fontWeight: 600, position: "insideBottom", offset: -14 }}
          />
          <YAxis
            yAxisId="perm"
            stroke={CHART.accent}
            fontSize={11.5}
            tickMargin={5}
            width={64}
            label={<AxisUnitHeader text="Permittivity" color={CHART.accent} align="left" />}
          />
          <YAxis
            yAxisId="cond"
            orientation="right"
            stroke={CHART.water}
            fontSize={11.5}
            tickMargin={5}
            width={68}
            label={<AxisUnitHeader text="Cond. (S/m)" color={CHART.water} align="right" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "14px" }} />
          <ReferenceLine x={40} stroke={CHART.danger} strokeDasharray="6 3" label={{ value: "Phase inversion", fill: CHART.danger, fontSize: 11, position: "insideTopRight" }} />
          <Line
            yAxisId="perm"
            type="monotone"
            dataKey="permittivity"
            name="Permittivity (insulator)"
            stroke={CHART.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="cond"
            type="monotone"
            dataKey="conductivity"
            name="Conductivity (conductor)"
            stroke={CHART.water}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.water, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.water, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const DensitometerScatter: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        measured: Number(d.row.mixtureDensity.toFixed(1)),
        model: Number(d.rhoMixModel.toFixed(1)),
      })),
    [data]
  );
  const domain = useMemo<[number, number]>(() => {
    const all = chartData.flatMap((d) => [d.measured, d.model]).filter((v) => Number.isFinite(v));
    if (all.length === 0) return [0, 1000];
    const lo = Math.floor((Math.min(...all) * 0.97) / 10) * 10;
    const hi = Math.ceil((Math.max(...all) * 1.03) / 10) * 10;
    return [lo, hi];
  }, [chartData]);

  return (
    <ChartCard
      title="Gamma Densitometer Closure"
      subtitle="Measured mixture density vs homogeneous model ρmix = α·ρgas + β·ρwater + γ·ρoil (kg/m³)"
    >
      <ResponsiveContainer width="100%" height={315}>
        <ScatterChart margin={{ top: 28, right: 20, left: 12, bottom: 28 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} />
          <XAxis
            dataKey="model"
            type="number"
            domain={domain}
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            tickFormatter={densityTickFmt}
            name="Model ρmix (kg/m³)"
            label={{
              value: "Homogeneous model ρmix (kg/m³)",
              fill: CHART.axis,
              fontSize: 11.5,
              fontWeight: 600,
              position: "insideBottom",
              offset: -16,
            }}
          />
          <YAxis
            dataKey="measured"
            type="number"
            domain={domain}
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            tickFormatter={densityTickFmt}
            name="Measured ρmix (kg/m³)"
            label={<AxisUnitHeader text="Measured (kg/m³)" color={CHART.axis} align="left" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} cursor={{ strokeDasharray: "3 3" }} />
          <ReferenceLine
            segment={[
              { x: domain[0], y: domain[0] },
              { x: domain[1], y: domain[1] },
            ]}
            stroke={CHART.accent}
            strokeDasharray="4 4"
            ifOverflow="extendDomain"
          />
          <Scatter name="Sample" data={chartData} fill={CHART.water} fillOpacity={0.85} shape="circle" isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const GvfOffsetChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        reported: d.row.actGVF,
        implied: d.gvfDensityImplied,
        offset: d.gvfOffset,
      })),
    [data, spanMin]
  );
  return (
    <ChartCard
      title="Reported GVF vs Density-Implied GVF"
      subtitle="Point-by-point cross-check — offsets highlight potential liquid-density misallocation"
    >
      <ResponsiveContainer width="100%" height={305}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="gvf"
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            width={58}
            domain={[0, 100]}
            label={<AxisUnitHeader text="GVF (%)" color={CHART.axis} align="left" />}
          />
          <YAxis
            yAxisId="offset"
            orientation="right"
            stroke={CHART.danger}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            domain={["auto", "auto"]}
            label={<AxisUnitHeader text="Offset (%)" color={CHART.danger} align="right" />}
          />
          <ReferenceLine yAxisId="offset" y={0} stroke={CHART.axis} strokeDasharray="3 3" />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <Line
            type="monotone"
            yAxisId="gvf"
            dataKey="reported"
            name="Reported Act. GVF (%)"
            stroke={CHART.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            yAxisId="gvf"
            dataKey="implied"
            name="Density-Implied GVF (%)"
            stroke={CHART.water}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.water, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.water, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            yAxisId="offset"
            dataKey="offset"
            name="Offset (Reported − Implied)"
            stroke={CHART.danger}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 2.8, fill: CHART.danger, strokeWidth: 0 }}
            activeDot={{ r: 4.5, fill: CHART.danger, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
