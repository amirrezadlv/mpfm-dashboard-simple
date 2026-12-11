/**
 * Fluid-property charts (v4.4): Impedance response vs WLR (with unified 45-65%
 * emulsion phase-inversion ReferenceArea), Gamma densitometer slip/closure scatter,
 * and Reported vs Density-implied GVF offset (explicitly labeled as sensor slip diagnostics).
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
  ReferenceArea,
} from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { getChartTheme } from "../../lib/theme";
import { useAppData } from "../../context/AppDataContext";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { round } from "../../lib/stats";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 3)) : String(v ?? ""));
const densityTickFmt = (v: number): string => (Number.isFinite(v) ? String(Math.round(v)) : "");

export const ImpedanceWlrChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { themeMode } = useAppData();
  const { colors, tooltipStyle } = getChartTheme(themeMode);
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
        subtitle="[SENSOR PHYSICS] Permittivity & conductivity channels not present in the loaded dataset"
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
      subtitle="[SENSOR PHYSICS] Point-by-point permittivity & conductivity — shaded band marks 45–65% emulsion phase-inversion zone"
    >
      <ResponsiveContainer width="100%" height={305}>
        <ComposedChart data={chartData} margin={{ top: 26, right: 16, left: 10, bottom: 24 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis
            dataKey="wlr"
            type="number"
            domain={[0, 100]}
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            label={{ value: "WLR (%)", fill: colors.axis, fontSize: 11.5, fontWeight: 600, position: "insideBottom", offset: -14 }}
          />
          <YAxis
            yAxisId="perm"
            stroke={colors.accent}
            fontSize={11.5}
            tickMargin={5}
            width={64}
            label={<AxisUnitHeader text="Permittivity" color={colors.accent} align="left" />}
          />
          <YAxis
            yAxisId="cond"
            orientation="right"
            stroke={colors.water}
            fontSize={11.5}
            tickMargin={5}
            width={68}
            label={<AxisUnitHeader text="Cond. (S/m)" color={colors.water} align="right" />}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "14px" }} />
          <ReferenceArea
            yAxisId="perm"
            x1={45}
            x2={65}
            fill={colors.danger}
            fillOpacity={0.1}
            ifOverflow="extendDomain"
            label={{ value: "Inversion (45–65%)", fill: colors.danger, fontSize: 10.5, position: "insideTop" }}
          />
          <Line
            yAxisId="perm"
            type="monotone"
            dataKey="permittivity"
            name="Permittivity (insulator)"
            stroke={colors.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="cond"
            type="monotone"
            dataKey="conductivity"
            name="Conductivity (conductor)"
            stroke={colors.water}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.water, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.water, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const DensitometerScatter: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { themeMode } = useAppData();
  const { colors, tooltipStyle } = getChartTheme(themeMode);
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
      title="Gamma Densitometer Closure (Slip & Gamma Check)"
      subtitle="[SENSOR PHYSICS] Measured ρmix vs no-slip model — diagnoses gas-liquid slip or gamma drift (uses meter phase densities)"
    >
      <ResponsiveContainer width="100%" height={315}>
        <ScatterChart margin={{ top: 28, right: 20, left: 12, bottom: 28 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} />
          <XAxis
            dataKey="model"
            type="number"
            domain={domain}
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            tickFormatter={densityTickFmt}
            name="Model ρmix (kg/m³)"
            label={{
              value: "Homogeneous no-slip ρmix (kg/m³)",
              fill: colors.axis,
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
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            tickFormatter={densityTickFmt}
            name="Measured ρmix (kg/m³)"
            label={<AxisUnitHeader text="Measured (kg/m³)" color={colors.axis} align="left" />}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={numFormatter} cursor={{ strokeDasharray: "3 3" }} />
          <ReferenceLine
            segment={[
              { x: domain[0], y: domain[0] },
              { x: domain[1], y: domain[1] },
            ]}
            stroke={colors.accent}
            strokeDasharray="4 4"
            ifOverflow="extendDomain"
          />
          <Scatter name="Sample" data={chartData} fill={colors.water} fillOpacity={0.85} shape="circle" isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const GvfOffsetChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { themeMode } = useAppData();
  const { colors, tooltipStyle } = getChartTheme(themeMode);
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
      title="Reported GVF vs No-Slip Gamma-Implied GVF"
      subtitle="[SENSOR PHYSICS] Offset isolates gas-liquid velocity slip or gamma drift (not an independent PVT density check)"
    >
      <ResponsiveContainer width="100%" height={305}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="gvf"
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            width={58}
            domain={[0, 100]}
            label={<AxisUnitHeader text="GVF (%)" color={colors.axis} align="left" />}
          />
          <YAxis
            yAxisId="offset"
            orientation="right"
            stroke={colors.danger}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            domain={["auto", "auto"]}
            label={<AxisUnitHeader text="Offset (%)" color={colors.danger} align="right" />}
          />
          <ReferenceLine yAxisId="offset" y={0} stroke={colors.axis} strokeDasharray="3 3" />
          <Tooltip contentStyle={tooltipStyle} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <Line
            type="monotone"
            yAxisId="gvf"
            dataKey="reported"
            name="Reported Act. GVF (%)"
            stroke={colors.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            yAxisId="gvf"
            dataKey="implied"
            name="No-Slip Gamma GVF (%)"
            stroke={colors.water}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.water, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.water, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            yAxisId="offset"
            dataKey="offset"
            name="Slip / Calibration Offset (%)"
            stroke={colors.danger}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 2.8, fill: colors.danger, strokeWidth: 0 }}
            activeDot={{ r: 4.5, fill: colors.danger, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
