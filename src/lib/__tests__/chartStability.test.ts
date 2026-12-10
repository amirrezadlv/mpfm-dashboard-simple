import { describe, it, expect } from "vitest";
import {
  aggregateTimeBuckets,
  resolveBrushIndicesByTimestamp,
  type TimeSeriesBarPoint,
} from "../downsample";

describe("Chart UI stability & persistent brush locking", () => {
  it("aggregates high-volume bar series into <= 48 readable buckets while preserving mean rates", () => {
    const baseMs = Date.UTC(2026, 11, 10, 10, 0, 0);
    const points: TimeSeriesBarPoint[] = Array.from({ length: 1200 }, (_, i) => ({
      tsMs: baseMs + i * 60_000,
      t: `${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}`,
      oil: 1500,
      water: 600,
      gas: 35,
    }));

    const bucketed = aggregateTimeBuckets(points, 48);
    expect(bucketed.length).toBeLessThanOrEqual(48);
    expect(bucketed.length).toBeGreaterThanOrEqual(40);
    for (const b of bucketed) {
      expect(b.oil).toBe(1500);
      expect(b.water).toBe(600);
      expect(b.gas).toBe(35);
    }
  });

  it("preserves locked brush timestamp range when new live rows arrive", () => {
    const baseMs = Date.UTC(2026, 11, 10, 10, 0, 0);
    const initialTimestamps = Array.from({ length: 100 }, (_, i) => baseMs + i * 60_000);
    const lockedRange = {
      startMs: initialTimestamps[20],
      endMs: initialTimestamps[60],
    };

    const initialResolved = resolveBrushIndicesByTimestamp(initialTimestamps, lockedRange);
    expect(initialResolved).toEqual({ startIndex: 20, endIndex: 60 });

    // Simulate 30s live poll appending 40 new samples at the tail
    const updatedTimestamps = Array.from({ length: 140 }, (_, i) => baseMs + i * 60_000);
    const afterLivePoll = resolveBrushIndicesByTimestamp(updatedTimestamps, lockedRange);
    expect(afterLivePoll).toEqual({ startIndex: 20, endIndex: 60 });
    expect(updatedTimestamps[afterLivePoll.startIndex]).toBe(lockedRange.startMs);
    expect(updatedTimestamps[afterLivePoll.endIndex]).toBe(lockedRange.endMs);
  });

  it("returns full range when brushRangeMs is null", () => {
    const ts = [1000, 2000, 3000, 4000, 5000];
    expect(resolveBrushIndicesByTimestamp(ts, null)).toEqual({ startIndex: 0, endIndex: 4 });
  });
});
