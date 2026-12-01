import { describe, expect, it } from 'vitest';
import { buildAlongSketch } from '../app/sketch-build';
import {
  sketchArea,
  sketchEdges,
  sketchesOf,
  sketchSegments,
  sketchSnapPoints,
} from '../app/sketch';
import { SketchTool } from './sketch-tool';
import { harness } from './test-env';

const FT = 304.8;

function sketched(
  mode: 'sketch-line' | 'sketch-rect',
  clicks: Array<[number, number]>,
  enter = false,
) {
  const h = harness();
  const t = new SketchTool(h.env(), mode);
  let last;
  for (const [x, y] of clicks) last = t.click(h.point(x, y));
  if (enter) last = t.confirm();
  if (last) h.run(last);
  return h;
}

describe('sketching', () => {
  it('a rectangle from two corners is a closed sketch with four equal-to-the-click edges', () => {
    const h = sketched('sketch-rect', [
      [0, 0],
      [30 * FT, 20 * FT],
    ]);
    const [s] = sketchesOf(h.doc());
    expect(s!.closed).toBe(true);
    expect(s!.points).toHaveLength(4);
    expect(sketchEdges(s!).map((e) => Math.round(e.length / FT))).toEqual([30, 20, 30, 20]);
    expect(sketchArea(s!.points) / (FT * FT)).toBeCloseTo(600, 3);
    expect(h.doc().annotations[s!.id]!.kind).toBe('sketch');
  });

  it('lines end with Enter; clicking the first point again closes the shape; each is one undo step', () => {
    const open = sketched(
      'sketch-line',
      [
        [0, 0],
        [10 * FT, 0],
        [10 * FT, 8 * FT],
      ],
      true,
    );
    expect(sketchesOf(open.doc())[0]!.closed).toBe(false);
    const closed = sketched('sketch-line', [
      [0, 0],
      [10 * FT, 0],
      [10 * FT, 8 * FT],
      [0, 8 * FT],
      [0, 0],
    ]);
    const s = sketchesOf(closed.doc())[0]!;
    expect(s.closed).toBe(true);
    expect(s.points).toHaveLength(4);
    closed.bus.undo();
    expect(sketchesOf(closed.doc())).toHaveLength(0);
  });

  it('a typed length goes that far the way the cursor points, and @w,h sets the other corner of a rectangle', () => {
    const h = harness();
    const t = new SketchTool(h.env(), 'sketch-line');
    t.click(h.point(0, 0));
    t.pointerMove(h.point(500, 0));
    t.numeric({ kind: 'length', mm: 4000 });
    const pts = (t as unknown as { points: Array<{ x: number; y: number }> }).points;
    expect(pts[1]!.x).toBeCloseTo(4000, 3);
    expect(pts[1]!.y).toBeCloseTo(0, 3);
    const r = harness();
    const rt = new SketchTool(r.env(), 'sketch-rect');
    rt.click(r.point(1000, 1000));
    r.run(rt.numeric({ kind: 'point', relative: true, values: [3000, 2000] }));
    const [s] = sketchesOf(r.doc());
    expect(sketchEdges(s!).map((e) => Math.round(e.length))).toEqual([3000, 2000, 3000, 2000]);
  });

  it('shows in the 3D lines and gives snap points at its corners and the middle of its sides', () => {
    const h = sketched('sketch-rect', [
      [0, 0],
      [6000, 4000],
    ]);
    const d = h.doc();
    expect(sketchSegments(d).length).toBe(4 * 6);
    const snaps = sketchSnapPoints(d);
    expect(snaps.filter((p) => p.kind === 'endpoint')).toHaveLength(4);
    expect(snaps.filter((p) => p.kind === 'midpoint')).toHaveLength(4);
  });
});

describe('building along a sketch', () => {
  const room = () =>
    sketched('sketch-rect', [
      [0, 0],
      [8000, 6000],
    ]);

  it('walls follow the lines of a closed sketch: four joined walls with the sketch’s lengths', () => {
    const h = room();
    const id = sketchesOf(h.doc())[0]!.id;
    const r = buildAlongSketch(h.doc(), id, 'wall');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    h.run({
      commands: r.build.commands as never,
      select: r.build.select as never,
      label: r.build.label,
    });
    const walls = Object.values(h.doc().assemblies).filter((a) => a.type === 'wall');
    expect(walls).toHaveLength(4);
    expect(walls.map((w) => Math.round((w.params as { length: number }).length)).sort()).toEqual([
      6000, 6000, 8000, 8000,
    ]);
    // and the sketch is still there to build the foundation from
    expect(sketchesOf(h.doc())).toHaveLength(1);
  });

  it('a foundation, a slab and a pool fill a closed shape; a shape-only build is refused on an open line', () => {
    const h = room();
    const id = sketchesOf(h.doc())[0]!.id;
    for (const kind of ['foundation', 'slab', 'pool', 'floor'] as const) {
      const r = buildAlongSketch(h.doc(), id, kind);
      expect(r.ok, kind).toBe(true);
    }
    const line = sketched(
      'sketch-line',
      [
        [0, 0],
        [5000, 0],
      ],
      true,
    );
    const lid = sketchesOf(line.doc())[0]!.id;
    const bad = buildAlongSketch(line.doc(), lid, 'slab');
    expect(bad.ok).toBe(false);
    expect(buildAlongSketch(line.doc(), lid, 'masonryWall').ok).toBe(true);
    expect(buildAlongSketch(line.doc(), lid, 'wall').ok).toBe(true);
  });

  it('a masonry (block basement) wall follows the sketch’s path and closes with it', () => {
    const h = room();
    const id = sketchesOf(h.doc())[0]!.id;
    const r = buildAlongSketch(h.doc(), id, 'masonryWall');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const a = (
      r.build.commands[0] as {
        payload: { assembly: { params: { path: unknown[]; closed?: boolean } } };
      }
    ).payload.assembly;
    expect(a.params.path).toHaveLength(4);
    expect(a.params.closed).toBe(true);
  });
});
