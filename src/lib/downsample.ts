/**
 * Index-stride downsampling (preserving latest live point), adaptive time-bucket
 * bar aggregation, and timestamp-anchored brush-index resolution for persistent
 * live time locking.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
export function downsample<T>(arr: T[], maxPoints = 400): T[] {
  if (arr.length <= maxPoints) return arr;
  const stride = Math.ceil(arr.length / maxPoints);
  const out: T[] = [];
  for (let i = 0; i < arr.length; i += stride) out.push(arr[i]);
  const last = arr[arr.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

export interface TimeSeriesBarPoint {
  tsMs: number;
  t: string;
  oil: number;
  water: number;
  gas: number;
  oilCorr?: number;
  waterCorr?: number;
  gasCorr?: number;
}

/**
 * Aggregates high-volume time-series bar points into <= maxBuckets uniform bins
 * so bars never collapse into unreadable 1px vertical hairlines.
 */
export function aggregateTimeBuckets(
  points: TimeSeriesBarPoint[],
  maxBuckets = 48
): TimeSeriesBarPoint[] {
  if (points.length <= maxBuckets) return points;
  const bucketSize = Math.ceil(points.length / maxBuckets);
  const out: TimeSeriesBarPoint[] = [];
  for (let i = 0; i < points.length; i += bucketSize) {
    const slice = points.slice(i, i + bucketSize);
    const n = slice.length;
    if (n === 0) continue;
    const mid = slice[Math.floor(n / 2)];
    let oilSum = 0;
    let waterSum = 0;
    let gasSum = 0;
    let oilCorrSum = 0;
    let oilCorrCount = 0;
    let waterCorrSum = 0;
    let waterCorrCount = 0;
    let gasCorrSum = 0;
    let gasCorrCount = 0;
    for (const p of slice) {
      oilSum += p.oil;
      waterSum += p.water;
      gasSum += p.gas;
      if (typeof p.oilCorr === "number" && Number.isFinite(p.oilCorr)) {
        oilCorrSum += p.oilCorr;
        oilCorrCount++;
      }
      if (typeof p.waterCorr === "number" && Number.isFinite(p.waterCorr)) {
        waterCorrSum += p.waterCorr;
        waterCorrCount++;
      }
      if (typeof p.gasCorr === "number" && Number.isFinite(p.gasCorr)) {
        gasCorrSum += p.gasCorr;
        gasCorrCount++;
      }
    }
    const entry: TimeSeriesBarPoint = {
      tsMs: mid.tsMs,
      t: mid.t,
      oil: Number((oilSum / n).toFixed(2)),
      water: Number((waterSum / n).toFixed(2)),
      gas: Number((gasSum / n).toFixed(2)),
    };
    if (oilCorrCount > 0) entry.oilCorr = Number((oilCorrSum / oilCorrCount).toFixed(2));
    if (waterCorrCount > 0) entry.waterCorr = Number((waterCorrSum / waterCorrCount).toFixed(2));
    if (gasCorrCount > 0) entry.gasCorr = Number((gasCorrSum / gasCorrCount).toFixed(2));
    out.push(entry);
  }
  return out;
}

/**
 * Maps a persisted [startMs, endMs] timestamp restriction back to valid
 * [startIndex, endIndex] positions whenever new live data arrives, preventing
 * Recharts Brush from resetting on 30-second live polls.
 */
export function resolveBrushIndicesByTimestamp(
  timestampsMs: number[],
  range: { startMs: number; endMs: number } | null
): { startIndex: number; endIndex: number } {
  const n = timestampsMs.length;
  if (n === 0) return { startIndex: 0, endIndex: 0 };
  if (!range) return { startIndex: 0, endIndex: n - 1 };

  let startIndex = 0;
  for (let i = 0; i < n; i++) {
    if (timestampsMs[i] >= range.startMs) {
      startIndex = i;
      break;
    }
    startIndex = i;
  }

  let endIndex = n - 1;
  for (let i = n - 1; i >= 0; i--) {
    if (timestampsMs[i] <= range.endMs) {
      endIndex = i;
      break;
    }
    endIndex = i;
  }

  if (endIndex < startIndex) {
    endIndex = Math.min(n - 1, startIndex + 1);
  }
  return { startIndex, endIndex };
}

export function formatTimeLabel(d: Date): string {
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

export function formatTimeLabelFull(d: Date): string {
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${mo}-${day} ${formatTimeLabel(d)}`;
}

/** Formats timestamp as HH:MM for <=24h spans, or MM-DD HH:MM for multi-day spans. */
export function formatTimeLabelForSpan(d: Date, spanMinutes: number): string {
  return spanMinutes >= 1440 ? formatTimeLabelFull(d) : formatTimeLabel(d);
}
