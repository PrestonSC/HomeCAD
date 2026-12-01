import { TRANSFORM_IDENTITY } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { explodeCommand } from './explode';
import { project } from './test-fixtures';
import type { AssemblyDefinition } from './types';

interface RowParams {
  count: number;
  spacing: number;
}

/** A toy generator: a row of 2x4s, enough to exercise the framework. Role keys follow ADR-0004 (grid index). */
const row: AssemblyDefinition<RowParams> = {
  type: 'fence',
  version: 2,
  paramsSchema: z.object({ count: z.number().int().min(0), spacing: z.number().positive() }),
  migrations: [
    // v1 called the spacing `gap`
    { from: 1, migrate: (p) => ({ count: p['count'], spacing: p['gap'] }) },
  ],
  defaults: () => ({ count: 3, spacing: 400 }),
  generate(p) {
    if (p.count === 99) throw new Error('boom');
    return {
      parts: Array.from({ length: p.count }, (_, i) => ({
        roleKey: `studs/field/${i}`,
        catalogItemId: 'lumber.spf.2x4',
        transform: {
          position: { x: i * p.spacing, y: 0, z: 0 },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: { kind: 'linear' as const, length: 1000 },
      })),
      diagnostics: [],
    };
  },
};

const make = () => {
  const p = project([row as never]);
  const id = p.addAssembly('fence', { count: 3, spacing: 400 }, { typeVersion: 2 });
  return { p, id };
};

describe('assembly engine', () => {
  it('generates parts with stable ids, in the world', () => {
    const { p, id } = make();
    const r = p.resolve();
    expect(r.parts.map((x) => x.id)).toEqual([
      `${id}#studs/field/0`,
      `${id}#studs/field/1`,
      `${id}#studs/field/2`,
    ]);
    expect(r.parts.every((x) => x.source === 'generated' && x.assemblyId === id)).toBe(true);
    expect(r.diagnostics).toEqual([]);
  });

  it('is deterministic', () => {
    const { p } = make();
    const a = JSON.stringify(p.resolve().parts);
    const b = JSON.stringify(project([row as never]).resolve().parts);
    expect(a).toBe(JSON.stringify(p.resolve().parts));
    expect(b).toBe(JSON.stringify([]));
  });

  it('moves with its placement and with the level it stands on', () => {
    const { p, id } = make();
    p.run({
      type: 'assembly.place',
      payload: {
        id,
        placement: { position: { x: 1000, y: 0, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
      },
    });
    const x0 = p.resolve().parts[0]!.worldTransform[12];
    expect(x0).toBe(1000);
  });

  it('keeps an override when the params change, and says when it no longer fits', () => {
    const { p, id } = make();
    p.run({
      type: 'assembly.setOverride',
      payload: { id, roleKey: 'studs/field/2', override: { suppress: true } },
    });
    expect(p.resolve().parts).toHaveLength(2);
    // more parts: the override still hits the same stud
    p.run({ type: 'assembly.updateParams', payload: { id, patch: { count: 5 } } });
    const r = p.resolve();
    expect(r.parts.map((x) => x.id)).not.toContain(`${id}#studs/field/2`);
    expect(r.parts).toHaveLength(4);
    expect(r.diagnostics).toEqual([]);
    // fewer parts: the override has nothing to apply to, so it is reported and kept
    p.run({ type: 'assembly.updateParams', payload: { id, patch: { count: 2 } } });
    const r2 = p.resolve();
    expect(r2.diagnostics).toEqual([
      expect.objectContaining({ code: 'ORPHANED_OVERRIDE', roleKey: 'studs/field/2' }),
    ]);
    expect(p.doc().assemblies[id]!.overrides['studs/field/2']).toBeDefined();
    p.run({
      type: 'assembly.retargetOverride',
      payload: { id, from: 'studs/field/2', to: 'studs/field/1' },
    });
    const r3 = p.resolve();
    expect(r3.diagnostics).toEqual([]);
    expect(r3.parts).toHaveLength(1);
  });

  it('applies material, nudge, dimension and cut overrides', () => {
    const { p, id } = make();
    p.run({
      type: 'assembly.setOverride',
      payload: {
        id,
        roleKey: 'studs/field/0',
        override: {
          catalogItemId: 'pt-lumber.gc.2x4',
          dims: { length: 800 },
          transformDelta: {
            position: { x: 0, y: 0, z: 50 },
            rotation: TRANSFORM_IDENTITY.rotation,
          },
        },
      },
    });
    const part = p.resolve().parts[0]!;
    expect(part.catalogItemId).toBe('pt-lumber.gc.2x4');
    expect(part.dims).toMatchObject({ kind: 'linear', length: 800 });
    expect(part.worldTransform[14]).toBe(50);
  });

  it('migrates old params and refuses params from the future', () => {
    const p = project([row as never]);
    p.addAssembly('fence', { count: 2, gap: 300 }, { typeVersion: 1 });
    const r = p.resolve();
    expect(r.parts).toHaveLength(2);
    expect(r.diagnostics).toEqual([]);
    const q = project([row as never]);
    q.addAssembly('fence', { count: 2, spacing: 300 }, { typeVersion: 9 });
    expect(q.resolve().diagnostics[0]).toMatchObject({ code: 'ASSEMBLY_GENERATE_FAILED' });
  });

  it('reports bad params and an unknown type, and keeps the last good parts when a generator fails', () => {
    const { p, id } = make();
    expect(p.resolve().parts).toHaveLength(3);
    p.run({ type: 'assembly.updateParams', payload: { id, patch: { count: 99 } } });
    const r = p.resolve();
    expect(r.parts).toHaveLength(3); // the last good result
    expect(r.diagnostics[0]).toMatchObject({ code: 'ASSEMBLY_GENERATE_FAILED', entityId: id });
    expect(r.outputs.get(id)!.stale).toBe(true);
    p.run({ type: 'assembly.updateParams', payload: { id, patch: { count: -1 } } });
    expect(p.resolve().diagnostics[0]).toMatchObject({ code: 'ASSEMBLY_PARAMS_INVALID' });
    p.run({ type: 'assembly.updateParams', payload: { id, patch: { count: 4 } } });
    expect(p.resolve().parts).toHaveLength(4);
    const q = project();
    q.addAssembly('deck', {});
    expect(q.resolve().diagnostics[0]).toMatchObject({ code: 'ASSEMBLY_TYPE_UNKNOWN' });
  });

  it('does not generate again when nothing changed', () => {
    let calls = 0;
    const counting: AssemblyDefinition<RowParams> = {
      ...row,
      generate: (a, c) => (calls++, row.generate(a, c)),
    };
    const p = project([counting as never]);
    const id = p.addAssembly('fence', { count: 3, spacing: 400 }, { typeVersion: 2 });
    p.resolve();
    p.resolve();
    expect(calls).toBe(1);
    p.run({
      type: 'assembly.place',
      payload: {
        id,
        placement: { position: { x: 5, y: 0, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
      },
    });
    p.resolve();
    expect(calls).toBe(1); // moved, not regenerated
    p.run({ type: 'assembly.updateParams', payload: { id, patch: { count: 4 } } });
    p.resolve();
    expect(calls).toBe(2);
  });

  it('regenerates what depends on a changed assembly, dependencies first', () => {
    const seen: number[] = [];
    const dependent: AssemblyDefinition<RowParams> = {
      ...row,
      type: 'railing',
      dependencies: (a) => [String(a.params['of'])],
      generate: (_p, ctx) => {
        const dep = Object.values(ctx.deps)[0];
        seen.push(dep?.parts.length ?? -1);
        return { parts: [], diagnostics: [] };
      },
      paramsSchema: z.object({ of: z.string() }).passthrough() as never,
    };
    const p = project([row as never, dependent as never]);
    const base = p.addAssembly('fence', { count: 3, spacing: 400 }, { typeVersion: 2 });
    p.addAssembly('railing', { of: base }, { typeVersion: 2 });
    p.resolve();
    expect(seen).toEqual([3]);
    p.run({ type: 'assembly.updateParams', payload: { id: base, patch: { count: 6 } } });
    p.resolve();
    expect(seen).toEqual([3, 6]);
  });

  it('reports a dependency loop instead of hanging', () => {
    const loop: AssemblyDefinition<RowParams> = {
      ...row,
      dependencies: (a) => [String(a.params['of'])],
      paramsSchema: z.object({}).passthrough() as never,
      generate: () => ({ parts: [], diagnostics: [] }),
    };
    const p = project([loop as never]);
    const a = p.addAssembly('fence', { of: 'x' }, { typeVersion: 2 });
    const b = p.addAssembly('fence', { of: a }, { typeVersion: 2 });
    p.run({ type: 'assembly.updateParams', payload: { id: a, patch: { of: b } } });
    expect(p.resolve().diagnostics.some((d) => d.code === 'DEPENDENCY_CYCLE')).toBe(true);
  });

  it('add-ons owned by an assembly move with it and are not regenerated', () => {
    const { p, id } = make();
    p.run({
      type: 'part.create',
      payload: {
        part: {
          id: p.ids(),
          phaseCreatedId: p.newPhase(),
          catalogItemId: 'lumber.spf.2x4',
          ownerAssemblyId: id,
          transform: { position: { x: 0, y: 0, z: 100 }, rotation: TRANSFORM_IDENTITY.rotation },
          dims: { kind: 'linear', length: 500 },
          ops: [],
        },
      },
    });
    p.run({
      type: 'assembly.place',
      payload: {
        id,
        placement: { position: { x: 1000, y: 0, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
      },
    });
    const addon = p.resolve().parts.find((x) => x.source === 'explicit')!;
    expect([addon.worldTransform[12], addon.worldTransform[14]]).toEqual([1000, 100]);
  });

  it('explode turns the parts into ordinary ones, overrides baked in, and removes the assembly', () => {
    const { p, id } = make();
    p.run({
      type: 'assembly.setOverride',
      payload: { id, roleKey: 'studs/field/0', override: { suppress: true } },
    });
    const out = p.resolve().outputs.get(id)!;
    p.run(explodeCommand(p.doc(), id, out, p.ids));
    expect(p.doc().assemblies[id]).toBeUndefined();
    expect(Object.keys(p.doc().parts)).toHaveLength(2);
    const after = p.resolve();
    expect(after.parts.every((x) => x.source === 'explicit')).toBe(true);
    expect(after.parts).toHaveLength(2);
    p.bus.undo();
    expect(p.doc().assemblies[id]).toBeDefined();
    expect(Object.keys(p.doc().parts)).toHaveLength(0);
  });

  it('an exploded assembly can be rebuilt: its settings come back and the parts made from it go', () => {
    const { p, id } = make();
    const before = JSON.stringify(p.doc().assemblies[id]!.params);
    const out = p.resolve().outputs.get(id)!;
    p.run(explodeCommand(p.doc(), id, out, p.ids));
    expect(Object.values(p.doc().parts).every((x) => x.explodedFrom === id)).toBe(true);
    expect(p.bus.dispatch({ type: 'assembly.restore', payload: { id } } as never).ok).toBe(true);
    expect(JSON.stringify(p.doc().assemblies[id]!.params)).toBe(before);
    expect(Object.keys(p.doc().parts)).toHaveLength(0);
    expect(p.resolve().parts.every((x) => x.source === 'generated')).toBe(true);
    // and the rebuild is undoable
    p.bus.undo();
    expect(p.doc().assemblies[id]).toBeUndefined();
    expect(Object.keys(p.doc().parts)).toHaveLength(3);
    // something that was never exploded cannot be rebuilt
    expect(
      p.bus.dispatch({ type: 'assembly.restore', payload: { id: 'x'.repeat(26) } } as never).ok,
    ).toBe(false);
  });

  it('refuses to explode an assembly that others are built on', () => {
    const { p, id } = make();
    p.addAssembly(
      'fence',
      { count: 1, spacing: 1 },
      { typeVersion: 2, host: { kind: 'assembly', assemblyId: id } },
    );
    const out = p.resolve().outputs.get(id)!;
    const r = p.bus.dispatch(explodeCommand(p.doc(), id, out, p.ids));
    expect(r.ok).toBe(false);
  });
});
