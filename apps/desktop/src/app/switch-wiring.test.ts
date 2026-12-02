import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { controlsOf, nmCable, switchProblems, travellerChainProblem } from './utilities';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.6 });
const base = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const asm = (type: string, params: Record<string, unknown>, name: string): Assembly =>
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
const panel = () => asm('fixture', { kind: 'panel' }, 'Panel');
const sw = (kind = 'switch', name = 'Switch') =>
  asm('wallBox', { devices: [{ kind, amps: 15 }] }, name);
const light = (name = 'Light') => asm('ceilingFixture', { kind: 'flush', x: 0, y: 0 }, name);
const cable = (
  from: Assembly,
  to: Assembly,
  extra: Record<string, unknown> = {},
  cableItem = 'electrical.wire.nm-b-14-2',
) =>
  asm(
    'cableRun',
    { system: 'power', cable: cableItem, from: from.id, to: to.id, points: [], ...extra },
    `${from.name} to ${to.name}`,
  );
const docOf = (...list: Assembly[]) => ({
  ...base,
  assemblies: Object.fromEntries(list.map((a) => [a.id, a])),
});
const codes = (d: ReturnType<typeof docOf>) => switchProblems(d).map((p) => p.code);

describe('which switch controls which light', () => {
  it('a light wired on from a switch is controlled by it', () => {
    const p = panel();
    const s = sw();
    const l = light();
    const d = docOf(p, s, l, cable(p, s, { breakerAmps: 15 }), cable(s, l));
    const c = controlsOf(d);
    expect(c.controls.get(s.id)).toEqual([l.id]);
    expect(c.switchedBy.get(l.id)).toEqual([s.id]);
    expect(codes(d)).toEqual([]);
  });
  it('a light wired straight from the panel has no switch (information)', () => {
    const p = panel();
    const l = light('Hall light');
    const d = docOf(p, l, cable(p, l, { breakerAmps: 15 }));
    expect(codes(d)).toEqual(['LIGHT_NO_SWITCH']);
    expect(switchProblems(d)[0]!.severity).toBe('info');
    expect(switchProblems(d)[0]!.message).toMatch(/Hall light has no switch/);
  });
  it('a switch with nothing wired on from it does nothing (information)', () => {
    const p = panel();
    const s = sw('switch', 'Closet switch');
    const d = docOf(p, s, cable(p, s, { breakerAmps: 15 }));
    expect(codes(d)).toEqual(['SWITCH_NO_LOAD']);
    expect(switchProblems(d)[0]!.severity).toBe('info');
  });
  it('one switch controls every light wired on from it, and a second light beyond the first is still on it', () => {
    const p = panel();
    const s = sw();
    const l1 = light('A');
    const l2 = light('B');
    const d = docOf(p, s, l1, l2, cable(p, s, { breakerAmps: 15 }), cable(s, l1), cable(l1, l2));
    expect(controlsOf(d).controls.get(s.id)).toEqual([l1.id, l2.id]);
  });
  it('a dimmer controls a light too', () => {
    const p = panel();
    const s = sw('dimmer');
    const l = light();
    const d = docOf(p, s, l, cable(p, s, { breakerAmps: 15 }), cable(s, l));
    expect(controlsOf(d).switchedBy.get(l.id)).toEqual([s.id]);
    expect(codes(d)).toEqual([]);
  });
});

describe('3-way switches', () => {
  it('a pair, with 3-conductor cable between them, is fine', () => {
    const p = panel();
    const a = sw('switch3way', 'Top of stairs');
    const b = sw('switch3way', 'Bottom of stairs');
    const l = light();
    const d = docOf(
      p,
      a,
      b,
      l,
      cable(p, a, { breakerAmps: 15 }),
      cable(a, b, {}, 'electrical.wire.nm-b-14-3'),
      cable(b, l),
    );
    expect(codes(d)).toEqual([]);
    expect(controlsOf(d).switchedBy.get(l.id)).toEqual([b.id, a.id]);
  });
  it('a lone 3-way switch needs a partner (warning)', () => {
    const p = panel();
    const a = sw('switch3way');
    const l = light();
    const d = docOf(p, a, l, cable(p, a, { breakerAmps: 15 }), cable(a, l));
    expect(codes(d)).toEqual(['SWITCH_3WAY_ALONE']);
    expect(switchProblems(d)[0]!.severity).toBe('warning');
  });
  it('2-conductor cable between two 3-way switches is an error: it has no traveller', () => {
    const p = panel();
    const a = sw('switch3way', 'A');
    const b = sw('switch3way', 'B');
    const l = light();
    const d = docOf(p, a, b, l, cable(p, a, { breakerAmps: 15 }), cable(a, b), cable(b, l));
    const errs = switchProblems(d).filter((x) => x.severity === 'error');
    expect(errs.map((e) => e.code)).toEqual(['CABLE_3WAY_NEEDS_3']);
    expect(errs[0]!.message).toMatch(/14\/2 \(white jacket\)/);
    expect(errs[0]!.message).toMatch(/14\/3/);
  });
});

describe('switch loops and several switches in one box', () => {
  it('a switch wired from the light it turns on controls that light, and needs a neutral', () => {
    const p = panel();
    const l = light();
    const s = sw();
    const d = docOf(p, l, s, cable(p, l, { breakerAmps: 15 }), cable(l, s));
    expect(controlsOf(d).controls.get(s.id)).toEqual([l.id]);
    expect(controlsOf(d).switchedBy.get(l.id)).toEqual([s.id]);
    expect(codes(d)).toContain('SWITCH_LOOP_NEEDS_NEUTRAL');
    const fixed = docOf(
      p,
      l,
      s,
      cable(p, l, { breakerAmps: 15 }),
      cable(l, s, {}, 'electrical.wire.nm-b-14-3'),
    );
    expect(codes(fixed)).toEqual([]);
  });
  it('a two-switch box with only one cable leaving says so', () => {
    const p = panel();
    const s = asm(
      'wallBox',
      {
        devices: [
          { kind: 'switch', amps: 15 },
          { kind: 'switch', amps: 15 },
        ],
      },
      'Double switch',
    );
    const l = light();
    const d = docOf(p, s, l, cable(p, s, { breakerAmps: 15 }), cable(s, l));
    expect(codes(d)).toContain('SWITCH_GANG_UNUSED');
    const l2 = light('Light 2');
    const ok = docOf(p, s, l, l2, cable(p, s, { breakerAmps: 15 }), cable(s, l), cable(s, l2));
    expect(codes(ok)).not.toContain('SWITCH_GANG_UNUSED');
  });
});

describe('4-way switches', () => {
  it('a 4-way between two 3-ways is fine, with 3-conductor cable between each', () => {
    const p = panel();
    const a = sw('switch3way', 'A');
    const m = sw('switch4way', 'Middle');
    const b = sw('switch3way', 'B');
    const l = light();
    const three = 'electrical.wire.nm-b-14-3';
    const d = docOf(
      p,
      a,
      m,
      b,
      l,
      cable(p, a, { breakerAmps: 15 }, three),
      cable(a, m, {}, three),
      cable(m, b, {}, three),
      cable(b, l),
    );
    expect(codes(d)).toEqual([]);
  });
  it('a 4-way with fewer than two 3-ways is a warning; 2-conductor cable to it is an error', () => {
    const p = panel();
    const m = sw('switch4way', 'Middle');
    const b = sw('switch3way', 'B');
    const l = light();
    const d = docOf(p, m, b, l, cable(p, m, { breakerAmps: 15 }), cable(m, b), cable(b, l));
    expect(codes(d)).toContain('SWITCH_4WAY_NEEDS_3WAY');
    expect(codes(d)).toContain('CABLE_3WAY_NEEDS_3');
  });
});

describe('a smoke alarm in the ceiling', () => {
  it('is not a light that wants a switch, and the house has a smoke alarm', () => {
    const p = panel();
    const a = asm('ceilingFixture', { kind: 'smoke', x: 0, y: 0 }, 'Alarm');
    const d = docOf(p, a, cable(p, a, { breakerAmps: 15 }));
    expect(codes(d)).toEqual([]);
  });
});

describe('3-way and 4-way chains', () => {
  const three = 'electrical.wire.nm-b-14-3';
  const chain = (kinds: string[]) => {
    const p = panel();
    const boxes = kinds.map((k, i) => sw(k, `S${i}`));
    const l = light();
    const cables = [
      cable(p, boxes[0]!, { breakerAmps: 15 }, three),
      ...boxes.slice(1).map((b, i) => cable(boxes[i]!, b, {}, three)),
      cable(boxes.at(-1)!, l),
    ];
    return { d: docOf(p, ...boxes, l, ...cables), boxes, l };
  };
  it('3-way, 4-way, 4-way, 3-way is a good run', () => {
    expect(codes(chain(['switch3way', 'switch4way', 'switch4way', 'switch3way']).d)).toEqual([]);
  });
  it('a 4-way at either end is an error', () => {
    expect(codes(chain(['switch4way', 'switch3way', 'switch3way']).d)).toContain(
      'SWITCH_4WAY_AT_END',
    );
    expect(codes(chain(['switch3way', 'switch3way', 'switch4way']).d)).toContain(
      'SWITCH_4WAY_AT_END',
    );
  });
  it('three 3-way switches is an error', () => {
    expect(codes(chain(['switch3way', 'switch3way', 'switch3way']).d)).toContain(
      'SWITCH_TOO_MANY_3WAY',
    );
  });
  it('a plain switch between the 3-ways breaks the travellers', () => {
    expect(codes(chain(['switch3way', 'switch', 'switch3way']).d)).toContain(
      'SWITCH_IN_TRAVELLERS',
    );
  });
  it('checks a chain before wiring it', () => {
    const { d, boxes } = chain(['switch3way', 'switch4way', 'switch3way']);
    expect(
      travellerChainProblem(
        d,
        boxes.map((b) => b.id),
      ),
    ).toBeNull();
    expect(travellerChainProblem(d, [boxes[1]!.id, boxes[0]!.id])).toMatch(/never at an end/);
    expect(travellerChainProblem(d, [boxes[0]!.id])).toMatch(/two 3-way/);
    expect(travellerChainProblem(d, [boxes[0]!.id, 'nope'])).toMatch(/Every switch/);
  });
  it('picks the cable for the breaker with the conductors the leg needs', () => {
    expect(nmCable(15, 3)).toBe('electrical.wire.nm-b-14-3');
    expect(nmCable(20, 2)).toBe('electrical.wire.nm-b-12-2');
    expect(nmCable(30, 3)).toBe('electrical.wire.nm-b-10-3');
  });
});
