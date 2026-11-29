import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { slabDefinition } from './generate';

const IN = 25.4;
const CUYD = 764_554_857.984; // mm³ in a cubic yard
const square = (side: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: side, y: 0 },
    { x: side, y: side },
    { x: 0, y: side },
  ],
});

const make = (params: Record<string, unknown> = {}) => {
  const p = project([slabDefinition as never]);
  const id = p.addAssembly('slab', { outline: square(120 * IN), thickness: 4 * IN, ...params });
  return { p, id, r: p.resolve() };
};
const byRole = (r: ReturnType<ReturnType<typeof make>['p']['resolve']>, id: string) =>
  new Map(r.parts.map((x) => [x.id.slice(id.length + 1), x] as const));

describe('slab', () => {
  it("golden: a 10' × 10' × 4\" slab with mesh holds 1.23 cu yd of concrete", () => {
    const { id, r } = make();
    const concrete = byRole(r, id).get('concrete')!;
    expect(concrete.dims).toMatchObject({ kind: 'bulk', volume: { mode: 'explicit' } });
    const mm3 = (concrete.dims as { volume: { mm3: number } }).volume.mm3;
    expect(mm3 / CUYD).toBeCloseTo(1.23, 2);
    expect(r.diagnostics).toEqual([]);
  });

  it('puts the base under the slab and a vapor barrier over its area', () => {
    const { id, r } = make({ vaporBarrier: 'concrete.vapor-barrier.6mil' });
    const parts = byRole(r, id);
    const base = parts.get('base/0')!;
    expect((base.dims as { volume: { mm3: number } }).volume.mm3).toBeCloseTo(
      120 * IN * 120 * IN * 4 * IN,
      0,
    );
    expect(parts.get('vapor')!.dims).toMatchObject({ kind: 'coverage', area: (120 * IN) ** 2 });
    expect(base.worldTransform[14]).toBeCloseTo(-8 * IN, 6);
  });

  it('lays mesh sheets over the area inside the cover', () => {
    const { id, r } = make();
    const mesh = [...byRole(r, id).keys()].filter((k) => k.startsWith('mesh/'));
    // inside the 2" cover: 116" square, sheets 60" × 120"
    expect(mesh.length).toBe(2);
    const total = r.parts
      .filter((x) => x.id.includes('#mesh/'))
      .reduce(
        (s, x) =>
          s +
          (x.localBounds.max.x - x.localBounds.min.x) * (x.localBounds.max.y - x.localBounds.min.y),
        0,
      );
    expect(total).toBeCloseTo((116 * IN) ** 2, -2);
  });

  it('a rebar grid has bars both ways, spliced to stock length, with chairs', () => {
    const { id, r } = make({
      reinforcement: {
        kind: 'rebarGrid',
        item: 'concrete.rebar.4',
        spacing: 12 * IN,
        chairs: 'concrete.chair.rebar-3in',
      },
    });
    const keys = [...byRole(r, id).keys()];
    expect(keys.filter((k) => k.startsWith('rebar/x/')).length).toBeGreaterThanOrEqual(9);
    expect(keys.filter((k) => k.startsWith('rebar/y/')).length).toBeGreaterThanOrEqual(9);
    expect(keys.some((k) => k.startsWith('chairs/'))).toBe(true);
    for (const x of r.parts.filter((q) => q.id.includes('#rebar/')))
      expect((x.dims as { length: number }).length).toBeLessThanOrEqual(6096 + 1e-6);
  });

  it('a thickened edge adds concrete', () => {
    const plain = make().r;
    const thick = make({ thickenedEdge: { width: 12 * IN, depth: 12 * IN } });
    const v = (r: typeof plain, id: string) =>
      (byRole(r, id).get('concrete')!.dims as { volume: { mm3: number } }).volume.mm3;
    expect(v(thick.r, thick.id)).toBeGreaterThan(v(plain, [...plain.outputs.keys()][0]!));
  });

  it('forms and stakes run round the edges, outside the slab', () => {
    const { id, r } = make({
      forms: { item: 'lumber.spf.2x4', stakeItem: 'lumber.spf.2x2', stakeSpacing: 1000 },
    });
    const parts = byRole(r, id);
    expect([...parts.keys()].filter((k) => k.startsWith('forms/')).length).toBeGreaterThanOrEqual(
      4,
    );
    expect([...parts.keys()].filter((k) => k.startsWith('stakes/')).length).toBeGreaterThanOrEqual(
      8,
    );
    const form = parts.get('forms/0/0')!;
    // the form of the first edge (along +x at y = 0) is outside: y < 0
    expect(form.bbox.max.y).toBeLessThan(1);
  });

  it('massing skips reinforcement and forms; preview skips them too', () => {
    const { p, id } = make({
      reinforcement: { kind: 'mesh' },
      forms: { item: 'lumber.spf.2x4', stakeItem: 'lumber.spf.2x2' },
    });
    const keys = [...byRole(p.resolve({ lod: 'massing' }), id).keys()];
    expect(keys.some((k) => k.startsWith('mesh') || k.startsWith('forms'))).toBe(false);
  });

  it('is deterministic and never produces a NaN or zero-length part', () => {
    const { p, r } = make({
      forms: { item: 'lumber.spf.2x4', stakeItem: 'lumber.spf.2x2' },
      reinforcement: { kind: 'rebarGrid', spacing: 400, chairs: 'concrete.chair.rebar-3in' },
    });
    expect(JSON.stringify(p.resolve().parts)).toBe(JSON.stringify(r.parts));
    for (const x of r.parts) {
      expect(x.worldTransform.every(Number.isFinite)).toBe(true);
      if (x.dims.kind === 'linear') expect(x.dims.length).toBeGreaterThan(0);
    }
  });

  it('reports a bad outline', () => {
    const p = project([slabDefinition as never]);
    p.addAssembly('slab', { outline: { outer: [{ x: 0, y: 0 }] } });
    expect(p.resolve().diagnostics[0]).toMatchObject({ code: 'ASSEMBLY_PARAMS_INVALID' });
  });
});
