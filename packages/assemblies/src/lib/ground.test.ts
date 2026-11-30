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

  it('a slab sits at the average ground under it', () => {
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
    const low = (site?: SiteQuery) =>
      Math.min(
        ...p
          .resolve(site ? { site } : {})
          .parts.filter((x) => x.id.startsWith(a))
          .map((x) => x.bbox.min.z),
      );
    // ground under a 10 m deep slab runs 0 to 1 m: its middle is 0.5 m up
    expect(low(slope) - low()).toBeCloseTo(500, 0);
  });
});
