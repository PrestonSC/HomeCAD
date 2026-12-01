import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
  type ProjectDocument,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { buildMaterialList } from './material-list';
import { ALL_NEW_WORK } from './scope';

const FT = 304.8;
const IN = 25.4;
const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const resolver = new CatalogResolver({ seed: bundledCatalogs() });

const base = createEmptyProject({ name: 'Room', ids, now: '2026-11-30T00:00:00Z' });
const phase = base.phases.find((p) => p.kind === 'new')!.id;
const asm = (
  type: string,
  params: Record<string, unknown>,
  over: Partial<Assembly> = {},
): Assembly =>
  ({
    id: ids(),
    type,
    typeVersion: 1,
    phaseCreatedId: phase,
    host: { kind: 'site' },
    placement: TRANSFORM_IDENTITY,
    params,
    relations: [],
    overrides: {},
    ...over,
  }) as Assembly;
const turn = (a: number) => ({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });

/** A 12' × 12' room, walls 8' high, a door and a window, a floor, counter-clockwise so the inside is on the left. */
function room(extra: (walls: Assembly[], floor: Assembly) => Assembly[]) {
  const L = 12 * FT;
  const layers = [{ kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' }];
  const w = (x: number, y: number, a: number) =>
    asm(
      'wall',
      { length: L, height: 8 * FT, layers },
      { placement: { position: { x, y, z: 0 }, rotation: turn(a) } },
    );
  const walls = [w(0, 0, 0), w(L, 0, Math.PI / 2), w(L, L, Math.PI), w(0, L, -Math.PI / 2)];
  const door = asm(
    'opening',
    { kind: 'door', offset: 3 * FT, roughWidth: 38 * IN, roughHeight: 82 * IN },
    { host: { kind: 'assembly', assemblyId: walls[0]!.id } },
  );
  const window = asm(
    'opening',
    {
      kind: 'window',
      offset: 6 * FT,
      sillHeight: 36 * IN,
      roughWidth: 36 * IN,
      roughHeight: 36 * IN,
    },
    { host: { kind: 'assembly', assemblyId: walls[1]!.id } },
  );
  const floor = asm('floor', {
    outline: {
      outer: [
        { x: 0, y: 0 },
        { x: L, y: 0 },
        { x: L, y: L },
        { x: 0, y: L },
      ],
    },
  });
  const all = [...walls, door, window, floor, ...extra(walls, floor)];
  const doc: ProjectDocument = {
    ...base,
    assemblies: Object.fromEntries(all.map((a) => [a.id, a])),
  };
  const result = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
  const list = buildMaterialList(doc, result.parts, resolver, ALL_NEW_WORK, {
    now: '2026-11-30T00:00:00Z',
  }).list;
  return { doc, result, list, walls, floor };
}

describe('12 ft × 12 ft room, 8 ft walls, a door and a window', () => {
  const paint = (walls: Assembly[]) =>
    asm('paint', {
      surfaces: walls.map((w) => `${w.id}#interior`),
      product: { item: 'paint.interior.eggshell', coats: 2 },
    });

  it('paints the walls less the openings, two coats', () => {
    const r = room((w) => [paint(w)]);
    // 4 × (12' × 8') = 384 sq ft, less 38" × 82" and 36" × 36" = 21.64 + 9 sq ft: 353.4 sq ft, twice
    const area = r.result.surfaces
      .filter((s) => s.id.endsWith('#interior') || /#interior\/\d/.test(s.id))
      .reduce((a, s) => a + s.area, 0);
    expect(area / (FT * FT)).toBeCloseTo(384 - (38 * 82) / 144 - 9, 1);
    const line = r.list.lines.find((l) => l.lineKey.startsWith('paint.interior.eggshell'))!;
    expect(line.netQuantity).toBeCloseTo((2 * area) / 37_161_216, 1); // gallons at 400 sq ft a coat
    expect(line.netQuantity).toBeGreaterThan(1.7);
    expect(line.netQuantity).toBeLessThan(1.9);
    expect(line.quantity).toBeGreaterThanOrEqual(2);
  });

  it('primer goes on first and is bought separately', () => {
    const r = room((w) => [
      asm('paint', {
        surfaces: w.map((x) => `${x.id}#interior`),
        primer: { item: 'paint.primer.interior', coats: 1 },
      }),
    ]);
    expect(r.list.lines.some((l) => l.lineKey.startsWith('paint.primer.interior'))).toBe(true);
  });

  it('a painted wall that is deleted is flagged, and the rest still paints', () => {
    const r = room((w) => [
      asm('paint', { surfaces: [...w.map((x) => `${x.id}#interior`), 'gone#interior'] }),
    ]);
    expect(r.result.diagnostics.map((d) => d.code)).toContain('FINISH_SURFACE_MISSING');
    expect(r.list.lines.some((l) => l.lineKey.startsWith('paint.interior.eggshell'))).toBe(true);
  });

  it('floors it with LVP planks: laid and cut, about 7 boxes with the cuts, and underlayment', () => {
    const r = room((_w, f) => [
      asm('flooring', { surfaces: [`${f.id}#top`], transitions: { lengths: [38 * IN] } }),
    ]);
    // every board is counted, the cut ones whole: 144 sq ft of 7 x 48 in planks with the cuts at the walls
    const box = r.list.lines.find((l) => l.lineKey.startsWith('flooring.lvp.oak-7x48'))!;
    expect(box.quantity).toBeGreaterThanOrEqual(7);
    expect(box.quantity).toBeLessThanOrEqual(10);
    expect(r.result.parts.filter((p) => p.id.includes('#plank/')).length).toBeGreaterThan(30);
    expect(r.list.lines.some((l) => l.lineKey.startsWith('flooring.underlayment.foam-3mm'))).toBe(
      true,
    );
    expect(r.list.lines.some((l) => l.lineKey.startsWith('flooring.transition.reducer'))).toBe(
      true,
    );
  });
});

describe('floor coverings by installation', () => {
  const floorWith = (params: Record<string, unknown>) =>
    room((_w, f) => [asm('flooring', { surfaces: [`${f.id}#top`], ...params })]);
  const keys = (r: ReturnType<typeof floorWith>) =>
    r.list.lines.map((l) => l.lineKey.split('|')[0]!);
  it('solid hardwood is nailed: cleat nails and rosin paper, no foam', () => {
    const r = floorWith({ product: 'flooring.hardwood.oak-red-3_25' });
    expect(keys(r)).toEqual(
      expect.arrayContaining([
        'flooring.hardwood.oak-red-3_25',
        'fastener.nail.flooring-cleat-2in',
        'flooring.underlayment.rosin-paper',
      ]),
    );
    expect(keys(r)).not.toContain('flooring.underlayment.foam-3mm');
  });
  it('vinyl plank that is glued down takes adhesive by the gallon, and none of the foam', () => {
    const r = floorWith({ product: 'flooring.lvp.walnut-6x36' });
    expect(keys(r)).toContain('flooring.adhesive.vinyl');
    expect(keys(r)).not.toContain('flooring.underlayment.foam-3mm');
  });
  it('laminate floats on foam; carpet is a slab with pad and tack strip', () => {
    expect(keys(floorWith({ product: 'flooring.laminate.oak-8mm' }))).toContain(
      'flooring.underlayment.foam-3mm',
    );
    const c = floorWith({ product: 'flooring.carpet.plush' });
    expect(keys(c)).toEqual(
      expect.arrayContaining([
        'flooring.carpet.plush',
        'flooring.carpet.pad-8lb',
        'flooring.tack-strip',
      ]),
    );
    expect(c.result.parts.some((p) => p.id.includes('#display/slab/'))).toBe(true);
  });
  it('herringbone and direction change the layout but not what is bought, much', () => {
    const a = floorWith({ product: 'flooring.laminate.oak-8mm', pattern: 'herringbone90' });
    const b = floorWith({ product: 'flooring.laminate.oak-8mm', direction: 90 });
    expect(a.result.parts.filter((p) => p.id.includes('#plank/')).length).toBeGreaterThan(30);
    expect(b.result.parts.filter((p) => p.id.includes('#plank/')).length).toBeGreaterThan(15);
  });
});

describe('trim and drywall finishing in the same room', () => {
  it('baseboard round the room, less the doorway, comes out as boards: 3 walls and two runs by the door', () => {
    const r = room((w) => [
      asm('trimRun', { surfaces: w.map((x) => `${x.id}#interior`), item: 'trim.baseboard-5_25' }),
    ]);
    const trim = r.result.parts.filter((p) => p.catalogItemId === 'trim.baseboard-5_25');
    expect(trim).toHaveLength(5);
    const total = trim.reduce((a, p) => a + (p.dims.kind === 'linear' ? p.dims.length : 0), 0);
    expect(total).toBeCloseTo(4 * 12 * FT - 38 * IN, 0);
    const line = r.list.lines.find((l) => l.lineKey.startsWith('trim.baseboard-5_25'))!;
    expect(line.netQuantity).toBeGreaterThan(2.7);
    // 4 boards of 16 ft hold three 12 ft runs, the 17" piece and the 89" piece
    expect(line.quantity).toBe(4);
  });

  it('wall drywall gets tape, compound and corner bead when it is asked for', () => {
    const L = 12 * FT;
    const layers = [{ kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' }];
    const w = (x: number, y: number, a: number) =>
      asm(
        'wall',
        { length: L, height: 8 * FT, layers, drywallFinish: { outsideCorners: 1 } },
        { placement: { position: { x, y, z: 0 }, rotation: turn(a) } },
      );
    const walls = [w(0, 0, 0), w(L, 0, Math.PI / 2), w(L, L, Math.PI), w(0, L, -Math.PI / 2)];
    const doc: ProjectDocument = {
      ...base,
      assemblies: Object.fromEntries(walls.map((a) => [a.id, a])),
    };
    const result = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
    const list = buildMaterialList(doc, result.parts, resolver, ALL_NEW_WORK, {
      now: '2026-11-30T00:00:00Z',
    }).list;
    const line = (k: string) => list.lines.find((l) => l.lineKey.startsWith(k));
    // 4 walls × 96 sq ft = 384 sq ft of drywall: well under a roll and a bucket (1000 sq ft each)
    expect(line('drywall.tape.paper-250')!.netQuantity).toBeCloseTo(384 / 1000, 1);
    expect(line('drywall.compound.all-purpose')!.quantity).toBe(1);
    // four outside corners, 8 ft each: 4 pieces of 8 ft bead
    expect(line('drywall.cornerbead.metal-8ft')!.netQuantity).toBeCloseTo(4, 3);
  });
});
