import { describe, expect, it } from 'vitest';
import type { CatalogItem, Part } from '@homecad/core';
import { baseIdOf, fastenerInstances } from './fasteners';
import { resolvePart } from './resolved-part';

const screw = {
  id: 'fastener.screw.x',
  kind: 'unit',
  unit: { size: { x: 5, y: 5, z: 60 } },
  variants: [],
} as unknown as CatalogItem;
const board = {
  id: 'lumber.x',
  kind: 'linear',
  profile: { type: 'rect', width: 140, thickness: 25 },
  variants: [],
} as unknown as CatalogItem;
const lookup = (id: string) => (id === screw.id ? screw : id === board.id ? board : undefined);

const part = (rules: unknown[], extra: Partial<Part> = {}) =>
  resolvePart(
    {
      id: 'P1',
      phaseCreatedId: 'ph',
      catalogItemId: board.id,
      transform: { position: { x: 1000, y: 0, z: 500 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      dims: { kind: 'linear', length: 1000 },
      ops: [],
      fastening: { rules },
      ...extra,
    } as Part,
    board,
  );

describe('fastener instances', () => {
  it('a count rule gives that many screws, in two rows down the board, on its top face', () => {
    const f = fastenerInstances(
      part([{ catalogItemId: screw.id, pattern: 'count', value: 6 }]),
      lookup,
    );
    expect(f).toHaveLength(6);
    expect(f.map((x) => x.id)[0]).toBe('P1~f0.0');
    const xs = new Set(f.map((x) => Math.round(x.worldTransform[12]! - 1000)));
    expect(xs.size).toBe(3);
    const ys = new Set(f.map((x) => Math.round(x.worldTransform[13]!)));
    expect(ys.size).toBe(2);
    // the head is at the top face (z = 500 + 12.5)
    expect(f[0]!.bbox.max.z).toBeCloseTo(500 + 12.5 + 2, 3);
    expect(f.every((x) => x.drawn && x.dims.kind === 'unit' && x.source === 'generated')).toBe(
      true,
    );
  });

  it('perInch counts along the length, perJoint puts two in a board, and a limit is kept', () => {
    expect(
      fastenerInstances(
        part([{ catalogItemId: screw.id, pattern: 'perInch', value: 0.25 }]),
        lookup,
      ),
    ).toHaveLength(Math.round(0.25 * (1000 / 25.4)));
    expect(
      fastenerInstances(part([{ catalogItemId: screw.id, pattern: 'perJoint', value: 3 }]), lookup),
    ).toHaveLength(6);
    expect(
      fastenerInstances(
        part([{ catalogItemId: screw.id, pattern: 'count', value: 5000 }]),
        lookup,
        50,
      ),
    ).toHaveLength(50);
  });

  it('follows the part when it is turned', () => {
    const turned = part([{ catalogItemId: screw.id, pattern: 'count', value: 2 }], {
      transform: {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 },
      },
    });
    const f = fastenerInstances(turned, lookup);
    // the board now runs along +y
    expect(Math.abs(f[0]!.worldTransform[13]!)).toBeGreaterThan(100);
  });

  it('skips fasteners it cannot draw and parts with no rules, and finds the part behind an instance', () => {
    expect(
      fastenerInstances(part([{ catalogItemId: 'nope', pattern: 'count', value: 3 }]), lookup),
    ).toEqual([]);
    expect(fastenerInstances(part([]), lookup)).toEqual([]);
    expect(baseIdOf('A#joists/0~f0.3')).toBe('A#joists/0');
    expect(baseIdOf('plain')).toBe('plain');
  });
});

describe('drywall screw pattern', () => {
  it('spaces edge screws 8 in apart and field screws 16 in (walls) or 12 in (ceilings)', async () => {
    const { drywallScrewSpots } = await import('./fasteners');
    const wall = drywallScrewSpots(1219.2, 2438.4, 16);
    const ceiling = drywallScrewSpots(1219.2, 2438.4, 12);
    expect(wall.length).toBeGreaterThan(40);
    expect(wall.length / 32).toBeCloseTo(1.4, 0);
    expect(ceiling.length).toBeGreaterThan(wall.length);
    const xs = [...new Set(wall.map(([x]) => Math.round(x)))].sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(-1219.2 / 2 + 9.5, 0);
    // no two screws closer than a few inches
    for (const [i, a] of wall.entries())
      for (const b of wall.slice(i + 1))
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(60);
  });
});
