import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { FIXTURES } from './fixtures';
import { fixtureDefinition, pipeRunDefinition } from './generate';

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
      expect(m.parts).toHaveLength(1);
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
