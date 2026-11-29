import { describe, expect, it } from 'vitest';
import { MIGRATIONS, migrateProject, type Migration } from './migrations';

const rename: Migration = {
  from: 1,
  to: 2,
  description: 'title → name',
  migrate: (d) => ({ ...d, name: d.title, title: undefined }),
};
const add: Migration = {
  from: 2,
  to: 3,
  description: 'add flag',
  migrate: (d) => ({ ...d, flag: true }),
};

describe('migrateProject', () => {
  it('ships with no migrations yet (schema v1 is the first)', () => {
    expect(MIGRATIONS).toEqual([]);
  });
  it('is a no-op when already current', () => {
    const doc = { schemaVersion: 1, x: 1 };
    expect(migrateProject(doc, 1, 1, [])).toEqual({ ok: true, value: doc });
  });
  it('runs the chain in order and stamps the schema version', () => {
    const r = migrateProject({ schemaVersion: 1, title: 'T' }, 1, 3, [add, rename]);
    expect(r).toEqual({
      ok: true,
      value: { schemaVersion: 3, name: 'T', title: undefined, flag: true },
    });
  });
  it('does not mutate its input', () => {
    const input = { schemaVersion: 1, title: 'T' };
    migrateProject(input, 1, 2, [rename]);
    expect(input).toEqual({ schemaVersion: 1, title: 'T' });
  });
  it('fails on a gap in the chain', () => {
    const r = migrateProject({ schemaVersion: 1 }, 1, 3, [rename]);
    expect(r).toMatchObject({ ok: false, error: { code: 'MIGRATION_FAILED' } });
    expect(!r.ok && r.error.message).toMatch(/v2 to v3/);
  });
  it('fails on a step that skips versions', () => {
    const bad: Migration = { from: 1, to: 3, description: 'skip', migrate: (d) => d };
    expect(migrateProject({}, 1, 3, [bad])).toMatchObject({
      ok: false,
      error: { code: 'MIGRATION_FAILED' },
    });
  });
  it('reports a throwing step with its description', () => {
    const boom: Migration = {
      from: 1,
      to: 2,
      description: 'explodes',
      migrate: () => {
        throw new Error('bad data');
      },
    };
    const r = migrateProject({}, 1, 2, [boom]);
    expect(!r.ok && r.error.message).toMatch(/explodes.*bad data/);
  });
});
