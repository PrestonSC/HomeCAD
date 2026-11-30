import { describe, expect, it } from 'vitest';
import { connectionsOf, plumbingProblems } from '../app/plumbing';
import { AssemblyTool } from './assembly-tool';
import { PipeTool } from './pipe-tool';
import { harness } from './test-env';

const FT = 304.8;

/** A toilet and a kitchen sink, both against the wall at y = 0 and facing +y. */
function room() {
  const h = harness();
  const put = (kind: 'toilet' | 'kitchenSink', x: number) => {
    const t = new AssemblyTool(h.env(), kind);
    t.click(h.point(x, 0));
    h.run(t.click(h.point(x, 1000)));
  };
  put('toilet', 0);
  put('kitchenSink', 3 * FT);
  return h;
}

describe('fixtures', () => {
  it('stand with their backs at the first click, facing the second, and take their connections with them', () => {
    const h = room();
    const fixtures = Object.values(h.doc().assemblies).filter((a) => a.type === 'fixture');
    expect(fixtures.map((f) => f.params['kind'])).toEqual(['toilet', 'kitchenSink']);
    // facing +y: no turn at all
    expect(fixtures[0]!.placement.rotation.z).toBeCloseTo(0, 6);
    const drain = connectionsOf(h.doc()).find(
      (c) => c.fixtureKind === 'toilet' && c.system === 'drain',
    )!;
    expect(drain.pos.x).toBeCloseTo(0, 3);
    expect(drain.pos.y).toBeCloseTo(304.8, 3); // 12 in rough-in
  });
  it('turn to face the way the second click points', () => {
    const h = harness();
    const t = new AssemblyTool(h.env(), 'toilet');
    t.click(h.point(0, 0));
    h.run(t.click(h.point(-1000, 0))); // facing −x
    const f = Object.values(h.doc().assemblies)[0]!;
    const drain = connectionsOf(h.doc()).find((c) => c.system === 'drain')!;
    expect(drain.pos.x).toBeCloseTo(-304.8, 3);
    expect(drain.pos.y).toBeCloseTo(0, 3);
    expect(f.type).toBe('fixture');
  });
});

describe('the pipe tool', () => {
  it('starts only on a connection of its own kind, and marks them before the first click', () => {
    const h = room();
    const t = new PipeTool(h.env(), 'pipe-drain');
    expect(t.preview().markers).toHaveLength(2); // the toilet's and the sink's drains
    expect(t.click(h.point(5000, 5000))!.error).toMatch(/drain connection/);
  });

  it('routes a toilet drain to a stack: preview first, then waypoint, then finish as one undo step', () => {
    const h = room();
    const toilet = connectionsOf(h.doc()).find(
      (c) => c.fixtureKind === 'toilet' && c.system === 'drain',
    )!;
    const t = new PipeTool(h.env(), 'pipe-drain');
    expect(t.click(h.point(toilet.pos.x, toilet.pos.y))).toBeUndefined();
    t.pointerMove(h.point(0, 3000));
    const pv = t.preview();
    expect(pv.pipes).toHaveLength(1);
    expect(pv.pipes![0]!.points.length).toBeGreaterThanOrEqual(3);
    expect(t.click(h.point(0, 3000))).toBeUndefined(); // a waypoint: carries on from there
    t.pointerMove(h.point(4 * FT, 3000));
    const step = t.confirm()!;
    expect(step.commands).toHaveLength(1);
    h.run(step);
    const run = Object.values(h.doc().assemblies).find((a) => a.type === 'pipeRun')!;
    expect(run.params['system']).toBe('drain');
    expect(run.params['size']).toBe('3'); // a toilet needs 3 in
    const pts = run.params['points'] as Array<{ x: number; y: number; z: number }>;
    expect(pts[0]).toMatchObject({ x: 0, z: 0 });
    // drops into the joist bay first, then falls
    expect(pts[1]!.z).toBe(-150);
    expect(pts.at(-1)!.z).toBeLessThan(pts[1]!.z);
    h.bus.undo();
    expect(Object.values(h.doc().assemblies).some((a) => a.type === 'pipeRun')).toBe(false);
  });

  it('joins a connection of another fixture when it is clicked, and Escape steps back', () => {
    const h = room();
    const cold = connectionsOf(h.doc()).filter((c) => c.system === 'cold');
    const t = new PipeTool(h.env(), 'pipe-cold');
    t.click(h.point(cold[0]!.pos.x, cold[0]!.pos.y));
    t.click(h.point(1500, 1500)); // a waypoint
    expect(t.cancel()).toBe(false); // back to the start
    expect(t.cancel()).toBe(false); // forget the start
    expect(t.cancel()).toBe(true); // leave
    t.click(h.point(cold[0]!.pos.x, cold[0]!.pos.y));
    const step = t.click(h.point(cold[1]!.pos.x, cold[1]!.pos.y))!;
    expect(step.error).toBeUndefined();
    h.run(step);
    const run = Object.values(h.doc().assemblies).find((a) => a.type === 'pipeRun')!;
    expect(run.params['system']).toBe('cold');
    expect(run.params['size']).toBe('1/2');
    expect(run.params['to']).toBe(cold[1]!.fixtureId);
  });
});

describe('plumbing checks', () => {
  it('says which connections of a fixture have nothing joined to them, and stops when they do', () => {
    const h = room();
    const before = plumbingProblems(h.doc());
    expect(
      before.some(
        (p) =>
          p.code === 'FIXTURE_UNCONNECTED' && /Toilet/.test(p.message) && /drain/.test(p.message),
      ),
    ).toBe(true);
    expect(before.some((p) => p.code === 'FIXTURE_NO_VENT')).toBe(true);
    const toilet = connectionsOf(h.doc()).find(
      (c) => c.fixtureKind === 'toilet' && c.system === 'drain',
    )!;
    const t = new PipeTool(h.env(), 'pipe-drain');
    t.click(h.point(toilet.pos.x, toilet.pos.y));
    t.click(h.point(0, 3000));
    h.run(t.confirm());
    const after = plumbingProblems(h.doc());
    expect(after.some((p) => /Toilet/.test(p.message) && /a drain/.test(p.message))).toBe(false);
  });
});
