import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import {
  builtinCommands,
  CommandBus,
  createEmptyProject,
  createIdGenerator,
  DocumentStore,
  type Command,
  type Part,
  type PartDims,
  type ProjectDocument,
  type Transform,
} from '@homecad/core';
import { PartsDerivation, type ResolvedPart } from '@homecad/geometry';

const IDENTITY: Transform = {
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0, w: 1 },
};

/** A real project with a real bus and the seed catalog, so takeoff tests start from documents the app could produce. */
export function project() {
  let n = 5;
  const ids = createIdGenerator({
    now: () => 1_764_000_000_000,
    random: () => ((n = (n * 17 + 5) % 97) % 32) / 32 + 0.001,
  });
  const store = new DocumentStore(
    createEmptyProject({ name: 'T', ids, now: '2026-11-29T12:00:00Z' }),
  );
  const bus = new CommandBus(store, { validate: 'full' }).registerAll(builtinCommands);
  const resolver = new CatalogResolver({ seed: bundledCatalogs() });
  const derivation = new PartsDerivation();
  const doc = (): ProjectDocument => store.getDoc();
  const phases = () => ({
    existing: doc().phases.find((p) => p.kind === 'existing')!.id,
    new: doc().phases.find((p) => p.kind === 'new')!.id,
  });
  const run = (c: Command): void => {
    const r = bus.dispatch(c);
    if (!r.ok) throw new Error(r.error.message);
  };
  const add = (itemId: string, dims: PartDims, extra: Partial<Part> = {}): string => {
    const id = ids();
    run({
      type: 'part.create',
      payload: {
        part: {
          id,
          phaseCreatedId: phases().new,
          catalogItemId: itemId,
          transform: IDENTITY,
          dims,
          ops: [],
          ...extra,
        },
      },
    });
    return id;
  };
  const resolved = (): ResolvedPart[] => derivation.resolve(doc(), (id) => resolver.get(id));
  const item = (pred: (i: ReturnType<CatalogResolver['items']>[number]) => boolean) =>
    resolver.items().find(pred)!;
  return { ids, store, bus, resolver, doc, phases, run, add, resolved, item };
}

export const board = (length: number): PartDims => ({ kind: 'linear', length });
export const rect = (w: number, h: number): PartDims => ({
  kind: 'sheet',
  outline: {
    outer: [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ],
  },
});
