import type { IdGenerator } from '../ids';
import { SCHEMA_VERSION, type ProjectDocument } from '../schema';

export interface CreateProjectOptions {
  readonly name: string;
  readonly ids: IdGenerator;
  /** ISO-8601 timestamp; injected so the domain stays clock-free. */
  readonly now: string;
  readonly unitSystem?: 'imperial' | 'metric';
  readonly address?: string;
}

const IN = 25.4;

/** A blank project: Existing + New Construction phases, US defaults, flat terrain at elevation 0. */
export function createEmptyProject(options: CreateProjectOptions): ProjectDocument {
  const existingId = options.ids();
  const newId = options.ids();
  const doc: ProjectDocument = {
    schemaVersion: SCHEMA_VERSION,
    id: options.ids(),
    name: options.name,
    createdAt: options.now,
    updatedAt: options.now,
    settings: {
      unitSystem: options.unitSystem ?? 'imperial',
      imperialPrecision: 16,
      metricPrecision: 0,
      currentPhaseId: newId,
      activeOptionSelection: {},
      defaults: {
        wallHeight: 97.125 * IN, // 92-5/8" stud + 3 plates of 1-1/2"
        studSpacing: 16 * IN,
        joistSpacing: 16 * IN,
        lod: 'framing',
        sawKerf: 0.125 * IN,
        frostDepth: 36 * IN,
        codeEdition: 'IRC 2021',
      },
      wasteFactors: {
        lumber: 0.05,
        'pt-lumber': 0.05,
        sheet: 0.05,
        decking: 0.05,
        masonry: 0.05,
        tile: 0.1,
        flooring: 0.1,
        paint: 0,
        concrete: 0.1,
        aggregate: 0.1,
        fastener: 0.1,
      },
      catalogIds: ['seed.us-core@1'],
      autosaveSeconds: 60,
    },
    site: {
      trueNorthAngle: 0,
      terrain: { kind: 'flat', elevation: 0 },
      setbacks: [],
      easements: [],
      underlays: [],
    },
    structures: {},
    levels: {},
    assemblies: {},
    parts: {},
    groups: {},
    annotations: {},
    phases: [
      { id: existingId, name: 'Existing', kind: 'existing', order: 0, color: '#9e9e9e' },
      { id: newId, name: 'New Construction', kind: 'new', order: 1 },
    ],
    optionSets: {},
    options: {},
    layers: {},
    views: {},
    sheets: {},
    catalog: { items: [] },
    materialScopes: {},
    sync: { publishedLists: {} },
  };
  if (options.address !== undefined) doc.address = options.address;
  return doc;
}
