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

describe('railing styles', () => {
  it('pickets, metal balusters and vinyl balusters all keep the 4" rule', () => {
    for (const item of [
      'railing.picket.cedar-1x4',
      'railing.baluster.aluminum-3_4',
      'railing.baluster.steel-5_8',
      'railing.baluster.vinyl-1_5',
    ]) {
      const s = make({ infill: { kind: 'balusters', item } });
      expect(
        s.r.diagnostics.filter((d) => d.severity === 'error'),
        item,
      ).toEqual([]);
      const xs = s.r.parts
        .filter((x) => x.id.includes('#balusters/0.0/'))
        .map((x) => [x.bbox.min.x, x.bbox.max.x] as const)
        .sort((a, b) => a[0] - b[0]);
      expect(xs.length, item).toBeGreaterThan(3);
      for (let i = 1; i < xs.length; i++)
        expect(xs[i]![0] - xs[i - 1]![1], item).toBeLessThanOrEqual(4 * IN + 0.1);
    }
  });
  it('horizontal slats never leave a gap over 4" between boards', () => {
    const s = make({ infill: { kind: 'slats', item: 'railing.slat.cedar-1x4', maxGap: 4 * IN } });
    const zs = s.r.parts
      .filter((x) => x.id.includes('#slats/0.0/'))
      .map((x) => [x.bbox.min.z, x.bbox.max.z] as const)
      .sort((a, b) => a[0] - b[0]);
    expect(zs.length).toBeGreaterThan(3);
    for (let i = 1; i < zs.length; i++)
      expect(zs[i]![0] - zs[i - 1]![1]).toBeLessThanOrEqual(4 * IN + 0.1);
  });
  it('glass: one pane in each bay with four standoffs', () => {
    const s = make({ infill: { kind: 'glass' } });
    expect(s.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(s.count('glass/')).toBe(2);
    const pane = s.find('glass/0.0');
    expect(pane.bbox.max.z - pane.bbox.min.z).toBeGreaterThan(500);
    const rules = (pane.fastening?.rules ?? []).map((r) => r.catalogItemId);
    expect(rules).toContain('railing.glass.standoff-2in');
  });
  it('hog wire: a panel counted for each bay and drawn as wires', () => {
    const s = make({ infill: { kind: 'hogwire' } });
    expect(s.count('hogwire/')).toBe(2);
    expect(s.roles.filter((k) => k.includes('hw-h')).length).toBeGreaterThan(6);
    expect(s.roles.filter((k) => k.includes('hw-v')).length).toBeGreaterThan(6);
  });
  it('cable runs have fittings counted at the ends', () => {
    const s = make({ infill: { kind: 'cable', item: 'railing.cable.stainless-1_8' } });
    const c = s.find('cables/0.0/0');
    expect((c.fastening?.rules ?? []).map((r) => r.catalogItemId)).toContain(
      'railing.cable.fitting-swage',
    );
  });
  it('posts can be any post in the catalog, and a stain or paint colour is drawn on them', () => {
    for (const post of [
      'pt-lumber.gc.4x4',
      'railing.post.vinyl-4x4',
      'railing.post.steel-3x3',
      'railing.post.aluminum-2_5',
      'railing.post.cedar-6x6-stainable',
    ]) {
      const s = make({ postItem: post, postColor: '#8a4b2a' });
      expect(
        s.r.diagnostics.filter((d) => d.severity === 'error'),
        post,
      ).toEqual([]);
      const p0 = s.find('posts/0');
      expect(p0.catalogItemId).toBe(post);
      expect(p0.color).toBe('#8a4b2a');
    }
  });
});
