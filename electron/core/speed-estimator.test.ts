import { describe, expect, it } from "vitest";
import { RollingSpeedEstimator } from "./speed-estimator.js";

describe("RollingSpeedEstimator", () => {
  it("computes throughput from recent chunks rather than lifetime elapsed time", () => {
    const estimator = new RollingSpeedEstimator(5_000);
    // Initial chunk at t=0..1000ms: 1 MB/s
    expect(estimator.record(1_000_000, 0, 1_000)).toBeCloseTo(1_000_000, -2);

    // Simulate a 30-second pause, then resume at 10 MB/s (1 MB in 100ms).
    const speedAfterPause = estimator.record(1_000_000, 31_000, 31_100);
    expect(speedAfterPause).toBeCloseTo(10_000_000, -3);
  });

  it("resets cleanly when paused and resumed", () => {
    const estimator = new RollingSpeedEstimator(5_000);
    estimator.record(500_000, 1_000, 2_000);
    estimator.reset();
    expect(estimator.bytesPerSecond(2_500)).toBe(0);
    // Resumed at 2 MB/s
    expect(estimator.record(2_000_000, 3_000, 4_000)).toBeCloseTo(2_000_000, -2);
  });

  it("averages multiple chunks within the rolling window", () => {
    const estimator = new RollingSpeedEstimator(5_000);
    estimator.record(1_000_000, 10_000, 11_000);
    const speed = estimator.record(3_000_000, 11_000, 12_000);
    // 4 MB over 2 seconds = 2 MB/s
    expect(speed).toBeCloseTo(2_000_000, -2);
  });
});
