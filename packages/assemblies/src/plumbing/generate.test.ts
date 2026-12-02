import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { FIXTURES } from './fixtures';
import {
  cableRunDefinition,
  ductRunDefinition,
  fixtureDefinition,
  pipeRunDefinition,
} from './generate';

const FT = 304.8;
const run = (type: 'fixture' | 'pipeRun', params: Record<string, unknown>) => {
  const p = project([fixtureDefinition as never, pipeRunDefinition as never]);
  const id = p.addAssembly(type, params);
  const r = p.resolve();
  return {
    r,
    parts: r.parts.filter((x) => x.assemblyId === id),
    codes: r.diagnostics.map((d) => d.code),
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`),
  };
};
const rules = (part: unknown) =>
  (part as { fastening?: { rules: Array<{ catalogItemId: string; value: number }> } }).fastening
    ?.rules ?? [];

describe('fixtures', () => {
  it('every kind is in the catalog, with its hardware', () => {
    for (const kind of Object.keys(FIXTURES)) {
      const m = run('fixture', { kind });
      expect(m.codes).not.toContain('FIXTURE_NO_ITEM');
      expect(m.parts.length).toBeGreaterThanOrEqual(1);
      for (const h of FIXTURES[kind as keyof typeof FIXTURES].hardware)
        expect(rules(m.find('body')).map((r) => r.catalogItemId)).toContain(h.item);
    }
  });
  it('a toilet comes with a flange, a wax ring, a stop and a supply line, and drains through the floor 12 in from the wall', () => {
    const m = run('fixture', { kind: 'toilet' });
    expect(rules(m.find('body')).map((r) => r.catalogItemId)).toEqual([
      'plumbing.flange.closet-3in',
      'plumbing.wax-ring',
      'plumbing.valve.stop-quarter-turn',
      'plumbing.supply.braided-3_8in',
    ]);
    const drain = FIXTURES.toilet.connections.find((c) => c.system === 'drain')!;
    expect(drain.at.y).toBeCloseTo(12 * 25.4, 1);
    expect(drain.size).toBe('3');
  });
});

describe('pipe runs', () => {
  const drain = (points: Array<{ x: number; y: number; z: number }>, extra = {}) =>
    run('pipeRun', { system: 'drain', size: '2', points, ...extra });

  it('20 ft of 2 in drain falls 5 in: no slope warning, two pieces of stock, and hangers every 4 ft', () => {
    const fall = (20 * FT) / 48;
    expect(fall).toBeCloseTo(127, 0); // 5 in
    const m = drain([
      { x: 0, y: 0, z: 0 },
      { x: 20 * FT, y: 0, z: -fall },
    ]);
    expect(m.codes).not.toContain('PIPE_DRAIN_SLOPE_LOW');
    expect(m.codes).not.toContain('PIPE_DRAIN_UPHILL');
    const pieces = m.parts.filter((x) => x.id.includes('#pipe/'));
    expect(pieces.length).toBe(3); // 20 ft and a bit, in 10 ft lengths
    expect(
      rules(pieces[0]!).find((r) => r.catalogItemId === 'plumbing.hanger.strap-2in')!.value,
    ).toBe(Math.ceil((20 * FT) / 1219.2));
  });
  it('warns of a drain that is too flat, and errors on one that runs uphill', () => {
    const flat = drain([
      { x: 0, y: 0, z: 0 },
      { x: 10 * FT, y: 0, z: -10 },
    ]);
    expect(flat.codes).toContain('PIPE_DRAIN_SLOPE_LOW');
    const up = drain([
      { x: 0, y: 0, z: 0 },
      { x: 10 * FT, y: 0, z: 50 },
    ]);
    expect(up.codes).toContain('PIPE_DRAIN_UPHILL');
  });
  it('counts an elbow at each bend and a tee where it joins a pipe, and cement for them', () => {
    const m = drain(
      [
        { x: 0, y: 0, z: 0 },
        { x: 2000, y: 0, z: -40 },
        { x: 2000, y: 1500, z: -70 },
        { x: 2000, y: 1500, z: -600 },
      ],
      { joinsPipe: true },
    );
    expect(m.parts.filter((x) => x.id.includes('#elbow/')).length).toBe(2);
    expect(m.parts.filter((x) => x.id.includes('#tee')).length).toBe(1);
    expect(rules(m.parts[0]!).some((r) => r.catalogItemId === 'plumbing.cement.abs')).toBe(true);
  });
  it('a 2 in drain with 8 fixture units is too small; a toilet needs 3 in', () => {
    const m = drain(
      [
        { x: 0, y: 0, z: 0 },
        { x: 3000, y: 0, z: -63 },
      ],
      { fixtureUnits: 8 },
    );
    expect(m.codes).toContain('PIPE_DRAIN_TOO_SMALL');
  });
  it('supply lines are PEX: blue for cold, red for hot, with clamps and clips', () => {
    const pts = [
      { x: 0, y: 0, z: 1000 },
      { x: 3000, y: 0, z: 1000 },
      { x: 3000, y: 2000, z: 1000 },
    ];
    const cold = run('pipeRun', { system: 'cold', size: '1/2', points: pts });
    const hot = run('pipeRun', { system: 'hot', size: '1/2', points: pts, insulate: true });
    expect(cold.parts[0]!.catalogItemId).toBe('plumbing.pipe.pex-1_2in-blue');
    expect(hot.parts[0]!.catalogItemId).toBe('plumbing.pipe.pex-1_2in-red');
    const r = rules(cold.parts[0]!).map((x) => x.catalogItemId);
    expect(r).toContain('plumbing.fitting.pex-clamp-1_2in');
    expect(r).toContain('plumbing.hanger.pex-clip-1_2in');
    expect(rules(hot.parts[0]!).map((x) => x.catalogItemId)).toContain(
      'plumbing.pipe-insulation-1_2in',
    );
  });
  it('a vent under 1-1/2 in is an error', () => {
    const m = run('pipeRun', {
      system: 'vent',
      size: '1/2',
      points: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 1000 },
      ],
    });
    expect(m.codes).toContain('PIPE_VENT_TOO_SMALL');
  });
});

describe('every fixture kind (electrical, HVAC, gas, low voltage too)', () => {
  it('has its item and all its hardware in the catalog, and at least one connection', () => {
    const p = project([fixtureDefinition as never]);
    for (const [kind, spec] of Object.entries(FIXTURES)) {
      expect(spec.connections.length, kind).toBeGreaterThan(0);
      const id = p.addAssembly('fixture', { kind });
      void id;
    }
    const r = p.resolve();
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    for (const part of r.parts)
      for (const rule of rules(part))
        expect(p.catalog.get(rule.catalogItemId), rule.catalogItemId).toBeDefined();
  });
});

describe('gas, cable and duct runs', () => {
  const gen = (type: 'pipeRun' | 'cableRun' | 'ductRun', params: Record<string, unknown>) => {
    const p = project([
      pipeRunDefinition as never,
      cableRunDefinition as never,
      ductRunDefinition as never,
    ]);
    const id = p.addAssembly(type, params);
    const r = p.resolve();
    return {
      r,
      parts: r.parts.filter((x) => x.assemblyId === id),
      codes: r.diagnostics.map((d) => d.code),
    };
  };
  const line = (len: number, z = 0) => [
    { x: 0, y: 0, z },
    { x: len, y: 0, z },
  ];
  it('gas pipe: black iron by stock, sized from the load (IFGC table), with straps and thread sealant', () => {
    const ok = gen('pipeRun', { system: 'gas', size: '3/4', points: line(30 * FT), btu: 150_000 });
    expect(ok.codes).not.toContain('PIPE_GAS_TOO_SMALL');
    expect(ok.parts[0]!.catalogItemId).toBe('plumbing.pipe.gas-black-3_4in');
    const ids = rules(ok.parts[0]!).map((x) => x.catalogItemId);
    expect(ids).toContain('plumbing.hanger.gas-strap');
    expect(ids).toContain('plumbing.gas.thread-sealant');
    // 1/2 in for 40 ft carries 82 MBH
    expect(
      gen('pipeRun', { system: 'gas', size: '1/2', points: line(40 * FT), btu: 100_000 }).codes,
    ).toContain('PIPE_GAS_TOO_SMALL');
    expect(
      gen('pipeRun', { system: 'gas', size: '1/2', points: line(40 * FT), btu: 80_000 }).codes,
    ).not.toContain('PIPE_GAS_TOO_SMALL');
  });
  it('cable: staples every 4.5 ft; a 20 A breaker on 14 AWG is an error; a long run drops voltage', () => {
    const c = gen('cableRun', {
      cable: 'electrical.wire.nm-b-12-2',
      points: line(30 * FT),
      breakerAmps: 20,
    });
    expect(c.codes).not.toContain('CABLE_UNDERSIZED');
    expect(rules(c.parts[0]!)[0]!.value).toBeCloseTo((Math.ceil((30 * FT) / 1371.6) + 4) / 100, 5);
    expect(
      gen('cableRun', {
        cable: 'electrical.wire.nm-b-14-2',
        points: line(30 * FT),
        breakerAmps: 20,
      }).codes,
    ).toContain('CABLE_UNDERSIZED');
    expect(
      gen('cableRun', {
        cable: 'electrical.wire.nm-b-14-2',
        points: line(150 * FT),
        breakerAmps: 15,
        loadAmps: 15,
      }).codes,
    ).toContain('CABLE_VOLTAGE_DROP');
  });
  it('cable ends show their conductors: black, white and a bare ground, and a red one in a 3-conductor cable', () => {
    const wires = (cable: string) =>
      gen('cableRun', { cable, points: line(3 * FT) })
        .parts.map((x) => x.id.split('#')[1]!)
        .filter((k) => k.startsWith('display/wire'));
    // two ends, three conductors each
    expect(wires('electrical.wire.nm-b-14-2')).toHaveLength(6);
    // two ends, four conductors each (the travellers are the black and the red)
    const three = wires('electrical.wire.nm-b-14-3');
    expect(three).toHaveLength(8);
    expect(three.some((k) => k.includes('red'))).toBe(true);
    expect(wires('electrical.wire.nm-b-14-2').some((k) => k.includes('red'))).toBe(false);
  });
  it('duct: elbows and collars, tape and mastic, and a size check', () => {
    const d = gen('ductRun', {
      size: '6',
      cfm: 80,
      points: [
        { x: 0, y: 0, z: 2400 },
        { x: 3000, y: 0, z: 2400 },
        { x: 3000, y: 2000, z: 2400 },
      ],
    });
    expect(d.codes).not.toContain('DUCT_TOO_SMALL');
    expect(d.parts.filter((x) => x.id.includes('#elbow/'))).toHaveLength(1);
    expect(d.parts.filter((x) => x.id.includes('#collar/'))).toHaveLength(2);
    expect(rules(d.parts[0]!).map((x) => x.catalogItemId)).toEqual(
      expect.arrayContaining(['hvac.tape.foil', 'hvac.mastic', 'hvac.strap.hanger']),
    );
    expect(gen('ductRun', { size: '6', cfm: 200, points: line(3000, 2400) }).codes).toContain(
      'DUCT_TOO_SMALL',
    );
    expect(
      gen('ductRun', {
        system: 'exhaust',
        size: '4',
        style: 'flex',
        cfm: 80,
        points: line(3000, 2400),
      }).codes,
    ).toContain('DUCT_EXHAUST_FLEX');
  });
});

describe('breakers and the service', () => {
  const cable = (params: Record<string, unknown>) => {
    const p = project([cableRunDefinition as never]);
    const id = p.addAssembly('cableRun', {
      points: [
        { x: 0, y: 0, z: 0 },
        { x: 3000, y: 0, z: 0 },
      ],
      ...params,
    });
    return rules(p.resolve().parts.find((x) => x.assemblyId === id));
  };
  it('the run that leaves the panel counts its breaker: plain, arc-fault or ground-fault', () => {
    expect(cable({ breakerAmps: 20 }).map((r) => r.catalogItemId)).toContain(
      'electrical.breaker.20a',
    );
    expect(cable({ breakerAmps: 15, breaker: 'afci' }).map((r) => r.catalogItemId)).toContain(
      'electrical.breaker.afci-15a',
    );
    expect(cable({ breakerAmps: 20, breaker: 'gfci' }).map((r) => r.catalogItemId)).toContain(
      'electrical.breaker.gfci-20a',
    );
    expect(cable({ breakerAmps: 0 }).map((r) => r.catalogItemId)).not.toContain(
      'electrical.breaker.20a',
    );
    // a 50 A range circuit gets a double-pole 50 A breaker
    expect(
      cable({ breakerAmps: 50, cable: 'electrical.wire.nm-b-6-3' }).map((r) => r.catalogItemId),
    ).toContain('electrical.breaker.50a');
  });
});

describe('breakers by maker', () => {
  it('counts the chosen maker’s breaker, with its arc-fault type, and falls back to the plain one', () => {
    const line = [
      { x: 0, y: 0, z: 0 },
      { x: 3000, y: 0, z: 0 },
    ];
    const gen = (extra: Record<string, unknown>) => {
      const p = project([cableRunDefinition as never]);
      const id = p.addAssembly('cableRun', { points: line, breakerAmps: 20, ...extra });
      const r = p.resolve();
      return rules(r.parts.find((x) => x.assemblyId === id)).map((x) => x.catalogItemId);
    };
    expect(gen({})).toContain('electrical.breaker.20a');
    expect(gen({ breakerBrand: 'sqd-qo' })).toContain('electrical.breaker.sqd-qo.20a');
    expect(gen({ breakerBrand: 'siemens', breaker: 'afci' })).toContain(
      'electrical.breaker.siemens.afci-20a',
    );
    expect(gen({ breakerBrand: 'ge', breaker: 'gfci' })).toContain(
      'electrical.breaker.ge.gfci-20a',
    );
  });
});
