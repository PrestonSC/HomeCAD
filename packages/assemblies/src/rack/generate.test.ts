import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { RACK_U } from '../furnishing/network';
import { rackDefinition } from './generate';

const make = (params: Record<string, unknown>) => {
  const p = project([rackDefinition as never]);
  const id = p.addAssembly('rack', params);
  const r = p.resolve();
  const mine = r.parts.filter((x) => x.id.startsWith(`${id}#`));
  return { id, r, mine, roles: mine.map((x) => x.id.slice(id.length + 1)) };
};
const SWITCH = 'network.unifi.usw-pro-48-poe';
const UDM = 'network.unifi.udm-pro';
const PATCH = 'network.patch-panel-24';
const UPS = 'network.rack.ups-2u';

describe('rack', () => {
  const m = make({
    items: [
      { item: UDM, slot: 41 },
      { item: SWITCH, slot: 40 },
      { item: PATCH, slot: 39 },
      { item: UPS, slot: 1 },
    ],
  });
  it('counts the rack and each piece of gear once, at its own unit', () => {
    expect(m.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(m.mine.find((x) => x.id.endsWith('#frame'))!.catalogItemId).toBe('network.rack.42u');
    for (const [slot, item] of [
      [41, UDM],
      [40, SWITCH],
      [39, PATCH],
      [1, UPS],
    ] as const)
      expect(m.mine.find((x) => x.id.endsWith(`#slot/${slot}`))!.catalogItemId).toBe(item);
  });
  it('puts gear at the unit it says: the bottom of unit n is (n - 1) units above the bottom of the space', () => {
    const z = (slot: number) => m.mine.find((x) => x.id.endsWith(`#slot/${slot}`))!.bbox.min.z;
    expect(z(40) - z(39)).toBeCloseTo(RACK_U, 1);
    expect(z(41) - z(40)).toBeCloseTo(RACK_U, 1);
    expect(z(39) - z(1)).toBeCloseTo(38 * RACK_U, 1);
  });
  it('draws the front of each: the switch has 48 ports and the gateway has its display', () => {
    const faces = (slot: number) =>
      m.mine.filter(
        (x) =>
          new RegExp(`#display/`).test(x.id) &&
          Math.abs(x.bbox.min.z - m.mine.find((y) => y.id.endsWith(`#slot/${slot}`))!.bbox.min.z) <
            RACK_U,
      );
    const roles = m.roles;
    expect(roles.filter((r) => /^display\/s40-rj45-\d+$/.test(r)).length).toBeGreaterThanOrEqual(
      48,
    );
    expect(roles.some((r) => /^display\/s41-display/.test(r))).toBe(true);
    expect(faces(40).length).toBeGreaterThan(50);
  });
  it('has posts, rails and a top and bottom', () => {
    expect(m.roles.filter((r) => r.startsWith('display/post-'))).toHaveLength(4);
    expect(m.roles.filter((r) => r.startsWith('display/rail-')).length).toBeGreaterThanOrEqual(2);
  });
  it('says how full it is', () => {
    expect(m.r.diagnostics.find((d) => d.code === 'RACK_FILL')!.message).toMatch(
      /5 of 42 rack units used/,
    );
  });
});

describe('rack checks', () => {
  it('two things in one unit is an error', () => {
    const m = make({
      items: [
        { item: SWITCH, slot: 10 },
        { item: UDM, slot: 10 },
      ],
    });
    expect(m.r.diagnostics.map((d) => d.code)).toContain('RACK_OVERLAP');
  });
  it('a 2U piece overlaps the unit above it', () => {
    const m = make({
      items: [
        { item: UPS, slot: 5 },
        { item: SWITCH, slot: 6 },
      ],
    });
    expect(m.r.diagnostics.map((d) => d.code)).toContain('RACK_OVERLAP');
  });
  it('gear past the top of the rack is an error', () => {
    const m = make({ frame: 'network.rack.12u-wall', items: [{ item: UPS, slot: 12 }] });
    expect(m.r.diagnostics.find((d) => d.code === 'RACK_TOO_TALL')!.message).toMatch(
      /this rack has 12/,
    );
  });
  it('a server deeper than a wall rack warns', () => {
    const m = make({
      frame: 'network.rack.12u-wall',
      items: [{ item: 'network.server-2u', slot: 1 }],
    });
    expect(m.r.diagnostics.map((d) => d.code)).toContain('RACK_ITEM_TOO_DEEP');
    expect(
      make({ items: [{ item: 'network.server-2u', slot: 1 }] }).r.diagnostics.map((d) => d.code),
    ).not.toContain('RACK_ITEM_TOO_DEEP');
  });
  it('an unknown item is an error', () => {
    expect(make({ items: [{ item: 'nope', slot: 1 }] }).r.diagnostics.map((d) => d.code)).toContain(
      'RACK_ITEM_UNKNOWN',
    );
  });
  it('each frame holds what it says: 42, 25, 12 and 9 units', () => {
    for (const [frame, u] of [
      ['network.rack.42u', 42],
      ['network.rack.25u-open', 25],
      ['network.rack.12u-wall', 12],
      ['network.rack.9u-wall', 9],
    ] as const) {
      expect(
        make({ frame, items: [{ item: PATCH, slot: u }] }).r.diagnostics.map((d) => d.code),
      ).not.toContain('RACK_TOO_TALL');
      expect(
        make({ frame, items: [{ item: PATCH, slot: u + 1 }] }).r.diagnostics.map((d) => d.code),
      ).toContain('RACK_TOO_TALL');
    }
  });
  it('a glass door is only on a cabinet rack', () => {
    expect(make({ door: true }).roles.some((r) => r.startsWith('display/door-glass-'))).toBe(true);
    expect(
      make({ door: true, frame: 'network.rack.25u-open' }).roles.some((r) =>
        r.startsWith('display/door-glass-'),
      ),
    ).toBe(false);
  });
});
