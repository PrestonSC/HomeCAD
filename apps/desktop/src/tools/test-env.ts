import { createDefaultRegistry, AssemblyEngine } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import {
  builtinCommands,
  CommandBus,
  createEmptyProject,
  createIdGenerator,
  DocumentStore,
  type Command,
  type ProjectDocument,
  type SelectionItem,
} from '@homecad/core';
import {
  PartsDerivation,
  levelPlane,
  type ResolvedPart,
  type WorkingPlane,
} from '@homecad/geometry';
import type { PointerInput, ToolEnv, ToolStep } from './tool';

/** A real document, bus and catalog, so tool tests check the commands actually work, not just their shape. */
export function harness(
  options: { units?: 'imperial' | 'metric'; plane?: WorkingPlane; generated?: boolean } = {},
) {
  let n = 7;
  const ids = createIdGenerator({
    now: () => 1_764_000_000_000,
    random: () => ((n = (n * 17 + 5) % 97) % 32) / 32 + 0.001,
  });
  const store = new DocumentStore(
    createEmptyProject({
      name: 'T',
      ids,
      now: '2026-11-29T12:00:00Z',
      unitSystem: options.units ?? 'imperial',
    }),
  );
  const bus = new CommandBus(store, { validate: 'full' }).registerAll(builtinCommands);
  const resolver = new CatalogResolver({ seed: bundledCatalogs() });
  const derivation = new PartsDerivation();
  const engine = options.generated ? new AssemblyEngine(createDefaultRegistry()) : null;
  const state = {
    selection: [] as SelectionItem[],
    activeItemId: null as string | null,
    activeLevelId: null as string | null,
    plane: options.plane ?? levelPlane(0),
  };

  const env = (): ToolEnv => {
    const doc = store.getDoc();
    // with `generated`, the parts the assembly engine makes (studs, joists) are there too, as they are in the app
    const parts = new Map<string, ResolvedPart>(
      (engine
        ? engine.resolve(doc, resolver).parts
        : derivation.resolve(doc, (id) => resolver.get(id))
      ).map((p) => [p.id, p]),
    );
    return {
      doc,
      resolver,
      plane: state.plane,
      ids,
      units: { unitSystem: doc.settings.unitSystem },
      selection: state.selection,
      parts,
      activeItemId: state.activeItemId,
      activeLevelId: state.activeLevelId,
    };
  };

  /** Applies a tool step the way the app does: as one undo step. */
  const run = (step: ToolStep | undefined): ToolStep | undefined => {
    if (step?.commands?.length) {
      const r = bus.transaction(step.label ?? 'Tool', (tx) => {
        for (const c of step.commands!) tx.dispatch(c as Command);
      });
      if (!r.ok) throw new Error(r.error.message);
    }
    return step;
  };
  const doc = (): ProjectDocument => store.getDoc();
  const point = (x: number, y: number, z = 0): PointerInput => ({
    point: { x, y, z },
    snap: null,
    shift: false,
    ctrl: false,
    alt: false,
    hit: null,
  });
  return { store, bus, resolver, state, env, run, doc, point };
}

export const seedItem = (
  h: ReturnType<typeof harness>,
  pred: (i: ReturnType<ReturnType<typeof harness>['resolver']['items']>[number]) => boolean,
) => h.resolver.items().find(pred)!;
