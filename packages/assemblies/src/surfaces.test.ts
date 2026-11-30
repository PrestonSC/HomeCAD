import { transformPoint, TRANSFORM_IDENTITY } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { ceilingDefinition } from './ceiling/generate';
import { floorDefinition } from './floor/generate';
import { openingDefinition } from './opening/generate';
import { project } from './test-fixtures';
import { wallDefinition } from './wall/generate';

const FT = 304.8;
const IN = 25.4;
const sq = (w: number, h = w) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
});

describe('wall surfaces', () => {
  const layers = [
    { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
    { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
  ];
  const make = (openings: Array<Record<string, unknown>> = []) => {
    const p = project([wallDefinition as never, openingDefinition as never]);
    const id = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT, layers });
    for (const o of openings)
      p.addAssembly('opening', o, { host: { kind: 'assembly', assemblyId: id } });
    const r = p.resolve();
    return { r, id, find: (s: string) => r.surfaces.find((x) => x.id === `${id}#${s}`)! };
  };
  it('has an interior and an exterior face, each the wall’s length by its height', () => {
    const m = make();
    expect(m.find('interior').area).toBeCloseTo(12 * 8 * FT * FT, -2);
    expect(m.find('exterior').area).toBeCloseTo(12 * 8 * FT * FT, -2);
    expect(m.find('interior').kind).toBe('wall');
  });
  it('takes the openings out of both faces', () => {
    const m = make([
      { kind: 'door', offset: 3 * FT, roughWidth: 38 * IN, roughHeight: 82 * IN },
      {
        kind: 'window',
        offset: 8 * FT,
        sillHeight: 36 * IN,
        roughWidth: 36 * IN,
        roughHeight: 36 * IN,
      },
    ]);
    const full = 12 * 8 * FT * FT;
    const holes = 38 * IN * 82 * IN + 36 * IN * 36 * IN;
    expect(m.find('interior').area).toBeCloseTo(full - holes, -2);
    expect(m.find('exterior').area).toBeCloseTo(full - holes, -2);
  });
  it('the interior face looks into the room (+y) and the exterior out (−y), a layer off the studs', () => {
    const m = make();
    const normal = (id: string) => {
      const w = m.find(id).world;
      const o = transformPoint(w, { x: 0, y: 0, z: 0 });
      const n = transformPoint(w, { x: 0, y: 0, z: 1 });
      return { dx: n.x - o.x, dy: n.y - o.y, dz: n.z - o.z, y: o.y };
    };
    expect(normal('interior').dy).toBeCloseTo(1);
    expect(normal('exterior').dy).toBeCloseTo(-1);
    // 2x4 stud is 3.5" deep: the face is 1.75" + the drywall (1/2") from the centre line
    expect(normal('interior').y).toBeCloseTo(1.75 * IN + 12.7, 1);
    expect(normal('exterior').y).toBeCloseTo(-(1.75 * IN + 11.1125), 1);
  });
  it('a door that reaches the floor makes one face, not two', () => {
    const m = make([{ kind: 'door', offset: 6 * FT, roughWidth: 38 * IN, roughHeight: 82 * IN }]);
    expect(m.r.surfaces.filter((s) => s.id.startsWith(`${m.id}#interior`))).toHaveLength(1);
  });
});

describe('floor and ceiling surfaces', () => {
  it('a floor offers its top, facing up', () => {
    const p = project([floorDefinition as never]);
    const id = p.addAssembly('floor', { outline: sq(12 * FT) });
    const s = p.resolve().surfaces.find((x) => x.id === `${id}#top`)!;
    expect(s.area).toBeCloseTo(144 * FT * FT, -2);
    const n = transformPoint(s.world, { x: 0, y: 0, z: 1 });
    expect(n.z - transformPoint(s.world, { x: 0, y: 0, z: 0 }).z).toBeCloseTo(1);
    expect(s.kind).toBe('floor');
  });
  it('a ceiling offers its underside, facing down, with the same area', () => {
    const p = project([ceilingDefinition as never]);
    const id = p.addAssembly('ceiling', { outline: sq(12 * FT) });
    const s = p.resolve().surfaces.find((x) => x.id === `${id}#bottom`)!;
    expect(s.area).toBeCloseTo(144 * FT * FT, -2);
    const n = transformPoint(s.world, { x: 0, y: 0, z: 1 });
    expect(n.z - transformPoint(s.world, { x: 0, y: 0, z: 0 }).z).toBeCloseTo(-1);
    void TRANSFORM_IDENTITY;
  });
});
