import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { slabDefinition } from '../slab/generate';
import { treeDefinition } from '../tree/generate';
import type { SiteQuery } from '../types';

const FT = 304.8;
/** Ground that rises 1 m for every 10 m going north (y). */
const slope: SiteQuery = { elevationAt: (_x, y) => y / 10 };
const at = (rot = 0) => ({
  position: { x: 0, y: 20_000, z: 0 },
  rotation: { x: 0, y: 0, z: Math.sin(rot / 2), w: Math.cos(rot / 2) },
});

describe('assemblies stand on the ground', () => {
  it('a tree is lifted to the ground under it', () => {
    const p = project([treeDefinition as never]);
    const a = p.addAssembly('tree', { kind: 'shade' }, { placement: at() });
    const low = (site?: SiteQuery) =>
      Math.min(
        ...p
          .resolve(site ? { site } : {})
          .parts.filter((x) => x.id.startsWith(a))
          .map((x) => x.bbox.min.z),
      );
    expect(low(slope) - low()).toBeCloseTo(2000, 0);
  });

  it('a slab is laid along the slope, so its top meets the ground at both ends', () => {
    const p = project([slabDefinition as never]);
    const a = p.addAssembly('slab', {
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 10 * FT, y: 0 },
          { x: 10 * FT, y: 10_000 },
          { x: 0, y: 10_000 },
        ],
      },
    });
    const top = (site?: SiteQuery) => {
      const c = p
        .resolve(site ? { site } : {})
        .parts.find((x) => x.id.startsWith(a) && x.id.endsWith('display/concrete'))!;
      return { lo: c.bbox.min.z, hi: c.bbox.max.z };
    };
    const flat = top();
    const sloped = top(slope);
    // the ground rises 1 m over the slab's 10 m: so does the slab
    expect(sloped.hi - flat.hi).toBeGreaterThan(900);
    expect(sloped.hi - flat.hi).toBeLessThan(1100);
    expect(sloped.lo - flat.lo).toBeCloseTo(0, -1);
  });
});
