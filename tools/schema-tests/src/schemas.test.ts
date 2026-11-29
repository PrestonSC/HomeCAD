import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { beforeAll, describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (p: string): unknown => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const readObj = (p: string) => read(p) as Json;

type Validate = (data: unknown) => boolean;
let validateProject: Validate & { errors?: unknown };
let validateCatalog: Validate & { errors?: unknown };

beforeAll(() => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  const catalogSchema = readObj('schemas/catalog.schema.json');
  ajv.addSchema(catalogSchema);
  validateCatalog = ajv.compile(catalogSchema);
  validateProject = ajv.compile(readObj('schemas/project.schema.json'));
});

const exampleFiles = readdirSync(join(ROOT, 'examples')).filter((f) => f.endsWith('.project.json'));
const seedFiles = readdirSync(join(ROOT, 'catalog/seed')).filter((f) => f.endsWith('.json'));

describe('discovery', () => {
  it('finds examples and seed catalogs', () => {
    expect(exampleFiles.length).toBeGreaterThan(0);
    expect(seedFiles.length).toBeGreaterThan(0);
  });
});

describe('examples validate against project.schema.json', () => {
  for (const f of exampleFiles) {
    it(f, () => {
      const ok = validateProject(read(`examples/${f}`));
      expect(ok, JSON.stringify(validateProject.errors, null, 2)).toBe(true);
    });
  }
});

describe('seed catalogs validate against catalog.schema.json', () => {
  for (const f of seedFiles) {
    it(f, () => {
      const ok = validateCatalog(read(`catalog/seed/${f}`));
      expect(ok, JSON.stringify(validateCatalog.errors, null, 2)).toBe(true);
    });
  }
});

describe('schemas actually reject bad data', () => {
  const example = () => structuredClone(readObj('examples/simple-deck.project.json'));
  it('rejects a bad ULID', () => {
    const d = example();
    d.id = 'not-a-ulid';
    expect(validateProject(d)).toBe(false);
  });
  it('rejects unknown top-level keys', () => {
    const d = example();
    d.bogus = 1;
    expect(validateProject(d)).toBe(false);
  });
  it('rejects a miter op without an axis', () => {
    const d = example();
    const part = Object.values<Json>(d.parts)[0]!;
    delete part.ops[0].axis;
    expect(validateProject(d)).toBe(false);
  });
  it('rejects a catalog item with no variants', () => {
    const c = structuredClone(readObj('catalog/seed/us-core.json'));
    c.items[0].variants = [];
    expect(validateCatalog(c)).toBe(false);
  });
});

describe('cross references', () => {
  it('every catalog item id referenced by an example exists in the seed catalog', () => {
    const seedIds = new Set<string>(
      readObj('catalog/seed/us-core.json').items.map((i: Json) => i.id),
    );
    const missing: string[] = [];
    const walk = (o: unknown, key = ''): void => {
      if (Array.isArray(o)) o.forEach((v) => walk(v, key));
      else if (o && typeof o === 'object')
        for (const [k, v] of Object.entries(o)) {
          if (
            typeof v === 'string' &&
            /(Item|item|catalogItemId|fastener|flashing|hangers|base|jointSand)$/.test(k) &&
            /^[a-z0-9-]+(\.[a-z0-9_-]+)+$/.test(v) &&
            !seedIds.has(v)
          )
            missing.push(`${k}=${v}`);
          walk(v, k);
        }
    };
    for (const f of exampleFiles) walk(read(`examples/${f}`));
    expect(missing).toEqual([]);
  });
});
