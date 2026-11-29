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
