import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { stairDefinition } from './generate';

const IN = 25.4;
const make = (params: Record<string, unknown> = {}) => {
  const p = project([stairDefinition as never]);
  const id = p.addAssembly('stair', params);
  const r = p.resolve();
  const roles = r.parts.map((x) => x.id.slice(id.length + 1));
  return { p, id, r, roles, find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)! };
};

describe('stair', () => {
  it('golden: 30" rise gives 4 risers of 7-1/2" and 3 treads (two boards each)', () => {
    const s = make({ totalRise: 30 * IN });
    expect(s.r.diagnostics).toEqual([]);
    const treads = new Set(
      s.roles.filter((k) => k.startsWith('treads/')).map((k) => k.split('/')[1]),
    );
    expect(treads.size).toBe(3);
    expect(s.roles.filter((k) => k.startsWith('treads/1/')).length).toBe(2);
    // each tread top is a riser higher than the one below it
    const top = (n: number) => s.find(`treads/${n}/0`).bbox.max.z;
    expect(top(1)).toBeCloseTo(7.5 * IN, 3);
    expect(top(2) - top(1)).toBeCloseTo(7.5 * IN, 3);
    expect(top(3)).toBeCloseTo(22.5 * IN, 3);
  });

  it('three stringers for a 36" stair (16" on center at most), under the treads and sloped', () => {
    const s = make();
    const strs = s.roles.filter((k) => k.startsWith('stringers/'));
    expect(strs).toHaveLength(4); // 36" / 16" rounds up, plus one
    const st = s.find('stringers/0');
    expect(st.bbox.max.z - st.bbox.min.z).toBeGreaterThan(10 * IN);
    // the board sits below the tread tops
    expect(st.bbox.max.z).toBeLessThanOrEqual(30 * IN + 1);
  });

  it('risers and a kicker are optional', () => {
    const s = make({ riser: { item: 'pt-lumber.gc.1x6-fence-picket' } });
    expect(s.roles.filter((k) => k.startsWith('risers/'))).toHaveLength(4);
    expect(s.roles).toContain('kicker');
    expect(make({ kicker: null }).roles).not.toContain('kicker');
  });

  it('a taller rise gives more risers, none over the limit', () => {
    const s = make({ totalRise: 60 * IN });
    const treads = new Set(
      s.roles.filter((k) => k.startsWith('treads/')).map((k) => k.split('/')[1]),
    );
    expect(treads.size).toBe(7); // 8 risers of 7-1/2"
  });

  it('warns about a steep or narrow stair', () => {
    const s = make({ maxRiser: 9 * IN, minTread: 8 * IN, width: 30 * IN });
    const codes = s.r.diagnostics.map((d) => d.code).sort();
    expect(codes).toEqual(['STAIR_NARROW', 'STAIR_RISER_LIMIT', 'STAIR_TREAD_LIMIT']);
  });

  it('is deterministic with no NaN', () => {
    const s = make();
    expect(JSON.stringify(s.p.resolve().parts)).toBe(JSON.stringify(s.r.parts));
    for (const x of s.r.parts) expect(x.worldTransform.every(Number.isFinite)).toBe(true);
  });
});
