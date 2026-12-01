import { describe, expect, it } from 'vitest';
import { floorTrussMembers, TRUSS_TYPES, trussMembers, type TrussMember } from './truss';

const FT = 304.8;
const base = { span: 28 * FT, pitch: 6, chord: 88.9, overhang: 304.8 };

/** Distance from a point to a segment. */
const toSeg = (p: { y: number; z: number }, m: TrussMember): number => {
  const dy = m.b.y - m.a.y;
  const dz = m.b.z - m.a.z;
  const t = Math.max(
    0,
    Math.min(1, ((p.y - m.a.y) * dy + (p.z - m.a.z) * dz) / (dy * dy + dz * dz || 1)),
  );
  return Math.hypot(m.a.y + dy * t - p.y, m.a.z + dz * t - p.z);
};

describe('roof truss layouts', () => {
  for (const type of TRUSS_TYPES) {
    it(`${type}: has chords, and every web ends on a chord or another web`, () => {
      const ms = trussMembers({ type, ...base });
      expect(ms.some((m) => m.role === 'top')).toBe(true);
      expect(ms.some((m) => m.role === 'bottom')).toBe(true);
      const others = (self: TrussMember) => ms.filter((m) => m !== self);
      for (const w of ms.filter((m) => m.role === 'web'))
        for (const end of [w.a, w.b])
          expect(Math.min(...others(w).map((m) => toSeg(end, m))), `${type} web end`).toBeLessThan(
            2,
          );
    });
  }
  it('a fink is the W: four webs, and a gable rises to the middle of the span', () => {
    const f = trussMembers({ type: 'fink', ...base });
    expect(f.filter((m) => m.role === 'web')).toHaveLength(4);
    const tops = f.filter((m) => m.role === 'top');
    const peak = Math.max(...tops.flatMap((m) => [m.a.z, m.b.z]));
    // 6/12 over a 14 ft half span is 7 ft of rise, plus the chord
    expect(peak).toBeGreaterThan(7 * FT);
    expect(peak).toBeLessThan(7 * FT + 200);
    // the top chord runs past the plate by the overhang
    expect(Math.min(...tops.flatMap((m) => [m.a.y, m.b.y]))).toBeCloseTo(-304.8, 3);
  });
  it('a scissor truss has a bottom chord that rises to the middle; an attic truss has a flat floor and a ceiling tie', () => {
    const s = trussMembers({ type: 'scissor', ...base }).filter((m) => m.role === 'bottom');
    expect(Math.max(...s.flatMap((m) => [m.a.z, m.b.z]))).toBeGreaterThan(2 * FT);
    const a = trussMembers({ type: 'attic', ...base, pitch: 12 });
    expect(a.filter((m) => m.role === 'bottom').every((m) => m.a.z === m.b.z)).toBe(true);
    expect(a.some((m) => m.role === 'web' && m.a.z === m.b.z && m.a.z > 1500)).toBe(true);
  });
  it('a mono truss rises to its high end, with a vertical there', () => {
    const m = trussMembers({ type: 'mono', ...base });
    const top = m.find((x) => x.role === 'top')!;
    expect(top.b.z).toBeGreaterThan(top.a.z + 5 * FT);
    expect(m.some((x) => x.role === 'web' && x.a.y === x.b.y)).toBe(true);
  });
});

describe('floor truss layout', () => {
  it('two chords, a vertical at each end, and a zigzag of webs between', () => {
    const ms = floorTrussMembers(16 * FT, 14 * 25.4, 89);
    expect(ms.filter((m) => m.role === 'top')).toHaveLength(1);
    expect(ms.filter((m) => m.role === 'bottom')).toHaveLength(1);
    const webs = ms.filter((m) => m.role === 'web');
    expect(webs.length).toBeGreaterThan(10);
    expect(webs.filter((m) => m.a.y === m.b.y)).toHaveLength(2);
  });
});
