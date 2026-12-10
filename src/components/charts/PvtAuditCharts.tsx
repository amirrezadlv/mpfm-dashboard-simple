/**
 * PVT audit charts: Gas Expansion Factor (Bg), Solution Gas (Rs), Gas Actual-Rate
 * Residuals (point-by-point), and Bo Residual Distribution. All charts respect
 * the active unit system (Field / Mixed / SI).
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Bar,
  BarChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { FT3_TO_M3, SCF_BBL_TO_SM3_SM3 } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import { histogram, round, mean, stdDev } from "../../lib/stats";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 4)) : String(v ?? ""));

export const GasExpansionAndRsChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux, unitSystem } = useAppData();
  const isSi = unitSystem === "si";
  const gorFactor = isSi ? SCF_BBL_TO_SM3_SM3 : 1;
  const gorUnit = isSi ? "Sm³/Sm³" : "scf/bbl";
  const labGorDisp = round(aux.labGorScfBbl * gorFactor, 2);

  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        bg: d.bgModel,
        rs: round(d.rsModel * gorFactor, 3),
        gorMeasured: round(d.row.gor * gorFactor, 3),
      })),
    [data, spanMin, gorFactor]
  );
  return (
    <ChartCard
      title="Gas Expansion Factor (Bg) & Solution Gas (Rs)"
      subtitle="Point-by-point Black-Oil PVT engine outputs vs measured GOR"
    >
      <ResponsiveContainer width="100%" height={295}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 18, left: 12, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="bg"
            stroke={CHART.accent}
            fontSize={11.5}
            tickMargin={5}
            width={64}
            label={<AxisUnitHeader text="Bg (act/std)" color={CHART.accent} align="left" />}
          />
          <YAxis
            yAxisId="rs"
            orientation="right"
            stroke={CHART.water}
            fontSize={11.5}
            tickMargin={5}
            width={70}
            label={<AxisUnitHeader text={`Rs/GOR (${gorUnit})`} color={CHART.water} align="right" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          {aux.labGorScfBbl > 0 && (
            <ReferenceLine
              yAxisId="rs"
              y={labGorDisp}
              stroke={CHART.oil}
              strokeDasharray="5 3"
              ifOverflow="extendDomain"
              label={{ value: `Lab GOR (${labGorDisp})`, fill: CHART.oil, fontSize: 11, position: "insideTopRight" }}
            />
          )}
          <Line
            yAxisId="bg"
            type="monotone"
            dataKey="bg"
            name="Gas Expansion Factor Bg"
            stroke={CHART.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="rs"
            type="monotone"
            dataKey="rs"
            name={`Model Rs (${gorUnit})`}
            stroke={CHART.teal}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.teal, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.teal, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="rs"
            type="monotone"
            dataKey="gorMeasured"
            name={`Measured GOR (${gorUnit})`}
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

export const GasResidualChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem } = useAppData();
  const isSi = unitSystem === "si";
  const gasFactor = isSi ? FT3_TO_M3 : 1;
  const gasUnit = isSi ? "m³/d" : "ft³/d";

  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        residual: round(d.gasRateResidual * gasFactor, 2),
      })),
    [data, spanMin, gasFactor]
  );
  return (
    <ChartCard
      title="Gas Actual-Rate Residuals"
      subtitle="Point-by-point Act. Gas Flowrate (measured) − Std. Gas Flowrate × Bg (implied by PVT model)"
    >
      <ResponsiveContainer width="100%" height={295}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 12, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            width={64}
            label={<AxisUnitHeader text={gasUnit} color={CHART.axis} align="left" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <ReferenceLine y={0} stroke={CHART.axis} strokeWidth={1.2} />
          <Line
            type="monotone"
            dataKey="residual"
            name={`Gas rate residual (${gasUnit})`}
            stroke={CHART.danger}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.danger, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.danger, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const BoResidualHistogram: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux } = useAppData();
  const residuals = useMemo(() => data.map((d) => d.boResidual).filter((v) => Number.isFinite(v)), [data]);
  const avgBoMeasured = round(mean(data.map((d) => d.boMeasured)), 4);
  const bins = useMemo(() => histogram(residuals, 14).map((b) => ({ label: round(b.center, 3), count: b.count })), [residuals]);
  const m = round(mean(residuals), 4);
  const sd = round(stdDev(residuals), 4);
  return (
    <ChartCard
      title="Bo Residual Distribution"
      subtitle={`Measured Bo (avg ${avgBoMeasured}) vs Model Bo · Lab Ref Bo = ${aux.labBoRb} · mean residual = ${m}, σ = ${sd}`}
    >
      <ResponsiveContainer width="100%" height={295}>
        <BarChart data={bins} margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="label" stroke={CHART.axis} fontSize={11} tickMargin={5} />
          <YAxis
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            width={58}
            label={<AxisUnitHeader text="Count" color={CHART.axis} align="left" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="count" name="Sample count" fill={CHART.accent} radius={[3, 3, 0, 0]} maxBarSize={42} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
