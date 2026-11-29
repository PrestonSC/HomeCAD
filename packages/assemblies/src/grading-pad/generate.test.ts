import { createTerrain } from '@homecad/site';
import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { gradingPadDefinition } from './generate';

const FT = 304.8;
const CUYD = 764_554_857.984;
const pad = (w: number, h: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
});

const make = (
  params: Record<string, unknown>,
  site: Parameters<ReturnType<typeof project>['resolve']>[0],
) => {
  const p = project([gradingPadDefinition as never]);
  const id = p.addAssembly('gradingPad', params);
  return { id, r: p.resolve(site) };
};

describe('grading pad', () => {
  it('golden: a 10 × 10 ft pad cut 1 ft into flat ground removes 3.70 cu yd and buys no fill', () => {
    const { r } = make(
      { outline: pad(10 * FT, 10 * FT), elevation: -FT },
      { site: createTerrain({ kind: 'flat', elevation: 0 }) },
    );
    expect(r.parts).toEqual([]);
    const cut = r.diagnostics.find((d) => d.code === 'GRADING_CUT')!;
    expect(cut.message).toContain('3.7 cu yd');
  });

  it('raising a pad on flat ground buys fill dirt', () => {
    const { r } = make(
      { outline: pad(10 * FT, 10 * FT), elevation: FT },
      { site: createTerrain({ kind: 'flat', elevation: 0 }) },
    );
    expect(r.parts).toHaveLength(1);
    expect(r.parts[0]!.catalogItemId).toBe('aggregate.fill-dirt');
    const v = (r.parts[0]!.dims as { volume: { mm3: number } }).volume.mm3;
    expect(v / CUYD).toBeCloseTo(3.7, 2);
  });

  it('works out the footprint for the plan and for setback checks', () => {
    const { id, r } = make(
      { outline: pad(3000, 2000) },
      { site: createTerrain({ kind: 'flat', elevation: 0 }) },
    );
    expect(r.outputs.get(id)!.footprint!.outer).toHaveLength(4);
  });
});
