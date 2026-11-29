/** Pure helpers for the rendering benchmark (unit-tested; no DOM). */

/** Linear-interpolated percentile of an unsorted list. `p` in [0, 100]. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (Math.min(100, Math.max(0, p)) / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (rank - lo);
}

export const mean = (values: readonly number[]): number =>
  values.length === 0 ? Number.NaN : values.reduce((a, b) => a + b, 0) / values.length;

export interface FrameStats {
  readonly frames: number;
  /** Frames per second over the whole run (frames / total time). */
  readonly avgFps: number;
  readonly medianFps: number;
  /** "1% low": the frame rate the slowest 1% of frames dropped to. */
  readonly low1PctFps: number;
  readonly avgFrameMs: number;
  readonly p95FrameMs: number;
  readonly p99FrameMs: number;
  readonly maxFrameMs: number;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** `frameMs` are the gaps between consecutive animation frames. */
export function summarizeFrames(frameMs: readonly number[]): FrameStats {
  const total = frameMs.reduce((a, b) => a + b, 0);
  const avg = mean(frameMs);
  const p99 = percentile(frameMs, 99);
  return {
    frames: frameMs.length,
    avgFps: r2(total > 0 ? (frameMs.length * 1000) / total : 0),
    medianFps: r2(1000 / percentile(frameMs, 50)),
    low1PctFps: r2(1000 / p99),
    avgFrameMs: r2(avg),
    p95FrameMs: r2(percentile(frameMs, 95)),
    p99FrameMs: r2(p99),
    maxFrameMs: r2(frameMs.length ? Math.max(...frameMs) : Number.NaN),
  };
}

/** NFR-1: a fully framed house must orbit at 30 fps or better. */
export const TARGET_FPS = 30;

export type Verdict = 'pass' | 'marginal' | 'fail';

/** pass: average and 1%-low both meet the target; marginal: average does but dips below; fail: average misses. */
export function verdict(
  stats: Pick<FrameStats, 'avgFps' | 'low1PctFps'>,
  target = TARGET_FPS,
): Verdict {
  if (!(stats.avgFps >= target)) return 'fail';
  return stats.low1PctFps >= target ? 'pass' : 'marginal';
}
