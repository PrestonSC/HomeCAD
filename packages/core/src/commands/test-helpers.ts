import { createIdGenerator, type IdGenerator } from '../ids';
import { createEmptyProject } from '../project';
import type { Assembly, Part, ProjectDocument } from '../schema';
import { DocumentStore } from '../store/document-store';
import { CommandBus, type CommandBusOptions } from './bus';
import { builtinCommands } from './builtin';

export const NOW = '2026-11-29T12:00:00Z';
const IDENTITY = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };

/** Deterministic ids for tests. */
export function testIds(): IdGenerator {
  let n = 11;
  return createIdGenerator({
    now: () => 1_764_000_000_000,
    random: () => ((n = (n * 17 + 5) % 97) % 32) / 32 + 0.001,
  });
}

export interface Harness {
  ids: IdGenerator;
  store: DocumentStore;
  bus: CommandBus;
  doc: () => ProjectDocument;
  existingPhaseId: string;
  newPhaseId: string;
}

export function setup(options: CommandBusOptions = { validate: 'full' }): Harness {
  const ids = testIds();
  const doc = createEmptyProject({ name: 'Test project', ids, now: NOW });
  const store = new DocumentStore(doc);
  const bus = new CommandBus(store, options).registerAll(builtinCommands);
  return {
    ids,
    store,
    bus,
    doc: () => store.getDoc(),
    existingPhaseId: doc.phases[0]!.id,
    newPhaseId: doc.phases[1]!.id,
  };
}

export const at = (x: number, y: number, z = 0) => ({
  position: { x, y, z },
  rotation: IDENTITY.rotation,
});

export function makeAssembly(h: Harness, patch: Partial<Assembly> = {}): Assembly {
  return {
    id: h.ids(),
    name: 'Back deck',
    type: 'deck',
    typeVersion: 1,
    phaseCreatedId: h.newPhaseId,
    host: { kind: 'site' },
    placement: IDENTITY,
    params: { height: 762 },
    relations: [],
    overrides: {},
    ...patch,
  };
}

export function makePart(h: Harness, patch: Partial<Part> = {}): Part {
  return {
    id: h.ids(),
    phaseCreatedId: h.newPhaseId,
    catalogItemId: 'lumber.spf.2x4',
    transform: IDENTITY,
    dims: { kind: 'linear', length: 2438.4 },
    ops: [],
    ...patch,
  };
}

export function unwrapOk<T, E extends Error>(
  r: { ok: true; value: T } | { ok: false; error: E },
): T {
  if (!r.ok) throw r.error;
  return r.value;
}
