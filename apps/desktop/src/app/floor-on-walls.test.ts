import { describe, expect, it } from 'vitest';
import type { Assembly, ProjectDocument } from '@homecad/core';
import { floorOnWalls, FLOOR_THICKNESS } from './floor-on-walls';

const wall = (id: string, x: number, y: number, yaw: number, length: number, z = 0): Assembly =>
  ({
    id,
    type: 'wall',
    host: { kind: 'site' },
    placement: {
      position: { x, y, z },
      rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
    },
    params: { length, height: 2400 },
  }) as unknown as Assembly;
const docOf = (...w: Assembly[]) =>
  ({ assemblies: Object.fromEntries(w.map((a) => [a.id, a])) }) as unknown as ProjectDocument;

describe('floorOnWalls', () => {
  it('follows four walls that close, at the top of the walls', () => {
    const d = docOf(
      wall('a', 1000, 1000, 0, 4000),
      wall('b', 5000, 1000, Math.PI / 2, 3000),
      wall('c', 5000, 4000, Math.PI, 4000),
      wall('d', 1000, 4000, -Math.PI / 2, 3000),
    );
    const f = floorOnWalls(d, ['a', 'b', 'c', 'd'])!;
    expect(f.outline).toHaveLength(4);
    expect(f.position.x).toBe(1000);
    expect(f.position.z).toBeCloseTo(2400 + FLOOR_THICKNESS);
    expect(Math.max(...f.outline.map((p) => p.x))).toBeCloseTo(4000);
    expect(Math.max(...f.outline.map((p) => p.y))).toBeCloseTo(3000);
  });
  it('boxes in walls that do not close, and ignores things that are not walls', () => {
    const d = docOf(wall('a', 0, 0, 0, 3000), wall('b', 0, 2000, 0, 3000));
    const f = floorOnWalls(d, ['a', 'b', 'nope'])!;
    expect(f.outline).toHaveLength(4);
    expect(floorOnWalls(d, ['nope'])).toBeNull();
  });
});
