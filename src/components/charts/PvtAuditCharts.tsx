/**
 * PVT audit charts (v4.5):
 * 1. API MPMS Ch. 20.3 Act-vs-Std Mass-Balance Closure (physical conservation law)
 * 2. External Lab vs Meter Benchmark (API->rho_o, Salinity->rho_w, BS&W, Lab GOR, Lab Bo + sample age)
 * 3. Gas Expansion Factor (Bg) & Solution Gas (Rs) vs External Lab GOR + GOR < Rs violation check
 * 4. Optional EOS/Config Parity Residuals (Gas Actual-Rate Residuals & Bo Residual Distribution)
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
import { computeLabBenchmark, type DerivedRow } from "../../lib/pvt";
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { FT3_TO_M3, SCF_BBL_TO_SM3_SM3 } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import { histogram, round, mean, stdDev } from "../../lib/stats";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 4)) : String(v ?? ""));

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

export const GasExpansionAndRsChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux, unitSystem } = useAppData();
  const isSi = unitSystem === "si";
  const gorFactor = isSi ? SCF_BBL_TO_SM3_SM3 : 1;
  const gorUnit = isSi ? "Sm³/Sm³" : "scf/bbl";
  const labGorDisp = round(aux.labGorScfBbl * gorFactor, 2);
  const gorViolationCount = useMemo(() => data.filter((d) => d.gorBelowRsFlag).length, [data]);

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
      subtitle={`[EXTERNAL LAB + PVT] Aux Black-Oil vs Measured GOR${gorViolationCount > 0 ? ` · ⚠ ${gorViolationCount} pts with GOR < Rs` : ""}`}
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
  const { aux, unitSystem } = useAppData();
  const isSi = unitSystem === "si";
  const gasFactor = isSi ? FT3_TO_M3 : 1;
  const gasUnit = isSi ? "m³/d" : "ft³/d";
  const basisLabel = aux.gasBasis === "total-std" ? "(Std Gas − Rs·Qo)·Bg" : "Std Gas·Bg";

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
      subtitle={`[EOS BENCHMARK / CONFIG PARITY] Act. Gas − ${basisLabel} (requires independent Aux EOS in Setup)`}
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

export const BoResidualHistogram: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux } = useAppData();
  const residuals = useMemo(() => data.map((d) => d.boResidual).filter((v) => Number.isFinite(v)), [data]);
  const avgBoMeasured = round(mean(data.map((d) => d.boMeasured)), 4);
  const labBoDevPct =
    aux.labBoRb > 0 ? round(((avgBoMeasured - aux.labBoRb) / aux.labBoRb) * 100, 2) : null;
  const bins = useMemo(() => histogram(residuals, 14).map((b) => ({ label: round(b.center, 3), count: b.count })), [residuals]);
  const m = round(mean(residuals), 4);
  const sd = round(stdDev(residuals), 4);
  const labSuffix =
    labBoDevPct !== null
      ? ` · vs Lab Bo (${aux.labBoRb}): ${labBoDevPct >= 0 ? "+" : ""}${labBoDevPct}%`
      : "";
  return (
    <ChartCard
      title="Bo Residual Distribution"
      subtitle={`[EOS BENCHMARK + LAB ANCHOR] Meter Bo (avg ${avgBoMeasured}) vs Aux Bo (mean ${m}, σ=${sd})${labSuffix}`}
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
