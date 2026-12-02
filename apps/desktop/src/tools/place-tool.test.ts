import { quatRotate, type Vec3 } from '@homecad/core';
import { levelPlane, planeFromFace } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import { AssemblyTool } from './assembly-tool';
import { PlaceTool } from './place-tool';
import { harness, seedItem } from './test-env';

const close = (a: Vec3, b: Vec3, d = 6): void => {
  expect(a.x).toBeCloseTo(b.x, d);
  expect(a.y).toBeCloseTo(b.y, d);
  expect(a.z).toBeCloseTo(b.z, d);
};
const IN = 25.4;

function setup(
  match: (i: {
    id: string;
    kind: string;
    nominal?: string;
    name: string;
    category: string;
  }) => boolean,
) {
  const h = harness();
  h.state.activeItemId = seedItem(h, match as never).id;
  const tool = new PlaceTool(h.env());
  // a plain click puts a whole board or sheet down; these tests size theirs by hand, which is Shift+click for the first point
  const click = tool.click.bind(tool);
  tool.click = (input) =>
    click({ ...input, shift: tool.expects() === 'point' ? true : input.shift });
  return { h, tool };
}
const two4 = (i: { kind: string; nominal?: string; id?: string }) =>
  i.kind === 'linear' && i.nominal === '2x4';

describe('placing a board', () => {
  it('two clicks make a board along the line, resting on the plane', () => {
    const { h, tool } = setup(two4);
    expect(tool.prompt()).toContain('click to put one down');
    expect(tool.click(h.point(0, 0))).toBeUndefined();
    expect(tool.prompt()).toContain('click the end point');
    const step = h.run(tool.click(h.point(0, 2438.4)))!;
    expect(step.error).toBeUndefined();
    const [part] = Object.values(h.doc().parts);
    expect(part!.dims).toEqual({ kind: 'linear', length: 2438.4 });
    // runs along +Y; its centre line is half the board's thickness above the floor
    close(quatRotate(part!.transform.rotation, { x: 1, y: 0, z: 0 }), { x: 0, y: 1, z: 0 });
    close(quatRotate(part!.transform.rotation, { x: 0, y: 0, z: 1 }), { x: 0, y: 0, z: 1 });
    expect(part!.transform.position.z).toBeCloseTo((1.5 * IN) / 2, 4); // a 2x4 laid flat is 1½" thick
    expect(part!.catalogItemId).toContain('2x4');
  });
  it("AC: typing 3' 6\" after the start point gives exactly that length, along the cursor's direction", () => {
    const { h, tool } = setup(two4);
    tool.click(h.point(1000, 1000));
    tool.pointerMove(h.point(5000, 1000));
    const step = h.run(tool.numeric({ kind: 'length', mm: 1066.8 }, null))!;
    expect(step.error).toBeUndefined();
    const part = Object.values(h.doc().parts)[0]!;
    expect(part.dims.kind === 'linear' && Math.abs(part.dims.length - 1066.8) < 1e-9).toBe(true);
    close(quatRotate(part.transform.rotation, { x: 1, y: 0, z: 0 }), { x: 1, y: 0, z: 0 });
    expect(part.transform.position.x).toBeCloseTo(1000);
  });
  it('a relative point ends the board at that offset', () => {
    const { h, tool } = setup(two4);
    tool.click(h.point(0, 0));
    h.run(tool.numeric({ kind: 'point', relative: true, values: [3000, 4000] }, null));
    expect(Object.values(h.doc().parts)[0]!.dims).toEqual({ kind: 'linear', length: 5000 });
  });
  it('the same start and end is refused and nothing is placed', () => {
    const { h, tool } = setup(two4);
    tool.click(h.point(5, 5));
    expect(tool.click(h.point(5, 5))?.error).toContain('same point');
    expect(Object.keys(h.doc().parts)).toHaveLength(0);
  });
  it('Escape steps back to the start, then leaves the tool', () => {
    const { h, tool } = setup(two4);
    tool.click(h.point(0, 0));
    expect(tool.cancel()).toBe(false);
    expect(tool.prompt()).toContain('put one down');
    expect(tool.cancel()).toBe(true);
  });
  it('previews the board and its length while drawing', () => {
    const { h, tool } = setup(two4);
    tool.click(h.point(0, 0));
    tool.pointerMove(h.point(1000, 0));
    const p = tool.preview();
    expect(p.boxes).toHaveLength(1);
    expect(p.label).toBe('39.37″');
    expect(p.lines).toHaveLength(1);
  });
  it('places on a raised plane, such as a deck surface', () => {
    const h = harness();
    h.state.activeItemId = seedItem(h, two4 as never).id;
    h.state.plane = levelPlane(900);
    const tool = new PlaceTool(h.env());
    tool.click({ ...h.point(0, 0, 0), shift: true }); // the click is on the floor; the tool puts it on the plane
    h.run(tool.click(h.point(1000, 0, 0)));
    expect(Object.values(h.doc().parts)[0]!.transform.position.z).toBeCloseTo(
      900 + (1.5 * IN) / 2,
      4,
    );
  });
  it('works on the face of another part (a plane that is not horizontal)', () => {
    const h = harness();
    h.state.activeItemId = seedItem(h, two4 as never).id;
    const wallItem = seedItem(h, (i) => i.kind === 'sheet');
    h.run({
      commands: [
        {
          type: 'part.create',
          payload: {
            part: {
              id: h.env().ids(),
              phaseCreatedId: h.doc().settings.currentPhaseId,
              catalogItemId: wallItem.id,
              transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              dims: {
                kind: 'sheet',
                outline: {
                  outer: [
                    { x: 0, y: 0 },
                    { x: 1000, y: 0 },
                    { x: 1000, y: 1000 },
                    { x: 0, y: 1000 },
                  ],
                },
              },
              ops: [],
            },
          },
        },
      ],
    });
    const sheet = h.env().parts.values().next().value!;
    h.state.plane = planeFromFace(sheet, 'top');
    const tool = new PlaceTool(h.env());
    tool.click({ ...h.point(100, 100), shift: true });
    h.run(tool.click(h.point(900, 100)));
    const placed = Object.values(h.doc().parts).find((p) => p.catalogItemId.includes('2x4'))!;
    expect(placed.transform.position.z).toBeGreaterThan(sheet.bbox.max.z); // on top of the sheet
  });
});

describe('placing a sheet', () => {
  const osb = (i: { kind: string; name: string }) => i.kind === 'sheet' && /osb/i.test(i.name);
  it('two corners make a sheet of that size', () => {
    const { h, tool } = setup(osb);
    tool.click(h.point(1000, 500));
    h.run(tool.click(h.point(2220, 2940)));
    const part = Object.values(h.doc().parts)[0]!;
    expect(part.dims.kind).toBe('sheet');
    if (part.dims.kind === 'sheet')
      expect(part.dims.outline.outer[2]).toEqual({ x: 1220, y: 2440 });
    close(part.transform.position, { x: 1000, y: 500, z: 0 });
  });
  it("AC: a 4' × 8' sheet from a typed size", () => {
    const { h, tool } = setup(osb);
    tool.click(h.point(0, 0));
    h.run(tool.numeric({ kind: 'point', relative: false, values: [1219.2, 2438.4] }, null));
    const part = Object.values(h.doc().parts)[0]!;
    if (part.dims.kind !== 'sheet') throw new Error('not a sheet');
    expect(part.dims.outline.outer[2]!.x).toBeCloseTo(1219.2);
    expect(part.dims.outline.outer[2]!.y).toBeCloseTo(2438.4);
  });
  it('corners in any order work and a flat rectangle is refused', () => {
    const { h, tool } = setup(osb);
    tool.click(h.point(1000, 1000));
    h.run(tool.click(h.point(0, 0)));
    close(Object.values(h.doc().parts)[0]!.transform.position, { x: 0, y: 0, z: 0 });
    const t2 = new PlaceTool(h.env());
    t2.click({ ...h.point(0, 0), shift: true });
    expect(t2.click(h.point(500, 0))?.error).toContain('width and a height');
  });
  it('rejects the wrong kind of entry', () => {
    const { h, tool } = setup(osb);
    tool.click(h.point(0, 0));
    expect(tool.numeric({ kind: 'length', mm: 5 }, null)?.error).toContain('width');
  });
});

describe('placing a unit', () => {
  const brick = (i: { id: string }) => i.id === 'masonry.brick.modular';
  it('one click places it', () => {
    const { h, tool } = setup(brick);
    expect(tool.prompt()).toContain('click where it goes');
    h.run(tool.click(h.point(300, 400)));
    const part = Object.values(h.doc().parts)[0]!;
    expect(part.dims).toEqual({ kind: 'unit' });
    close(part.transform.position, { x: 300, y: 400, z: 0 });
  });
  it('the tool stays ready for the next one', () => {
    const { h, tool } = setup(brick);
    h.run(tool.click(h.point(0, 0)));
    h.run(tool.click(h.point(300, 0)));
    expect(Object.keys(h.doc().parts)).toHaveLength(2);
  });
  it('a typed point places it exactly', () => {
    const { h, tool } = setup(brick);
    h.run(tool.numeric({ kind: 'point', relative: false, values: [1234, 567] }, null));
    close(Object.values(h.doc().parts)[0]!.transform.position, { x: 1234, y: 567, z: 0 });
  });
  it('shows a ghost under the cursor', () => {
    const { h, tool } = setup(brick);
    tool.pointerMove(h.point(10, 20));
    expect(tool.preview().boxes).toHaveLength(1);
  });
});

describe('what can be placed', () => {
  it('says what to do when nothing is chosen', () => {
    const h = harness();
    const tool = new PlaceTool(h.env());
    expect(tool.prompt()).toContain('Catalog');
    expect(tool.click(h.point(0, 0))?.error).toContain('Catalog');
    expect(tool.expects()).toBeNull();
  });
  it('refuses things that are measured, not drawn', () => {
    const { h, tool } = setup(
      (i) => i.category === 'paint' || i.kind === 'coverage' || i.kind === 'bulk',
    );
    expect(tool.click(h.point(0, 0))?.error).toContain('cannot be placed');
    expect(tool.preview().boxes).toHaveLength(0);
  });
});

describe('AC: a 2x4, a 4x8 OSB sheet, a brick and a screw, all undoable', () => {
  it('places each and undoes each', () => {
    const h = harness();
    const place = (match: (i: never) => boolean, ...clicks: Array<[number, number]>) => {
      h.state.activeItemId = seedItem(h, match as never).id;
      const t = new PlaceTool(h.env());
      // (the first click of a board or sheet is Shift+click: these are sized by hand)
      clicks.forEach(([x, y], k) => h.run(t.click({ ...h.point(x, y), shift: k === 0 })));
    };
    place(
      ((i: { kind: string; nominal?: string }) =>
        i.kind === 'linear' && i.nominal === '2x4') as never,
      [0, 0],
      [2400, 0],
    );
    place(
      ((i: { kind: string; name: string }) => i.kind === 'sheet' && /osb/i.test(i.name)) as never,
      [3000, 0],
      [4219, 2438],
    );
    place(((i: { id: string }) => i.id === 'masonry.brick.modular') as never, [5000, 0]);
    place(
      ((i: { category: string; kind: string }) =>
        i.category === 'fastener' && i.kind === 'unit') as never,
      [5500, 0],
    );
    expect(Object.keys(h.doc().parts)).toHaveLength(4);
    for (let i = 4; i > 0; i--) {
      expect(h.bus.undo()).toBe(true);
      expect(Object.keys(h.doc().parts)).toHaveLength(i - 1);
    }
  });
});

describe('furniture and appliances take a second click for the way they face', () => {
  it('a bed faces the way the second click points, and a click on the same spot leaves it facing +y', () => {
    const { h, tool } = setup((i) => i.id === 'furniture.bed-queen');
    expect(tool.prompt()).toMatch(/click where it goes/);
    expect(tool.click(h.point(1000, 2000))).toBeUndefined();
    expect(tool.prompt()).toMatch(/way its front faces/);
    tool.pointerMove(h.point(3000, 2000));
    expect(tool.preview().boxes).toHaveLength(1);
    h.run(tool.click(h.point(3000, 2000))); // faces +x
    // a bed has a model, so it is placed as a furnishing: the product is counted, the model drawn
    const bed = Object.values(h.doc().assemblies)[0]!;
    expect(bed.type).toBe('furnishing');
    expect(bed.params['item']).toBe('furniture.bed-queen');
    expect(bed.placement.position).toMatchObject({ x: 1000, y: 2000 });
    // its own +y now points along +x
    close(quatRotate(bed.placement.rotation, { x: 0, y: 1, z: 0 }), { x: 1, y: 0, z: 0 });
    tool.click(h.point(5000, 0));
    h.run(tool.click(h.point(5010, 5))); // too close to say: it keeps the default facing
    const second = Object.values(h.doc().assemblies).at(-1)!;
    close(quatRotate(second.placement.rotation, { x: 0, y: 1, z: 0 }), { x: 0, y: 1, z: 0 });
  });
  it('other units still place with one click', () => {
    const { h, tool } = setup(
      // a plain box with no model and no front
      (i) => i.kind === 'unit' && i.id === 'tile.mesh-tape',
    );
    h.run(tool.click(h.point(100, 100)));
    expect(Object.values(h.doc().parts)).toHaveLength(1);
  });
});

describe('what cannot be placed by hand', () => {
  it('says what builds it instead', () => {
    const h = harness();
    h.state.activeItemId = 'landscape.planted.shrub-3gal';
    const t = new PlaceTool(h.env());
    expect(t.prompt()).toMatch(/Tree tool/);
    expect(t.click(h.point(0, 0))?.error).toMatch(/nothing to place by hand/);
  });
});

describe('fitting a batt into a bay', () => {
  const wall = () => {
    const h = harness({ generated: true });
    const w = new AssemblyTool(h.env(), 'wall');
    w.click(h.point(1000, 1000));
    w.click(h.point(7000, 1000));
    h.run(w.confirm());
    const id = Object.values(h.doc().assemblies)[0]!.id;
    h.state.activeItemId = 'insulation.rockwool-bay.comfortbatt-3_5in-r15-15_25';
    const at = (x: number, z: number, nz = 1) => ({
      ...h.point(x, 1000),
      hit: {
        part: { id: `${id}#studs/field/1` } as never,
        point: { x, y: 1000, z },
        normal: { x: 0, y: nz, z: 0 },
        face: 'front' as never,
      },
    });
    return { h, id, at };
  };

  it('fills the stud bay under the cursor, as thick as the batt, flush with the face clicked', () => {
    const { h, at } = wall();
    const tool = new PlaceTool(h.env());
    expect(tool.wantsHit()).toBe(true);
    h.run(tool.click(at(3000, 1200)));
    const part = Object.values(h.doc().parts).find((p) =>
      p.catalogItemId.includes('rockwool-bay'),
    )!;
    expect(part.dims.kind).toBe('sheet');
    if (part.dims.kind !== 'sheet') return;
    const xs = part.dims.outline.outer.map((q) => q.x);
    // 16 in on centre with 1-1/2 in studs leaves 14-1/2 in
    expect(Math.max(...xs)).toBeCloseTo(14.5 * IN, 1);
    // it stands up: the sheet's thickness points into the wall (along the wall's y)
    const t = quatRotate(part.transform.rotation, { x: 0, y: 0, z: 1 });
    expect(Math.abs(t.y)).toBeGreaterThan(0.99);
  });

  it('says so when the cursor is not over a bay, and Alt places it freely', () => {
    const { h, at } = wall();
    const tool = new PlaceTool(h.env());
    expect(tool.click(at(500, 1200))!.error).toMatch(/bay/);
    expect(tool.click({ ...at(500, 1200), alt: true })?.error).toBeUndefined();
  });

  it('a block spans the bay at the cursor height', () => {
    const { h, at } = wall();
    h.state.activeItemId = 'lumber.fireblock.2x4';
    const tool = new PlaceTool(h.env());
    h.run(tool.click(at(3000, 1200)));
    const part = Object.values(h.doc().parts).find(
      (p) => p.catalogItemId === 'lumber.fireblock.2x4',
    )!;
    expect(part.dims).toMatchObject({ kind: 'linear' });
    expect((part.dims as { length: number }).length).toBeCloseTo(14.5 * IN, 1);
  });

  it('fills a floor joist bay, flush with the underside, and bridging spans it on edge', () => {
    const h = harness({ generated: true });
    const f = new AssemblyTool(h.env(), 'floor');
    f.click(h.point(0, 0));
    h.run(f.click(h.point(7000, 5000)));
    const floor = Object.values(h.doc().assemblies)[0]!;
    const joist = [...h.env().parts.keys()].find((k) => k.startsWith(`${floor.id}#joists/`));
    expect(joist).toBeDefined();
    h.state.activeItemId = 'insulation.rockwool-bay.comfortbatt-5_5in-r23-15_25';
    const under = (x: number, y: number) => ({
      ...h.point(x, y),
      hit: {
        part: { id: joist! } as never,
        point: { x, y, z: 0 },
        normal: { x: 0, y: 0, z: -1 },
        face: 'front' as never,
      },
    });
    const step = new PlaceTool(h.env()).click(under(3000, 1000));
    expect(step?.error).toBeUndefined();
    h.run(step);
    const batt = Object.values(h.doc().parts).find((p) =>
      p.catalogItemId.includes('rockwool-bay'),
    )!;
    expect(batt.dims.kind).toBe('sheet');
    h.state.activeItemId = 'lumber.solidblock.2x10';
    h.run(new PlaceTool(h.env()).click(under(3000, 1000)));
    const block = Object.values(h.doc().parts).find((p) => p.catalogItemId.includes('solidblock'))!;
    expect((block.dims as { length: number }).length).toBeGreaterThan(300);
    expect((block.dims as { length: number }).length).toBeLessThan(610);
  });

  it('a draft stop stands across the bay and fills its depth', () => {
    const h = harness({ generated: true });
    const f = new AssemblyTool(h.env(), 'floor');
    f.click(h.point(0, 0));
    h.run(f.click(h.point(7000, 5000)));
    const floor = Object.values(h.doc().assemblies)[0]!;
    const joist = [...h.env().parts.keys()].find((k) => k.startsWith(`${floor.id}#joists/`))!;
    h.state.activeItemId = 'insulation.draftstop.gypsum-1_2';
    const step = new PlaceTool(h.env()).click({
      ...h.point(3000, 1000),
      hit: {
        part: { id: joist } as never,
        point: { x: 3000, y: 1000, z: 0 },
        normal: { x: 0, y: 0, z: -1 },
        face: 'front' as never,
      },
    });
    expect(step?.error).toBeUndefined();
    h.run(step);
    const part = Object.values(h.doc().parts).find((p) => p.catalogItemId.includes('draftstop'))!;
    if (part.dims.kind !== 'sheet') throw new Error('not a sheet');
    const ys = part.dims.outline.outer.map((q) => q.y);
    // as tall as the joists are deep, and standing: its thickness lies along the joists
    expect(Math.max(...ys)).toBeGreaterThan(100);
    const t = quatRotate(part.transform.rotation, { x: 0, y: 0, z: 1 });
    expect(Math.abs(t.z)).toBeLessThan(0.01);
    expect(Math.hypot(t.x, t.y)).toBeCloseTo(1, 5);
  });
});

describe('electrical boxes', () => {
  it('cannot be put on top of another box on the same face', () => {
    const h = harness({ generated: true });
    const w = new AssemblyTool(h.env(), 'wall');
    w.click(h.point(1000, 1000));
    w.click(h.point(7000, 1000));
    h.run(w.confirm());
    const id = Object.values(h.doc().assemblies)[0]!.id;
    const at = (x: number, z: number) => ({
      ...h.point(x, 1000),
      hit: {
        part: { id: `${id}#studs/field/1` } as never,
        point: { x, y: 1000, z },
        normal: { x: 0, y: 1, z: 0 },
        face: 'front' as never,
      },
    });
    h.run(new AssemblyTool(h.env(), 'wallBox').click(at(3000, 400)));
    expect(Object.values(h.doc().assemblies).filter((a) => a.type === 'wallBox')).toHaveLength(1);
    const again = new AssemblyTool(h.env(), 'wallBox').click(at(3000, 400));
    expect(again?.error).toMatch(/already a box/);
    // beside it is fine
    h.run(new AssemblyTool(h.env(), 'wallBox').click(at(4500, 400)));
    expect(Object.values(h.doc().assemblies).filter((a) => a.type === 'wallBox')).toHaveLength(2);
  });
});

describe('shadows before the first click', () => {
  it('a fixture and a rack show their size where the cursor is', () => {
    const h = harness();
    for (const kind of ['toilet', 'rack'] as const) {
      const t = new AssemblyTool(h.env(), kind as never);
      t.pointerMove(h.point(2000, 3000));
      const pv = t.preview();
      expect(pv.boxes, kind).toHaveLength(1);
      const b = pv.boxes[0]!;
      expect(b.max.x - b.min.x, kind).toBeGreaterThan(100);
      expect(b.max.z, kind).toBeGreaterThan(100);
    }
  });
});

describe('a shadow for catalog items before the first click', () => {
  it.each([
    ['lumber.spf.2x4'],
    ['sheet.osb.7_16'],
    ['masonry.brick.modular'],
    ['plumbing.fixture.tub'],
  ])('%s shows where it will go', (id) => {
    const h = harness();
    h.state.activeItemId = id;
    const t = new PlaceTool(h.env(), { whole: true });
    t.pointerMove(h.point(1500, 2500));
    const pv = t.preview();
    expect(pv.boxes).toHaveLength(1);
    // the shadow is at the cursor
    const m = pv.boxes[0]!.matrix;
    expect(Math.abs(m[12]! - 1500)).toBeLessThan(3000);
    expect(pv.boxes[0]!.max.x - pv.boxes[0]!.min.x).toBeGreaterThan(10);
  });
});

describe('a railing round a deck', () => {
  it('goes along every open side and not the side against the house', () => {
    const h = harness({ generated: true });
    const d = new AssemblyTool(h.env(), 'deck');
    d.click(h.point(0, 0));
    h.run(d.click(h.point(4000, 3000)));
    const deck = Object.values(h.doc().assemblies).find((a) => a.type === 'deck')!;
    const step = new AssemblyTool(h.env(), 'railing').railingRound(deck.id);
    expect(step.error).toBeUndefined();
    h.run(step);
    const rail = Object.values(h.doc().assemblies).find((a) => a.type === 'railing')!;
    expect(rail).toBeDefined();
    expect(rail.host).toEqual({ kind: 'assembly', assemblyId: deck.id });
    const path = (rail.params as { path: Array<{ x: number; y: number }> }).path;
    // a four-sided deck: at least three open sides, so at least four points
    expect(path.length).toBeGreaterThanOrEqual(4);
  });
});

describe('a click puts a whole piece where you click', () => {
  it('a sheet goes down at its full size, centred on the click, and R turns it', () => {
    const h = harness();
    h.state.activeItemId = 'sheet.plywood.cdx.1_4';
    const tool = new PlaceTool(h.env(), { whole: true });
    expect(tool.prompt()).toMatch(/whole sheet/);
    h.run(tool.click(h.point(5000, 5000)));
    const first = Object.values(h.doc().parts)[0]!;
    if (first.dims.kind !== 'sheet') throw new Error('not a sheet');
    const xs = first.dims.outline.outer.map((q) => q.x);
    const ys = first.dims.outline.outer.map((q) => q.y);
    // 4 ft by 8 ft, 4 along x and 8 along y, centred on the click
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1219.2, 0);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(2438.4, 0);
    expect(first.transform.position.x).toBeCloseTo(5000 - 609.6, 0);
    expect(first.transform.position.y).toBeCloseTo(5000 - 1219.2, 0);
    // R turns the next one a quarter
    expect(tool.key('r')).toBe(true);
    const turnedTool = new PlaceTool(h.env(), { whole: true });
    turnedTool.key('r');
    h.run(turnedTool.click(h.point(0, 0)));
    const second = Object.values(h.doc().parts).find((p) => p.id !== first.id)!;
    if (second.dims.kind !== 'sheet') throw new Error('not a sheet');
    const x2 = second.dims.outline.outer.map((q) => q.x);
    expect(Math.max(...x2) - Math.min(...x2)).toBeCloseTo(2438.4, 0);
  });
  it('a board goes down at its stock length, centred, and Shift+click sizes one by hand', () => {
    const h = harness();
    h.state.activeItemId = seedItem(h, two4 as never).id;
    const tool = new PlaceTool(h.env(), { whole: true });
    h.run(tool.click(h.point(1000, 1000)));
    const part = Object.values(h.doc().parts)[0]!;
    expect(part.dims.kind === 'linear' && part.dims.length > 2000).toBe(true);
    // the preview before the click is that board
    const t2 = new PlaceTool(h.env(), { whole: true });
    t2.pointerMove(h.point(0, 0));
    expect(t2.preview().boxes).toHaveLength(1);
    // Shift+click starts a board of the length you choose
    expect(t2.click({ ...h.point(0, 0), shift: true })).toBeUndefined();
    expect(t2.prompt()).toContain('click the end point');
  });
  it('R turns a unit a quarter', () => {
    const h = harness();
    h.state.activeItemId = 'tile.mesh-tape';
    const tool = new PlaceTool(h.env());
    tool.key('r');
    h.run(tool.click(h.point(0, 0)));
    const part = Object.values(h.doc().parts)[0]!;
    close(quatRotate(part.transform.rotation, { x: 1, y: 0, z: 0 }), { x: 0, y: 1, z: 0 }, 4);
  });

  it('a breaker is not dropped about the room: it comes from the cables that leave a panel', () => {
    const h = harness();
    h.state.activeItemId = 'electrical.breaker.20a';
    const t = new PlaceTool(h.env());
    expect(t.prompt()).toMatch(/cables that leave a panel/);
    expect(t.click(h.point(0, 0))?.error).toMatch(/cables that leave a panel/);
    expect(Object.values(h.doc().parts)).toHaveLength(0);
  });
});
