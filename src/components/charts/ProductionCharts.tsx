/**
 * Production analytics charts: Actual vs Standard oil rate (point-by-point),
 * rates-by-pressure-quartile, and Venturi differential pressure / velocity profiles
 * (point-by-point with timestamp-persistent Brush). All charts respect the active
 * unit system (Field / Mixed / SI).
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Brush,
} from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import {
  downsample,
  formatTimeLabelForSpan,
  resolveBrushIndicesByTimestamp,
} from "../../lib/downsample";
import { quartileEdges, mean, round } from "../../lib/stats";
import { BBL_TO_M3, baraToPsig } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 2)) : String(v ?? ""));
const numFormatter3 = (v: unknown): string => (typeof v === "number" ? String(round(v, 3)) : String(v ?? ""));

export const ActualVsStandardOilChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem } = useAppData();
  const isSi = unitSystem === "si";
  const liqFactor = isSi ? BBL_TO_M3 : 1;
  const liqUnit = isSi ? "Sm³/d" : "bbl/d";

  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        actual: round(d.row.actOil * liqFactor, 2),
        standard: round(d.row.stdOil * liqFactor, 2),
      })),
    [data, spanMin, liqFactor]
  );
  return (
    <ChartCard
      title="Actual vs Standard Oil Rate"
      subtitle="Point-by-point comparison reflecting PVT shrinkage factor (Bo) between in-situ and standard volumes"
    >
      <ResponsiveContainer width="100%" height={305}>
        <LineChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            label={<AxisUnitHeader text={liqUnit} color={CHART.axis} align="left" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <Line
            type="monotone"
            dataKey="actual"
            name={`Act. Oil Rate (${liqUnit})`}
            stroke={CHART.navyLine}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.navyLine, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.navyLine, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="standard"
            name={`Std. Oil Rate (${liqUnit})`}
            stroke={CHART.oil}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.oil, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.oil, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const PressureQuartileChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem } = useAppData();
  const isSi = unitSystem === "si";
  const isField = unitSystem === "oilfield";
  const liqFactor = isSi ? BBL_TO_M3 : 1;
  const liqUnit = isSi ? "Sm³/d" : "bbl/d";

  const chartData = useMemo(() => {
    const pressures = data.map((d) => d.row.pressureBara);
    const edges = quartileEdges(pressures);
    const labels = ["Q1 (lowest P)", "Q2", "Q3", "Q4 (highest P)"];
    return labels.map((label, i) => {
      const lo = edges[i];
      const hi = edges[i + 1];
      const bucket = data.filter((d) =>
        i === 3
          ? d.row.pressureBara >= lo && d.row.pressureBara <= hi
          : d.row.pressureBara >= lo && d.row.pressureBara < hi
      );
      const loDisp = isField ? baraToPsig(lo) : lo;
      const hiDisp = isField ? baraToPsig(hi) : hi;
      const pUnit = isField ? "psig" : "bar(a)";
      return {
        label,
        range: `${round(loDisp, 1)}–${round(hiDisp, 1)} ${pUnit}`,
        oil: mean(bucket.map((d) => d.row.stdOil * liqFactor)),
        water: mean(bucket.map((d) => d.row.stdWater * liqFactor)),
        wc: mean(bucket.map((d) => d.row.stdWatercut)),
        gvf: mean(bucket.map((d) => d.row.actGVF)),
      };
    });
  }, [data, liqFactor, isField]);

  return (
    <ChartCard
      title="Rates by Meter-Pressure Quartile"
      subtitle="Average standard rates & fractions binned by pressure quartile edges"
    >
      <ResponsiveContainer width="100%" height={305}>
        <BarChart data={chartData} margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="label" stroke={CHART.axis} fontSize={11.5} tickMargin={5} />
          <YAxis
            yAxisId="rate"
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            label={<AxisUnitHeader text={liqUnit} color={CHART.axis} align="left" />}
          />
          <YAxis
            yAxisId="pct"
            orientation="right"
            stroke={CHART.accent}
            fontSize={11.5}
            tickMargin={5}
            width={52}
            domain={[0, 100]}
            label={<AxisUnitHeader text="%" color={CHART.accent} align="right" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <Bar yAxisId="rate" dataKey="oil" name={`Avg Std. Oil (${liqUnit})`} fill={CHART.oil} radius={[3, 3, 0, 0]} maxBarSize={36} />
          <Bar yAxisId="rate" dataKey="water" name={`Avg Std. Water (${liqUnit})`} fill={CHART.water} radius={[3, 3, 0, 0]} maxBarSize={36} />
          <Bar yAxisId="pct" dataKey="wc" name="Avg Watercut (%)" fill={CHART.purple} radius={[3, 3, 0, 0]} maxBarSize={36} />
          <Bar yAxisId="pct" dataKey="gvf" name="Avg GVF (%)" fill={CHART.teal} radius={[3, 3, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const VenturiMomentumChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { brushRangeMs, setBrushRangeMs } = useAppData();
  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        tsMs: d.row.timestamp.getTime(),
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        dpInferred: d.ventilDpInferred !== null ? d.ventilDpInferred * 1000 : null,
        dpMeasured: d.row.differentialPressure,
        vMix: d.mixtureVelocity,
        vSl: d.superficialLiquidVelocity,
        vSg: d.superficialGasVelocity,
      })),
    [data, spanMin]
  );

  const timestampsMs = useMemo(() => chartData.map((p) => p.tsMs), [chartData]);
  const { startIndex, endIndex } = useMemo(
    () => resolveBrushIndicesByTimestamp(timestampsMs, brushRangeMs),
    [timestampsMs, brushRangeMs]
  );

  const handleBrushChange = (range: { startIndex?: number; endIndex?: number }) => {
    if (range.startIndex == null || range.endIndex == null || chartData.length === 0) return;
    const s = Math.max(0, Math.min(chartData.length - 1, range.startIndex));
    const e = Math.max(s, Math.min(chartData.length - 1, range.endIndex));
    if (s === 0 && e === chartData.length - 1) {
      setBrushRangeMs(null);
    } else {
      setBrushRangeMs({ startMs: chartData[s].tsMs, endMs: chartData[e].tsMs });
    }
  };

  return (
    <ChartCard
      title="Venturi Differential Pressure & Momentum"
      subtitle="[SENSOR PHYSICS] Measured vs ISO 5167 homogeneous ΔP — verifies Venturi geometry, impulse lines & two-phase slip"
    >
      <ResponsiveContainer width="100%" height={310}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="dp"
            stroke={CHART.accent}
            fontSize={11.5}
            tickMargin={5}
            width={66}
            label={<AxisUnitHeader text="ΔP (mbar)" color={CHART.accent} align="left" />}
          />
          <YAxis
            yAxisId="v"
            orientation="right"
            stroke={CHART.gas}
            fontSize={11.5}
            tickMargin={5}
            width={56}
            label={<AxisUnitHeader text="m/s" color={CHART.gas} align="right" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter3} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <Brush
            dataKey="t"
            height={20}
            stroke={CHART.accent}
            fill={CHART.brushFill}
            travellerWidth={8}
            startIndex={startIndex}
            endIndex={endIndex}
            onChange={handleBrushChange}
          />
          <Line
            yAxisId="dp"
            type="monotone"
            dataKey="dpInferred"
            name="Inferred Venturi ΔP (mbar)"
            stroke={CHART.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3, fill: CHART.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="dp"
            type="monotone"
            dataKey="dpMeasured"
            name="Measured dP (mbar)"
            stroke={CHART.purple}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 2.8, fill: CHART.purple, strokeWidth: 0 }}
            activeDot={{ r: 4.5, fill: CHART.purple, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="v"
            type="monotone"
            dataKey="vMix"
            name="Mixture Velocity (m/s)"
            stroke={CHART.navyLine}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3, fill: CHART.navyLine, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.navyLine, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="v"
            type="monotone"
            dataKey="vSl"
            name="Superficial Liquid Vel. (m/s)"
            stroke={CHART.water}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3, fill: CHART.water, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.water, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="v"
            type="monotone"
            dataKey="vSg"
            name="Superficial Gas Vel. (m/s)"
            stroke={CHART.gas}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3, fill: CHART.gas, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.gas, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
