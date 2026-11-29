import {
  CommandBus,
  createEmptyProject,
  DocumentStore,
  builtinCommands,
  type IdGenerator,
  type ProjectDocument,
} from '@homecad/core';

export type TemplateId = 'blank' | 'house' | 'shed';

export interface Template {
  readonly id: TemplateId;
  readonly label: string;
  readonly description: string;
}

export const TEMPLATES: readonly Template[] = [
  { id: 'blank', label: 'Blank', description: 'An empty project: the site and nothing else.' },
  {
    id: 'house',
    label: 'House with one level',
    description: 'A house structure with a main floor at elevation 0.',
  },
  { id: 'shed', label: 'Shed', description: 'A small outbuilding with its floor level.' },
];

export interface NewProjectOptions {
  readonly name: string;
  readonly unitSystem: 'imperial' | 'metric';
  readonly template: TemplateId;
}

export const DEFAULT_NEW_PROJECT: NewProjectOptions = {
  name: 'Untitled project',
  unitSystem: 'imperial',
  template: 'blank',
};

const IDENTITY = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };

/**
 * Builds a new project for the wizard. A template is not special data: it is the same commands you would run by hand,
 * applied to a throw-away store, so what comes out is exactly as valid as anything the app can produce.
 */
export function createProject(
  options: NewProjectOptions,
  ids: IdGenerator,
  now: string,
): ProjectDocument {
  const name = options.name.trim() || DEFAULT_NEW_PROJECT.name;
  const doc = createEmptyProject({ name, ids, now, unitSystem: options.unitSystem });
  if (options.template === 'blank') return doc;

  const store = new DocumentStore(doc);
  const bus = new CommandBus(store).registerAll(builtinCommands);
  const phase = doc.settings.currentPhaseId;
  const kind = options.template === 'house' ? 'house' : 'shed';
  const structureId = ids();
  const run = (command: Parameters<CommandBus['dispatch']>[0]): void => {
    const r = bus.dispatch(command);
    if (!r.ok) throw new Error(`Template '${options.template}' failed: ${r.error.message}`);
  };
  run({
    type: 'structure.create',
    payload: {
      structure: {
        id: structureId,
        name: options.template === 'house' ? 'House' : 'Shed',
        kind,
        phaseCreatedId: phase,
        transform: IDENTITY,
        levelIds: [],
      },
    },
  });
  run({
    type: 'level.create',
    payload: {
      level: {
        id: ids(),
        name: options.template === 'house' ? 'Main floor' : 'Floor',
        structureId,
        phaseCreatedId: phase,
        elevation: 0,
        height: doc.settings.defaults.wallHeight,
      },
    },
  });
  return store.getDoc();
}
