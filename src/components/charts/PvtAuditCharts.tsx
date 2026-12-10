/**
 * PVT audit charts (v5.0 - 100% Non-Circular Scientific Suite):
 * 1. API MPMS Ch. 20.3 Act-vs-Std Mass-Balance Closure (physical conservation law)
 * 2. External Lab vs Meter Benchmark (API->rho_o, Salinity->rho_w, BS&W, Lab GOR, Lab Bo + sample age)
 * 3. Measured GOR vs External Lab GOR (point-by-point time-series, zero guessed Rs/Bg lines)
 * 4. Measured Bo & Line Oil Density vs External Lab Anchors (exposes shrinkage/density bugs like Bo = 1.000)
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
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ReferenceArea,
} from "recharts";
import { computeLabBenchmark, summarizeBoAndDensityDrift, type DerivedRow } from "../../lib/pvt";
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { SCF_BBL_TO_SM3_SM3 } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import { round, mean } from "../../lib/stats";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 4)) : String(v ?? ""));

export const MassBalanceClosureChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const meanErr = useMemo(
    () => round(mean(data.map((d) => d.massBalanceErrorPct)), 2),
    [data]
  );
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        errPct: round(d.massBalanceErrorPct, 2),
      })),
    [data, spanMin]
  );
  return (
    <ChartCard
      title="API MPMS 20.3 Mass-Balance Closure"
      subtitle={`[API 20.3 PVT CHECK] (Actual Mass − Standard Mass) / Standard Mass (%) · mean = ${meanErr >= 0 ? "+" : ""}${meanErr}% (±5% tolerance)`}
    >
      <ResponsiveContainer width="100%" height={295}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 18, left: 12, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            domain={[(min: number) => Math.min(-6, Math.floor(min - 1)), (max: number) => Math.max(6, Math.ceil(max + 1))]}
            label={<AxisUnitHeader text="Error (%)" color={CHART.axis} align="left" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: unknown) => `${numFormatter(v)}%`} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <ReferenceArea y1={-3} y2={3} fill={CHART.oil} fillOpacity={0.08} ifOverflow="extendDomain" />
          <ReferenceLine y={5} stroke={CHART.danger} strokeDasharray="5 3" label={{ value: "+5% limit", fill: CHART.danger, fontSize: 10.5, position: "insideTopRight" }} />
          <ReferenceLine y={-5} stroke={CHART.danger} strokeDasharray="5 3" label={{ value: "−5% limit", fill: CHART.danger, fontSize: 10.5, position: "insideBottomRight" }} />
          <ReferenceLine y={0} stroke={CHART.axis} strokeWidth={1.2} />
          <Line
            type="monotone"
            dataKey="errPct"
            name="Act vs Std Mass Error (%)"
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

export const ExternalLabBenchmarkChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux } = useAppData();
  const bench = useMemo(() => computeLabBenchmark(data, aux), [data, aux]);
  const chartData = useMemo(
    () =>
      bench.metrics.map((m) => ({
        name: m.label,
        devPct: round(m.devPct, 2),
        absDev: Math.abs(round(m.devPct, 2)),
        meterAvg: round(m.meterAvg, 3),
        labRef: round(m.labRef, 3),
        unit: m.unit,
      })),
    [bench.metrics]
  );

  const ageBadge =
    bench.sampleAgeDays !== null
      ? `Lab Sample: ${aux.labSampleDate} (${bench.sampleAgeDays}d old${bench.isSampleStale ? " · ⚠ Stale >90d" : ""})`
      : "No lab sample date set";

  return (
    <ChartCard
      title="External Lab vs Meter Benchmark"
      subtitle={`[EXTERNAL QC] Meter avg vs Lab API/Salinity/BS&W/GOR/Bo · ${ageBadge}`}
    >
      {chartData.length === 0 ? (
        <div className="flex h-[295px] items-center justify-center text-xs text-[#52606d] dark:text-slate-400">
          Enter Laboratory Test Data in Setup to benchmark meter outputs.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={295}>
          <BarChart data={chartData} layout="vertical" margin={{ top: 18, right: 24, left: 10, bottom: 8 }}>
            <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} horizontal={false} />
            <XAxis
              type="number"
              stroke={CHART.axis}
              fontSize={11}
              domain={[(min: number) => Math.min(-10, Math.floor(min - 2)), (max: number) => Math.max(10, Math.ceil(max + 2))]}
              tickFormatter={(v: number) => `${v}%`}
            />
            <YAxis type="category" dataKey="name" stroke={CHART.axis} fontSize={11} width={142} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(v: unknown, _name: unknown, item: { payload?: { meterAvg: number; labRef: number; unit: string } }) => {
                const p = item?.payload;
                return p
                  ? [`${numFormatter(v)}% (Meter ${p.meterAvg} vs Lab ${p.labRef} ${p.unit})`, "Deviation"]
                  : `${numFormatter(v)}%`;
              }}
            />
            <ReferenceLine x={0} stroke={CHART.axis} strokeWidth={1.2} />
            <ReferenceLine x={5} stroke={CHART.danger} strokeDasharray="4 3" />
            <ReferenceLine x={-5} stroke={CHART.danger} strokeDasharray="4 3" />
            <Bar dataKey="devPct" name="Meter vs Lab Deviation (%)" radius={[0, 3, 3, 0]} maxBarSize={22}>
              {chartData.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.absDev > 5 ? CHART.danger : entry.absDev > 2.5 ? CHART.accent : CHART.oil}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
};

export const MeasuredGorChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux, unitSystem } = useAppData();
  const isSi = unitSystem === "si";
  const gorFactor = isSi ? SCF_BBL_TO_SM3_SM3 : 1;
  const gorUnit = isSi ? "Sm³/Sm³" : "scf/bbl";
  const labGorDisp = round(aux.labGorScfBbl * gorFactor, 2);
  const avgGorDisp = useMemo(
    () => round(mean(data.map((d) => d.row.gor * gorFactor)), 2),
    [data, gorFactor]
  );
  const gorDevPct =
    aux.labGorScfBbl > 0 ? round(((avgGorDisp - labGorDisp) / labGorDisp) * 100, 1) : null;

  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;
  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        gorMeasured: round(d.row.gor * gorFactor, 2),
      })),
    [data, spanMin, gorFactor]
  );

  const labSuffix =
    gorDevPct !== null
      ? ` · Lab GOR = ${labGorDisp} ${gorUnit} (${gorDevPct >= 0 ? "+" : ""}${gorDevPct}%)`
      : "";

  return (
    <ChartCard
      title="Measured GOR vs External Lab GOR"
      subtitle={`[EXTERNAL LAB QC] MPFM Producing GOR avg = ${avgGorDisp} ${gorUnit}${labSuffix}`}
    >
      <ResponsiveContainer width="100%" height={295}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 18, left: 12, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            stroke={CHART.water}
            fontSize={11.5}
            tickMargin={5}
            width={68}
            label={<AxisUnitHeader text={`GOR (${gorUnit})`} color={CHART.water} align="left" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: unknown) => `${numFormatter(v)} ${gorUnit}`} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          {aux.labGorScfBbl > 0 && (
            <ReferenceLine
              y={labGorDisp}
              stroke={CHART.oil}
              strokeDasharray="5 3"
              ifOverflow="extendDomain"
              label={{ value: `Lab GOR (${labGorDisp})`, fill: CHART.oil, fontSize: 11, position: "insideTopRight" }}
            />
          )}
          <Line
            type="monotone"
            dataKey="gorMeasured"
            name={`MPFM GOR (${gorUnit})`}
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

export const BoAndDensityAnchorChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux } = useAppData();
  const drift = useMemo(() => summarizeBoAndDensityDrift(data, aux), [data, aux]);
  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;

  const chartData = useMemo(
    () =>
      downsample(data, 300).map((d) => ({
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        boMeasured: d.row.stdOil > 0 ? round(d.boMeasured, 4) : null,
        oilDensity: d.row.oilDensity > 0 ? round(d.row.oilDensity, 1) : null,
      })),
    [data, spanMin]
  );

  const boSummary =
    drift.meanBoMeasured !== null
      ? `Bo = ${round(drift.meanBoMeasured, 3)}${drift.boDevPct !== null ? ` (${drift.boDevPct >= 0 ? "+" : ""}${round(drift.boDevPct, 1)}% vs Lab)` : ""}`
      : "Bo = n/a";
  const densSummary =
    drift.meanOilDensity !== null
      ? `ρo = ${round(drift.meanOilDensity, 1)} kg/m³${drift.oilDensityDevPct !== null ? ` (${drift.oilDensityDevPct >= 0 ? "+" : ""}${round(drift.oilDensityDevPct, 1)}% vs API)` : ""}`
      : "ρo = n/a";

  return (
    <ChartCard
      title="Measured Bo & Oil Density vs External Lab Anchors"
      subtitle={`[EXTERNAL LAB QC] ${boSummary} · ${densSummary}`}
    >
      <ResponsiveContainer width="100%" height={295}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 18, left: 12, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="bo"
            stroke={CHART.accent}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            domain={["auto", "auto"]}
            label={<AxisUnitHeader text="Bo (rb/stb)" color={CHART.accent} align="left" />}
          />
          <YAxis
            yAxisId="dens"
            orientation="right"
            stroke={CHART.teal}
            fontSize={11.5}
            tickMargin={5}
            width={72}
            domain={["auto", "auto"]}
            label={<AxisUnitHeader text="ρo (kg/m³)" color={CHART.teal} align="right" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          {drift.labBoRef !== null && (
            <ReferenceLine
              yAxisId="bo"
              y={round(drift.labBoRef, 3)}
              stroke={CHART.accent}
              strokeDasharray="5 3"
              ifOverflow="extendDomain"
              label={{ value: `Lab Bo (${round(drift.labBoRef, 3)})`, fill: CHART.accent, fontSize: 10.5, position: "insideTopLeft" }}
            />
          )}
          {drift.labOilDensityRef !== null && (
            <ReferenceLine
              yAxisId="dens"
              y={round(drift.labOilDensityRef, 1)}
              stroke={CHART.oil}
              strokeDasharray="5 3"
              ifOverflow="extendDomain"
              label={{ value: `Lab API ρo (${round(drift.labOilDensityRef, 0)})`, fill: CHART.oil, fontSize: 10.5, position: "insideBottomRight" }}
            />
          )}
          <Line
            yAxisId="bo"
            type="monotone"
            dataKey="boMeasured"
            name="MPFM Bo (Act/Std Oil)"
            stroke={CHART.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="dens"
            type="monotone"
            dataKey="oilDensity"
            name="MPFM Oil Density (kg/m³)"
            stroke={CHART.teal}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: CHART.teal, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: CHART.teal, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
