import { applyOps, buildPartMesh, rayBox, type ResolvedPart, type Wasm } from '@homecad/geometry';
import Module from 'manifold-3d/manifold';
import { beforeAll, describe, expect, it } from 'vitest';
import { PartOpTool, type OpMode } from './part-op-tool';
import { PlaceTool } from './place-tool';
import { harness, seedItem } from './test-env';
import type { PointerInput } from './tool';

let wasm: Wasm;
beforeAll(async () => {
  wasm = (await Module()) as Wasm;
  wasm.setup();
}, 30_000);

type H = ReturnType<typeof harness>;
const two4 = (i: { kind: string; nominal?: string }) => i.kind === 'linear' && i.nominal === '2x4';

/** Lays a 2x4 from (x0,y0) to (x1,y1) on the floor and returns its id. */
function board(h: H, x0: number, y0: number, x1: number, y1: number): string {
  h.state.activeItemId = seedItem(h, two4 as never).id;
  const before = new Set(Object.keys(h.doc().parts));
  const t = new PlaceTool(h.env());
  t.click(h.point(x0, y0));
  h.run(t.click(h.point(x1, y1)));
  return Object.keys(h.doc().parts).find((id) => !before.has(id))!;
}
/** What a click would report: a ray from `from` along `dir` against one part. */
function hitOn(
  h: H,
  id: string,
  from: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
): PointerInput {
  const part: ResolvedPart = h.env().parts.get(id)!;
  const hit = rayBox({ origin: from, direction: dir }, part.localBounds, part.worldTransform);
  if (!hit) throw new Error('the ray missed');
  return {
    ...h.point(hit.point.x, hit.point.y),
    hit: { part, point: hit.point, normal: hit.normal, face: hit.face },
  };
}
const down = { x: 0, y: 0, z: -1 };
const run = (h: H, mode: OpMode) => new PartOpTool(h.env(), mode);
const opsOf = (h: H, id: string) => h.doc().parts[id]!.ops;
/** The mesh of a part after its ops, built the way the viewport does. */
function solid(h: H, id: string) {
  const part = h.doc().parts[id]!;
  const item = h.resolver.get(part.catalogItemId)!;
  const base = buildPartMesh(part, item)!;
  return applyOps(wasm, base, part).part;
}

describe('miter and bevel', () => {
  it('click near an end, type the angle: a miter op on that end, undoable', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const t = run(h, 'miter');
    expect(t.prompt()).toContain('near the end');
    expect(t.click(hitOn(h, id, { x: 900, y: 0, z: 500 }, down))).toBeUndefined();
    expect(t.expects()).toBe('angle');
    h.run(t.numeric({ kind: 'angle', degrees: 45 }));
    expect(opsOf(h, id)).toEqual([{ op: 'miter', end: 'end', angle: Math.PI / 4, axis: 'width' }]);
    h.bus.undo();
    expect(opsOf(h, id)).toEqual([]);
  });
  it('near the start it cuts the start; a bevel is across the thickness', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const t = run(h, 'bevel');
    t.click(hitOn(h, id, { x: 100, y: 0, z: 500 }, down));
    h.run(t.numeric({ kind: 'angle', degrees: 30 }));
    expect(opsOf(h, id)[0]).toMatchObject({ op: 'bevel', end: 'start', axis: 'thickness' });
  });
  it('removes the wedge it describes', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const before = solid(h, id).volume;
    const t = run(h, 'miter');
    t.click(hitOn(h, id, { x: 900, y: 0, z: 500 }, down));
    h.run(t.numeric({ kind: 'angle', degrees: 45 }));
    const item = h.resolver.get(h.doc().parts[id]!.catalogItemId)!.profile as {
      width: number;
      thickness: number;
    };
    expect(before - solid(h, id).volume).toBeCloseTo(
      0.5 * item.width * item.width * item.thickness,
      0,
    );
  });
  it('refuses nonsense angles, non-boards and a missing click', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const t = run(h, 'miter');
    expect(t.click(h.point(0, 0))?.error).toContain('Click on a part');
    t.click(hitOn(h, id, { x: 900, y: 0, z: 500 }, down));
    expect(t.numeric({ kind: 'angle', degrees: 95 })?.error).toContain('less than 90');
    expect(t.numeric({ kind: 'length', mm: 5 })?.error).toContain('angle');
    // a brick is not a board
    h.state.activeItemId = 'masonry.brick.modular';
    const pt = new PlaceTool(h.env());
    h.run(pt.click(h.point(5000, 5000)));
    const brickId = Object.keys(h.doc().parts).find((x) => x !== id)!;
    const t2 = run(h, 'miter');
    expect(t2.click(hitOn(h, brickId, { x: 5000, y: 5000, z: 500 }, down))?.error).toContain(
      'boards',
    );
  });
  it('Escape steps back, then leaves', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const t = run(h, 'miter');
    t.click(hitOn(h, id, { x: 900, y: 0, z: 500 }, down));
    expect(t.cancel()).toBe(false);
    expect(t.cancel()).toBe(true);
  });
});

describe('hole and notch', () => {
  it('a hole where you clicked on the top face, with a typed diameter', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const t = run(h, 'hole');
    t.click(hitOn(h, id, { x: 300, y: 10, z: 500 }, down));
    h.run(t.numeric({ kind: 'length', mm: 9.525 }));
    const [op] = opsOf(h, id);
    expect(op).toMatchObject({ op: 'hole', face: 'top', diameter: 9.525 });
    if (op?.op === 'hole') {
      expect(op.center.x).toBeCloseTo(300, 3);
      expect(op.center.y).toBeCloseTo(10, 3);
    }
    const p = h.resolver.get(h.doc().parts[id]!.catalogItemId)!.profile as {
      width: number;
      thickness: number;
    };
    expect(solid(h, id).volume).toBeLessThan(1000 * p.width * p.thickness - 100);
  });
  it('a hole in the side of a board', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const t = run(h, 'hole');
    t.click(hitOn(h, id, { x: 400, y: -500, z: 19 }, { x: 0, y: 1, z: 0 }));
    h.run(t.numeric({ kind: 'length', mm: 6 }));
    expect(opsOf(h, id)[0]).toMatchObject({ op: 'hole', face: 'left' });
  });
  it('a notch centred where you clicked', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const t = run(h, 'notch');
    t.click(hitOn(h, id, { x: 500, y: 0, z: 500 }, down));
    h.run(t.numeric({ kind: 'point', relative: false, values: [38.1, 10] }));
    const [op] = opsOf(h, id);
    expect(op).toMatchObject({ op: 'notch', face: 'top', width: 38.1, depth: 10 });
    if (op?.op === 'notch') expect(op.at).toBeCloseTo(500 - 38.1 / 2, 3);
    const before = h.resolver.get(h.doc().parts[id]!.catalogItemId)!.profile as { width: number };
    expect(
      buildPartMesh(h.doc().parts[id]!, h.resolver.get(h.doc().parts[id]!.catalogItemId)!)!.volume -
        solid(h, id).volume,
    ).toBeCloseTo(38.1 * 10 * before.width, 0);
  });
  it('rejects bad sizes', () => {
    const h = harness();
    const id = board(h, 0, 0, 1000, 0);
    const t = run(h, 'notch');
    t.click(hitOn(h, id, { x: 500, y: 0, z: 500 }, down));
    expect(t.numeric({ kind: 'point', relative: false, values: [0, 5] })?.error).toContain(
      'more than zero',
    );
    expect(t.numeric({ kind: 'length', mm: 5 })?.error).toContain('width');
    const hole = run(h, 'hole');
    hole.click(hitOn(h, id, { x: 500, y: 0, z: 500 }, down));
    expect(hole.numeric({ kind: 'length', mm: 0 })?.error).toContain('more than zero');
  });
});

describe('trim and extend to a face', () => {
  it('AC: trim a board against an angled board gives a cutPlane op, undoable', () => {
    const h = harness();
    const a = board(h, 0, 0, 2000, 0); // runs along +X
    const b = board(h, 800, -1000, 1400, 1000); // crosses it at an angle
    const t = run(h, 'trim');
    t.click(hitOn(h, a, { x: 1800, y: 0, z: 500 }, down)); // near A's end
    // B's face that looks back toward A's start: hit it from the left
    h.run(t.click(hitOn(h, b, { x: 0, y: 0, z: 19 }, { x: 1, y: 0, z: 0 })));
    const [op] = opsOf(h, a);
    expect(op?.op).toBe('cutPlane');
    const trimmed = solid(h, a);
    expect(trimmed.bbox.max.x).toBeLessThan(2000 - 1);
    expect(trimmed.bbox.max.x).toBeGreaterThan(700);
    expect(trimmed.volume).toBeGreaterThan(0);
    h.bus.undo();
    expect(opsOf(h, a)).toEqual([]);
    expect(solid(h, a).bbox.max.x).toBeCloseTo(2000, 2);
  });
  it('extend lengthens the board exactly to the face', () => {
    const h = harness();
    const a = board(h, 0, 0, 1000, 0);
    const wall = board(h, 1500, -500, 1500, 500); // crosses at x = 1500, running along Y
    const t = run(h, 'extend');
    t.click(hitOn(h, a, { x: 900, y: 0, z: 500 }, down));
    h.run(t.click(hitOn(h, wall, { x: 0, y: 0, z: 19 }, { x: 1, y: 0, z: 0 })));
    const part = h.doc().parts[a]!;
    expect(part.dims.kind === 'linear' && part.dims.length).toBeCloseTo(1500 - 44.45, 1); // the face is half a board's width short of the centre line
    h.bus.undo();
    expect(h.doc().parts[a]!.dims).toEqual({ kind: 'linear', length: 1000 });
  });
  it('extend from the start moves the start and keeps the far end where it is', () => {
    const h = harness();
    const a = board(h, 1000, 0, 2000, 0);
    const wall = board(h, 500, -500, 500, 500);
    const t = run(h, 'extend');
    t.click(hitOn(h, a, { x: 1100, y: 0, z: 500 }, down));
    h.run(t.click(hitOn(h, wall, { x: 3000, y: 0, z: 19 }, { x: -1, y: 0, z: 0 })));
    const part = h.doc().parts[a]!;
    const end = part.transform.position.x + (part.dims.kind === 'linear' ? part.dims.length : 0);
    expect(end).toBeCloseTo(2000, 3);
    expect(part.transform.position.x).toBeLessThan(1000);
  });
  it('extend refuses a face behind the end, a parallel face and the same part', () => {
    const h = harness();
    const a = board(h, 0, 0, 1000, 0);
    const behind = board(h, 500, -500, 500, 500);
    const parallel = board(h, 0, 300, 1000, 300);
    const ext = () => {
      const t = run(h, 'extend');
      t.click(hitOn(h, a, { x: 900, y: 0, z: 500 }, down));
      return t;
    };
    expect(
      ext().click(hitOn(h, behind, { x: 0, y: 0, z: 19 }, { x: 1, y: 0, z: 0 }))?.error,
    ).toContain('behind');
    expect(
      ext().click(hitOn(h, parallel, { x: 500, y: 100, z: 19 }, { x: 0, y: 1, z: 0 }))?.error,
    ).toContain('parallel');
    expect(ext().click(hitOn(h, a, { x: 500, y: 0, z: 500 }, down))?.error).toContain(
      'different part',
    );
  });
});
