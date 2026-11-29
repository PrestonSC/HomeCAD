import { describe, expect, it } from 'vitest';
import { AssemblyTool } from './assembly-tool';
import { harness } from './test-env';

const FT = 304.8;

describe('assembly drawing tool', () => {
  it('a deck from two corners: placed at the corner, outline relative to it, selected, one undo step', () => {
    const h = harness();
    const t = new AssemblyTool(h.env(), 'deck');
    expect(t.prompt()).toMatch(/click a corner/);
    t.click(h.point(1000, 2000));
    const step = t.click(h.point(1000 + 16 * FT, 2000 + 12 * FT))!;
    expect(step.done).toBe(true);
    h.run(step);
    const a = Object.values(h.doc().assemblies)[0]!;
    expect(a.type).toBe('deck');
    expect(a.placement.position).toEqual({ x: 1000, y: 2000, z: 0 });
    expect((a.params['outline'] as { outer: unknown[] }).outer[2]).toEqual({
      x: 16 * FT,
      y: 12 * FT,
    });
    expect(step.select).toEqual([{ kind: 'assembly', id: a.id }]);
    h.bus.undo();
    expect(Object.keys(h.doc().assemblies)).toHaveLength(0);
  });

  it('corners given in any order give the same rectangle; a tiny one is refused', () => {
    const h = harness();
    const t = new AssemblyTool(h.env(), 'patio');
    t.click(h.point(5000, 5000));
    h.run(t.click(h.point(2000, 1000)));
    expect(Object.values(h.doc().assemblies)[0]!.placement.position).toEqual({
      x: 2000,
      y: 1000,
      z: 0,
    });
    const u = new AssemblyTool(h.env(), 'slab');
    u.click(h.point(0, 0));
    expect(u.click(h.point(10, 10))!.error).toMatch(/Too small/);
  });

  it('a fence follows clicked points and finishes on Enter; a walkway keeps its centre line', () => {
    const h = harness();
    const t = new AssemblyTool(h.env(), 'fence');
    t.click(h.point(0, 0));
    t.click(h.point(5000, 0));
    t.click(h.point(5000, 4000));
    h.run(t.confirm());
    const f = Object.values(h.doc().assemblies)[0]!;
    expect(f.params['path']).toEqual([
      { x: 0, y: 0 },
      { x: 5000, y: 0 },
      { x: 5000, y: 4000 },
    ]);
    const w = new AssemblyTool(h.env(), 'path');
    w.click(h.point(0, 0));
    w.click(h.point(5000, 0));
    h.run(w.confirm());
    expect(
      Object.values(h.doc().assemblies).find((a) => a.type === 'path')!.params['centerline'],
    ).toHaveLength(2);
  });

  it('a railing drawn with a deck selected stands on the deck at its surface', () => {
    const h = harness();
    const d = new AssemblyTool(h.env(), 'deck');
    d.click(h.point(0, 0));
    h.run(d.click(h.point(4000, 3000)));
    const deck = Object.values(h.doc().assemblies)[0]!;
    h.state.selection = [{ kind: 'assembly', id: deck.id }];
    const r = new AssemblyTool(h.env(), 'railing');
    r.click(h.point(0, 0));
    r.click(h.point(4000, 0));
    h.run(r.confirm());
    const rail = Object.values(h.doc().assemblies).find((a) => a.type === 'railing')!;
    expect(rail.host).toEqual({ kind: 'assembly', assemblyId: deck.id });
    expect((rail.params['path'] as Array<{ z: number }>)[0]!.z).toBe(deck.params['height']);
  });

  it('stairs take their rise from the selected deck and climb the way the second click points', () => {
    const h = harness();
    const d = new AssemblyTool(h.env(), 'deck');
    d.click(h.point(0, 0));
    h.run(d.click(h.point(4000, 3000)));
    const deck = Object.values(h.doc().assemblies)[0]!;
    h.state.selection = [{ kind: 'assembly', id: deck.id }];
    const s = new AssemblyTool(h.env(), 'stair');
    s.click(h.point(1000, 5000));
    h.run(s.click(h.point(1000, 3000))); // toward -y
    const stair = Object.values(h.doc().assemblies).find((a) => a.type === 'stair')!;
    expect(stair.params['totalRise']).toBe(deck.params['height']);
    expect(stair.placement.rotation.z).toBeCloseTo(-Math.SQRT1_2, 6);
    const bad = new AssemblyTool(h.env(), 'stair');
    bad.click(h.point(0, 0));
    expect(bad.click(h.point(0, 0))!.error).toBeDefined();
  });

  it('a footing takes one click; Escape steps back then leaves', () => {
    const h = harness();
    const t = new AssemblyTool(h.env(), 'footing');
    h.run(t.click(h.point(100, 200)));
    expect(Object.values(h.doc().assemblies)[0]!.type).toBe('footing');
    const r = new AssemblyTool(h.env(), 'slab');
    r.click(h.point(0, 0));
    expect(r.cancel()).toBe(false);
    expect(r.cancel()).toBe(true);
  });

  it('typed width and depth after the first corner', () => {
    const h = harness();
    const t = new AssemblyTool(h.env(), 'deck');
    t.numeric({ kind: 'point', relative: false, values: [0, 0] });
    h.run(t.numeric({ kind: 'point', relative: false, values: [4000, 3000] }));
    expect(Object.values(h.doc().assemblies)[0]!.params['outline']).toMatchObject({
      outer: [{}, {}, { x: 4000, y: 3000 }, {}],
    });
  });
});
