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
import { getChartTheme } from "../../lib/theme";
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
  const { unitSystem, themeMode, causalEngineEnabled, causalByIdx, causalConfig } = useAppData();
  const engineTag = (causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "Engine v2.2" : "Engine v4.1";
  const { colors, tooltipStyle } = getChartTheme(themeMode);
  const isSi = unitSystem === "si";
  const liqFactor = isSi ? BBL_TO_M3 : 1;
  const liqUnit = isSi ? "Sm³/d" : "bbl/d";

  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => {
        const c = causalEngineEnabled ? causalByIdx.get(d.row.idx) : undefined;
        return {
          t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
          actual: round(d.row.actOil * liqFactor, 2),
          standard: round(d.row.stdOil * liqFactor, 2),
          standardCorr: c ? round(c.qoCorrectedSbpd * liqFactor, 2) : undefined,
        };
      }),
    [data, spanMin, liqFactor, causalEngineEnabled, causalByIdx]
  );
  return (
    <ChartCard
      title="Actual vs Standard Oil Rate"
      subtitle={
        "Point-by-point comparison reflecting PVT shrinkage factor (Bo) between in-situ and standard volumes" +
        (causalEngineEnabled ? ` · Dashed overlay: ${engineTag} Std. Oil` : "")
      }
    >
      <ResponsiveContainer width="100%" height={305}>
        <LineChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            label={<AxisUnitHeader text={liqUnit} color={colors.axis} align="left" />}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <Line
            type="monotone"
            dataKey="actual"
            name={`Act. Oil Rate (${liqUnit})`}
            stroke={colors.navyLine}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.navyLine, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.navyLine, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="standard"
            name={`Std. Oil Rate (${liqUnit})`}
            stroke={colors.oil}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.oil, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.oil, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          {causalEngineEnabled && (
            <Line
              type="monotone"
              dataKey="standardCorr"
              name={`${engineTag} Std. Oil (${liqUnit})`}
              stroke={colors.teal}
              strokeWidth={2}
              strokeDasharray="5 3"
              dot={false}
              isAnimationActive={false}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const PressureQuartileChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem, themeMode } = useAppData();
  const { colors, tooltipStyle } = getChartTheme(themeMode);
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
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="label" stroke={colors.axis} fontSize={11.5} tickMargin={5} />
          <YAxis
            yAxisId="rate"
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            label={<AxisUnitHeader text={liqUnit} color={colors.axis} align="left" />}
          />
          <YAxis
            yAxisId="pct"
            orientation="right"
            stroke={colors.accent}
            fontSize={11.5}
            tickMargin={5}
            width={52}
            domain={[0, 100]}
            label={<AxisUnitHeader text="%" color={colors.accent} align="right" />}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <Bar yAxisId="rate" dataKey="oil" name={`Avg Std. Oil (${liqUnit})`} fill={colors.oil} radius={[3, 3, 0, 0]} maxBarSize={36} />
          <Bar yAxisId="rate" dataKey="water" name={`Avg Std. Water (${liqUnit})`} fill={colors.water} radius={[3, 3, 0, 0]} maxBarSize={36} />
          <Bar yAxisId="pct" dataKey="wc" name="Avg Watercut (%)" fill={colors.purple} radius={[3, 3, 0, 0]} maxBarSize={36} />
          <Bar yAxisId="pct" dataKey="gvf" name="Avg GVF (%)" fill={colors.teal} radius={[3, 3, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const VenturiMomentumChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { themeMode, brushRangeMs, setBrushRangeMs } = useAppData();
  const { colors, tooltipStyle } = getChartTheme(themeMode);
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
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="dp"
            stroke={colors.accent}
            fontSize={11.5}
            tickMargin={5}
            width={66}
            label={<AxisUnitHeader text="ΔP (mbar)" color={colors.accent} align="left" />}
          />
          <YAxis
            yAxisId="v"
            orientation="right"
            stroke={colors.gas}
            fontSize={11.5}
            tickMargin={5}
            width={56}
            label={<AxisUnitHeader text="m/s" color={colors.gas} align="right" />}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={numFormatter3} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <Brush
            dataKey="t"
            height={20}
            stroke={colors.accent}
            fill={colors.brushFill}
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
            stroke={colors.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3, fill: colors.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="dp"
            type="monotone"
            dataKey="dpMeasured"
            name="Measured dP (mbar)"
            stroke={colors.purple}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 2.8, fill: colors.purple, strokeWidth: 0 }}
            activeDot={{ r: 4.5, fill: colors.purple, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="v"
            type="monotone"
            dataKey="vMix"
            name="Mixture Velocity (m/s)"
            stroke={colors.navyLine}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3, fill: colors.navyLine, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.navyLine, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="v"
            type="monotone"
            dataKey="vSl"
            name="Superficial Liquid Vel. (m/s)"
            stroke={colors.water}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3, fill: colors.water, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.water, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="v"
            type="monotone"
            dataKey="vSg"
            name="Superficial Gas Vel. (m/s)"
            stroke={colors.gas}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3, fill: colors.gas, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.gas, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
