import { describe, expect, it } from 'vitest';
import { boxEdges, cross } from './preview-layer';

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

describe('boxEdges', () => {
  it('a box has 12 edges', () => {
    const out: number[] = [];
    boxEdges(I, { x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 3 }, out);
    expect(out).toHaveLength(12 * 6);
  });
  it('every edge is axis-aligned and as long as the box side', () => {
    const out: number[] = [];
    boxEdges(I, { x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 3 }, out);
    const lengths: number[] = [];
    for (let i = 0; i < out.length; i += 6)
      lengths.push(
        Math.hypot(out[i + 3]! - out[i]!, out[i + 4]! - out[i + 1]!, out[i + 5]! - out[i + 2]!),
      );
    expect(lengths.sort()).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
  });
  it('follows the matrix', () => {
    const out: number[] = [];
    const translated = [...I];
    translated[12] = 10;
    boxEdges(translated, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, out);
    expect(Math.min(...out.filter((_, i) => i % 3 === 0))).toBe(10);
  });
});

describe('cross', () => {
  it('has three segments centred on the point', () => {
    const out: number[] = [];
    cross({ x: 5, y: 5, z: 5 }, 2, out);
    expect(out).toHaveLength(18);
    expect(out.slice(0, 6)).toEqual([3, 5, 5, 7, 5, 5]);
  });
});
