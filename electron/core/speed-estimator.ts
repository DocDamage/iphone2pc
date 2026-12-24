export interface SpeedSample {
  startedAt: number;
  finishedAt: number;
  bytes: number;
}

/**
 * Estimates recent transfer throughput over a sliding time window so paused
 * intervals or early slowdowns do not skew live speed and ETA calculations.
 */
export class RollingSpeedEstimator {
  private readonly samples: SpeedSample[] = [];

  constructor(private readonly windowMs = 5_000) {}

  record(bytes: number, startedAt: number, finishedAt = Date.now()): number {
    if (bytes <= 0) return this.bytesPerSecond(finishedAt);
    const safeStart = Math.min(startedAt, finishedAt);
    this.samples.push({ startedAt: safeStart, finishedAt, bytes });
    this.prune(finishedAt);
    return this.bytesPerSecond(finishedAt);
  }

  bytesPerSecond(now = Date.now()): number {
    this.prune(now);
    if (!this.samples.length) return 0;
    let totalBytes = 0;
    let windowStart = this.samples[0].startedAt;
    let windowEnd = this.samples[0].finishedAt;
    for (const sample of this.samples) {
      totalBytes += sample.bytes;
      if (sample.startedAt < windowStart) windowStart = sample.startedAt;
      if (sample.finishedAt > windowEnd) windowEnd = sample.finishedAt;
    }
    const clampedStart = Math.max(windowStart, now - this.windowMs);
    const elapsedSeconds = Math.max(0.001, (windowEnd - clampedStart) / 1_000);
    return totalBytes / elapsedSeconds;
  }

  reset(): void {
    this.samples.length = 0;
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].finishedAt < cutoff) {
      this.samples.shift();
    }
  }
}
