/**
 * MPFM Extended Log Channel Charts:
 * 1. Cumulative Produced Volumes (Std. Accum. Oil / Water / Gas with trapezoidal fallback)
 * 2. Phase Mass Flowrate Breakdown & Std-vs-Act Total Mass Conservation Check (t/d)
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
import { CHART, TOOLTIP_STYLE } from "../../lib/theme";
import { downsample, formatTimeLabelForSpan } from "../../lib/downsample";
import { BBL_TO_M3, FT3_TO_M3 } from "../../lib/units";
import { useAppData } from "../../context/AppDataContext";
import ChartCard from "../ChartCard";
import { AxisUnitHeader } from "./AxisUnitHeader";

export const CumulativeVolumeChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const { unitSystem } = useAppData();
  const isSi = unitSystem === "si";
  const liqFactor = isSi ? BBL_TO_M3 : 1;
  const gasFactor = isSi ? FT3_TO_M3 / 1000 : 1 / 1000; // scf -> kSm3 (SI) or MSCF (Field/Mixed)
  const liqUnit = isSi ? "Sm³" : "SBBL";
  const gasUnit = isSi ? "kSm³" : "MSCF";

  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;

  const { chartData, usingMeterAccum } = useMemo(() => {
    const hasMeterAccum = data.some((d) => d.row.stdAccumOil !== null && d.row.stdAccumOil > 0);
    let integOil = 0;
    let integWat = 0;
    let integGas = 0;

    const fullSeries = data.map((d, idx) => {
      if (!hasMeterAccum && idx > 0) {
        const dtDay = Math.max(0, d.row.minutesFromStart - data[idx - 1].row.minutesFromStart) / 1440;
        integOil += 0.5 * (data[idx - 1].row.stdOil + d.row.stdOil) * dtDay;
        integWat += 0.5 * (data[idx - 1].row.stdWater + d.row.stdWater) * dtDay;
        integGas += 0.5 * (data[idx - 1].row.stdGas + d.row.stdGas) * dtDay;
      }
      const rawOil = hasMeterAccum ? (d.row.stdAccumOil ?? 0) : integOil;
      const rawWat = hasMeterAccum ? (d.row.stdAccumWater ?? 0) : integWat;
      const rawGas = hasMeterAccum ? (d.row.stdAccumGas ?? 0) : integGas;
      return {
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        cumOil: Number((rawOil * liqFactor).toFixed(2)),
        cumWater: Number((rawWat * liqFactor).toFixed(2)),
        cumGasDisp: Number((rawGas * gasFactor).toFixed(3)),
      };
    });

    const ds = downsample(fullSeries.map((pt, i) => ({ ...pt, _i: i })));
    return { chartData: ds, usingMeterAccum: hasMeterAccum };
  }, [data, spanMin, liqFactor, gasFactor]);

  return (
    <ChartCard
      title="Cumulative Produced Volumes"
      subtitle={
        usingMeterAccum
          ? `Direct MPFM accumulator channels: Std. Accum. Oil/Water (${liqUnit}) & Gas (${gasUnit})`
          : `Time-integrated cumulative volumes: Oil/Water (${liqUnit}) & Gas (${gasUnit})`
      }
    >
      <ResponsiveContainer width="100%" height={295}>
        <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
          <YAxis
            yAxisId="liq"
            stroke={CHART.axis}
            fontSize={11.5}
            tickMargin={5}
            width={64}
            label={<AxisUnitHeader text={liqUnit} color={CHART.axis} align="left" />}
          />
          <YAxis
            yAxisId="gas"
            orientation="right"
            stroke={CHART.gas}
            fontSize={11.5}
            tickMargin={5}
            width={60}
            label={<AxisUnitHeader text={gasUnit} color={CHART.gas} align="right" />}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: "6px" }} />
          <Area yAxisId="liq" type="monotone" dataKey="cumOil" name={`Cum. Oil (${liqUnit})`} stroke={CHART.oil} fill={CHART.oil} fillOpacity={0.14} strokeWidth={1.85} />
          <Area yAxisId="liq" type="monotone" dataKey="cumWater" name={`Cum. Water (${liqUnit})`} stroke={CHART.water} fill={CHART.water} fillOpacity={0.12} strokeWidth={1.85} />
          <Line yAxisId="gas" type="monotone" dataKey="cumGasDisp" name={`Cum. Gas (${gasUnit})`} stroke={CHART.gas} strokeWidth={1.85} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const MassBalanceChart: React.FC<{ data: DerivedRow[] }> = ({ data }) => {
  const spanMin =
    data.length > 1
      ? data[data.length - 1].row.minutesFromStart - data[0].row.minutesFromStart
      : 0;

  const { chartData, hasMassChannels } = useMemo(() => {
    const hasMass = data.some((d) => d.row.stdOilMass !== null && d.row.stdOilMass > 0);
    const ds = downsample(data).map((d) => {
      const oilT = (d.row.stdOilMass ?? 0) / 1000;
      const watT = (d.row.stdWaterMass ?? 0) / 1000;
      const gasT = (d.row.stdGasMass ?? 0) / 1000;
      const stdTotT = oilT + watT + gasT;
      const actTotT =
        ((d.row.actOilMass ?? 0) + (d.row.actWaterMass ?? 0) + (d.row.actGasMass ?? 0)) / 1000;
      return {
        t: formatTimeLabelForSpan(d.row.timestamp, spanMin),
        oilT: Number(oilT.toFixed(2)),
        watT: Number(watT.toFixed(2)),
        stdTotT: Number(stdTotT.toFixed(2)),
        actTotT: Number(actTotT.toFixed(2)),
      };
    });
    return { chartData: ds, hasMassChannels: hasMass };
  }, [data, spanMin]);

  return (
    <ChartCard
      title="Mass Rate Breakdown & Conservation Audit"
      subtitle="Phase mass rates (t/d) and Standard vs. Actual total mass conservation check"
    >
      {!hasMassChannels ? (
        <div className="flex h-[295px] items-center justify-center text-xs text-[#52606d] dark:text-slate-400">
          No mass-rate channels (Std./Act. Mass Rate kg/d) found in this dataset.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={295}>
          <ComposedChart data={chartData} syncId="mpfm-time" margin={{ top: 26, right: 16, left: 10, bottom: 4 }}>
            <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="t" stroke={CHART.axis} fontSize={11.5} tickMargin={5} minTickGap={34} />
            <YAxis
              stroke={CHART.axis}
              fontSize={11.5}
              tickMargin={5}
              width={60}
              label={<AxisUnitHeader text="t/d" color={CHART.axis} align="left" />}
            />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: 12, paddingTop: "6px" }} />
            <Area type="monotone" dataKey="oilT" name="Std. Oil Mass (t/d)" stroke={CHART.oil} fill={CHART.oil} fillOpacity={0.12} strokeWidth={1.6} />
            <Area type="monotone" dataKey="watT" name="Std. Water Mass (t/d)" stroke={CHART.water} fill={CHART.water} fillOpacity={0.1} strokeWidth={1.6} />
            <Line type="monotone" dataKey="stdTotT" name="Total Std. Mass (t/d)" stroke={CHART.navyLine} strokeWidth={1.85} dot={false} />
            <Line type="monotone" dataKey="actTotT" name="Total Act. Mass (t/d)" stroke={CHART.gas} strokeWidth={1.6} strokeDasharray="4 3" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
};
