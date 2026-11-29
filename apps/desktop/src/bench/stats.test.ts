import { describe, expect, it } from 'vitest';
import { mean, percentile, summarizeFrames, TARGET_FPS, verdict } from './stats';

describe('percentile', () => {
  it.each([
    [[1, 2, 3, 4, 5], 0, 1],
    [[1, 2, 3, 4, 5], 50, 3],
    [[1, 2, 3, 4, 5], 100, 5],
    [[1, 2, 3, 4], 50, 2.5],
    [[10], 99, 10],
    [[5, 1, 4, 2, 3], 25, 2], // order does not matter
    [[1, 2, 3], 150, 3], // clamped
    [[1, 2, 3], -5, 1],
  ])('%j p%d = %d', (values, p, expected) => {
    expect(percentile(values, p)).toBeCloseTo(expected, 9);
  });
  it('is NaN for no data', () => {
    expect(percentile([], 50)).toBeNaN();
    expect(mean([])).toBeNaN();
  });
  it('does not reorder its input', () => {
    const v = [3, 1, 2];
    percentile(v, 50);
    expect(v).toEqual([3, 1, 2]);
  });
});

describe('summarizeFrames', () => {
  it('steady 60 fps', () => {
    const s = summarizeFrames(Array(120).fill(1000 / 60));
    expect(s).toMatchObject({ frames: 120, avgFps: 60, medianFps: 60, low1PctFps: 60 });
    expect(s.avgFrameMs).toBeCloseTo(16.67, 2);
  });
  it('exposes stutter that the average hides', () => {
    // 97 smooth frames and 3 half-second hitches
    const frames = [...Array(97).fill(10), 500, 500, 500];
    const s = summarizeFrames(frames);
    expect(s.avgFps).toBeGreaterThan(30); // 100 frames in 1.97 s
    expect(s.low1PctFps).toBeLessThan(3);
    expect(s.maxFrameMs).toBe(500);
    expect(s.p99FrameMs).toBe(500);
  });
  it('handles an empty run', () => {
    const s = summarizeFrames([]);
    expect(s.frames).toBe(0);
    expect(s.avgFps).toBe(0);
  });
});

describe('verdict', () => {
  it('passes when average and 1% low meet the NFR-1 target', () => {
    expect(verdict({ avgFps: 60, low1PctFps: 45 })).toBe('pass');
    expect(verdict({ avgFps: TARGET_FPS, low1PctFps: TARGET_FPS })).toBe('pass');
  });
  it('is marginal when the average is fine but it dips below', () => {
    expect(verdict({ avgFps: 50, low1PctFps: 12 })).toBe('marginal');
  });
  it('fails when the average misses (or is not a number)', () => {
    expect(verdict({ avgFps: 29.9, low1PctFps: 29.9 })).toBe('fail');
    expect(verdict({ avgFps: Number.NaN, low1PctFps: 60 })).toBe('fail');
  });
  it('accepts a custom target', () => {
    expect(verdict({ avgFps: 45, low1PctFps: 40 }, 60)).toBe('fail');
  });
});
