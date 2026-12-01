import { describe, expect, it } from 'vitest';
import { masonryWallDefinition } from '../masonry-wall/generate';
import { project } from '../test-fixtures';
import { wallDefinition } from '../wall/generate';
import { veneerDefinition } from './generate';

const FT = 304.8;

function faced(unitItem: string, host: 'wall' | 'block', face = 'right') {
  const p = project([
    wallDefinition as never,
    masonryWallDefinition as never,
    veneerDefinition as never,
  ]);
  const w =
    host === 'wall'
      ? p.addAssembly('wall', {
          path: [
            { x: 0, y: 0 },
            { x: 8 * FT, y: 0 },
          ],
        })
      : p.addAssembly('masonryWall', {
          path: [
            { x: 0, y: 0 },
            { x: 8 * FT, y: 0 },
          ],
          unitItem: 'masonry.cmu.8x8x16',
          hollow: true,
          height: 8 * FT,
        });
  const v = p.addAssembly('veneer', {
    surfaces: [`${w}#${host === 'wall' ? 'exterior' : face}`],
    unitItem,
  });
  const r = p.resolve();
  const mine = r.parts.filter((x) => x.assemblyId === v);
  return { mine, r, roles: mine.map((x) => x.id.slice(v.length + 1)) };
}

describe('brick veneer on a wall', () => {
  const m = faced('masonry.brick.modular', 'wall');
  it('lays whole bricks in courses with ties, weeps and flashing', () => {
    expect(m.roles.filter((k) => k.startsWith('unit/')).length).toBeGreaterThan(100);
    expect(m.roles).toContain('mortar');
    expect(m.roles).toContain('flashing');
    const mortar = m.mine.find((x) => x.id.endsWith('#mortar'))!;
    const rules =
      (mortar as { fastening?: { rules: Array<{ catalogItemId: string; value: number }> } })
        .fastening?.rules ?? [];
    expect(rules.find((r) => r.catalogItemId === 'masonry.tie.corrugated')!.value).toBeGreaterThan(
      5,
    );
    expect(
      rules.find((r) => r.catalogItemId === 'masonry.weep.vent')!.value,
    ).toBeGreaterThanOrEqual(3);
  });
  it('stands the bricks off the wall by the air gap', () => {
    const b = m.mine.find((x) => x.id.includes('#unit/'))!;
    // outside face of the wall faces -y: brick sits beyond it, with the 1 in gap between
    expect(Math.abs(b.bbox.max.y - b.bbox.min.y)).toBeCloseTo(92.075, 0);
  });
});

describe('stone veneer on a block basement wall', () => {
  const m = faced('masonry.stone.veneer-flat', 'block');
  it('is adhered over lath and a scratch coat, with no ties', () => {
    expect(m.roles).toContain('lath');
    expect(m.roles).toContain('scratch');
    expect(m.roles).not.toContain('flashing');
    expect(m.roles.filter((k) => k.startsWith('unit/')).length).toBeGreaterThan(50);
  });
});

describe('placement on a block wall', () => {
  it('sits on the face it was put on, not inside the wall', () => {
    const right = faced('masonry.stone.veneer-flat', 'block', 'right');
    const left = faced('masonry.stone.veneer-flat', 'block', 'left');
    const y = (m: ReturnType<typeof faced>) => {
      const s = m.mine.find((x) => x.id.includes('#unit/'))!;
      return (s.bbox.min.y + s.bbox.max.y) / 2;
    };
    expect(y(right)).toBeLessThan(-100);
    expect(y(left)).toBeGreaterThan(100);
    const s = right.mine.find((x) => x.id.includes('#unit/'))!;
    expect(s.bbox.min.z).toBeGreaterThanOrEqual(-1);
    expect(s.bbox.max.z).toBeLessThanOrEqual(8 * 304.8 + 1);
  });
});
