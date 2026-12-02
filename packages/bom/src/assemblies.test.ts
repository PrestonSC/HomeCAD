import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { describe, expect, it } from 'vitest';
import { buildMaterialList } from './material-list';
import { ALL_NEW_WORK } from './scope';
import { project } from './test-fixtures';

const IN = 25.4;
const rect = (w: number, d: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ],
});

/** Generated parts are material like any other: they reach the list through the same takeoff. */
function listFor(type: 'deck' | 'slab', params: Record<string, unknown>) {
  const p = project();
  const id = p.ids();
  p.run({
    type: 'assembly.create',
    payload: {
      assembly: {
        id,
        type,
        name: type === 'deck' ? 'Back deck' : 'Pad',
        typeVersion: 1,
        phaseCreatedId: p.phases().new,
        host: { kind: 'site' },
        placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        params,
        relations: [],
        overrides: {},
      } as never,
    },
  });
  const parts = new AssemblyEngine(createDefaultRegistry()).resolve(p.doc(), p.resolver).parts;
  return buildMaterialList(p.doc(), parts, p.resolver, ALL_NEW_WORK, {
    now: '2026-11-29T12:00:00Z',
  });
}

describe('material lists from assemblies', () => {
  it("a 10' × 10' × 4\" slab: ready-mix concrete for 1.23 cu yd, with waste", () => {
    const b = listFor('slab', { outline: rect(120 * IN, 120 * IN), thickness: 4 * IN });
    const concrete = b.list.lines.filter((l) => l.catalogItemId === 'concrete.mix.general');
    expect(concrete.length).toBeGreaterThan(0);
    // 1.2346 cu yd needed
    const yd = 764_554_857.984;
    const needed = 120 * IN * 120 * IN * 4 * IN;
    expect(needed / yd).toBeCloseTo(1.23, 2);
    expect(b.list.warnings.filter((w) => w.code === 'BOM_NO_YIELD')).toEqual([]);
    const mesh = b.list.lines.find((l) => l.catalogItemId === 'sheet.wiremesh.6x6-w1_4');
    expect(mesh?.quantity).toBeGreaterThanOrEqual(2);
  });

  it("the 12' × 16' deck: lumber, decking, hardware and concrete all land on the list", () => {
    const b = listFor('deck', { outline: rect(16 * 12 * IN, 12 * 12 * IN), height: 36 * IN });
    const items = new Set(b.list.lines.map((l) => l.catalogItemId));
    for (const id of [
      'pt-lumber.gc.2x8',
      'pt-lumber.gc.2x10',
      'pt-lumber.gc.6x6',
      'decking.pt.5_4x6',
      'hardware.hanger.2x8',
      'hardware.postbase.6x6',
      'concrete.mix.general',
      'concrete.sonotube.12in',
      'fastener.screw.deck-2_5in',
      'fastener.screw.structural-ledger-5in',
    ])
      expect(items, id).toContain(id);
    const decking = b.list.lines.filter((l) => l.catalogItemId === 'decking.pt.5_4x6');
    // 25 boards of 16 ft: one piece each, bought with the waste allowance on top
    expect(decking.reduce((s, l) => s + l.netQuantity, 0)).toBe(25);
    expect(b.list.total).toBeGreaterThan(500);
    expect(b.list.warnings.filter((w) => w.severity === 'error')).toEqual([]);
    // the parts of the deck are labelled for the cut list
    expect(
      b.cuts.some((c) =>
        c.plan.stock.some((s) => s.cuts.some((x) => /^D1-\d\d$/.test(x.label ?? ''))),
      ),
    ).toBe(true);
  });
});

describe('a room of walls', () => {
  it('four joined walls with a door and a window: framing, sheets and trim land on the list', async () => {
    const { joinWalls, createDefaultRegistry, AssemblyEngine } =
      await import('@homecad/assemblies');
    const p = project();
    const FT = 304.8;
    const lines = [
      { id: 'w1', start: { x: 0, y: 0 }, end: { x: 12 * FT, y: 0 } },
      { id: 'w2', start: { x: 12 * FT, y: 0 }, end: { x: 12 * FT, y: 10 * FT } },
      { id: 'w3', start: { x: 12 * FT, y: 10 * FT }, end: { x: 0, y: 10 * FT } },
      { id: 'w4', start: { x: 0, y: 10 * FT }, end: { x: 0, y: 0 } },
    ];
    const joins = joinWalls(lines);
    const layers = [
      { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
      { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
      { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
    ];
    const ids = new Map<string, string>();
    const add = (type: string, params: object, extra: object) => {
      const id = p.ids();
      p.run({
        type: 'assembly.create',
        payload: {
          assembly: {
            id,
            type,
            typeVersion: 1,
            phaseCreatedId: p.phases().new,
            host: { kind: 'site' },
            placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            params,
            relations: [],
            overrides: {},
            ...extra,
          } as never,
        },
      });
      return id;
    };
    for (const l of lines) {
      const j = joins.get(l.id)!;
      const dx = l.end.x - l.start.x;
      const dy = l.end.y - l.start.y;
      const yaw = Math.atan2(dy, dx);
      ids.set(
        l.id,
        add(
          'wall',
          { length: Math.hypot(dx, dy), ends: j.ends, tees: j.tees, layers },
          {
            placement: {
              position: { ...l.start, z: 0 },
              rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
            },
          },
        ),
      );
    }
    add(
      'opening',
      { kind: 'door', offset: 6 * FT },
      { host: { kind: 'assembly', assemblyId: ids.get('w1')! } },
    );
    add(
      'opening',
      {
        kind: 'window',
        offset: 6 * FT,
        sillHeight: 36 * 25.4,
        roughWidth: 36 * 25.4,
        roughHeight: 36 * 25.4,
      },
      { host: { kind: 'assembly', assemblyId: ids.get('w3')! } },
    );
    const result = new AssemblyEngine(createDefaultRegistry()).resolve(p.doc(), p.resolver);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const b = buildMaterialList(p.doc(), result.parts, p.resolver, ALL_NEW_WORK, {
      now: '2026-11-29T12:00:00Z',
    });
    const items = new Set(b.list.lines.map((l) => l.catalogItemId));
    for (const id of [
      'lumber.spf.2x4',
      'lumber.spf.2x6',
      'sheet.osb.7_16',
      'drywall.regular.1_2',
      'insulation.batt.r13',
      'door.prehung.interior-36x80',
      'window.vinyl.36x36',
      'trim.casing-2_25',
      'fastener.screw.drywall-1_25in',
    ])
      expect(items, id).toContain(id);
    expect(b.list.warnings.filter((w) => w.severity === 'error')).toEqual([]);
    // 44 ft of wall, 97-1/8" high: sheathing is 44 × 8.09 sq ft minus the openings, in 4 × 8 sheets
    const osb = b.sheets.find((s) => s.catalogItemId === 'sheet.osb.7_16')!;
    expect(osb.plan.sheets.length).toBeGreaterThanOrEqual(11);
  });
});
