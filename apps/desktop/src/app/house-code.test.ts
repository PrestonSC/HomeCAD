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

describe('rooms', () => {
  const IN2 = 25.4;
  const rot = (deg: number) => ({
    x: 0,
    y: 0,
    z: Math.sin((deg * Math.PI) / 360),
    w: Math.cos((deg * Math.PI) / 360),
  });
  const wallAt = (id: string, x: number, y: number, deg: number, length: number) => ({
    ...asm(id, 'wall', {
      length,
      layers: [{ kind: 'sheathing', side: 'exterior', item: 'x' }],
    }),
    placement: { position: { x, y, z: 0 }, rotation: rot(deg) },
  });
  // a 14 ft by 12 ft box of four walls
  const W = 14 * 12 * IN2;
  const H = 12 * 12 * IN2;
  const box = () => [
    wallAt('n', 0, 0, 0, W),
    wallAt('e', W, 0, 90, H),
    wallAt('s', W, H, 180, W),
    wallAt('w', 0, H, 270, H),
  ];
  const onWallOf = (id: string) => ({ kind: 'assembly', assemblyId: id });

  it('finds the room four walls enclose, and calls it a bathroom when a tub is in it', async () => {
    const { detectRooms } = await import('./rooms');
    const empty = detectRooms(doc(box()));
    expect(empty).toHaveLength(1);
    expect(empty[0]!.area / 92_903.04).toBeGreaterThan(160);
    const tub = {
      ...asm('t', 'fixture', { kind: 'tub' }),
      placement: { position: { x: 2000, y: 2000, z: 0 }, rotation: rot(0) },
    };
    expect(detectRooms(doc([...box(), tub]))[0]!.kind).toBe('bathroom');
  });

  it('a note drawn in the room names it', async () => {
    const { detectRooms } = await import('./rooms');
    const d = doc(box()) as unknown as { annotations: unknown };
    d.annotations = {
      a: { id: 'a', kind: 'text', text: 'Bedroom 2', position: { x: 1500, y: 1500, z: 0 } },
    };
    expect(detectRooms(d as never)[0]!.kind).toBe('bedroom');
  });

  it('a bedroom needs a way out and a smoke alarm; an exit window and an alarm clear it', () => {
    const d = doc(box()) as unknown as { annotations: unknown };
    d.annotations = {
      a: { id: 'a', kind: 'text', text: 'Bedroom', position: { x: 1500, y: 1500, z: 0 } },
    };
    const bad = houseCodeProblems(d as never).map((p) => p.code);
    expect(bad).toContain('BEDROOM_NO_EGRESS');
    expect(bad).toContain('BEDROOM_NO_SMOKE_ALARM');
    expect(bad).toContain('ROOM_NO_DOOR');
    const win = asm(
      'win',
      'opening',
      {
        kind: 'window',
        offset: 2000,
        roughWidth: 48 * IN2,
        roughHeight: 36 * IN2,
        sillHeight: 30 * IN2,
      },
      onWallOf('n'),
    );
    const door = asm(
      'dr',
      'opening',
      { kind: 'door', offset: 1000, roughWidth: 33 * IN2, roughHeight: 82 * IN2 },
      onWallOf('w'),
    );
    const alarm = {
      ...asm('sm', 'ceilingFixture', { kind: 'smoke' }),
      placement: { position: { x: 2000, y: 2000, z: 2400 }, rotation: rot(0) },
    };
    const d2 = doc([...box(), win, door, alarm]) as unknown as { annotations: unknown };
    d2.annotations = d.annotations;
    const good = houseCodeProblems(d2 as never).map((p) => p.code);
    expect(good).not.toContain('BEDROOM_NO_EGRESS');
    expect(good).not.toContain('BEDROOM_NO_SMOKE_ALARM');
    expect(good).not.toContain('ROOM_NO_DOOR');
  });
  it('advises hold-downs and ties for a house of two stories until some are placed', () => {
    const upper = { kind: 'level', levelId: 'L2' };
    const w2 = {
      ...asm('w2', 'wall', {
        length: 5000,
        layers: [{ kind: 'sheathing', side: 'exterior', item: 'x' }],
      }),
      host: upper,
    };
    const lower = { ...(wall('w1') as object), host: { kind: 'level', levelId: 'L1' } };
    expect(codes(doc([lower, w2]))).toContain('NO_HOLD_DOWNS');
    expect(codes(doc([wall()]))).not.toContain('NO_HOLD_DOWNS');
    const tied = doc([lower, w2], {
      p1: { id: 'p1', catalogItemId: 'hardware.holdown.hdu4' },
    });
    expect(codes(tied)).not.toContain('NO_HOLD_DOWNS');
  });
});
