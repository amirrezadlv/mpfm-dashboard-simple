/**
 * Overview page charts: Production Timeline, GVF vs Watercut, and P-T-dP Process Envelope.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo } from "react";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, Brush } from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { convertKpiForUnitSystem } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import ChartCard from "../ChartCard";

export const ProductionTimelineChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem } = useAppData();
  const spanMin = data.length > 1 ? data[data.length - 1].row.minutesFromStart : 0;
  const liqUnit = convertKpiForUnitSystem("oil", 1, unitSystem).unit;
  const gasUnit = convertKpiForUnitSystem("gas", 1, unitSystem).unit;

  const chartData = useMemo(
    () => downsample(data).map((d) => ({
      t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
      oil: Number(convertKpiForUnitSystem("oil", d.row.stdOil, unitSystem).value.toFixed(2)),
      water: Number(convertKpiForUnitSystem("water", d.row.stdWater, unitSystem).value.toFixed(2)),
      gas: Number(convertKpiForUnitSystem("gas", d.row.stdGas, unitSystem).value.toFixed(2)),
    })),
    [data, spanMin, unitSystem]
  );

  const showDots = chartData.length <= 45;

  return (
    <ChartCard title="Production Timeline (Standard Conditions)" subtitle={`Std. Oil & Water (${liqUnit}, bars) with Std. Gas (${gasUnit}, line)`}>
      <ResponsiveContainer width="100%" height={290}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 5, right: 10, left: -6, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={10} minTickGap={30} />
          <YAxis yAxisId="liq" stroke={CHART.axis} fontSize={10} label={{ value: liqUnit, angle: -90, fill: CHART.axis, fontSize: 10, position: "insideLeft" }} />
          <YAxis yAxisId="gas" orientation="right" stroke={CHART.gas} fontSize={10} label={{ value: gasUnit, angle: 90, fill: CHART.gas, fontSize: 10, position: "insideRight" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: "8px" }} />
          <Bar yAxisId="liq" dataKey="oil" name={`Std. Oil (${liqUnit})`} fill={CHART.oil} radius={[1, 1, 0, 0]} />
          <Bar yAxisId="liq" dataKey="water" name={`Std. Water (${liqUnit})`} fill={CHART.water} radius={[1, 1, 0, 0]} />
          <Brush dataKey="t" height={18} stroke={CHART.navyLine} fill={CHART.brushFill} travellerWidth={7} />
          <Line yAxisId="gas" type="monotone" dataKey="gas" name={`Std. Gas (${gasUnit})`} stroke={CHART.gas} strokeWidth={1.75} dot={showDots ? { r: 2.2, fill: CHART.gas, strokeWidth: 0 } : false} activeDot={{ r: 4, fill: CHART.gas, stroke: "#fff", strokeWidth: 1.5 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const GvfWatercutChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux } = useAppData();
  const spanMin = data.length > 1 ? data[data.length - 1].row.minutesFromStart : 0;
  const chartData = useMemo(
    () => downsample(data).map((d) => ({ t: formatTimeLabelForSpan(d.row.timestamp, spanMin), gvf: Number(d.row.actGVF.toFixed(2)), wc: Number(d.row.stdWatercut.toFixed(2)) })),
    [data, spanMin]
  );
  const showDots = chartData.length <= 45;

  return (
    <ChartCard title="Actual GVF vs Standard Watercut" subtitle="Dual-axis phase fraction stability with wet-gas & lab BS&W limits">
      <ResponsiveContainer width="100%" height={290}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 5, right: 10, left: -6, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={10} minTickGap={30} />
          <YAxis yAxisId="gvf" stroke={CHART.accent} fontSize={10} domain={[0, 100]} label={{ value: "GVF %", angle: -90, fill: CHART.accent, fontSize: 10, position: "insideLeft" }} />
          <YAxis yAxisId="wc" orientation="right" stroke={CHART.water} fontSize={10} domain={[0, 100]} label={{ value: "WC %", angle: 90, fill: CHART.water, fontSize: 10, position: "insideRight" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: "8px" }} />
          {aux.labBswPercent > 0 && <ReferenceLine yAxisId="wc" y={aux.labBswPercent} stroke={CHART.teal} strokeDasharray="4 3" ifOverflow="extendDomain" label={{ value: `Lab BS&W (${aux.labBswPercent}%)`, fill: CHART.teal, fontSize: 10, position: "insideBottomRight" }} />}
          <ReferenceLine yAxisId="gvf" y={aux.wetGasGvfThreshold} ifOverflow="extendDomain" stroke={CHART.danger} strokeDasharray="6 3" label={{ value: "Wet-gas limit", fill: CHART.danger, fontSize: 10, position: "insideTopLeft" }} />
          <Line yAxisId="gvf" type="monotone" dataKey="gvf" name="Act. GVF (%)" stroke={CHART.accent} strokeWidth={1.75} dot={showDots ? { r: 2.2, fill: CHART.accent, strokeWidth: 0 } : false} activeDot={{ r: 4, fill: CHART.accent, stroke: "#fff", strokeWidth: 1.5 }} />
          <Line yAxisId="wc" type="monotone" dataKey="wc" name="Std. Watercut (%)" stroke={CHART.water} strokeWidth={1.75} dot={showDots ? { r: 2.2, fill: CHART.water, strokeWidth: 0 } : false} activeDot={{ r: 4, fill: CHART.water, stroke: "#fff", strokeWidth: 1.5 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const ProcessEnvelopeChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem } = useAppData();
  const spanMin = data.length > 1 ? data[data.length - 1].row.minutesFromStart : 0;
  const pUnit = convertKpiForUnitSystem("pressure", 1, unitSystem).unit;
  const tUnit = convertKpiForUnitSystem("temperature", 1, unitSystem).unit;

  const chartData = useMemo(
    () => downsample(data).map((d) => ({
      t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
      pressure: Number(convertKpiForUnitSystem("pressure", d.row.pressureBara, unitSystem).value.toFixed(2)),
      temperature: Number(convertKpiForUnitSystem("temperature", d.row.temperatureC, unitSystem).value.toFixed(2)),
      dp: d.row.differentialPressure !== null ? Number(d.row.differentialPressure.toFixed(2)) : null,
    })),
    [data, spanMin, unitSystem]
  );

  return (
    <ChartCard title="Process Conditions & Venturi dP Envelope" subtitle={`Line Pressure (${pUnit}), Temperature (${tUnit}), and Venturi Differential Pressure (dP)`}>
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 5, right: 14, left: -4, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={10} minTickGap={30} />
          <YAxis yAxisId="p" stroke={CHART.navyLine} fontSize={10} domain={["auto", "auto"]} label={{ value: `${pUnit} / dP`, angle: -90, fill: CHART.navyLine, fontSize: 10, position: "insideLeft" }} />
          <YAxis yAxisId="temp" orientation="right" stroke={CHART.accent} fontSize={10} domain={["auto", "auto"]} label={{ value: tUnit, angle: 90, fill: CHART.accent, fontSize: 10, position: "insideRight" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: "6px" }} />
          <Line yAxisId="p" type="monotone" dataKey="pressure" name={`Line Pressure (${pUnit})`} stroke={CHART.navyLine} strokeWidth={1.75} dot={false} />
          <Line yAxisId="p" type="monotone" dataKey="dp" name="Venturi dP (raw)" stroke={CHART.teal} strokeWidth={1.5} strokeDasharray="4 2" dot={false} connectNulls />
          <Line yAxisId="temp" type="monotone" dataKey="temperature" name={`Line Temp (${tUnit})`} stroke={CHART.accent} strokeWidth={1.75} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
