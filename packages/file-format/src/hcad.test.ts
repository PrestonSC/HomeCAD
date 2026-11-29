import { resolverForProject } from '@homecad/catalog';
import type { ProjectDocument } from '@homecad/core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { FORMAT_VERSION } from './manifest';
import type { Migration } from './migrations';
import { peekHcad, readHcad } from './read';
import { sha256Hex } from './sha256';
import { craftHcad, newDoc, NOW } from './test-helpers';
import { writeHcad } from './write';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const saved = (doc = newDoc(), extra = {}) => {
  const r = writeHcad(doc, { appVersion: '0.1.0', now: NOW, ...extra });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const opened = (bytes: Uint8Array, o = {}) => {
  const r = readHcad(bytes, o);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
};
const failure = (bytes: Uint8Array, o = {}) => {
  const r = readHcad(bytes, o);
  if (r.ok) throw new Error('expected failure');
  return r.error;
};

describe('round trip', () => {
  it('save → open gives back the same project (updatedAt is stamped on save)', () => {
    const doc = newDoc();
    const back = opened(saved(doc)).doc;
    expect(back).toEqual({ ...doc, updatedAt: NOW });
  });
  it('writes a manifest describing the file', () => {
    const doc = newDoc();
    const { manifest } = opened(saved(doc));
    expect(manifest).toMatchObject({
      format: 'homecad',
      formatVersion: FORMAT_VERSION,
      schemaVersion: 1,
      appVersion: '0.1.0',
      savedAt: NOW,
      createdAt: doc.createdAt,
      projectId: doc.id,
      projectName: 'Lake house',
    });
    expect(Object.keys(manifest.files)).toEqual(['project.json']);
  });
  it('is byte-for-byte deterministic', () => {
    const doc = newDoc();
    expect(saved(doc)).toEqual(saved(doc));
  });
  it('stores project.json with stable, sorted keys', () => {
    const files = unzipSync(saved());
    const text = strFromU8(files['project.json']!);
    expect(text.endsWith('\n')).toBe(true);
    const keys = [...text.matchAll(/^ {2}"([^"]+)"/gm)].map((m) => m[1]);
    expect(keys).toEqual([...keys].sort());
  });
  it('keeps unknown `meta` content round-trip', () => {
    const doc: ProjectDocument = { ...newDoc(), meta: { 'plugin.key': { a: [1, 2, 3] } } };
    expect(opened(saved(doc)).doc.meta).toEqual({ 'plugin.key': { a: [1, 2, 3] } });
  });
  it('round-trips assets and the thumbnail', () => {
    const bytes = saved(newDoc(), {
      assets: { 'abc123.png': png, 'plat.pdf': new Uint8Array([1, 2]) },
      thumbnail: png,
    });
    const r = opened(bytes);
    expect(Object.keys(r.assets).sort()).toEqual(['abc123.png', 'plat.pdf']);
    expect(r.assets['abc123.png']).toEqual(png);
    expect(r.thumbnail).toEqual(png);
    expect(r.warnings).toEqual([]);
    expect(Object.keys(r.manifest.files).sort()).toEqual([
      'assets/abc123.png',
      'assets/plat.pdf',
      'project.json',
      'thumbnails/project.png',
    ]);
  });
  it('freezes referenced catalog items into the file when given a resolver', () => {
    const doc = newDoc();
    const partId = doc.phases[0]!.id.replace(/.$/, 'Z');
    const withPart: ProjectDocument = {
      ...doc,
      parts: {
        [partId]: {
          id: partId,
          phaseCreatedId: doc.phases[1]!.id,
          catalogItemId: 'lumber.spf.2x4',
          transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          dims: { kind: 'linear', length: 1000 },
          ops: [],
        },
      },
    };
    const back = opened(saved(withPart, { resolver: resolverForProject(withPart) })).doc;
    expect(back.catalog.items.map((i) => i.id)).toEqual(['lumber.spf.2x4']);
    expect(back.catalog.items[0]).toMatchObject({
      source: 'snapshot',
      snapshotOf: 'seed.us-core@1',
    });
    // and without a resolver the catalog is left alone
    expect(opened(saved(withPart)).doc.catalog.items).toEqual([]);
  });
});

describe('refusing to write', () => {
  it('rejects an invalid document and writes nothing', () => {
    const r = writeHcad({ ...newDoc(), name: '' }, { appVersion: '1', now: NOW });
    expect(r).toMatchObject({ ok: false, error: { code: 'INVALID_PROJECT' } });
  });
  it.each(['a/b.png', '../x', ''])('rejects asset name %j', (name) => {
    const r = writeHcad(newDoc(), { appVersion: '1', now: NOW, assets: { [name]: png } });
    expect(r).toMatchObject({ ok: false, error: { code: 'INVALID_PROJECT' } });
  });
});

describe('opening damaged or foreign files', () => {
  it('rejects non-zip data', () => {
    expect(failure(strToU8('hello'))).toMatchObject({ code: 'NOT_A_ZIP' });
    expect(failure(new Uint8Array(0))).toMatchObject({ code: 'NOT_A_ZIP' });
  });
  it('rejects a zip that is not a HomeCAD file', () => {
    expect(failure(zipSync({ 'readme.txt': strToU8('hi') }))).toMatchObject({
      code: 'NOT_HOMECAD',
    });
    expect(failure(craftHcad({ omitManifest: true }))).toMatchObject({ code: 'NOT_HOMECAD' });
    expect(failure(craftHcad({ manifest: { format: 'other' } }))).toMatchObject({
      code: 'NOT_HOMECAD',
    });
  });
  it('rejects a damaged manifest', () => {
    expect(failure(zipSync({ 'manifest.json': strToU8('{not json') }))).toMatchObject({
      code: 'BAD_MANIFEST',
    });
    expect(failure(craftHcad({ manifest: { schemaVersion: 'one' } }))).toMatchObject({
      code: 'BAD_MANIFEST',
    });
    expect(
      failure(craftHcad({ manifest: { files: { 'project.json': { sha256: 'short' } } } })),
    ).toMatchObject({ code: 'BAD_MANIFEST' });
  });
  it('refuses a newer file layout, with advice', () => {
    const e = failure(craftHcad({ manifest: { formatVersion: 2 } }));
    expect(e.code).toBe('NEWER_FORMAT');
    expect(e.message).toMatch(/update HomeCAD/i);
  });
  it('refuses a newer project schema, with advice', () => {
    const e = failure(craftHcad({ project: { ...newDoc(), schemaVersion: 7 } }));
    expect(e).toMatchObject({ code: 'NEWER_SCHEMA' });
    expect(e.message).toMatch(/newer version of HomeCAD/);
    expect(e.message).toMatch(/v7/);
    // even if the manifest lies about it
    expect(
      failure(
        craftHcad({ project: { ...newDoc(), schemaVersion: 7 }, manifest: { schemaVersion: 1 } }),
      ).code,
    ).toBe('NEWER_SCHEMA');
  });
  it('requires project.json', () => {
    expect(failure(craftHcad({ files: { 'project.json': null } }))).toMatchObject({
      code: 'MISSING_PROJECT',
    });
  });
  it('rejects unparseable and non-object project data', () => {
    expect(failure(craftHcad({ files: { 'project.json': strToU8('{oops') } }))).toMatchObject({
      code: 'INVALID_JSON',
    });
    expect(failure(craftHcad({ files: { 'project.json': strToU8('[1,2]') } }))).toMatchObject({
      code: 'INVALID_JSON',
    });
    expect(failure(craftHcad({ files: { 'project.json': strToU8('"str"') } }))).toMatchObject({
      code: 'INVALID_JSON',
    });
  });
  it('rejects schema violations and says where', () => {
    const doc = newDoc();
    const e = failure(
      craftHcad({ project: { ...doc, settings: { ...doc.settings, imperialPrecision: 7 } } }),
    );
    expect(e.code).toBe('INVALID_PROJECT');
    expect(e.message).toMatch(/settings\.imperialPrecision/);
  });
});

describe('integrity warnings', () => {
  it('opens but warns when a file does not match its checksum', () => {
    const r = opened(craftHcad({ badChecksums: ['project.json'] }));
    expect(r.warnings).toEqual([
      expect.objectContaining({ code: 'CHECKSUM_MISMATCH', path: 'project.json' }),
    ]);
    expect(r.doc.name).toBe('Lake house');
  });
  it('detects a tampered project', () => {
    const files = unzipSync(saved());
    files['project.json'] = strToU8(
      strFromU8(files['project.json']!).replace('Lake house', 'Lake hause'),
    );
    const r = opened(zipSync(files));
    expect(r.warnings.map((w) => w.code)).toEqual(['CHECKSUM_MISMATCH']);
    expect(r.doc.name).toBe('Lake hause');
  });
  it('warns about files the manifest lists but the archive lacks', () => {
    const files = unzipSync(saved(newDoc(), { assets: { 'a.png': png } }));
    delete files['assets/a.png'];
    expect(opened(zipSync(files)).warnings).toEqual([
      expect.objectContaining({ code: 'MISSING_FILE', path: 'assets/a.png' }),
    ]);
  });
  it('a clean file has no warnings', () => {
    expect(opened(saved()).warnings).toEqual([]);
  });
});

describe('forward compatibility', () => {
  it('drops unknown fields with a warning instead of failing', () => {
    const doc = newDoc();
    const phases = doc.phases.map((p, i) => (i === 0 ? { ...p, futureThing: 1 } : p));
    const r = opened(craftHcad({ project: { ...doc, newTopLevel: { x: 1 }, phases } }));
    expect(r.warnings.map((w) => [w.code, w.path]).sort()).toEqual(
      [
        ['UNKNOWN_FIELD', 'newTopLevel'],
        ['UNKNOWN_FIELD', 'phases.0.futureThing'],
      ].sort(),
    );
    expect(r.doc).toEqual(doc);
  });
  it('still fails when something other than unknown fields is wrong', () => {
    const doc = newDoc();
    const e = failure(craftHcad({ project: { ...doc, newTopLevel: 1, name: '' } }));
    expect(e.code).toBe('INVALID_PROJECT');
  });
});

describe('migrations on open', () => {
  const v0to1: Migration = {
    from: 0,
    to: 1,
    description: 'title → name',
    migrate: (d) => ({ ...d, name: d['title'], title: undefined }),
  };
  const legacy = () => {
    const { name, ...rest } = newDoc();
    return { ...rest, title: name, schemaVersion: 0 };
  };
  it('upgrades an older file and reports where it came from', () => {
    const r = opened(craftHcad({ project: legacy(), manifest: { schemaVersion: 1 } }), {
      migrations: [v0to1],
    });
    expect(r.doc.name).toBe('Lake house');
    expect(r.doc.schemaVersion).toBe(1);
    expect(r.migratedFrom).toBe(0);
  });
  it('does not report a migration for a current file', () => {
    expect(opened(saved()).migratedFrom).toBeUndefined();
  });
  it('fails clearly when no migration path exists', () => {
    expect(failure(craftHcad({ project: legacy(), manifest: { schemaVersion: 1 } }))).toMatchObject(
      { code: 'MIGRATION_FAILED' },
    );
  });
  it('trusts project.json over the manifest for the schema version', () => {
    // The manifest says v1 while project.json says v0.
    const r = opened(craftHcad({ project: legacy(), manifest: { schemaVersion: 1 } }), {
      migrations: [v0to1],
    });
    expect(r.migratedFrom).toBe(0);
  });
  it('a manifest claiming v0 is itself invalid (no such schema ever shipped)', () => {
    expect(
      failure(craftHcad({ project: legacy(), manifest: { schemaVersion: 0 } }), {
        migrations: [v0to1],
      }),
    ).toMatchObject({ code: 'BAD_MANIFEST' });
  });
});

describe('peekHcad', () => {
  it('reads the manifest and thumbnail without opening the project', () => {
    const r = peekHcad(saved(newDoc(), { thumbnail: png }));
    expect(r.ok && r.value.manifest.projectName).toBe('Lake house');
    expect(r.ok && r.value.thumbnail).toEqual(png);
  });
  it('works even when the project data is unreadable or from a newer schema', () => {
    const r = peekHcad(craftHcad({ files: { 'project.json': strToU8('{garbage') } }));
    expect(r.ok).toBe(true);
    expect(peekHcad(craftHcad({ manifest: { formatVersion: 9 } }))).toMatchObject({
      ok: false,
      error: { code: 'NEWER_FORMAT' },
    });
    expect(peekHcad(strToU8('nope'))).toMatchObject({ ok: false, error: { code: 'NOT_A_ZIP' } });
  });
});

describe('manifest checksums', () => {
  it('match the actual bytes', () => {
    const files = unzipSync(saved(newDoc(), { assets: { 'a.png': png }, thumbnail: png }));
    const manifest = JSON.parse(strFromU8(files['manifest.json']!)) as {
      files: Record<string, { sha256: string }>;
    };
    for (const [path, { sha256 }] of Object.entries(manifest.files))
      expect(sha256Hex(files[path]!), path).toBe(sha256);
  });
});
