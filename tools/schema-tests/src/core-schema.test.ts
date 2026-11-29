import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AssemblyType,
  CatalogItem,
  ProjectDocument,
  createEmptyProject,
  createIdGenerator,
} from '@homecad/core';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const readJson = (p: string): Json => JSON.parse(readFileSync(join(ROOT, p), 'utf8')) as Json;

const ids = () => {
  let n = 0;
  return createIdGenerator({
    now: () => 1_764_000_000_000,
    random: () => ((n = (n * 7 + 3) % 31) + 0.5) / 32,
  });
};
const NOW = '2026-11-29T12:00:00Z';

let validateJsonSchema: ((d: unknown) => boolean) & { errors?: unknown };
beforeAll(() => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema(readJson('schemas/catalog.schema.json'));
  validateJsonSchema = ajv.compile(readJson('schemas/project.schema.json'));
});

const example = () => readJson('examples/simple-deck.project.json');

describe('createEmptyProject also satisfies the JSON Schema', () => {
  it('validates under both validators', () => {
    const doc = createEmptyProject({ name: 'Test', ids: ids(), now: NOW });
    const r = ProjectDocument.safeParse(doc);
    expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    expect(validateJsonSchema(doc), JSON.stringify(validateJsonSchema.errors)).toBe(true);
  });
});

describe('zod schema accepts the shipped data', () => {
  it('examples/simple-deck.project.json', () => {
    const r = ProjectDocument.safeParse(example());
    expect(r.success, JSON.stringify(r.error?.issues.slice(0, 5))).toBe(true);
  });
  it('every seed catalog item', () => {
    const items = readJson('catalog/seed/us-core.json').items as unknown[];
    expect(items.length).toBeGreaterThan(50);
    for (const item of items) {
      const r = CatalogItem.safeParse(item);
      expect(
        r.success,
        `${(item as Json).id}: ${JSON.stringify(r.error?.issues.slice(0, 3))}`,
      ).toBe(true);
    }
  });
});

// Each mutation is run through BOTH validators; they must agree. This is what keeps
// schemas/project.schema.json (the on-disk contract) and the zod schemas (the code) from drifting.
type Mutation = readonly [name: string, mutate: (d: Json) => void];
const firstKey = (o: Json) => Object.keys(o)[0]!;
const MUTATIONS: readonly Mutation[] = [
  ['unmodified', () => {}],
  ['bad document id', (d) => (d.id = 'nope')],
  ['ULID with forbidden letter', (d) => (d.id = '01JE5HC0DEI000000000000001')],
  ['empty name', (d) => (d.name = '')],
  ['unknown top-level key', (d) => (d.bogus = 1)],
  ['schemaVersion 2', (d) => (d.schemaVersion = 2)],
  ['missing settings', (d) => delete d.settings],
  ['bad timestamp', (d) => (d.createdAt = 'yesterday')],
  ['imperialPrecision 8', (d) => (d.settings.imperialPrecision = 8)],
  ['negative wall height', (d) => (d.settings.defaults.wallHeight = -1)],
  ['waste factor > 1', (d) => (d.settings.wasteFactors.lumber = 1.5)],
  ['unknown lod', (d) => (d.settings.defaults.lod = 'ultra')],
  ['terrain kind unknown', (d) => (d.site.terrain = { kind: 'moon' })],
  [
    'TIN with 2 points',
    (d) =>
      (d.site.terrain = {
        kind: 'tin',
        points: [
          { x: 0, y: 0, z: 0 },
          { x: 1, y: 1, z: 1 },
        ],
      }),
  ],
  [
    'boundary with 2 points',
    (d) => (d.site.boundary.polygon = d.site.boundary.polygon.slice(0, 2)),
  ],
  ['latitude 91', (d) => (d.site.location = { lat: 91, lon: 0 })],
  ['bearing minutes 60', (d) => (d.site.boundary.calls[0].bearing.min = 60)],
  ['assembly unknown type', (d) => (d.assemblies[firstKey(d.assemblies)].type = 'spaceship')],
  ['assembly typeVersion 0', (d) => (d.assemblies[firstKey(d.assemblies)].typeVersion = 0)],
  ['assembly missing host', (d) => delete d.assemblies[firstKey(d.assemblies)].host],
  [
    'assembly host kind unknown',
    (d) => (d.assemblies[firstKey(d.assemblies)].host = { kind: 'moon' }),
  ],
  [
    'assembly host level without id',
    (d) => (d.assemblies[firstKey(d.assemblies)].host = { kind: 'level' }),
  ],
  ['assembly extra property', (d) => (d.assemblies[firstKey(d.assemblies)].color = 'red')],
  [
    'assembly missing phaseCreatedId',
    (d) => delete d.assemblies[firstKey(d.assemblies)].phaseCreatedId,
  ],
  [
    'assembly with null phaseDemolishedId (valid)',
    (d) => (d.assemblies[firstKey(d.assemblies)].phaseDemolishedId = null),
  ],
  [
    'relation hosts without childId',
    (d) => d.assemblies[firstKey(d.assemblies)].relations.push({ kind: 'hosts' }),
  ],
  [
    'relation joins without otherId',
    (d) => d.assemblies[firstKey(d.assemblies)].relations.push({ kind: 'joins' }),
  ],
  [
    'relation kind unknown',
    (d) =>
      d.assemblies[firstKey(d.assemblies)].relations.push({
        kind: 'loves',
        otherId: firstKey(d.assemblies),
      }),
  ],
  [
    'override with suppress (valid)',
    (d) => (d.assemblies[firstKey(d.assemblies)].overrides['studs/field/1'] = { suppress: true }),
  ],
  [
    'override with unknown field',
    (d) => (d.assemblies[firstKey(d.assemblies)].overrides['studs/field/1'] = { hide: true }),
  ],
  ['part extra property', (d) => (d.parts[firstKey(d.parts)].color = 'red')],
  ['part missing dims', (d) => delete d.parts[firstKey(d.parts)].dims],
  ['linear dims zero length', (d) => (d.parts[firstKey(d.parts)].dims.length = 0)],
  ['dims kind unknown', (d) => (d.parts[firstKey(d.parts)].dims = { kind: 'blob' })],
  ['unit dims (valid)', (d) => (d.parts[firstKey(d.parts)].dims = { kind: 'unit' })],
  [
    'sheet dims with 2-point outline',
    (d) =>
      (d.parts[firstKey(d.parts)].dims = {
        kind: 'sheet',
        outline: {
          outer: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
        },
      }),
  ],
  [
    'bulk dims explicit (valid)',
    (d) =>
      (d.parts[firstKey(d.parts)].dims = { kind: 'bulk', volume: { mode: 'explicit', mm3: 5 } }),
  ],
  [
    'bulk dims bad mode',
    (d) => (d.parts[firstKey(d.parts)].dims = { kind: 'bulk', volume: { mode: 'magic' } }),
  ],
  ['miter missing axis', (d) => delete d.parts[firstKey(d.parts)].ops[0].axis],
  ['miter with extra field', (d) => (d.parts[firstKey(d.parts)].ops[0].depth = 3)],
  ['op unknown', (d) => d.parts[firstKey(d.parts)].ops.push({ op: 'explode' })],
  [
    'hole (valid)',
    (d) =>
      d.parts[firstKey(d.parts)].ops.push({
        op: 'hole',
        center: { x: 1, y: 1 },
        face: 'top',
        diameter: 5,
      }),
  ],
  [
    'hole zero diameter',
    (d) =>
      d.parts[firstKey(d.parts)].ops.push({
        op: 'hole',
        center: { x: 1, y: 1 },
        face: 'top',
        diameter: 0,
      }),
  ],
  [
    'notch bad face',
    (d) =>
      d.parts[firstKey(d.parts)].ops.push({
        op: 'notch',
        at: 0,
        width: 1,
        depth: 1,
        face: 'front',
      }),
  ],
  [
    'cutPlane (valid)',
    (d) =>
      d.parts[firstKey(d.parts)].ops.push({
        op: 'cutPlane',
        plane: { origin: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 1 } },
      }),
  ],
  [
    'fastening rule bad pattern',
    (d) => (d.parts[firstKey(d.parts)].fastening.rules[0].pattern = 'sometimes'),
  ],
  ['fastening negative value', (d) => (d.parts[firstKey(d.parts)].fastening.rules[0].value = -1)],
  ['phases empty', (d) => (d.phases = [])],
  ['phase kind unknown', (d) => (d.phases[0].kind = 'future')],
  ['phase negative order', (d) => (d.phases[0].order = -1)],
  [
    'option set with 1 option',
    (d) => {
      const id = d.phases[0].id;
      d.optionSets[id] = { id, name: 'x', optionIds: [id], primaryOptionId: id };
    },
  ],
  ['view style unknown', (d) => (d.views[firstKey(d.views)].style = 'cartoon')],
  ['view missing camera', (d) => delete d.views[firstKey(d.views)].camera],
  ['view scale 0', (d) => (d.views[firstKey(d.views)].scale = 0)],
  ['layer without name', (d) => delete d.layers[firstKey(d.layers)].name],
  ['catalog snapshot item invalid', (d) => d.catalog.items.push({ id: 'bad', name: 'x' })],
  ['price override with negative price', (d) => (d.catalog.priceOverrides[0].price.amount = -5)],
  [
    'materialScope bad groupBy',
    (d) => (d.materialScopes[firstKey(d.materialScopes)].groupBy = 'color'),
  ],
  [
    'materialScope negative kerf',
    (d) => (d.materialScopes[firstKey(d.materialScopes)].optimizer.kerf = -1),
  ],
  [
    'published list with bad uuid',
    (d) => (d.sync.publishedLists.x = { remoteListId: 'nope', revision: 1, publishedAt: NOW }),
  ],
  [
    'published list ok',
    (d) =>
      (d.sync.publishedLists.x = {
        remoteListId: '5d6e1c0e-7a9b-4a6e-9d63-1f6f1d9b7a10',
        revision: 1,
        publishedAt: NOW,
      }),
  ],
  [
    'published list revision 0',
    (d) =>
      (d.sync.publishedLists.x = {
        remoteListId: '5d6e1c0e-7a9b-4a6e-9d63-1f6f1d9b7a10',
        revision: 0,
        publishedAt: NOW,
      }),
  ],
  ['structure with bad kind', (d) => (d.structures[firstKey(d.structures)].kind = 'castle')],
  ['level height 0', (d) => (d.levels[firstKey(d.levels)].height = 0)],
];

describe('zod and project.schema.json agree', () => {
  it.each(MUTATIONS)('%s', (_name, mutate) => {
    const doc = example();
    mutate(doc);
    const zodOk = ProjectDocument.safeParse(doc).success;
    const jsonOk = validateJsonSchema(doc);
    expect({ zod: zodOk, jsonSchema: jsonOk }).toEqual({ zod: jsonOk, jsonSchema: jsonOk });
  });

  it('the corpus exercises both outcomes', () => {
    let accepted = 0;
    let rejected = 0;
    for (const [, mutate] of MUTATIONS) {
      const doc = example();
      mutate(doc);
      if (ProjectDocument.safeParse(doc).success) accepted++;
      else rejected++;
    }
    expect(accepted).toBeGreaterThanOrEqual(5);
    expect(rejected).toBeGreaterThanOrEqual(40);
  });
});

describe('zod and project.schema.json describe the same shape', () => {
  it('same top-level properties and required keys', () => {
    const js = readJson('schemas/project.schema.json');
    const z = ProjectDocument.toJSONSchema() as Json;
    expect(Object.keys(z.properties).length).toBeGreaterThan(15); // guards against a vacuous comparison
    expect(Object.keys(z.properties ?? {}).sort()).toEqual(Object.keys(js.properties).sort());
    expect([...(z.required ?? [])].sort()).toEqual([...js.required].sort());
  });
  it('same assembly types', () => {
    const js = readJson('schemas/project.schema.json');
    expect([...AssemblyType.options].sort()).toEqual(
      [...js.$defs.assembly.properties.type.enum].sort(),
    );
  });
});
