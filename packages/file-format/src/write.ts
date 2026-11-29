import { snapshotCatalog, type CatalogResolver } from '@homecad/catalog';
import { ProjectDocument } from '@homecad/core';
import { err, ok, type Result } from '@homecad/units';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { fileError, type FileFormatError } from './errors';
import {
  ASSET_PREFIX,
  FORMAT_VERSION,
  MANIFEST_PATH,
  PROJECT_PATH,
  THUMBNAIL_PATH,
  type Manifest,
} from './manifest';
import { sha256Hex } from './sha256';
import { stableStringify } from './stable-json';

export interface WriteOptions {
  readonly appVersion: string;
  /** ISO timestamp for `savedAt` and the document's `updatedAt` (injected: the domain has no clock). */
  readonly now: string;
  /** When given, referenced catalog items are frozen into the file (docs/design/materials-catalog.md §6). */
  readonly resolver?: CatalogResolver;
  /** Catalog ids generators use implicitly, to snapshot as well. */
  readonly extraCatalogIds?: Iterable<string>;
  /** Files under `assets/`, keyed by bare file name (`<sha256>.png`). */
  readonly assets?: Readonly<Record<string, Uint8Array>>;
  /** PNG shown in recent-files lists. */
  readonly thumbnail?: Uint8Array;
}

// Fixed local date: the zip stores DOS time in local components, so this is identical in every time zone.
const ZIP_DATE = new Date(2000, 0, 1, 0, 0, 0);

/** Serializes a project to `.hcad` bytes. Fails (without writing anything) if the document is invalid. */
export function writeHcad(
  doc: ProjectDocument,
  options: WriteOptions,
): Result<Uint8Array, FileFormatError> {
  let toSave: ProjectDocument = doc;
  if (options.resolver) toSave = snapshotCatalog(toSave, options.resolver, options.extraCatalogIds);
  toSave = { ...toSave, updatedAt: options.now };

  const valid = ProjectDocument.safeParse(toSave);
  if (!valid.success) {
    const i = valid.error.issues[0];
    return err(
      fileError(
        'INVALID_PROJECT',
        `Refusing to save an invalid project (${i?.path.join('.') || 'root'}: ${i?.message ?? 'invalid'})`,
      ),
    );
  }

  const files: Record<string, Uint8Array> = {
    [PROJECT_PATH]: strToU8(stableStringify(valid.data)),
  };
  for (const [name, bytes] of Object.entries(options.assets ?? {})) {
    if (name.includes('/') || name.includes('..') || name === '')
      return err(fileError('INVALID_PROJECT', `Invalid asset name '${name}'`));
    files[ASSET_PREFIX + name] = bytes;
  }
  if (options.thumbnail) files[THUMBNAIL_PATH] = options.thumbnail;

  const manifest: Manifest = {
    format: 'homecad',
    formatVersion: FORMAT_VERSION,
    schemaVersion: valid.data.schemaVersion,
    appVersion: options.appVersion,
    createdAt: valid.data.createdAt,
    savedAt: options.now,
    projectId: valid.data.id,
    projectName: valid.data.name,
    files: Object.fromEntries(
      Object.keys(files)
        .sort()
        .map((p) => [p, { sha256: sha256Hex(files[p]!) }]),
    ),
  };

  const zippable: Zippable = {};
  const entries: Array<[string, Uint8Array]> = [
    [MANIFEST_PATH, strToU8(stableStringify(manifest))],
    ...Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)),
  ];
  for (const [path, bytes] of entries) {
    // PNGs and already-compressed assets gain nothing from deflate
    zippable[path] = [bytes, { level: path.endsWith('.json') ? 6 : 0, mtime: ZIP_DATE }];
  }
  return ok(zipSync(zippable));
}
