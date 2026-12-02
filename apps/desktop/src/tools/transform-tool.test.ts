import { quatRotate, type Part, type Vec3 } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { PlaceTool } from './place-tool';
import { harness, seedItem } from './test-env';
import { TransformTool, type TransformMode } from './transform-tool';

const close = (a: Vec3, b: Vec3, d = 4): void => {
  expect(a.x).toBeCloseTo(b.x, d);
  expect(a.y).toBeCloseTo(b.y, d);
  expect(a.z).toBeCloseTo(b.z, d);
};

/** A project with one 2x4 lying along +X from the origin, selected. */
function withBoard() {
  const h = harness();
  h.state.activeItemId = seedItem(
    h,
    ((i: { kind: string; nominal?: string }) =>
      i.kind === 'linear' && i.nominal === '2x4') as never,
  ).id;
  const place = new PlaceTool(h.env());
  place.click(h.point(0, 0));
  h.run(place.click(h.point(1000, 0)));
  const id = Object.keys(h.doc().parts)[0]!;
  h.state.selection = [{ kind: 'part', id }];
  return { h, id, part: (): Part => h.doc().parts[id]! };
}
const tool = (h: ReturnType<typeof harness>, mode: TransformMode) =>
  new TransformTool(h.env(), mode);
const parts = (h: ReturnType<typeof harness>) => Object.values(h.doc().parts);

describe('with nothing selected', () => {
  it.each(['move', 'copy', 'rotate', 'mirror', 'array', 'layout', 'polar'] as const)(
    '%s asks you to select first',
    (mode) => {
      const h = harness();
      const t = tool(h, mode);
      expect(t.prompt()).toContain('select what to');
      expect(t.click(h.point(0, 0))?.error).toContain('Select');
      expect(t.expects()).toBeNull();
    },
  );
  it('an assembly that is not there is nothing to move', () => {
    const h = harness();
    h.state.selection = [{ kind: 'assembly', id: 'x' }];
    expect(tool(h, 'move').prompt()).toContain('select what to');
  });
});

describe('move and copy', () => {
  it('two clicks move the part by the difference', () => {
    const { h, part } = withBoard();
    const t = tool(h, 'move');
    t.click(h.point(0, 0));
    const step = h.run(t.click(h.point(300, 400)))!;
    expect(step.done).toBe(true);
    close(part().transform.position, { x: 300, y: 400, z: 19.05 });
    expect(h.bus.undoLabel()).toBe('Move part');
  });
  it('a typed relative point moves it exactly', () => {
    const { h, part } = withBoard();
    const t = tool(h, 'move');
    t.click(h.point(0, 0));
    h.run(t.numeric({ kind: 'point', relative: true, values: [1000, -500] }, null));
    close(part().transform.position, { x: 1000, y: -500, z: 19.05 });
  });
  it('a typed distance goes the way the cursor points', () => {
    const { h, part } = withBoard();
    const t = tool(h, 'move');
    t.click(h.point(0, 0));
    t.pointerMove(h.point(0, 5000));
    h.run(t.numeric({ kind: 'length', mm: 250 }, null));
    close(part().transform.position, { x: 0, y: 250, z: 19.05 });
  });
  it('moving nowhere is refused', () => {
    const { h } = withBoard();
    const t = tool(h, 'move');
    t.click(h.point(5, 5));
    expect(t.click(h.point(5, 5))?.error).toContain('already');
  });
  it('copy leaves the original, makes a new part, and can be repeated', () => {
    const { h, id, part } = withBoard();
    const t = tool(h, 'copy');
    t.click(h.point(0, 0));
    const first = h.run(t.click(h.point(0, 500)))!;
    expect(first.done).toBe(false);
    h.run(t.click(h.point(0, 1000)));
    expect(parts(h)).toHaveLength(3);
    close(part().transform.position, { x: 0, y: 0, z: 19.05 });
    const ys = parts(h)
      .map((p) => Math.round(p.transform.position.y))
      .sort((a, b) => a - b);
    expect(ys).toEqual([0, 500, 1000]);
    expect(new Set(parts(h).map((p) => p.id)).size).toBe(3);
    expect(parts(h).find((p) => p.id !== id)!.dims).toEqual(part().dims);
  });
  it('a copy is not part of the original’s assembly', () => {
    const h = harness();
    const brick = seedItem(h, ((i: { id: string }) => i.id === 'masonry.brick.modular') as never);
    const asm = h.env().ids();
    const phase = h.doc().settings.currentPhaseId;
    h.run({
      commands: [
        {
          type: 'assembly.create',
          payload: {
            assembly: {
              id: asm,
              phaseCreatedId: phase,
              type: 'wall',
              typeVersion: 1,
              host: { kind: 'site' },
              placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              params: {},
              relations: [],
              overrides: {},
            },
          },
        },
        {
          type: 'part.create',
          payload: {
            part: {
              id: h.env().ids(),
              phaseCreatedId: phase,
              catalogItemId: brick.id,
              ownerAssemblyId: asm,
              transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              dims: { kind: 'unit' },
              ops: [],
            },
          },
        },
      ],
    });
    h.state.selection = [{ kind: 'part', id: Object.keys(h.doc().parts)[0]! }];
    const t = tool(h, 'copy');
    t.click(h.point(0, 0));
    h.run(t.click(h.point(500, 0)));
    expect(parts(h).filter((p) => p.ownerAssemblyId).length).toBe(1);
    expect(parts(h)).toHaveLength(2);
  });
  it('previews a ghost at the cursor', () => {
    const { h } = withBoard();
    const t = tool(h, 'move');
    t.click(h.point(0, 0));
    t.pointerMove(h.point(100, 100));
    expect(t.preview().boxes).toHaveLength(1);
  });
  it('Escape steps back, then leaves', () => {
    const { h } = withBoard();
    const t = tool(h, 'move');
    t.click(h.point(0, 0));
    expect(t.cancel()).toBe(false);
    expect(t.cancel()).toBe(true);
  });
});

describe('rotate', () => {
  it('centre, reference, target: turns by the angle between them, snapped to 15°', () => {
    const { h, part } = withBoard();
    const t = tool(h, 'rotate');
    t.click(h.point(0, 0));
    t.click(h.point(1000, 0)); // reference along +X
    const step = h.run(t.click(h.point(1000, 600)))!; // 31° → snaps to 30°
    expect(step.done).toBe(true);
    close(quatRotate(part().transform.rotation, { x: 1, y: 0, z: 0 }), {
      x: Math.cos(Math.PI / 6),
      y: Math.sin(Math.PI / 6),
      z: 0,
    });
  });
  it('holding Alt turns freely', () => {
    const { h, part } = withBoard();
    const t = tool(h, 'rotate');
    t.click(h.point(0, 0));
    t.click(h.point(1000, 0));
    h.run(t.click({ ...h.point(1000, 600), alt: true }));
    const dir = quatRotate(part().transform.rotation, { x: 1, y: 0, z: 0 });
    expect(Math.atan2(dir.y, dir.x)).toBeCloseTo(Math.atan2(600, 1000), 4);
  });
  it('a typed angle is exact and unsnapped', () => {
    const { h, part } = withBoard();
    const t = tool(h, 'rotate');
    t.click(h.point(0, 0));
    h.run(t.numeric({ kind: 'angle', degrees: 10 }, null));
    const dir = quatRotate(part().transform.rotation, { x: 1, y: 0, z: 0 });
    expect(Math.atan2(dir.y, dir.x)).toBeCloseTo((10 * Math.PI) / 180, 6);
  });
  it('the position turns about the centre', () => {
    const { h, part } = withBoard();
    const t = tool(h, 'rotate');
    t.click(h.point(0, 1000)); // centre above the board's start
    h.run(t.numeric({ kind: 'angle', degrees: 90 }, null));
    close(part().transform.position, { x: 1000, y: 1000, z: 19.05 });
  });
  it('a tiny turn that snaps to nothing is refused', () => {
    const { h } = withBoard();
    const t = tool(h, 'rotate');
    t.click(h.point(0, 0));
    t.click(h.point(1000, 0));
    expect(t.click(h.point(1000, 20))?.error).toContain('no rotation');
  });
  it('shows the snapped angle', () => {
    const { h } = withBoard();
    const t = tool(h, 'rotate');
    t.click(h.point(0, 0));
    t.click(h.point(1000, 0));
    t.pointerMove(h.point(1000, 600));
    expect(t.preview().label).toBe('30°');
  });
});

describe('mirror', () => {
  it('copies the part to the other side of the line', () => {
    const { h } = withBoard();
    const t = tool(h, 'mirror');
    t.click(h.point(0, 0));
    h.run(t.click(h.point(0, 1000))); // mirror line along +Y through the origin
    expect(parts(h)).toHaveLength(2);
    const xs = parts(h).map((p) => p.transform.position.x);
    expect(Math.min(...xs)).toBeCloseTo(-1000, 3); // the board ran from x=0 to 1000; its image from −1000 to 0
  });
  it('holding Shift moves the original instead', () => {
    const { h } = withBoard();
    const t = tool(h, 'mirror');
    t.click(h.point(0, 0));
    h.run(t.click({ ...h.point(0, 1000), shift: true }));
    expect(parts(h)).toHaveLength(1);
  });
  it('rejects a line of no length', () => {
    const { h } = withBoard();
    const t = tool(h, 'mirror');
    t.click(h.point(3, 3));
    expect(t.click(h.point(3, 3))?.error).toContain('same');
  });
});

describe('arrays', () => {
  it('linear: base, second point, then how many in all', () => {
    const { h } = withBoard();
    const t = tool(h, 'array');
    t.click(h.point(0, 0));
    t.click(h.point(0, 400));
    expect(t.expects()).toBe('count');
    h.run(t.numeric({ kind: 'count', n: 4 }, null));
    const ys = parts(h)
      .map((p) => Math.round(p.transform.position.y))
      .sort((a, b) => a - b);
    expect(ys).toEqual([0, 400, 800, 1200]);
  });
  it('needs at least 2', () => {
    const { h } = withBoard();
    const t = tool(h, 'array');
    t.click(h.point(0, 0));
    t.click(h.point(0, 400));
    expect(t.numeric({ kind: 'count', n: 1 }, null)?.error).toContain('at least 2');
  });
  it('polar: copies round a centre', () => {
    const { h } = withBoard();
    const t = tool(h, 'polar');
    t.click(h.point(0, 0));
    h.run(t.numeric({ kind: 'count', n: 4 }, null));
    expect(parts(h)).toHaveLength(4);
    const dirs = parts(h).map((p) => {
      const d = quatRotate(p.transform.rotation, { x: 1, y: 0, z: 0 });
      return Math.round((Math.atan2(d.y, d.x) * 180) / Math.PI);
    });
    expect(dirs.sort((a, b) => a - b)).toEqual([-90, 0, 90, 180]);
  });
});

describe('layout on center', () => {
  it('AC: a stud 16" on centre along an 8\' line gives 7 studs', () => {
    const { h } = withBoard();
    const t = tool(h, 'layout');
    t.click(h.point(0, 0));
    t.click(h.point(2438.4, 0));
    expect(t.prompt()).toContain('spacing');
    h.run(t.numeric({ kind: 'length', mm: 406.4 }, null));
    expect(parts(h)).toHaveLength(7);
    const xs = parts(h)
      .map((p) => p.transform.position.x)
      .sort((a, b) => a - b);
    // the board's centre is 500 mm along its own length, so centres sit at the marks plus that offset
    for (let i = 0; i < 7; i++) expect(xs[i]! - xs[0]!).toBeCloseTo(i * 406.4, 3);
    expect(h.bus.undoLabel()).toBe('Layout 7 on center');
    h.bus.undo();
    expect(parts(h)).toHaveLength(1);
  });
  it('the first member goes on the first mark', () => {
    const { h, id } = withBoard();
    const t = tool(h, 'layout');
    t.click(h.point(2000, 3000));
    t.click(h.point(2000, 4000));
    h.run(t.numeric({ kind: 'length', mm: 500 }, null));
    const original = h.doc().parts[id]!;
    // the board's centre (500 mm along it) is on the start mark
    expect(original.transform.position.y + 0).toBeCloseTo(3000, 3);
  });
  it('rejects a zero spacing and a zero-length line', () => {
    const { h } = withBoard();
    const t = tool(h, 'layout');
    t.click(h.point(0, 0));
    expect(t.click(h.point(0, 0))?.error).toContain('away');
    t.click(h.point(1000, 0));
    expect(t.numeric({ kind: 'length', mm: 0 }, null)?.error).toContain('more than zero');
  });
});

describe('moving in three dimensions', () => {
  const ray = (x: number, y: number, z: number) => ({
    origin: { x, y: y - 6000, z },
    direction: { x: 0, y: 1, z: 0 },
  });
  it('X, Y and Z hold a move to an axis, and Z follows the mouse up and down', () => {
    const { h, id, part } = withBoard();
    const t = tool(h, 'move');
    const before = part().transform.position;
    t.click(h.point(0, 0));
    expect(t.key('x')).toBe(true);
    expect(t.key('x')).toBe(true); // again frees it
    expect(t.key('z')).toBe(true);
    // the pointer is on the floor beside the start but the line of sight is 700 mm up: the part goes up, not sideways
    t.pointerMove({ ...h.point(250, 0), ray: ray(0, 0, 700) });
    const pv = t.preview();
    expect(pv.label).toMatch(/up\/down: 0, 0, 700 mm/);
    const step = t.click({ ...h.point(250, 0), ray: ray(0, 0, 700) });
    h.run(step);
    const after = part().transform.position;
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
    expect(after.z).toBeCloseTo(before.z + 700, 2);
    expect(step?.done).toBe(true);
    void id;
  });
  it('keys other than X, Y, Z and a move not yet started are left alone', () => {
    const { h } = withBoard();
    const t = tool(h, 'move');
    expect(t.key('x')).toBe(false); // no base point yet
    t.click(h.point(0, 0));
    expect(t.key('q')).toBe(false);
    expect(tool(h, 'rotate').key('z')).toBe(false);
  });
  it('typed @0,0,300 lifts it 300 mm, and a distance along a locked axis goes that way', () => {
    const { h, part } = withBoard();
    const z0 = part().transform.position.z;
    const a = tool(h, 'move');
    a.click(h.point(0, 0));
    h.run(a.numeric({ kind: 'point', relative: true, values: [0, 0, 300] }, null));
    expect(part().transform.position.z).toBeCloseTo(z0 + 300, 3);
    const b = tool(h, 'move');
    b.click(h.point(0, 0));
    b.key('z');
    h.run(b.numeric({ kind: 'length', mm: -120 }, null));
    expect(part().transform.position.z).toBeCloseTo(z0 + 180, 3);
  });
  it('an absolute x,y,z lands exactly there', () => {
    const { h, part } = withBoard();
    const z0 = part().transform.position.z;
    const t = tool(h, 'move');
    t.click(h.point(0, 0));
    h.run(t.numeric({ kind: 'point', relative: false, values: [500, 200, 900] }, null));
    // the base point was the origin, so the board moved by (500, 200, 900)
    expect(part().transform.position.z).toBeCloseTo(z0 + 900, 3);
  });
  it('a snap at another height takes the part there in 3D', () => {
    const { h, part } = withBoard();
    const z0 = part().transform.position.z;
    const t = tool(h, 'move');
    t.click(h.point(0, 0));
    const high = {
      ...h.point(400, 100, 1200),
      snap: { point: { x: 400, y: 100, z: 1200 }, kind: 'endpoint', label: 'Endpoint' } as never,
    };
    h.run(t.click(high));
    expect(part().transform.position.z).toBeCloseTo(z0 + 1200, 3);
    expect(part().transform.position.x).toBeCloseTo(400, 3);
  });
});

describe('moving assemblies', () => {
  const addWall = (h: ReturnType<typeof harness>, x: number) => {
    const id = h.state.activeItemId ?? 'W0000000000000000000000000'.slice(0, 26);
    const wallId = String(800 + x).padStart(26, '0');
    h.run({
      commands: [
        {
          type: 'assembly.create',
          payload: {
            assembly: {
              id: wallId,
              type: 'slab',
              name: 'Slab',
              typeVersion: 1,
              phaseCreatedId: h.doc().settings.currentPhaseId,
              host: { kind: 'site' },
              placement: { position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              params: {
                outline: {
                  outer: [
                    { x: 0, y: 0 },
                    { x: 1000, y: 0 },
                    { x: 1000, y: 1000 },
                    { x: 0, y: 1000 },
                  ],
                },
              },
              relations: [],
              overrides: {},
            },
          },
        },
      ],
    } as never);
    void id;
    return wallId;
  };
  it('moves a slab by a typed 3D step as one undo step', () => {
    const h = harness();
    const id = addWall(h, 100);
    h.state.selection = [{ kind: 'assembly', id }];
    const t = tool(h, 'move');
    expect(t.prompt()).toContain('Move the');
    t.click(h.point(0, 0));
    const step = t.numeric({ kind: 'point', relative: true, values: [500, -200, 150] }, null);
    h.run(step);
    expect(h.doc().assemblies[id]!.placement.position).toEqual({ x: 600, y: -200, z: 150 });
    h.bus.undo();
    expect(h.doc().assemblies[id]!.placement.position).toEqual({ x: 100, y: 0, z: 0 });
  });
  it('copies an assembly and leaves the first where it is', () => {
    const h = harness();
    const id = addWall(h, 0);
    h.state.selection = [{ kind: 'assembly', id }];
    const t = tool(h, 'copy');
    t.click(h.point(0, 0));
    h.run(t.numeric({ kind: 'point', relative: true, values: [2000, 0, 0] }, null));
    const slabs = Object.values(h.doc().assemblies);
    expect(slabs).toHaveLength(2);
    expect(slabs.map((a) => a.placement.position.x).sort((a, b) => a - b)).toEqual([0, 2000]);
    expect(slabs.some((a) => a.name === 'Slab copy')).toBe(true);
  });
  it('mirroring says assemblies cannot be mirrored', () => {
    const h = harness();
    const id = addWall(h, 0);
    h.state.selection = [{ kind: 'assembly', id }];
    expect(tool(h, 'mirror').prompt()).toMatch(/cannot be mirrored/);
  });
  it('rotates an assembly about a point, turning it and carrying it round', () => {
    const h = harness();
    const id = addWall(h, 1000);
    h.state.selection = [{ kind: 'assembly', id }];
    const t = tool(h, 'rotate');
    expect(t.prompt()).toContain('Rotate the');
    t.click(h.point(0, 0));
    h.run(t.numeric({ kind: 'angle', degrees: 90 }, null));
    const a = h.doc().assemblies[id]!;
    expect(a.placement.position.x).toBeCloseTo(0, 3);
    expect(a.placement.position.y).toBeCloseTo(1000, 3);
    expect(a.placement.rotation.z).toBeCloseTo(Math.SQRT1_2, 3);
  });
  it('arrays an assembly: copies at each step', () => {
    const h = harness();
    const id = addWall(h, 0);
    h.state.selection = [{ kind: 'assembly', id }];
    const t = tool(h, 'array');
    t.click(h.point(0, 0));
    t.numeric({ kind: 'point', relative: true, values: [3000, 0, 0] }, null);
    h.run(t.numeric({ kind: 'count', n: 3 }, null));
    const xs = Object.values(h.doc().assemblies)
      .map((a) => a.placement.position.x)
      .sort((a, b) => a - b);
    expect(xs).toEqual([0, 3000, 6000]);
  });
  it('a polar array copies an assembly round a centre', () => {
    const h = harness();
    const id = addWall(h, 1000);
    h.state.selection = [{ kind: 'assembly', id }];
    const t = tool(h, 'polar');
    t.click(h.point(0, 0));
    h.run(t.numeric({ kind: 'count', n: 4 }, null));
    expect(Object.values(h.doc().assemblies)).toHaveLength(4);
  });
});
