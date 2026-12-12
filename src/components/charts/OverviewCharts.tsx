/**
 * Overview page charts: Production Timeline, GVF vs Watercut, and P-T-dP Process Envelope.
 * Features adaptive bar bucketing for high data volumes, timestamp-locked Brush persistence
 * across live refreshes, WCAG dark-mode chart contrast, horizontal non-overlapping top-of-axis
 * unit headers, and non-destructive Asmary Causal Engine v2.2.0 dashed overlays when toggled ON.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  Brush,
} from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { getChartTheme } from "../../lib/theme";
import {
  aggregateTimeBuckets,
  downsample,
  formatTimeLabelForSpan,
  resolveBrushIndicesByTimestamp,
  type TimeSeriesBarPoint,
} from "../../lib/downsample";
import { convertKpiForUnitSystem } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

export const ProductionTimelineChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem, themeMode, brushRangeMs, setBrushRangeMs, causalEngineEnabled, causalByIdx, causalConfig } = useAppData();
  const engineTag = (causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "Engine v2.2" : "Engine v4.1";
  const [seriesMode, setSeriesMode] = useState<"bars" | "lines">("bars");
  const { colors, tooltipStyle } = getChartTheme(themeMode);

  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const liqUnit = convertKpiForUnitSystem("oil", 1, unitSystem).unit;
  const gasUnit = convertKpiForUnitSystem("gas", 1, unitSystem).unit;

  const { chartData, isBucketed } = useMemo(() => {
    const rawPoints: TimeSeriesBarPoint[] = data.map((d) => {
      const c = causalEngineEnabled ? causalByIdx.get(d.row.idx) : undefined;
      const pt: TimeSeriesBarPoint = {
        tsMs: d.row.timestamp.getTime(),
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        oil: Number(convertKpiForUnitSystem("oil", d.row.stdOil, unitSystem).value.toFixed(2)),
        water: Number(convertKpiForUnitSystem("water", d.row.stdWater, unitSystem).value.toFixed(2)),
        gas: Number(convertKpiForUnitSystem("gas", d.row.stdGas, unitSystem).value.toFixed(2)),
      };
      if (c) {
        pt.oilCorr = Number(convertKpiForUnitSystem("oil", c.qoCorrectedSbpd, unitSystem).value.toFixed(2));
        pt.waterCorr = Number(convertKpiForUnitSystem("water", c.qwCorrectedSbpd, unitSystem).value.toFixed(2));
        pt.gasCorr = Number(convertKpiForUnitSystem("gas", c.qgCorrectedScfd, unitSystem).value.toFixed(2));
      }
      return pt;
    });
    if (seriesMode === "bars") {
      const bucketed = aggregateTimeBuckets(rawPoints, 48);
      return { chartData: bucketed, isBucketed: rawPoints.length > 48 };
    }
    return { chartData: downsample(rawPoints, 320), isBucketed: false };
  }, [data, spanMin, unitSystem, seriesMode, causalEngineEnabled, causalByIdx]);

  const timestampsMs = useMemo(() => chartData.map((p) => p.tsMs), [chartData]);
  const { startIndex, endIndex } = useMemo(
    () => resolveBrushIndicesByTimestamp(timestampsMs, brushRangeMs),
    [timestampsMs, brushRangeMs]
  );

  const handleBrushChange = (range: { startIndex?: number; endIndex?: number }) => {
    if (
      range.startIndex == null ||
      range.endIndex == null ||
      chartData.length === 0
    ) {
      return;
    }
    const s = Math.max(0, Math.min(chartData.length - 1, range.startIndex));
    const e = Math.max(s, Math.min(chartData.length - 1, range.endIndex));
    if (s === 0 && e === chartData.length - 1) {
      setBrushRangeMs(null);
    } else {
      setBrushRangeMs({
        startMs: chartData[s].tsMs,
        endMs: chartData[e].tsMs,
      });
    }
  };

  const showDots = chartData.length <= 45;

  return (
    <ChartCard
      title="Production Timeline (Standard Conditions)"
      subtitle={
        (seriesMode === "bars"
          ? `Std. Oil & Water (${liqUnit}, ${isBucketed ? "time-binned bars" : "bars"}) with Std. Gas (${gasUnit}, line)`
          : `Std. Oil & Water (${liqUnit}, lines) with Std. Gas (${gasUnit}, line)`) +
        (causalEngineEnabled ? ` · Dashed overlay: ${engineTag} Corrected Oil, Water & Gas` : "")
      }
      actions={
        <div className="flex items-center rounded-sm border border-[#cbd2d9] bg-white p-0.5 text-[11px] dark:border-slate-600 dark:bg-[#262f3a]">
          <button
            onClick={() => setSeriesMode("bars")}
            className={`rounded-[2px] px-2 py-0.5 font-semibold transition ${
              seriesMode === "bars"
                ? "bg-[#2b3440] text-white dark:bg-slate-200 dark:text-[#102a43]"
                : "text-[#52606d] hover:bg-[#e4e7ec] dark:text-slate-300"
            }`}
          >
            Bars
          </button>
          <button
            onClick={() => setSeriesMode("lines")}
            className={`rounded-[2px] px-2 py-0.5 font-semibold transition ${
              seriesMode === "lines"
                ? "bg-[#2b3440] text-white dark:bg-slate-200 dark:text-[#102a43]"
                : "text-[#52606d] hover:bg-[#e4e7ec] dark:text-slate-300"
            }`}
          >
            Lines
          </button>
        </div>
      }
    >
      <ResponsiveContainer width="100%" height={305}>
        <ComposedChart
          data={chartData}
          syncId="mpfm-time"
          margin={{ top: 26, right: 16, left: 10, bottom: 4 }}
          barCategoryGap="16%"
        >
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="liq"
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            label={<AxisUnitHeader text={liqUnit} color={colors.axis} align="left" />}
          />
          <YAxis
            yAxisId="gas"
            orientation="right"
            stroke={colors.gas}
            fontSize={11.5}
            tickMargin={5}
            width={60}
            label={<AxisUnitHeader text={gasUnit} color={colors.gas} align="right" />}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          {seriesMode === "bars" ? (
            <>
              <Bar yAxisId="liq" dataKey="oil" name={`Std. Oil (${liqUnit})`} fill={colors.oil} radius={[2, 2, 0, 0]} maxBarSize={22} />
              <Bar yAxisId="liq" dataKey="water" name={`Std. Water (${liqUnit})`} fill={colors.water} radius={[2, 2, 0, 0]} maxBarSize={22} />
            </>
          ) : (
            <>
              <Line
                yAxisId="liq"
                type="monotone"
                dataKey="oil"
                name={`Std. Oil (${liqUnit})`}
                stroke={colors.oil}
                strokeWidth={2}
                dot={showDots ? { r: 2.5, fill: colors.oil, strokeWidth: 0 } : false}
              />
              <Line
                yAxisId="liq"
                type="monotone"
                dataKey="water"
                name={`Std. Water (${liqUnit})`}
                stroke={colors.water}
                strokeWidth={2}
                dot={showDots ? { r: 2.5, fill: colors.water, strokeWidth: 0 } : false}
              />
            </>
          )}
          {causalEngineEnabled && (
            <>
              <Line
                yAxisId="liq"
                type="monotone"
                dataKey="oilCorr"
                name={`${engineTag} Oil (${liqUnit})`}
                stroke={colors.teal}
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="liq"
                type="monotone"
                dataKey="waterCorr"
                name={`${engineTag} Water (${liqUnit})`}
                stroke={colors.purple}
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="gas"
                type="monotone"
                dataKey="gasCorr"
                name={`${engineTag} Gas (${gasUnit})`}
                stroke={colors.accent}
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={false}
                isAnimationActive={false}
              />
            </>
          )}
          <Brush
            dataKey="t"
            height={20}
            stroke={colors.navyLine}
            fill={colors.brushFill}
            travellerWidth={8}
            startIndex={startIndex}
            endIndex={endIndex}
            onChange={handleBrushChange}
          />
          <Line
            yAxisId="gas"
            type="monotone"
            dataKey="gas"
            name={`Std. Gas (${gasUnit})`}
            stroke={colors.gas}
            strokeWidth={2}
            dot={showDots ? { r: 2.5, fill: colors.gas, strokeWidth: 0 } : false}
            activeDot={{ r: 4.5, fill: colors.gas, stroke: "#fff", strokeWidth: 1.5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const GvfWatercutChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux, themeMode, causalEngineEnabled, causalByIdx, causalConfig } = useAppData();
  const engineTag = (causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "Engine v2.2" : "Engine v4.1";
  const { colors, tooltipStyle } = getChartTheme(themeMode);
  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const chartData = useMemo(
    () =>
      downsample(data).map((d) => {
        const c = causalEngineEnabled ? causalByIdx.get(d.row.idx) : undefined;
        return {
          t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
          gvf: Number(d.row.actGVF.toFixed(2)),
          wc: Number(d.row.stdWatercut.toFixed(2)),
          wcCorr: c ? Number(c.wcCorrectedPct.toFixed(2)) : undefined,
        };
      }),
    [data, spanMin, causalEngineEnabled, causalByIdx]
  );

  const showDots = chartData.length <= 45;

  return (
    <ChartCard
      title="Actual GVF vs Standard Watercut"
      subtitle={
        "Dual-axis phase fraction stability with wet-gas & lab BS&W limits" +
        (causalEngineEnabled ? ` · Dashed overlay: ${engineTag} Watercut (%)` : "")
      }
    >
      <ResponsiveContainer width="100%" height={305}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="gvf"
            stroke={colors.accent}
            fontSize={11.5}
            tickMargin={5}
            width={56}
            domain={[0, 100]}
            label={<AxisUnitHeader text="GVF %" color={colors.accent} align="left" />}
          />
          <YAxis
            yAxisId="wc"
            orientation="right"
            stroke={colors.water}
            fontSize={11.5}
            tickMargin={5}
            width={56}
            domain={[0, 100]}
            label={<AxisUnitHeader text="WC %" color={colors.water} align="right" />}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          {aux.labBswPercent > 0 && (
            <ReferenceLine
              yAxisId="wc"
              y={aux.labBswPercent}
              stroke={colors.teal}
              strokeDasharray="4 3"
              ifOverflow="extendDomain"
              label={{ value: `Lab BS&W (${aux.labBswPercent}%)`, fill: colors.teal, fontSize: 11, position: "insideBottomRight" }}
            />
          )}
          <ReferenceLine
            yAxisId="gvf"
            y={aux.wetGasGvfThreshold}
            ifOverflow="extendDomain"
            stroke={colors.danger}
            strokeDasharray="6 3"
            label={{ value: "Wet-gas limit", fill: colors.danger, fontSize: 11, position: "insideTopLeft" }}
          />
          <Line
            yAxisId="gvf"
            type="monotone"
            dataKey="gvf"
            name="Act. GVF (%)"
            stroke={colors.accent}
            strokeWidth={2}
            dot={showDots ? { r: 2.5, fill: colors.accent, strokeWidth: 0 } : false}
            activeDot={{ r: 4.5, fill: colors.accent, stroke: "#fff", strokeWidth: 1.5 }}
          />
          <Line
            yAxisId="wc"
            type="monotone"
            dataKey="wc"
            name="Std. Watercut (%)"
            stroke={colors.water}
            strokeWidth={2}
            dot={showDots ? { r: 2.5, fill: colors.water, strokeWidth: 0 } : false}
            activeDot={{ r: 4.5, fill: colors.water, stroke: "#fff", strokeWidth: 1.5 }}
          />
          {causalEngineEnabled && (
            <Line
              yAxisId="wc"
              type="monotone"
              dataKey="wcCorr"
              name={`${engineTag} WC (%)`}
              stroke={colors.purple}
              strokeWidth={2}
              strokeDasharray="5 3"
              dot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const ProcessEnvelopeChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem, themeMode } = useAppData();
  const { colors, tooltipStyle } = getChartTheme(themeMode);
  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const pUnit = convertKpiForUnitSystem("pressure", 1, unitSystem).unit;
  const tUnit = convertKpiForUnitSystem("temperature", 1, unitSystem).unit;

  const chartData = useMemo(
    () =>
      downsample(data).map((d) => ({
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        pressure: Number(convertKpiForUnitSystem("pressure", d.row.pressureBara, unitSystem).value.toFixed(2)),
        temperature: Number(convertKpiForUnitSystem("temperature", d.row.temperatureC, unitSystem).value.toFixed(2)),
        dp: d.row.differentialPressure !== null ? Number(d.row.differentialPressure.toFixed(2)) : null,
      })),
    [data, spanMin, unitSystem]
  );

  return (
    <ChartCard
      title="Process Conditions & Venturi dP Envelope"
      subtitle={`Line Pressure (${pUnit}), Temperature (${tUnit}), and Venturi Differential Pressure (dP)`}
    >
      <ResponsiveContainer width="100%" height={255}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="p"
            stroke={colors.navyLine}
            fontSize={11.5}
            tickMargin={5}
            width={64}
            domain={["auto", "auto"]}
            label={<AxisUnitHeader text={`${pUnit} / dP`} color={colors.navyLine} align="left" />}
          />
          <YAxis
            yAxisId="temp"
            orientation="right"
            stroke={colors.accent}
            fontSize={11.5}
            tickMargin={5}
            width={56}
            domain={["auto", "auto"]}
            label={<AxisUnitHeader text={tUnit} color={colors.accent} align="right" />}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "6px" }} />
          <Line yAxisId="p" type="monotone" dataKey="pressure" name={`Line Pressure (${pUnit})`} stroke={colors.navyLine} strokeWidth={2} dot={false} />
          <Line yAxisId="p" type="monotone" dataKey="dp" name="Venturi dP (raw)" stroke={colors.teal} strokeWidth={1.6} strokeDasharray="4 2" dot={false} connectNulls />
          <Line yAxisId="temp" type="monotone" dataKey="temperature" name={`Line Temp (${tUnit})`} stroke={colors.accent} strokeWidth={2} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
