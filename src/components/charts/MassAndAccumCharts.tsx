/**
 * MPFM Extended Log Channel Charts (v4.4.1 + Zero-Bias Causal Engine v2.2.0 overlay):
 * 1. Cumulative Produced Volumes (Std. Accum. Oil / Water / Gas with trapezoidal fallback
 *    + Engine v2.2 corrected cumulative Oil/Water & allocation delta when enabled)
 * 2. Phase Mass Flowrate Breakdown & Std-vs-Act Total Mass Conservation Check (t/d)
 *    using symmetric paired totals from DerivedRow (pvt.ts) for 100% parity with API 20.3 QC.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import type { DerivedRow } from "../../lib/pvt";
import { getChartTheme } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { BBL_TO_M3, FT3_TO_M3 } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

export const CumulativeVolumeChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem, themeMode, causalEngineEnabled, causalByIdx, causalConfig } = useAppData();
  const engineTag = (causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "Engine v2.2" : "Engine v4.1";
  const { colors, tooltipStyle } = getChartTheme(themeMode);
  const isSi = unitSystem === "si";
  const liqFactor = isSi ? BBL_TO_M3 : 1;
  const gasFactor = isSi ? FT3_TO_M3 / 1000 : 1 / 1000; // scf -> kSm3 (SI) or MSCF (Field/Mixed)
  const liqUnit = isSi ? "Sm³" : "SBBL";
  const gasUnit = isSi ? "kSm³" : "MSCF";

  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;

  const { chartData, usingMeterAccum, deltaOilDisp, deltaWatDisp, deltaGasDisp } = useMemo(() => {
    const hasMeterAccum = data.some(
      (d) =>
        (d.row.stdAccumOil !== null && d.row.stdAccumOil > 0) ||
        (d.row.stdAccumWater !== null && d.row.stdAccumWater > 0) ||
        (d.row.stdAccumGas !== null && d.row.stdAccumGas > 0)
    );
    let integOil = 0;
    let integWat = 0;
    let integGas = 0;
    const baseOilOffset = hasMeterAccum && data.length > 0 ? (data[0].row.stdAccumOil ?? 0) : 0;
    const baseWatOffset = hasMeterAccum && data.length > 0 ? (data[0].row.stdAccumWater ?? 0) : 0;
    const baseGasOffset = hasMeterAccum && data.length > 0 ? (data[0].row.stdAccumGas ?? 0) : 0;
    let integOilCorr = baseOilOffset;
    let integWatCorr = baseWatOffset;
    let integGasCorr = baseGasOffset;
    let integOilRawRef = baseOilOffset;
    let integWatRawRef = baseWatOffset;
    let integGasRawRef = baseGasOffset;

    const fullSeries = data.map((d, idx) => {
      const cCurr = causalEngineEnabled ? causalByIdx.get(d.row.idx) : undefined;
      if (idx > 0) {
        const dtDay = Math.max(0, d.row.minutesFromStart - data[idx - 1].row.minutesFromStart) / 1440;
        if (!hasMeterAccum) {
          integOil += 0.5 * (data[idx - 1].row.stdOil + d.row.stdOil) * dtDay;
          integWat += 0.5 * (data[idx - 1].row.stdWater + d.row.stdWater) * dtDay;
          integGas += 0.5 * (data[idx - 1].row.stdGas + d.row.stdGas) * dtDay;
        }
        if (causalEngineEnabled) {
          const cPrev = causalByIdx.get(data[idx - 1].row.idx);
          const qOilPrev = cPrev ? cPrev.qoCorrectedSbpd : data[idx - 1].row.stdOil;
          const qOilCurr = cCurr ? cCurr.qoCorrectedSbpd : d.row.stdOil;
          const qWatPrev = cPrev ? cPrev.qwCorrectedSbpd : data[idx - 1].row.stdWater;
          const qWatCurr = cCurr ? cCurr.qwCorrectedSbpd : d.row.stdWater;
          const qGasPrev = cPrev ? cPrev.qgCorrectedScfd : data[idx - 1].row.stdGas;
          const qGasCurr = cCurr ? cCurr.qgCorrectedScfd : d.row.stdGas;
          integOilCorr += 0.5 * (qOilPrev + qOilCurr) * dtDay;
          integWatCorr += 0.5 * (qWatPrev + qWatCurr) * dtDay;
          integGasCorr += 0.5 * (qGasPrev + qGasCurr) * dtDay;
          integOilRawRef += 0.5 * (data[idx - 1].row.stdOil + d.row.stdOil) * dtDay;
          integWatRawRef += 0.5 * (data[idx - 1].row.stdWater + d.row.stdWater) * dtDay;
          integGasRawRef += 0.5 * (data[idx - 1].row.stdGas + d.row.stdGas) * dtDay;
        }
      }
      const rawOil = hasMeterAccum ? (d.row.stdAccumOil ?? 0) : integOil;
      const rawWat = hasMeterAccum ? (d.row.stdAccumWater ?? 0) : integWat;
      const rawGas = hasMeterAccum ? (d.row.stdAccumGas ?? 0) : integGas;
      return {
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        cumOil: Number((rawOil * liqFactor).toFixed(2)),
        cumWater: Number((rawWat * liqFactor).toFixed(2)),
        cumGasDisp: Number((rawGas * gasFactor).toFixed(3)),
        cumOilCorr: causalEngineEnabled ? Number((integOilCorr * liqFactor).toFixed(2)) : undefined,
        cumWaterCorr: causalEngineEnabled ? Number((integWatCorr * liqFactor).toFixed(2)) : undefined,
        cumGasCorrDisp: causalEngineEnabled ? Number((integGasCorr * gasFactor).toFixed(3)) : undefined,
      };
    });

    const ds = downsample(fullSeries);
    return {
      chartData: ds,
      usingMeterAccum: hasMeterAccum,
      deltaOilDisp: Number(((integOilCorr - integOilRawRef) * liqFactor).toFixed(2)),
      deltaWatDisp: Number(((integWatCorr - integWatRawRef) * liqFactor).toFixed(2)),
      deltaGasDisp: Number(((integGasCorr - integGasRawRef) * gasFactor).toFixed(3)),
    };
  }, [data, spanMin, liqFactor, gasFactor, causalEngineEnabled, causalByIdx]);

  return (
    <ChartCard
      title="Cumulative Produced Volumes"
      subtitle={
        (usingMeterAccum
          ? `Direct MPFM accumulator channels: Std. Accum. Oil/Water (${liqUnit}) & Gas (${gasUnit})`
          : `Time-integrated cumulative volumes: Oil/Water (${liqUnit}) & Gas (${gasUnit})`) +
        (causalEngineEnabled
          ? ` · ${engineTag} ΔOil: ${deltaOilDisp >= 0 ? "+" : ""}${deltaOilDisp} ${liqUnit}, ΔWater: ${deltaWatDisp >= 0 ? "+" : ""}${deltaWatDisp} ${liqUnit}, ΔGas: ${deltaGasDisp >= 0 ? "+" : ""}${deltaGasDisp} ${gasUnit}`
          : "")
      }
    >
      <ResponsiveContainer width="100%" height={295}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="liq"
            stroke={colors.axis}
            fontSize={11.5}
            tickMargin={5}
            width={64}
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
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "6px" }} />
          <Area yAxisId="liq" type="monotone" dataKey="cumOil" name={`Cum. Oil (${liqUnit})`} stroke={colors.oil} fill={colors.oil} fillOpacity={0.14} strokeWidth={1.85} />
          <Area yAxisId="liq" type="monotone" dataKey="cumWater" name={`Cum. Water (${liqUnit})`} stroke={colors.water} fill={colors.water} fillOpacity={0.12} strokeWidth={1.85} />
          {causalEngineEnabled && (
            <>
              <Line
                yAxisId="liq"
                type="monotone"
                dataKey="cumOilCorr"
                name={`${engineTag} Cum. Oil (${liqUnit})`}
                stroke={colors.teal}
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="liq"
                type="monotone"
                dataKey="cumWaterCorr"
                name={`${engineTag} Cum. Water (${liqUnit})`}
                stroke={colors.purple}
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="gas"
                type="monotone"
                dataKey="cumGasCorrDisp"
                name={`${engineTag} Cum. Gas (${gasUnit})`}
                stroke={colors.accent}
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={false}
                isAnimationActive={false}
              />
            </>
          )}
          <Line yAxisId="gas" type="monotone" dataKey="cumGasDisp" name={`Cum. Gas (${gasUnit})`} stroke={colors.gas} strokeWidth={1.85} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const MassBalanceChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { themeMode, causalEngineEnabled, causalByIdx, causalConfig } = useAppData();
  const engineTag = (causalConfig.engineVersion ?? "v4.1") === "v2.2" ? "Engine v2.2" : "Engine v4.1";
  const { colors, tooltipStyle } = getChartTheme(themeMode);
  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;

  const { chartData, hasMassChannels } = useMemo(() => {
    const hasMass = data.some(
      (d) =>
        (d.row.stdOilMass !== null && d.row.stdOilMass > 0) ||
        (d.row.stdWaterMass !== null && d.row.stdWaterMass > 0) ||
        (d.row.stdGasMass !== null && d.row.stdGasMass > 0)
    );
    const ds = downsample(data).map((d) => {
      const c = causalEngineEnabled ? causalByIdx.get(d.row.idx) : undefined;
      const oilT = (d.row.stdOilMass ?? 0) / 1000;
      const watT = (d.row.stdWaterMass ?? 0) / 1000;
      const stdTotT = d.totalStdMass / 1000;
      const actTotT = d.totalActMass / 1000;
      const corrTotT = c ? c.stdTotalMassCorrKgd / 1000 : undefined;
      return {
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        oilT: Number(oilT.toFixed(2)),
        watT: Number(watT.toFixed(2)),
        stdTotT: Number(stdTotT.toFixed(2)),
        actTotT: Number(actTotT.toFixed(2)),
        corrTotT: corrTotT !== undefined ? Number(corrTotT.toFixed(2)) : undefined,
      };
    });
    return { chartData: ds, hasMassChannels: hasMass };
  }, [data, spanMin, causalEngineEnabled, causalByIdx]);

  return (
    <ChartCard
      title="Mass Rate Breakdown & Conservation Audit"
      subtitle={
        "Phase mass rates (t/d) and Standard vs. Actual total mass conservation check" +
        (causalEngineEnabled ? ` · Teal line: ${engineTag} Reconciled Std. Mass` : "")
      }
    >
      {!hasMassChannels ? (
        <div className="flex h-[295px] items-center justify-center text-xs text-[#52606d] dark:text-slate-400">
          No mass-rate channels (Std./Act. Mass Rate kg/d) found in this dataset.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={295}>
          <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="t" stroke={colors.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
            <YAxis
              stroke={colors.axis}
              fontSize={11.5}
              tickMargin={5}
              width={60}
              label={<AxisUnitHeader text="t/d" color={colors.axis} align="left" />}
            />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: 12, paddingTop: "6px" }} />
            <Area type="monotone" dataKey="oilT" name="Std. Oil Mass (t/d)" stroke={colors.oil} fill={colors.oil} fillOpacity={0.12} strokeWidth={1.6} />
            <Area type="monotone" dataKey="watT" name="Std. Water Mass (t/d)" stroke={colors.water} fill={colors.water} fillOpacity={0.1} strokeWidth={1.6} />
            <Line type="monotone" dataKey="stdTotT" name="Total Std. Mass (t/d)" stroke={colors.navyLine} strokeWidth={1.85} dot={false} />
            <Line type="monotone" dataKey="actTotT" name="Total Act. Mass (t/d)" stroke={colors.gas} strokeWidth={1.6} strokeDasharray="4 3" dot={false} />
            {causalEngineEnabled && (
              <Line
                type="monotone"
                dataKey="corrTotT"
                name={`${engineTag} Std. Mass (t/d)`}
                stroke={colors.teal}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
};
