/**
 * PVT audit charts: Gas Expansion Factor (Bg), Solution Gas (Rs), Gas Actual-Rate
 * Residuals, and Bo Residual Distribution.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo } from "react";
import { ResponsiveContainer, ComposedChart, Line, Bar, BarChart, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine } from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { useAppData } from "../../context/AppDataContext";
import { histogram, round, mean, stdDev } from "../../lib/stats";
import ChartCard from "../ChartCard";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 4)) : String(v ?? ""));

export const GasExpansionAndRsChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux } = useAppData();
  const spanMin = data.length > 1 ? data[data.length - 1].row.minutesFromStart : 0;
  const chartData = useMemo(() => downsample(data).map((d) => ({ t: formatTimeLabelForSpan(d.row.timestamp, spanMin), bg: d.bgModel, rs: d.rsModel, gorMeasured: d.row.gor })), [data, spanMin]);
  return (
    <ChartCard title="Gas Expansion Factor (Bg) & Solution Gas (Rs)" subtitle="Model outputs from the Black-Oil PVT engine vs measured GOR">
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11} minTickGap={30} />
          <YAxis yAxisId="bg" stroke={CHART.accent} fontSize={11} label={{ value: "Bg (act/std)", angle: -90, fill: CHART.accent, fontSize: 11, position: "insideLeft" }} />
          <YAxis yAxisId="rs" orientation="right" stroke={CHART.water} fontSize={11} label={{ value: "Rs / GOR (scf/bbl)", angle: 90, fill: CHART.water, fontSize: 11, position: "insideRight" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "10px" }} />
          {aux.labGorScfBbl > 0 && <ReferenceLine yAxisId="rs" y={aux.labGorScfBbl} stroke={CHART.oil} strokeDasharray="5 3" ifOverflow="extendDomain" label={{ value: `Lab GOR (${aux.labGorScfBbl})`, fill: CHART.oil, fontSize: 10, position: "insideTopRight" }} />}
          <Line yAxisId="bg" type="monotone" dataKey="bg" name="Gas Expansion Factor Bg" stroke={CHART.accent} strokeWidth={1.75} dot={false} />
          <Line yAxisId="rs" type="monotone" dataKey="rs" name="Model Rs (scf/bbl)" stroke={CHART.teal} strokeWidth={1.75} dot={false} />
          <Line yAxisId="rs" type="monotone" dataKey="gorMeasured" name="Measured GOR (scf/bbl)" stroke={CHART.water} strokeWidth={1.5} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const GasResidualChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const spanMin = data.length > 1 ? data[data.length - 1].row.minutesFromStart : 0;
  const chartData = useMemo(() => downsample(data).map((d) => ({ t: formatTimeLabelForSpan(d.row.timestamp, spanMin), residual: d.gasRateResidual })), [data, spanMin]);
  return (
    <ChartCard title="Gas Actual-Rate Residuals" subtitle="Act. Gas Flowrate (measured) − Std. Gas Flowrate × Bg (implied by PVT model)">
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11} minTickGap={30} />
          <YAxis stroke={CHART.axis} fontSize={11} label={{ value: "ft³/d", angle: -90, fill: CHART.axis, fontSize: 11, position: "insideLeft" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <ReferenceLine y={0} stroke={CHART.axis} />
          <Line type="monotone" dataKey="residual" name="Gas rate residual" stroke={CHART.danger} strokeWidth={1.5} dot={false} />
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
    <ChartCard title="Bo Residual Distribution" subtitle={`Measured Bo (avg ${avgBoMeasured}) vs Model Bo · Lab Ref Bo = ${aux.labBoRb} · mean residual = ${m}, σ = ${sd}`}>
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={bins} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="label" stroke={CHART.axis} fontSize={10} />
          <YAxis stroke={CHART.axis} fontSize={11} label={{ value: "Frequency", angle: -90, fill: CHART.axis, fontSize: 11, position: "insideLeft" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="count" name="Sample count" fill={CHART.accent} radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
