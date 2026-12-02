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

  it('stairs: the first click is the middle of the top step, the second says which way they go down', () => {
    const h = harness();
    const d = new AssemblyTool(h.env(), 'deck');
    d.click(h.point(0, 0));
    h.run(d.click(h.point(4000, 3000)));
    const deck = Object.values(h.doc().assemblies)[0]!;
    h.state.selection = [{ kind: 'assembly', id: deck.id }];
    const s = new AssemblyTool(h.env(), 'stair');
    s.click({ ...h.point(1000, 3000), alt: true }); // the top step, at the deck's north edge (Alt: by hand)
    h.run(s.click(h.point(1000, 4000))); // they go down toward +y
    const stair = Object.values(h.doc().assemblies).find((a) => a.type === 'stair')!;
    expect(stair.params['totalRise']).toBe(deck.params['height']);
    // the stair's x axis climbs from the foot to the top: back toward -y
    expect(stair.placement.rotation.z).toBeCloseTo(-Math.SQRT1_2, 6);
    // the foot is a stair-run out from the click, however long that is: the top lands on the deck's edge
    const treads = Math.ceil(Number(deck.params['height']) / 196.85 - 1e-9) - 1;
    expect(stair.placement.position.y).toBeCloseTo(3000 + treads * 254, 3);
    // and the middle of the stair is under the click
    expect(stair.placement.position.x).toBeCloseTo(1000 - Number(stair.params['width']) / 2, 3);
    const bad = new AssemblyTool(h.env(), 'stair');
    bad.click({ ...h.point(0, 0), alt: true });
    expect(bad.click({ ...h.point(0, 0), alt: true })!.error).toBeDefined();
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

describe('walls, openings, floors and foundations', () => {
  const room = (h: ReturnType<typeof harness>) => {
    const t = new AssemblyTool(h.env(), 'wall');
    t.click(h.point(0, 0));
    t.click(h.point(5000, 0));
    t.click(h.point(5000, 4000));
    t.click(h.point(0, 4000));
    return t.click(h.point(0, 0)); // back at the start: closes the room
  };

  it('a closed room is four joined walls: one through and one butt at every corner', () => {
    const h = harness();
    const step = room(h)!;
    expect(step.done).toBe(true);
    h.run(step);
    const walls = Object.values(h.doc().assemblies).filter((a) => a.type === 'wall');
    expect(walls).toHaveLength(4);
    const kinds = walls.flatMap((w) => {
      const e = (w.params as { ends: { start: { kind: string }; end: { kind: string } } }).ends;
      return [e.start.kind, e.end.kind];
    });
    expect(kinds.filter((k) => k === 'through')).toHaveLength(4);
    expect(kinds.filter((k) => k === 'butt')).toHaveLength(4);
    expect(walls.every((w) => w.relations.length === 2)).toBe(true);
    expect(walls[0]!.placement.position).toEqual({ x: 0, y: 0, z: 0 });
    expect((walls[0]!.params as { length: number }).length).toBe(5000);
    expect(step.select).toHaveLength(4);
    h.bus.undo();
    expect(Object.keys(h.doc().assemblies)).toHaveLength(0);
  });

  it('an exterior wall has sheathing outside and drywall inside; an interior wall has drywall on both faces and no sheathing', () => {
    const kinds = (kind: 'wall' | 'interiorWall') => {
      const h = harness();
      const t = new AssemblyTool(h.env(), kind);
      t.click(h.point(0, 0));
      h.run(t.click(h.point(5000, 0)) ?? t.confirm());
      const w = Object.values(h.doc().assemblies).find((a) => a.type === 'wall')!;
      return (w.params as { layers: Array<{ kind: string; side: string }> }).layers.map(
        (l) => `${l.kind}:${l.side}`,
      );
    };
    expect(kinds('wall')).toContain('sheathing:exterior');
    const interior = kinds('interiorWall');
    expect(interior).toEqual(['drywall:exterior', 'drywall:interior']);
  });

  it('the ends of a corner name the wall they meet, so a wall keeps its length when its studs change', () => {
    const h = harness();
    h.run(room(h)!);
    const walls = Object.values(h.doc().assemblies).filter((a) => a.type === 'wall');
    for (const w of walls) {
      const e = (w.params as { ends: Record<'start' | 'end', { meets?: string }> }).ends;
      for (const end of [e.start, e.end]) expect(walls.some((o) => o.id === end.meets)).toBe(true);
    }
  });

  it('Enter finishes an open run, and a new wall joins one already there', () => {
    const h = harness();
    const a = new AssemblyTool(h.env(), 'wall');
    a.click(h.point(0, 0));
    a.click(h.point(6000, 0));
    h.run(a.confirm());
    const b = new AssemblyTool(h.env(), 'wall');
    b.click(h.point(2000, 0)); // starts on the side of the first wall
    b.click(h.point(2000, 3000));
    h.run(b.confirm());
    const [first, second] = Object.values(h.doc().assemblies);
    expect((second!.params as { ends: { start: { kind: string } } }).ends.start.kind).toBe('butt');
    expect((first!.params as { tees: unknown[] }).tees).toEqual([{ at: 2000 }]);
  });

  it('a door or window goes where a wall was clicked, and not elsewhere', () => {
    const h = harness();
    const w = new AssemblyTool(h.env(), 'wall');
    w.click(h.point(1000, 1000));
    w.click(h.point(7000, 1000));
    h.run(w.confirm());
    const wall = Object.values(h.doc().assemblies)[0]!;
    const door = new AssemblyTool(h.env(), 'door');
    const onWall = (x: number) => ({
      ...h.point(x, 1000),
      hit: {
        part: { id: `${wall.id}#studs/field/1` } as never,
        point: { x, y: 1000, z: 500 },
        normal: { x: 0, y: 1, z: 0 },
        face: 'front' as never,
      },
    });
    h.run(door.click(onWall(4000)));
    const opening = Object.values(h.doc().assemblies).find((a) => a.type === 'opening')!;
    expect(opening.host).toEqual({ kind: 'assembly', assemblyId: wall.id });
    expect(opening.params).toMatchObject({ kind: 'door', offset: 3000, sillHeight: 0 });
    expect(door.click(h.point(0, 0))!.error).toMatch(/wall/);
    expect(door.click(onWall(1100))!.error).toMatch(/end of the wall/);
    h.run(new AssemblyTool(h.env(), 'window').click(onWall(5500)));
    expect(Object.values(h.doc().assemblies).filter((a) => a.type === 'opening')).toHaveLength(2);
  });

  it('floors and foundations are rectangles', () => {
    const h = harness();
    const f = new AssemblyTool(h.env(), 'floor');
    f.click(h.point(0, 0));
    h.run(f.click(h.point(7000, 5000)));
    const g = new AssemblyTool(h.env(), 'foundation');
    g.click(h.point(0, 0));
    h.run(g.click(h.point(7000, 5000)));
    expect(
      Object.values(h.doc().assemblies)
        .map((a) => a.type)
        .sort(),
    ).toEqual(['floor', 'foundation']);
  });
});

describe('drawing on a level', () => {
  const house = (h: ReturnType<typeof harness>) => {
    const base = { phaseCreatedId: h.doc().settings.currentPhaseId };
    const sid = h.env().ids();
    const l1 = h.env().ids();
    const l2 = h.env().ids();
    h.bus.dispatch({
      type: 'structure.create',
      payload: {
        structure: {
          id: sid,
          kind: 'house',
          name: 'House',
          ...base,
          transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          levelIds: [],
        },
      },
    });
    h.bus.dispatch({
      type: 'level.create',
      payload: {
        level: { id: l1, name: 'Main', structureId: sid, elevation: 0, height: 2700, ...base },
      },
    });
    h.bus.dispatch({
      type: 'level.create',
      payload: {
        level: {
          id: l2,
          name: 'Upper',
          structureId: sid,
          elevation: 3000,
          height: 2700,
          defaultWallHeight: 2400,
          ...base,
        },
      },
    });
    return { l1, l2 };
  };

  it('walls and floors are built on the active level, at its elevation, with its wall height', () => {
    const h = harness();
    const { l2 } = house(h);
    h.state.activeLevelId = l2;
    h.state.plane = {
      origin: { x: 0, y: 0, z: 3000 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const t = new AssemblyTool(h.env(), 'wall');
    t.click(h.point(0, 0, 3000));
    t.click(h.point(4000, 0, 3000));
    h.run(t.confirm());
    const wall = Object.values(h.doc().assemblies)[0]!;
    expect(wall.host).toEqual({ kind: 'level', levelId: l2 });
    expect(wall.placement.position.z).toBe(0);
    expect((wall.params as { height: number }).height).toBe(2400);
    const f = new AssemblyTool(h.env(), 'floor');
    f.click(h.point(0, 0, 3000));
    h.run(f.click(h.point(4000, 3000, 3000)));
    expect(Object.values(h.doc().assemblies).find((a) => a.type === 'floor')!.host).toEqual({
      kind: 'level',
      levelId: l2,
    });
  });

  it('with no level chosen, work is on the site; decks stay on the site either way; walls only join walls on their level', () => {
    const h = harness();
    const { l1, l2 } = house(h);
    const a = new AssemblyTool(h.env(), 'wall');
    a.click(h.point(0, 0));
    a.click(h.point(5000, 0));
    h.run(a.confirm());
    expect(Object.values(h.doc().assemblies)[0]!.host).toEqual({ kind: 'site' });
    h.state.activeLevelId = l1;
    const d = new AssemblyTool(h.env(), 'deck');
    d.click(h.point(0, 0));
    h.run(d.click(h.point(4000, 3000)));
    expect(Object.values(h.doc().assemblies).find((x) => x.type === 'deck')!.host).toEqual({
      kind: 'site',
    });
    h.state.activeLevelId = l2;
    const b = new AssemblyTool(h.env(), 'wall');
    b.click(h.point(0, 0));
    b.click(h.point(0, 4000));
    h.run(b.confirm());
    const upper = Object.values(h.doc().assemblies).find(
      (x) => x.type === 'wall' && x.host.kind === 'level',
    )!;
    // the wall below ends at the same point, but it is on another floor: no join
    expect((upper.params as { ends: { start: { kind: string } } }).ends.start.kind).toBe('free');
  });
});
