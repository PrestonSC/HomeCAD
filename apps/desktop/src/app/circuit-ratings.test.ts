import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import {
  circuitsOf,
  poeProblems,
  protectionProblems,
  ratingProblems,
  utilityProblems,
} from './utilities';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.25 });
const base = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const asm = (type: string, params: Record<string, unknown>, name = type): Assembly =>
  ({
    id: ids(),
    type,
    name,
    typeVersion: 1,
    phaseCreatedId: base.phases[0]!.id,
    host: { kind: 'site' },
    placement: TRANSFORM_IDENTITY,
    params,
    relations: [],
    overrides: {},
  }) as Assembly;

/** A panel, a cable from it to a box of devices (the first run: breaker `amps`), and optionally a second cable on to another box. */
function circuit(opts: {
  breaker: number;
  protection?: 'standard' | 'afci' | 'gfci';
  cable?: string;
  devices: Array<{ kind: string; amps?: number }>;
  next?: { cable: string; devices: Array<{ kind: string; amps?: number }> };
}) {
  const panel = asm('fixture', { kind: 'panel' }, 'Panel');
  const box1 = asm('wallBox', { devices: opts.devices }, 'Box 1');
  const run1 = asm(
    'cableRun',
    {
      system: 'power',
      cable: opts.cable ?? 'electrical.wire.nm-b-12-2',
      from: panel.id,
      to: box1.id,
      breakerAmps: opts.breaker,
      ...(opts.protection ? { breaker: opts.protection } : {}),
      points: [],
    },
    'Cable 1',
  );
  const list = [panel, box1, run1];
  if (opts.next) {
    const box2 = asm('wallBox', { devices: opts.next.devices }, 'Box 2');
    const run2 = asm(
      'cableRun',
      { system: 'power', cable: opts.next.cable, from: box1.id, to: box2.id, points: [] },
      'Cable 2',
    );
    list.push(box2, run2);
  }
  const doc = { ...base, assemblies: Object.fromEntries(list.map((a) => [a.id, a])) };
  return { doc, ids: { panel, box1, run1 } };
}
const codes = (doc: ReturnType<typeof circuit>['doc']) =>
  ratingProblems(doc).map((p) => `${p.severity}:${p.code}`);

describe('devices and cable against the breaker', () => {
  it('a 15 A receptacle on a 20 A breaker is an error', () => {
    const { doc } = circuit({ breaker: 20, devices: [{ kind: 'duplex', amps: 15 }] });
    expect(codes(doc)).toEqual(['error:CIRCUIT_RECEPTACLE_UNDERRATED']);
    expect(ratingProblems(doc)[0]!.message).toMatch(/15 A receptacle on a 20 A circuit/);
  });
  it('a 20 A receptacle on a 15 A circuit is information, not a problem', () => {
    const { doc } = circuit({
      breaker: 15,
      cable: 'electrical.wire.nm-b-14-2',
      devices: [{ kind: 'duplex', amps: 20 }],
    });
    expect(codes(doc)).toEqual(['info:CIRCUIT_RECEPTACLE_OVERRATED']);
  });
  it('a receptacle that matches the breaker says nothing, and switches have no rating to match', () => {
    expect(codes(circuit({ breaker: 20, devices: [{ kind: 'duplex', amps: 20 }] }).doc)).toEqual(
      [],
    );
    expect(
      codes(
        circuit({ breaker: 20, devices: [{ kind: 'switch', amps: 15 }, { kind: 'dimmer' }] }).doc,
      ),
    ).toEqual([]);
    expect(
      codes(
        circuit({
          breaker: 15,
          cable: 'electrical.wire.nm-b-14-2',
          devices: [{ kind: 'gfci', amps: 15 }],
        }).doc,
      ),
    ).toEqual([]);
  });
  it('a GFCI is a receptacle too: 15 A GFCI on 20 A is an error', () => {
    expect(codes(circuit({ breaker: 20, devices: [{ kind: 'gfci', amps: 15 }] }).doc)).toEqual([
      'error:CIRCUIT_RECEPTACLE_UNDERRATED',
    ]);
  });
  it('a box with several receptacles reports each one', () => {
    const { doc } = circuit({
      breaker: 20,
      devices: [
        { kind: 'duplex', amps: 15 },
        { kind: 'duplex', amps: 20 },
        { kind: 'gfci', amps: 15 },
      ],
    });
    expect(codes(doc).filter((c) => c === 'error:CIRCUIT_RECEPTACLE_UNDERRATED')).toHaveLength(2);
  });
  it('14 AWG (white) cable further along a 20 A circuit is an error; 12 AWG (yellow) is fine', () => {
    const bad = circuit({
      breaker: 20,
      devices: [{ kind: 'duplex', amps: 20 }],
      next: { cable: 'electrical.wire.nm-b-14-2', devices: [{ kind: 'duplex', amps: 20 }] },
    });
    expect(codes(bad.doc)).toEqual(['error:CIRCUIT_CABLE_UNDERSIZED']);
    expect(ratingProblems(bad.doc)[0]!.message).toMatch(/14\/2 \(white jacket\)/);
    expect(ratingProblems(bad.doc)[0]!.message).toMatch(/12 AWG/);
    const good = circuit({
      breaker: 20,
      devices: [{ kind: 'duplex', amps: 20 }],
      next: { cable: 'electrical.wire.nm-b-12-2', devices: [{ kind: 'duplex', amps: 20 }] },
    });
    expect(codes(good.doc)).toEqual([]);
  });
  it('12 AWG cable on a 15 A circuit is only information; so is 10 AWG on a 20 A one', () => {
    const a = circuit({
      breaker: 15,
      cable: 'electrical.wire.nm-b-12-2',
      devices: [{ kind: 'duplex', amps: 15 }],
    });
    expect(codes(a.doc)).toEqual(['info:CIRCUIT_CABLE_OVERSIZED']);
    expect(ratingProblems(a.doc)[0]!.message).toMatch(/12\/2 \(yellow jacket\)/);
    const b = circuit({
      breaker: 20,
      devices: [{ kind: 'duplex', amps: 20 }],
      next: { cable: 'electrical.wire.nm-b-10-2', devices: [] },
    });
    expect(codes(b.doc)).toEqual(['info:CIRCUIT_CABLE_OVERSIZED']);
  });
  it('is part of the project’s problems, and a circuit knows every cable and box on it', () => {
    const { doc } = circuit({ breaker: 20, devices: [{ kind: 'duplex', amps: 15 }] });
    expect(utilityProblems(doc).some((p) => p.code === 'CIRCUIT_RECEPTACLE_UNDERRATED')).toBe(true);
    const c = circuitsOf(doc)[0]!;
    expect(c.runs).toHaveLength(1);
    expect(c.devices).toHaveLength(1);
    expect(c.va).toBe(180);
  });
});

describe('breaker protection', () => {
  const pc = (o: Parameters<typeof circuit>[0]) =>
    protectionProblems(circuit(o).doc).map((p) => `${p.severity}:${p.code}`);
  it('a plain breaker on a circuit with receptacles suggests arc-fault, as information', () => {
    expect(pc({ breaker: 20, devices: [{ kind: 'duplex', amps: 20 }] })).toEqual([
      'info:AFCI_RECOMMENDED',
    ]);
  });
  it('an arc-fault breaker has nothing to say, and a 30 A one is not made', () => {
    expect(
      pc({ breaker: 20, protection: 'afci', devices: [{ kind: 'duplex', amps: 20 }] }),
    ).toEqual([]);
    expect(
      pc({ breaker: 30, protection: 'afci', devices: [{ kind: 'duplex', amps: 20 }] }),
    ).toEqual(['warning:AFCI_BREAKER_SIZE']);
  });
  it('a ground-fault breaker protects a wet receptacle on its circuit', () => {
    const { doc } = circuit({
      breaker: 20,
      protection: 'gfci',
      devices: [{ kind: 'duplex', amps: 20 }],
    });
    const box = Object.values(doc.assemblies).find((a) => a.type === 'wallBox')!;
    const wet = {
      ...doc,
      assemblies: {
        ...doc.assemblies,
        [box.id]: { ...box, type: 'fixture', params: { kind: 'receptacle', wet: true } },
      },
    };
    expect(utilityProblems(wet as never).some((p) => p.code === 'GFCI_REQUIRED')).toBe(false);
    const plain = circuit({ breaker: 20, devices: [{ kind: 'duplex', amps: 20 }] }).doc;
    const box2 = Object.values(plain.assemblies).find((a) => a.type === 'wallBox')!;
    const wet2 = {
      ...plain,
      assemblies: {
        ...plain.assemblies,
        [box2.id]: { ...box2, type: 'fixture', params: { kind: 'receptacle', wet: true } },
      },
    };
    expect(utilityProblems(wet2 as never).some((p) => p.code === 'GFCI_REQUIRED')).toBe(true);
  });
});

describe('power over Ethernet', () => {
  const ap = (kind = 'ap') => asm('ceilingFixture', { kind, x: 0, y: 0 }, 'AP');
  const rack = (items: string[]) =>
    asm('rack', { items: items.map((item, i) => ({ item, slot: i + 1 })) }, 'Rack');
  const docOf = (...list: Assembly[]) => ({
    ...base,
    assemblies: Object.fromEntries(list.map((a) => [a.id, a])),
  });
  const codes = (d: ReturnType<typeof docOf>) => poeProblems(d).map((p) => p.code);
  it('access points with no PoE switch get information', () => {
    expect(codes(docOf(ap(), rack(['network.unifi.udm-pro'])))).toEqual(['POE_NO_SWITCH']);
  });
  it('a PoE switch covers a few access points', () => {
    expect(codes(docOf(ap(), ap('apLite'), rack(['network.unifi.usw-24-poe'])))).toEqual([]);
  });
  it('too many access points for the watts or the ports is a warning', () => {
    const many = Array.from({ length: 10 }, () => ap());
    expect(codes(docOf(...many, rack(['network.unifi.usw-24-poe'])))).toEqual(['POE_BUDGET']);
    const lots = Array.from({ length: 30 }, () => ap());
    expect(codes(docOf(...lots, rack(['network.unifi.usw-pro-48-poe'])))).toEqual([]);
    expect(
      codes(
        docOf(
          ...Array.from({ length: 26 }, () => ap('apLite')),
          rack(['network.unifi.usw-24-poe']),
        ),
      ),
    ).toContain('POE_PORTS');
  });
  it('no access points, nothing to say', () => {
    expect(codes(docOf(rack(['network.unifi.usw-24-poe'])))).toEqual([]);
  });
});
