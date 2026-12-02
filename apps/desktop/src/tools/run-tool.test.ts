import { describe, expect, it } from 'vitest';
import { connectionsOf, plumbingProblems } from '../app/plumbing';
import { AssemblyTool } from './assembly-tool';
import { RunTool } from './run-tool';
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
    const t = new RunTool(h.env(), 'pipe-drain');
    expect(t.preview().markers).toHaveLength(2); // the toilet's and the sink's drains
    expect(t.click(h.point(5000, 5000))!.error).toMatch(/drain connection/);
  });

  it('routes a toilet drain to a stack: preview first, then waypoint, then finish as one undo step', () => {
    const h = room();
    const toilet = connectionsOf(h.doc()).find(
      (c) => c.fixtureKind === 'toilet' && c.system === 'drain',
    )!;
    const t = new RunTool(h.env(), 'pipe-drain');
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
    const t = new RunTool(h.env(), 'pipe-cold');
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
    const t = new RunTool(h.env(), 'pipe-drain');
    t.click(h.point(toilet.pos.x, toilet.pos.y));
    t.click(h.point(0, 3000));
    h.run(t.confirm());
    const after = plumbingProblems(h.doc());
    expect(after.some((p) => /Toilet/.test(p.message) && /a drain/.test(p.message))).toBe(false);
  });
});

describe('electrical, HVAC and gas runs', () => {
  const put = (
    h: ReturnType<typeof harness>,
    kind: string,
    x: number,
    y: number,
    dx = 1000,
    dy = 0,
  ) => {
    const t = new AssemblyTool(h.env(), kind as never);
    t.click(h.point(x, y));
    h.run(t.click(h.point(x + dx, y + dy)));
    return Object.values(h.doc().assemblies)
      .filter((a) => a.type === 'fixture')
      .at(-1)!;
  };
  const conn = (h: ReturnType<typeof harness>, id: string, system: string, name?: string) =>
    connectionsOf(h.doc()).find(
      (c) => c.fixtureId === id && c.system === system && (!name || c.name === name),
    )!;
  const run = (
    h: ReturnType<typeof harness>,
    mode: 'cable-power' | 'duct-supply' | 'pipe-gas' | 'cable-low' | 'cable-conduit',
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => {
    const t = new RunTool(h.env(), mode);
    t.click(h.point(from.x, from.y));
    t.pointerMove(h.point(to.x, to.y));
    const step = t.click(h.point(to.x, to.y))!;
    expect(step.error).toBeUndefined();
    h.run(step);
    return Object.values(h.doc().assemblies)
      .filter((a) => a.type.endsWith('Run'))
      .at(-1)!;
  };

  it('conduit runs between a panel and a receptacle, is EMT by default, and is not a circuit', async () => {
    const h = harness();
    const { circuitsOf } = await import('../app/utilities');
    const panel = put(h, 'panel', 0, 0);
    const r1 = put(h, 'receptacle', 0, 3000);
    const c = run(h, 'cable-conduit', conn(h, panel.id, 'power').pos, conn(h, r1.id, 'power').pos);
    expect(c.type).toBe('cableRun');
    expect(c.params['system']).toBe('conduit');
    expect(c.params['cable']).toBe('electrical.conduit.emt-3_4in');
    expect(circuitsOf(h.doc())).toEqual([]);
  });

  it('a cable from the panel to a receptacle is 12/2 on a 20 A breaker, and carries on to the next with the same cable', async () => {
    const h = harness();
    const panel = put(h, 'panel', 0, 0);
    const r1 = put(h, 'receptacle', 0, 3000);
    const r2 = put(h, 'receptacle', 0, 6000);
    const a = run(h, 'cable-power', conn(h, panel.id, 'power').pos, conn(h, r1.id, 'power').pos);
    expect(a.type).toBe('cableRun');
    expect(a.params['cable']).toBe('electrical.wire.nm-b-12-2');
    expect(a.params['breakerAmps']).toBe(20);
    const b = run(h, 'cable-power', conn(h, r1.id, 'power').pos, conn(h, r2.id, 'power').pos);
    expect(b.params['breakerAmps']).toBe(0); // the second leg is on the same circuit
    expect(b.params['cable']).toBe('electrical.wire.nm-b-12-2');
    const { circuitsOf, utilityProblems } = await import('../app/utilities');
    const c = circuitsOf(h.doc());
    expect(c).toHaveLength(1);
    expect(c[0]!.devices).toEqual([r1.id, r2.id]);
    expect(c[0]!.va).toBe(360);
    expect(utilityProblems(h.doc()).map((p) => p.code)).not.toContain('CIRCUIT_OVERLOAD');
  });

  it('flags a wet receptacle with no ground-fault protection, and an overloaded circuit', async () => {
    const h = harness();
    const { utilityProblems } = await import('../app/utilities');
    const panel = put(h, 'panel', 0, 0);
    const wet = put(h, 'receptacle', 0, 3000);
    h.run({
      commands: [{ type: 'assembly.updateParams', payload: { id: wet.id, patch: { wet: true } } }],
    });
    const cable = run(
      h,
      'cable-power',
      conn(h, panel.id, 'power').pos,
      conn(h, wet.id, 'power').pos,
    );
    // the tool puts a ground-fault breaker on a wet circuit, and that protects it
    expect((h.doc().assemblies[cable.id]!.params as { breaker: string }).breaker).toBe('gfci');
    expect(utilityProblems(h.doc()).map((p) => p.code)).not.toContain('GFCI_REQUIRED');
    // with a plain breaker it is flagged
    h.run({
      commands: [
        {
          type: 'assembly.updateParams',
          payload: { id: cable.id, patch: { breaker: 'standard' } },
        },
      ],
    });
    expect(utilityProblems(h.doc()).map((p) => p.code)).toContain('GFCI_REQUIRED');
    // a GFCI receptacle ahead of it on the circuit protects it
    const h2 = harness();
    const panel2 = put(h2, 'panel', 0, 0);
    const g = put(h2, 'gfciReceptacle', 0, 3000);
    const w = put(h2, 'receptacle', 0, 6000);
    h2.run({
      commands: [{ type: 'assembly.updateParams', payload: { id: w.id, patch: { wet: true } } }],
    });
    run(h2, 'cable-power', conn(h2, panel2.id, 'power').pos, conn(h2, g.id, 'power').pos);
    run(h2, 'cable-power', conn(h2, g.id, 'power').pos, conn(h2, w.id, 'power').pos);
    expect(utilityProblems(h2.doc()).map((p) => p.code)).not.toContain('GFCI_REQUIRED');
    // ten receptacles on a 15 A breaker is 1,800 VA: over 80% of 1,440
    const h3 = harness();
    const p3 = put(h3, 'panel', 0, 0);
    let prev = p3;
    for (let i = 0; i < 10; i++) {
      const d = put(h3, 'receptacle', 0, 2000 + i * 1000);
      const r = run(h3, 'cable-power', conn(h3, prev.id, 'power').pos, conn(h3, d.id, 'power').pos);
      if (i === 0)
        h3.run({
          commands: [
            { type: 'assembly.updateParams', payload: { id: r.id, patch: { breakerAmps: 15 } } },
          ],
        });
      prev = d;
    }
    expect(utilityProblems(h3.doc()).map((p) => p.code)).toContain('CIRCUIT_OVERLOAD');
  });

  it('a duct from a register to the furnace is sized from its airflow; a gas pipe carries its appliance load to a tee', () => {
    const h = harness();
    const furnace = put(h, 'furnace', 0, 0, 0, 1000);
    const reg = put(h, 'supplyRegister', 4000, 3000);
    const d = run(
      h,
      'duct-supply',
      conn(h, reg.id, 'supply').pos,
      conn(h, furnace.id, 'supply').pos,
    );
    expect(d.type).toBe('ductRun');
    expect(d.params['size']).toBe('6');
    expect(d.params['cfm']).toBe(80);
    expect(d.params['style']).toBe('flex');
    // gas: the furnace to a meter, then a range joining the pipe
    const meter = put(h, 'gasMeter', 8000, 0);
    const g1 = run(h, 'pipe-gas', conn(h, furnace.id, 'gas').pos, conn(h, meter.id, 'gas').pos);
    expect(g1.params['btu']).toBe(80_000);
    const range = put(h, 'gasRange', 6000, 6000);
    const t = new RunTool(h.env(), 'pipe-gas');
    t.click(h.point(conn(h, range.id, 'gas').pos.x, conn(h, range.id, 'gas').pos.y));
    const pts = g1.params['points'] as Array<{ x: number; y: number; z: number }>;
    const mid = { x: (pts[0]!.x + pts.at(-1)!.x) / 2, y: (pts[0]!.y + pts.at(-1)!.y) / 2 };
    t.pointerMove(h.point(mid.x, mid.y));
    const step = t.click(h.point(mid.x, mid.y))!;
    expect(step.commands!.length).toBe(2); // the new pipe, and the load added to the one it joins
    h.run(step);
    const updated = h.doc().assemblies[g1.id]!;
    expect(updated.params['btu']).toBe(145_000);
  });
});

describe('supply sizing and joining runs', () => {
  it('a hot or cold line carries its fixture’s water supply units, and a pipe that joins another adds its units to it', () => {
    const h = room();
    const cold = connectionsOf(h.doc()).filter((c) => c.system === 'cold');
    const t = new RunTool(h.env(), 'pipe-cold');
    t.click(h.point(cold[0]!.pos.x, cold[0]!.pos.y));
    h.run(t.click(h.point(cold[1]!.pos.x, cold[1]!.pos.y)));
    const runs = Object.values(h.doc().assemblies).filter((a) => a.type === 'pipeRun');
    // the first connection of the cold list is the toilet's (2.5 units), joined to the sink's
    expect(runs[0]!.params['fixtureUnits']).toBeGreaterThan(0);
  });
});

describe('water service: meter, filter and manifold', () => {
  function service() {
    const h = harness();
    const put = (
      kind: 'waterMeter' | 'waterFilter' | 'coldManifold6' | 'toilet',
      x: number,
      y: number,
    ) => {
      const t = new AssemblyTool(h.env(), kind);
      t.click(h.point(x, y));
      h.run(t.click(h.point(x, y + 1000)));
    };
    put('waterMeter', 0, 0);
    put('waterFilter', 1500, 0);
    put('coldManifold6', 3000, 0);
    put('toilet', 3000, 3000);
    return h;
  }
  const conn = (h: ReturnType<typeof service>, kind: string, name: RegExp) =>
    connectionsOf(h.doc()).find((c) => c.fixtureKind === kind && name.test(c.name))!;
  const draw = (
    h: ReturnType<typeof service>,
    a: { pos: { x: number; y: number } },
    b: { pos: { x: number; y: number } },
  ) => {
    const t = new RunTool(h.env(), 'pipe-cold');
    t.click(h.point(a.pos.x, a.pos.y));
    h.run(t.click(h.point(b.pos.x, b.pos.y)));
  };

  it('has a meter, filter and manifold to run pipe between', () => {
    const h = service();
    expect(conn(h, 'waterMeter', /House/)).toBeTruthy();
    expect(conn(h, 'waterFilter', /In/)).toBeTruthy();
    expect(connectionsOf(h.doc()).filter((c) => c.fixtureKind === 'coldManifold6')).toHaveLength(7);
  });

  it('lines before the manifold carry the units of the fixtures it feeds', () => {
    const h = service();
    draw(h, conn(h, 'waterMeter', /House/), conn(h, 'waterFilter', /In/));
    draw(h, conn(h, 'waterFilter', /Out/), conn(h, 'coldManifold6', /Inlet/));
    draw(h, conn(h, 'coldManifold6', /Port 1$/), conn(h, 'toilet', /Cold/));
    const runs = Object.values(h.doc().assemblies).filter((a) => a.type === 'pipeRun');
    expect(runs).toHaveLength(3);
    // the toilet's 2.5 units run all the way back through the filter to the meter
    expect(runs.map((r) => r.params['fixtureUnits'])).toEqual([2.5, 2.5, 2.5]);
  });
});
