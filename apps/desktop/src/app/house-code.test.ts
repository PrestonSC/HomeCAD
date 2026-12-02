import { describe, expect, it } from 'vitest';
import { houseCodeProblems } from './house-code';
import type { ProjectDocument } from '@homecad/core';

const IN = 25.4;
const asm = (
  id: string,
  type: string,
  params: Record<string, unknown>,
  host?: unknown,
): Record<string, unknown> =>
  ({
    id,
    type,
    name: id,
    host: host ?? { kind: 'site' },
    params,
    placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  }) as Record<string, unknown>;

const doc = (list: unknown[], parts: Record<string, unknown> = {}): ProjectDocument =>
  ({
    assemblies: Object.fromEntries((list as Array<{ id: string }>).map((a) => [a.id, a])),
    parts,
    levels: {},
  }) as never;

const wall = (id = 'w1') =>
  asm(id, 'wall', {
    length: 5000,
    layers: [{ kind: 'sheathing', side: 'exterior', item: 'x' }],
  });
const onWall = { kind: 'assembly', assemblyId: 'w1' };
const codes = (d: ProjectDocument) => houseCodeProblems(d).map((p) => p.code);

describe('house code check', () => {
  it('says nothing about a house with no walls', () => {
    expect(houseCodeProblems(doc([]))).toEqual([]);
  });

  it('wants an exit door 3 ft by 6 ft 8 in', () => {
    const small = asm(
      'd',
      'opening',
      { kind: 'door', roughWidth: 30 * IN, roughHeight: 82 * IN },
      onWall,
    );
    expect(codes(doc([wall(), small]))).toContain('EXIT_DOOR_SMALL');
    const good = asm(
      'd',
      'opening',
      { kind: 'door', roughWidth: 38 * IN, roughHeight: 82 * IN },
      onWall,
    );
    expect(codes(doc([wall(), good]))).not.toContain('EXIT_DOOR_SMALL');
  });

  it('a big window with a high sill cannot be an emergency exit', () => {
    const win = asm(
      'win',
      'opening',
      { kind: 'window', roughWidth: 48 * IN, roughHeight: 36 * IN, sillHeight: 50 * IN },
      onWall,
    );
    expect(codes(doc([wall(), win]))).toContain('EGRESS_SILL_HIGH');
    const low = asm(
      'win',
      'opening',
      { kind: 'window', roughWidth: 48 * IN, roughHeight: 36 * IN, sillHeight: 30 * IN },
      onWall,
    );
    expect(codes(doc([wall(), low]))).not.toContain('EGRESS_SILL_HIGH');
  });

  it('a tub or shower with no fan is a warning, and a fan clears it', () => {
    const shower = asm('s', 'fixture', { kind: 'shower' });
    expect(codes(doc([wall(), shower]))).toContain('BATH_NO_FAN');
    const fan = asm('f', 'ceilingFixture', { kind: 'exhaust' });
    expect(codes(doc([wall(), shower, fan]))).not.toContain('BATH_NO_FAN');
  });

  it('a smoke alarm is wanted on every level that has walls', () => {
    const lv = (id: string) => ({ kind: 'level', levelId: id });
    const d = doc([
      { ...wall('a'), host: lv('L1') },
      { ...wall('b'), host: lv('L2') },
      asm('sm', 'ceilingFixture', { kind: 'smoke' }, lv('L1')),
    ]);
    expect(codes(d)).toContain('SMOKE_ALARM_LEVEL');
  });

  it('receptacles: a long wall with one at one end is told to add more', () => {
    const box = (id: string, offset: number) =>
      asm(id, 'wallBox', { side: 'interior', offset, devices: [{ kind: 'duplex' }] }, onWall);
    expect(codes(doc([wall(), box('b1', 300)]))).toContain('RECEPTACLE_SPACING');
    expect(codes(doc([wall(), box('b1', 1200), box('b2', 3800)]))).not.toContain(
      'RECEPTACLE_SPACING',
    );
  });
});
