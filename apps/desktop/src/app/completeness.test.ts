import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { missingProblems, stagesOf } from './completeness';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.7 });
const base = createEmptyProject({ name: 'T', ids, now: '2026-12-01T00:00:00Z' });
const asm = (type: string, params: Record<string, unknown>, host?: Assembly['host']): Assembly =>
  ({
    id: ids(),
    type,
    name: type,
    typeVersion: 1,
    phaseCreatedId: base.phases[0]!.id,
    host: host ?? { kind: 'site' },
    placement: TRANSFORM_IDENTITY,
    params,
    relations: [],
    overrides: {},
  }) as Assembly;
const docOf = (...list: Assembly[]) => ({
  ...base,
  assemblies: Object.fromEntries(list.map((a) => [a.id, a])),
});
const codes = (...list: Assembly[]) => missingProblems(docOf(...list)).map((p) => p.code);
const layer = (kind: string, side: string) => ({ kind, item: 'x', side });
const wall = (...layers: Array<ReturnType<typeof layer>>) => asm('wall', { layers });

describe('what a house is still missing', () => {
  it('says nothing about an empty project, interior walls or bare framing', () => {
    expect(codes()).toEqual([]);
    expect(codes(wall(layer('drywall', 'interior'), layer('drywall', 'exterior')))).toEqual([]);
    expect(codes(wall())).toEqual([]);
  });
  it('a sheathed wall with nothing else is missing the rest of the shell, counting walls once', () => {
    const sheathed = () => wall(layer('sheathing', 'exterior'));
    const c = codes(sheathed(), sheathed(), sheathed());
    for (const k of [
      'MISSING_FOUNDATION',
      'MISSING_HOUSEWRAP',
      'MISSING_SIDING',
      'MISSING_WALL_INSULATION',
      'MISSING_DRYWALL',
      'MISSING_ROOF',
      'MISSING_EXTERIOR_DOOR',
      'MISSING_WINDOWS',
    ])
      expect(
        c.filter((x) => x === k),
        k,
      ).toHaveLength(1);
    const p = missingProblems(docOf(sheathed(), sheathed(), sheathed())).find(
      (x) => x.code === 'MISSING_HOUSEWRAP',
    )!;
    expect(p.message).toMatch(/3 exterior walls/);
  });
  it('a finished wall has none of the wall steps missing', () => {
    const full = wall(
      layer('sheathing', 'exterior'),
      layer('wrb', 'exterior'),
      layer('siding', 'exterior'),
      layer('insulation', 'interior'),
      layer('drywall', 'interior'),
    );
    const c = codes(full, asm('foundation', {}));
    for (const k of [
      'MISSING_FOUNDATION',
      'MISSING_HOUSEWRAP',
      'MISSING_SIDING',
      'MISSING_WALL_INSULATION',
      'MISSING_DRYWALL',
    ])
      expect(c, k).not.toContain(k);
    expect(c).toContain('MISSING_PAINT');
  });
  it('siding without sheathing is a warning', () => {
    const p = missingProblems(docOf(wall(layer('siding', 'exterior'))));
    expect(p.find((x) => x.code === 'MISSING_SHEATHING')!.severity).toBe('warning');
  });
  it('a roof with no gutters and no underlayment is flagged', () => {
    const w = () => wall(layer('sheathing', 'exterior'));
    const c = codes(w(), w(), w(), asm('roof', { underlayment: null }));
    expect(c).toContain('MISSING_GUTTERS');
    expect(c).toContain('ROOF_NO_UNDERLAYMENT');
    expect(c).not.toContain('MISSING_ROOF');
  });
  it('a door in an outside wall and windows clear those two', () => {
    const w1 = wall(layer('sheathing', 'exterior'));
    const w2 = wall(layer('sheathing', 'exterior'));
    const w3 = wall(layer('sheathing', 'exterior'));
    const door = asm('opening', { kind: 'door' }, { kind: 'assembly', assemblyId: w1.id });
    const win = asm('opening', { kind: 'window' }, { kind: 'assembly', assemblyId: w2.id });
    const c = codes(w1, w2, w3, door, win);
    expect(c).not.toContain('MISSING_EXTERIOR_DOOR');
    expect(c).not.toContain('MISSING_WINDOWS');
  });
  it('electrical with no panel, and a floor with no finish', () => {
    const w = wall(layer('sheathing', 'exterior'));
    const c = codes(w, asm('wallBox', {}), asm('floor', {}));
    expect(c).toContain('MISSING_PANEL');
    expect(c).toContain('MISSING_FLOORING');
    expect(codes(w, asm('wallBox', {}), asm('fixture', { kind: 'panel' }))).not.toContain(
      'MISSING_PANEL',
    );
  });
  it('plumbing fixtures with no water heater or pipes, a second floor with no stairs, and no erosion control', () => {
    const w = wall(layer('sheathing', 'exterior'));
    const fx = (kind: string) => asm('fixture', { kind });
    const c = codes(
      w,
      fx('kitchenSink'),
      fx('toilet'),
      asm('floor', {}),
      asm('floor', {}),
      asm('slab', {}),
    );
    expect(c).toContain('MISSING_WATER_HEATER');
    expect(c).toContain('MISSING_PIPES');
    expect(c).toContain('MISSING_STAIRS');
    expect(c).toContain('MISSING_EROSION_CONTROL');
    const done = codes(
      w,
      fx('kitchenSink'),
      fx('waterHeater'),
      asm('pipeRun', {}),
      asm('floor', {}),
      asm('stair', {}),
    );
    expect(done).not.toContain('MISSING_WATER_HEATER');
    expect(done).not.toContain('MISSING_PIPES');
    expect(done).not.toContain('MISSING_STAIRS');
  });
});

describe('build stages', () => {
  it('lists the stages in order and marks the ones with something to do', () => {
    const w = () => wall(layer('sheathing', 'exterior'));
    const s = stagesOf(docOf(w(), w(), w()));
    expect(s.map((x) => x.id)).toEqual([
      'site',
      'foundation',
      'shell',
      'roof',
      'openings',
      'siding',
      'systems',
      'insulation',
      'drywall',
      'finish',
    ]);
    const todo = (id: string) => s.find((x) => x.id === id)!.todo.length;
    expect(todo('foundation')).toBe(1);
    expect(todo('roof')).toBe(1);
    expect(todo('shell')).toBe(1); // house wrap
    expect(todo('systems')).toBe(0);
  });
});
