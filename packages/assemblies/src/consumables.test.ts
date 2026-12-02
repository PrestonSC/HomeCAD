import { describe, expect, it } from 'vitest';
import seed from '../../../catalog/seed/us-core.json';
import { project } from './test-fixtures';
import { ceilingDefinition } from './ceiling/generate';
import { cableRunDefinition } from './plumbing/generate';
import { ceilingFixtureDefinition } from './ceiling-fixture/generate';
import { openingDefinition } from './opening/generate';
import { SUPPLIES } from './paint/generate';
import { wallDefinition } from './wall/generate';
import { wallBoxDefinition } from './wall-box/generate';

const IN = 25.4;
const FT = 304.8;
type Rules = { fastening?: { rules: Array<{ catalogItemId: string; value: number }> } };
const rulesOf = (parts: unknown[], suffix: string) =>
  (parts as Array<{ id: string } & Rules>).find((p) => p.id.endsWith(suffix))?.fastening?.rules ??
  [];

describe('the small materials a job needs', () => {
  it('painting supplies are all in the catalog', () => {
    const ids = new Set(
      (seed as unknown as { items: Array<{ id: string }> }).items.map((i) => i.id),
    );
    for (const [item] of SUPPLIES) expect(ids.has(item), item).toBe(true);
  });

  it('a box with devices counts wire connectors, more for more devices; a data jack box counts none', () => {
    const p = project([wallDefinition as never, wallBoxDefinition as never]);
    const wall = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT });
    const host = { host: { kind: 'assembly' as const, assemblyId: wall } };
    const one = p.addAssembly('wallBox', { devices: [{ kind: 'duplex', amps: 15 }] }, host);
    const two = p.addAssembly(
      'wallBox',
      {
        offset: 2000,
        devices: [
          { kind: 'duplex', amps: 15 },
          { kind: 'switch', amps: 15 },
        ],
      },
      host,
    );
    const low = p.addAssembly(
      'wallBox',
      { offset: 3000, devices: [{ kind: 'rj45', amps: 15 }] },
      host,
    );
    const r = p.resolve();
    const nuts = (id: string) =>
      rulesOf(
        r.parts.filter((x) => x.id.startsWith(`${id}#`)),
        '#box',
      ).find((x) => x.catalogItemId === 'electrical.connector.wire-nut-pack');
    expect(nuts(one)!.value).toBeCloseTo(6 / 100);
    expect(nuts(two)!.value).toBeCloseTo(8 / 100);
    expect(nuts(low)).toBeUndefined();
  });

  it('a ceiling light counts three connectors', () => {
    const p = project([ceilingDefinition as never, ceilingFixtureDefinition as never]);
    const ceiling = p.addAssembly('ceiling', {
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 4000, y: 0 },
          { x: 4000, y: 3000 },
          { x: 0, y: 3000 },
        ],
      },
    });
    const id = p.addAssembly(
      'ceilingFixture',
      { kind: 'flush', x: 2000, y: 1500 },
      {
        host: { kind: 'assembly', assemblyId: ceiling },
      },
    );
    const r = p.resolve();
    const rules = rulesOf(
      r.parts.filter((x) => x.id.startsWith(`${id}#`)),
      '#light',
    );
    expect(rules[0]).toMatchObject({ catalogItemId: 'electrical.connector.wire-nut-pack' });
    expect(rules[0]!.value).toBeCloseTo(0.03);
  });

  it('an outside door counts weatherstripping and an inside door does not', () => {
    const make = (layers: unknown[]) => {
      const p = project([wallDefinition as never, openingDefinition as never]);
      const wall = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT, layers });
      const id = p.addAssembly(
        'opening',
        { kind: 'door', offset: 6 * FT, roughWidth: 38 * IN, roughHeight: 82 * IN },
        { host: { kind: 'assembly', assemblyId: wall } },
      );
      const r = p.resolve();
      return rulesOf(
        r.parts.filter((x) => x.id.startsWith(`${id}#`)),
        '#fixture',
      );
    };
    const outside = make([{ kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' }]);
    expect(outside).toContainEqual({
      catalogItemId: 'building.weatherstrip.door-kit',
      pattern: 'count',
      value: 1,
    });
    // flashing tape round the rough opening: about 2 x (38 + 82) in, a quarter more, of a 75 ft roll
    const tape = outside.find((r) => r.catalogItemId === 'hardware.flashing.tape-4in')!;
    expect(tape.value).toBeCloseTo((2 * (38 + 82) * 1.25) / (75 * 12), 2);
    expect(make([{ kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' }])).toEqual([]);
  });

  it('an outside window gets flashing tape and a drip cap over its head; an inside one does not', () => {
    const make2 = (layers: unknown[]) => {
      const p = project([wallDefinition as never, openingDefinition as never]);
      const wall = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT, layers });
      const id = p.addAssembly(
        'opening',
        {
          kind: 'window',
          offset: 6 * FT,
          sillHeight: 36 * IN,
          roughWidth: 36 * IN,
          roughHeight: 48 * IN,
        },
        { host: { kind: 'assembly', assemblyId: wall } },
      );
      const r = p.resolve();
      const mine = r.parts.filter((x) => x.id.startsWith(`${id}#`));
      return {
        rules: rulesOf(mine, '#fixture'),
        cap: mine.find((x) => x.id.endsWith('#trim/exterior/drip-cap')),
      };
    };
    const out = make2([{ kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' }]);
    expect(out.rules.some((r) => r.catalogItemId === 'hardware.flashing.tape-4in')).toBe(true);
    expect(out.cap!.catalogItemId).toBe('trim.drip-cap-2');
    const inside = make2([{ kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' }]);
    expect(inside.rules).toEqual([]);
    expect(inside.cap).toBeUndefined();
  });
});

describe('conduit runs', () => {
  const make = (cable: string, length: number, points = 2) => {
    const p = project([cableRunDefinition as never]);
    const pts = Array.from({ length: points }, (_, i) => ({
      x: i === 0 ? 0 : i === 1 ? length : length,
      y: i < 2 ? 0 : 1000,
      z: 0,
    }));
    const id = p.addAssembly('cableRun', { system: 'conduit', cable, points: pts });
    const r = p.resolve();
    const first = r.parts.find((x) => x.id.startsWith(`${id}#`))!;
    return (first as unknown as Rules).fastening?.rules ?? [];
  };
  it('EMT counts couplings between lengths, straps and a connector at each end', () => {
    const rules = make('electrical.conduit.emt-3_4in', 9 * FT * 10); // 90 ft
    const get = (id: string) => rules.find((r) => r.catalogItemId === id)?.value ?? 0;
    expect(get('electrical.conduit.coupling-emt-1_2')).toBe(8); // nine 10 ft lengths
    expect(get('electrical.conduit.connector-emt-1_2')).toBe(2);
    expect(get('electrical.conduit.strap-emt-1_2')).toBeGreaterThan(0);
  });
  it('PVC counts elbows at the bends and cement instead of couplings', () => {
    const rules = make('electrical.conduit.pvc-3_4in', 10 * FT, 3);
    expect(rules.find((r) => r.catalogItemId === 'electrical.conduit.elbow-pvc-3_4')!.value).toBe(
      1,
    );
    expect(rules.some((r) => r.catalogItemId === 'electrical.conduit.cement-pvc')).toBe(true);
    expect(rules.some((r) => r.catalogItemId === 'electrical.conduit.coupling-emt-1_2')).toBe(
      false,
    );
  });
});
