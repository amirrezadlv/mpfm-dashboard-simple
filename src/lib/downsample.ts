/**
 * Simple index-stride downsampling to keep chart rendering fast on large datasets.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
export function downsample<T>(arr: T[], maxPoints = 400): T[] {
  if (arr.length <= maxPoints) return arr;
  const stride = Math.ceil(arr.length / maxPoints);
  const out: T[] = [];
  for (let i = 0; i < arr.length; i += stride) out.push(arr[i]);
  return out;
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
