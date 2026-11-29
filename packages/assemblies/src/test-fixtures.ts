import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import {
  builtinCommands,
  CommandBus,
  createEmptyProject,
  createIdGenerator,
  DocumentStore,
  TRANSFORM_IDENTITY,
  type Assembly,
  type Command,
  type ProjectDocument,
} from '@homecad/core';
import { AssemblyEngine } from './engine';
import { AssemblyRegistry } from './registry';
import type { AssemblyDefinition } from './types';

/** A real project with a real bus and the seed catalog, so generator tests start from documents the app could produce. */
export function project(definitions: readonly AssemblyDefinition<never>[] = []) {
  let n = 11;
  const ids = createIdGenerator({
    now: () => 1_764_000_000_000,
    random: () => ((n = (n * 17 + 5) % 97) % 32) / 32 + 0.001,
  });
  const store = new DocumentStore(
    createEmptyProject({ name: 'T', ids, now: '2026-11-29T12:00:00Z' }),
  );
  const bus = new CommandBus(store, { validate: 'full' }).registerAll(builtinCommands);
  const catalog = new CatalogResolver({ seed: bundledCatalogs() });
  const registry = new AssemblyRegistry();
  for (const d of definitions) registry.register(d as AssemblyDefinition);
  const engine = new AssemblyEngine(registry);
  const doc = (): ProjectDocument => store.getDoc();
  const run = (c: Command): void => {
    const r = bus.dispatch(c);
    if (!r.ok) throw new Error(r.error.message);
  };
  const newPhase = (): string => doc().phases.find((p) => p.kind === 'new')!.id;
  const addAssembly = (
    type: Assembly['type'],
    params: Record<string, unknown>,
    extra: Partial<Assembly> = {},
  ): string => {
    const id = ids();
    run({
      type: 'assembly.create',
      payload: {
        assembly: {
          id,
          type,
          typeVersion: 1,
          phaseCreatedId: newPhase(),
          host: { kind: 'site' },
          placement: TRANSFORM_IDENTITY,
          params,
          relations: [],
          overrides: {},
          ...extra,
        } as Assembly,
      },
    });
    return id;
  };
  const resolve = (options: Parameters<AssemblyEngine['resolve']>[2] = {}) =>
    engine.resolve(doc(), catalog, options);
  return { ids, store, bus, catalog, registry, engine, doc, run, addAssembly, resolve, newPhase };
}
