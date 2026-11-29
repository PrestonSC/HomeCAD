import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { railingDefinition } from './generate';

const IN = 25.4;
const make = (params: Record<string, unknown> = {}) => {
  const p = project([railingDefinition as never]);
  const id = p.addAssembly('railing', {
    path: [
      { x: 0, y: 0, z: 0 },
      { x: 144 * IN, y: 0, z: 0 },
    ],
    ...params,
  });
  const r = p.resolve();
  const roles = r.parts.map((x) => x.id.slice(id.length + 1));
  return {
    p,
    id,
    r,
    roles,
    count: (pre: string) => roles.filter((k) => k.startsWith(pre)).length,
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)!,
  };
};

describe('railing', () => {
  it('golden: a 12\' run at 36" with 2x2 balusters: 3 posts, 2 top rails, 24 balusters', () => {
    const s = make();
    expect(s.r.diagnostics).toEqual([]);
    expect(s.count('posts/')).toBe(3);
    expect(s.count('top/')).toBe(2);
    expect(s.count('bottom/')).toBe(2);
    expect(s.count('balusters/')).toBe(24);
  });

  it('never leaves a gap a 4" sphere could pass', () => {
    const s = make();
    const xs = s.r.parts
      .filter((x) => x.id.includes('#balusters/0.0/'))
      .map((x) => [x.bbox.min.x, x.bbox.max.x] as const)
      .sort((a, b) => a[0] - b[0]);
    const post = s.find('posts/0');
    const gaps = xs.map((b, i) => b[0] - (i === 0 ? post.bbox.max.x : xs[i - 1]![1]));
    gaps.push(s.find('posts/1').bbox.min.x - xs.at(-1)![1]);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(4 * IN + 0.01);
  });

  it('is 36" tall at the posts and the top rail rests on top of the balusters', () => {
    const s = make();
    expect(s.find('posts/0').bbox.max.z).toBeCloseTo(36 * IN, 3);
    expect(s.find('top/0.0/0').bbox.max.z).toBeCloseTo(36 * IN, 3);
  });

  it('follows a corner and a slope', () => {
    const s = make({
      path: [
        { x: 0, y: 0, z: 0 },
        { x: 1800, y: 0, z: 0 },
        { x: 1800, y: 1800, z: 600 },
      ],
    });
    expect(s.count('posts/')).toBe(4); // one bay, then two on the sloping leg
    expect(s.find('top/1.0/0').bbox.max.z - s.find('top/1.0/0').bbox.min.z).toBeGreaterThan(250);
  });

  it('cable infill gives rows of cable instead', () => {
    const s = make({ infill: { kind: 'cable', item: 'concrete.rebar.3', spacing: 76.2 } });
    expect(s.count('cables/')).toBeGreaterThan(8);
    expect(s.count('balusters/')).toBe(0);
  });

  it('warns about a low guard and far-apart posts, and refuses a wide gap', () => {
    const s = make({
      height: 30 * IN,
      postSpacing: 100 * IN,
      infill: { kind: 'balusters', item: 'pt-lumber.gc.2x2', maxGap: 5 * IN },
    });
    expect(s.r.diagnostics.map((d) => d.code).sort()).toEqual([
      'RAILING_LOW',
      'RAILING_POST_SPACING',
      'RAILING_SPHERE_RULE',
    ]);
  });
});
