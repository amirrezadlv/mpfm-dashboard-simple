/**
 * PVT audit charts (v5.0 + Zero-Bias Asmary Causal Engine v2.2.0 / Engine v4.1.0 non-destructive overlay):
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
import { getChartTheme } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { SCF_BBL_TO_SM3_SM3 } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import { round, mean } from "../../lib/stats";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

const numFormatter = (v: unknown): string => (typeof v === "number" ? String(round(v, 4)) : String(v ?? ""));

export const MassBalanceClosureChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { themeMode, causalEngineEnabled, causalByIdx, filteredCausalSummary, causalConfig } = useAppData();
  const { colors, tooltipStyle } = getChartTheme(themeMode);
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
      downsample(data, 300).map((d) => {
        const c = causalEngineEnabled ? causalByIdx.get(d.row.idx) : undefined;
        return {
          t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
          errPct: round(d.massBalanceErrorPct, 2),
          errCorrPct: c && Number.isFinite(c.guardedMassErrPct) ? round(c.guardedMassErrPct, 2) : undefined,
        };
      }),
    [data, spanMin, causalEngineEnabled, causalByIdx]
  );

  const cs = filteredCausalSummary;
  const engineTag = (causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "Engine v2.2" : "Engine v4.1";

  return (
    <ChartCard
      title="API MPMS 20.3 Mass-Balance Closure"
      subtitle={
        `[API 20.3 PVT CHECK] (Actual Mass − Standard Mass) / Standard Mass (%) · raw mean = ${meanErr >= 0 ? "+" : ""}${meanErr}%` +
        (causalEngineEnabled
          ? ` · ${engineTag} Healthy Pass: ${cs.guardedHealthyPassPct.toFixed(1)}% (MAE ${cs.guardedHealthyMaePct.toFixed(2)}%)`
          : " (±5% tolerance)")
      }
    >
      {causalEngineEnabled && cs.rowCount > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-sm border border-[#0f766e]/30 bg-[#f0fdfa] px-2.5 py-1.5 text-[10.5px] text-[#115e59] dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
          <span className="font-bold">
            5-State Isolation ({cs.dominantFluidBasis} · {cs.fluidProfile.apiGravity.toFixed(1)}° API):
          </span>
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200">
            ACTIVE {cs.stateCounts.ACTIVE_PVT_CAL}
          </span>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
            TRANSIENT {cs.stateCounts.TRANSIENT_HOLD}
          </span>
          <span className="rounded bg-orange-100 px-1.5 py-0.5 font-mono text-orange-900 dark:bg-orange-900/50 dark:text-orange-200">
            WET_GAS {cs.stateCounts.WET_GAS_HOLD}
          </span>
          <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-rose-900 dark:bg-rose-900/50 dark:text-rose-200">
            SENSOR_FAULT {cs.stateCounts.SENSOR_FAULT_HOLD}
          </span>
          <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-slate-800 dark:bg-slate-700 dark:text-slate-200">
            SHUT_IN {cs.stateCounts.SHUT_IN_HOLD}
          </span>
          {cs.waterColumnHealed && (
            <span className="rounded bg-teal-700 px-1.5 py-0.5 font-semibold text-white">
              Col 19 Healed
            </span>
          )}
          {cs.lkgClampedCount > 0 && (
            <span className="rounded bg-purple-100 px-1.5 py-0.5 font-mono text-purple-900 dark:bg-purple-900/50 dark:text-purple-200">
              LKG Guarded: {cs.lkgClampedCount}
            </span>
          )}
        </div>
      )}
      <ResponsiveContainer width="100%" height={295}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 18, left: 12, bottom: 4 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            domain={[(min: number) => Math.min(-6, Math.floor(min - 1)), (max: number) => Math.max(6, Math.ceil(max + 1))]}
            label={<AxisUnitHeader text="Error (%)" color={colors.axis} align="left" />}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => `${numFormatter(v)}%`} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          <ReferenceArea y1={-3} y2={3} fill={colors.oil} fillOpacity={0.08} ifOverflow="extendDomain" />
          {causalEngineEnabled && (
            <ReferenceArea
              y1={-Math.abs(causalConfig.apiTolerancePct)}
              y2={Math.abs(causalConfig.apiTolerancePct)}
              fill={colors.teal}
              fillOpacity={0.1}
              ifOverflow="extendDomain"
            />
          )}
          <ReferenceLine y={5} stroke={colors.danger} strokeDasharray="5 3" label={{ value: "+5% limit", fill: colors.danger, fontSize: 10.5, position: "insideTopRight" }} />
          <ReferenceLine y={-5} stroke={colors.danger} strokeDasharray="5 3" label={{ value: "−5% limit", fill: colors.danger, fontSize: 10.5, position: "insideBottomRight" }} />
          <ReferenceLine y={0} stroke={colors.axis} strokeWidth={1.2} />
          <Line
            type="monotone"
            dataKey="errPct"
            name="Act vs Std Mass Error (%)"
            stroke={colors.water}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.water, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.water, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          {causalEngineEnabled && (
            <Line
              type="monotone"
              dataKey="errCorrPct"
              name={`${engineTag} Guarded Error (%)`}
              stroke={colors.oil}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4.5, fill: colors.oil, stroke: "#fff", strokeWidth: 1.5 }}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const ExternalLabBenchmarkChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux, themeMode } = useAppData();
  const { colors, tooltipStyle } = getChartTheme(themeMode);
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
            <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} horizontal={false} />
            <XAxis
              type="number"
              stroke={colors.axis}
              fontSize={11}
              domain={[(min: number) => Math.min(-10, Math.floor(min - 2)), (max: number) => Math.max(10, Math.ceil(max + 2))]}
              tickFormatter={(v: number) => `${v}%`}
            />
            <YAxis type="category" dataKey="name" stroke={colors.axis} fontSize={11} width={142} />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v: unknown, _name: unknown, item: { payload?: { meterAvg: number; labRef: number; unit: string } }) => {
                const p = item?.payload;
                return p
                  ? [`${numFormatter(v)}% (Meter ${p.meterAvg} vs Lab ${p.labRef} ${p.unit})`, "Deviation"]
                  : `${numFormatter(v)}%`;
              }}
            />
            <ReferenceLine x={0} stroke={colors.axis} strokeWidth={1.2} />
            <ReferenceLine x={5} stroke={colors.danger} strokeDasharray="4 3" />
            <ReferenceLine x={-5} stroke={colors.danger} strokeDasharray="4 3" />
            <Bar dataKey="devPct" name="Meter vs Lab Deviation (%)" radius={[0, 3, 3, 0]} maxBarSize={22}>
              {chartData.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.absDev > 5 ? colors.danger : entry.absDev > 2.5 ? colors.accent : colors.oil}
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
  const { aux, unitSystem, themeMode, causalEngineEnabled, causalByIdx, causalConfig } = useAppData();
  const engineTag = (causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "Engine v2.2" : "Engine v4.1";
  const { colors, tooltipStyle } = getChartTheme(themeMode);
  const isSi = unitSystem === "si";
  const gorFactor = isSi ? SCF_BBL_TO_SM3_SM3 : 1;
  const gorUnit = isSi ? "Sm³/Sm³" : "scf/bbl";
  const labGorDisp = round(aux.labGorScfBbl * gorFactor, 2);
  const avgGorDisp = useMemo(
    () => round(mean(data.map((d) => d.row.gor * gorFactor)), 2),
    [data, gorFactor]
  );
  const gorDevPct =
    aux.labGorScfBbl > 0 && labGorDisp > 0 ? round(((avgGorDisp - labGorDisp) / labGorDisp) * 100, 1) : null;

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
          gorMeasured: round(d.row.gor * gorFactor, 2),
          gorCorr: c && Number.isFinite(c.gorCorrectedScfBbl) ? round(c.gorCorrectedScfBbl * gorFactor, 2) : undefined,
        };
      }),
    [data, spanMin, gorFactor, causalEngineEnabled, causalByIdx]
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
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            stroke={colors.water}
            fontSize={11.5}
            tickMargin={5}
            width={68}
            label={<AxisUnitHeader text={`GOR (${gorUnit})`} color={colors.water} align="left" />}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => `${numFormatter(v)} ${gorUnit}`} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          {aux.labGorScfBbl > 0 && (
            <ReferenceLine
              y={labGorDisp}
              stroke={colors.oil}
              strokeDasharray="5 3"
              ifOverflow="extendDomain"
              label={{ value: `Lab GOR (${labGorDisp})`, fill: colors.oil, fontSize: 11, position: "insideTopRight" }}
            />
          )}
          <Line
            type="monotone"
            dataKey="gorMeasured"
            name={`MPFM GOR (${gorUnit})`}
            stroke={colors.water}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.water, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.water, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          {causalEngineEnabled && (
            <Line
              type="monotone"
              dataKey="gorCorr"
              name={`${engineTag} GOR (${gorUnit})`}
              stroke={colors.teal}
              strokeWidth={1.8}
              strokeDasharray="4 3"
              dot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const BoAndDensityAnchorChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { aux, themeMode, causalEngineEnabled, causalByIdx, causalConfig } = useAppData();
  const engineTag = (causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "Engine v2.2" : "Engine v4.1";
  const { colors, tooltipStyle } = getChartTheme(themeMode);
  const drift = useMemo(() => summarizeBoAndDensityDrift(data, aux), [data, aux]);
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
          boMeasured: d.row.stdOil > 0 ? round(d.boMeasured, 4) : null,
          boCorr: c && Number.isFinite(c.boEff) ? round(c.boEff, 4) : undefined,
          oilDensity: d.row.oilDensity > 0 ? round(d.row.oilDensity, 1) : null,
        };
      }),
    [data, spanMin, causalEngineEnabled, causalByIdx]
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
          <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="bo"
            stroke={colors.accent}
            fontSize={11.5}
            tickMargin={5}
            width={62}
            domain={["auto", "auto"]}
            label={<AxisUnitHeader text="Bo (rb/stb)" color={colors.accent} align="left" />}
          />
          <YAxis
            yAxisId="dens"
            orientation="right"
            stroke={colors.teal}
            fontSize={11.5}
            tickMargin={5}
            width={72}
            domain={["auto", "auto"]}
            label={<AxisUnitHeader text="ρo (kg/m³)" color={colors.teal} align="right" />}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={numFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "8px" }} />
          {drift.labBoRef !== null && (
            <ReferenceLine
              yAxisId="bo"
              y={round(drift.labBoRef, 3)}
              stroke={colors.accent}
              strokeDasharray="5 3"
              ifOverflow="extendDomain"
              label={{ value: `Lab Bo (${round(drift.labBoRef, 3)})`, fill: colors.accent, fontSize: 10.5, position: "insideTopLeft" }}
            />
          )}
          {drift.labOilDensityRef !== null && (
            <ReferenceLine
              yAxisId="dens"
              y={round(drift.labOilDensityRef, 1)}
              stroke={colors.oil}
              strokeDasharray="5 3"
              ifOverflow="extendDomain"
              label={{ value: `Lab API ρo (${round(drift.labOilDensityRef, 0)})`, fill: colors.oil, fontSize: 10.5, position: "insideBottomRight" }}
            />
          )}
          <Line
            yAxisId="bo"
            type="monotone"
            dataKey="boMeasured"
            name="MPFM Bo (Act/Std Oil)"
            stroke={colors.accent}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.accent, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          {causalEngineEnabled && (
            <Line
              yAxisId="bo"
              type="monotone"
              dataKey="boCorr"
              name={`${engineTag} Bo (eff)`}
              stroke={colors.purple}
              strokeWidth={1.8}
              strokeDasharray="4 3"
              dot={false}
              isAnimationActive={false}
            />
          )}
          <Line
            yAxisId="dens"
            type="monotone"
            dataKey="oilDensity"
            name="MPFM Oil Density (kg/m³)"
            stroke={colors.teal}
            strokeWidth={0}
            legendType="circle"
            dot={{ r: 3.2, fill: colors.teal, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: colors.teal, stroke: "#fff", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};
