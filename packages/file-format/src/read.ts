import { ProjectDocument, SCHEMA_VERSION } from '@homecad/core';
import { err, ok, type Result } from '@homecad/units';
import { strFromU8, unzipSync } from 'fflate';
import { fileError, type FileFormatError, type FileWarning } from './errors';
import {
  ASSET_PREFIX,
  FORMAT_VERSION,
  Manifest,
  MANIFEST_PATH,
  PROJECT_PATH,
  THUMBNAIL_PATH,
} from './manifest';
import { MIGRATIONS, migrateProject, type Migration } from './migrations';
import { sha256Hex } from './sha256';

export interface ReadOptions {
  /** Override the migration chain (tests). */
  readonly migrations?: readonly Migration[];
  /** Override the schema version this build supports (tests). */
  readonly currentSchemaVersion?: number;
}

export interface ReadResult {
  readonly doc: ProjectDocument;
  readonly manifest: Manifest;
  readonly warnings: readonly FileWarning[];
  /** Files under `assets/`, keyed by bare name. */
  readonly assets: Readonly<Record<string, Uint8Array>>;
  readonly thumbnail: Uint8Array | undefined;
  /** Schema version the file was saved with, when it had to be migrated. */
  readonly migratedFrom: number | undefined;
}

const NEWER_APP = 'Please update HomeCAD to open it.';

function unzip(
  bytes: Uint8Array,
  filter?: (name: string) => boolean,
): Result<Record<string, Uint8Array>, FileFormatError> {
  try {
    return ok(unzipSync(bytes, filter ? { filter: (f) => filter(f.name) } : {}));
  } catch {
    return err(
      fileError('NOT_A_ZIP', 'This file is not a HomeCAD project (it is not a valid archive).'),
    );
  }
}

function parseManifest(
  files: Record<string, Uint8Array>,
  currentSchema: number,
): Result<Manifest, FileFormatError> {
  const raw = files[MANIFEST_PATH];
  if (!raw)
    return err(fileError('NOT_HOMECAD', 'This archive is not a HomeCAD project (no manifest).'));
  let json: unknown;
  try {
    json = JSON.parse(strFromU8(raw));
  } catch {
    return err(fileError('BAD_MANIFEST', 'The project manifest is damaged.'));
  }
  if (
    typeof json !== 'object' ||
    json === null ||
    (json as { format?: unknown }).format !== 'homecad'
  ) {
    return err(fileError('NOT_HOMECAD', 'This archive is not a HomeCAD project.'));
  }
  const m = Manifest.safeParse(json);
  if (!m.success) return err(fileError('BAD_MANIFEST', 'The project manifest is damaged.'));
  if (m.data.formatVersion > FORMAT_VERSION) {
    return err(
      fileError(
        'NEWER_FORMAT',
        `This file uses a newer HomeCAD file layout (v${m.data.formatVersion}). ${NEWER_APP}`,
      ),
    );
  }
  if (m.data.schemaVersion > currentSchema) {
    return err(
      fileError(
        'NEWER_SCHEMA',
        `This file was created with a newer version of HomeCAD (project format v${m.data.schemaVersion}; this version supports up to v${currentSchema}). ${NEWER_APP}`,
      ),
    );
  }
  return ok(m.data);
}

/** Opens `.hcad` bytes. Corrupt checksums only warn (the project may still be recoverable); structural problems fail. */
export function readHcad(
  bytes: Uint8Array,
  options: ReadOptions = {},
): Result<ReadResult, FileFormatError> {
  const currentSchema = options.currentSchemaVersion ?? SCHEMA_VERSION;
  const unzipped = unzip(bytes);
  if (!unzipped.ok) return unzipped;
  const files = unzipped.value;

  const mf = parseManifest(files, currentSchema);
  if (!mf.ok) return mf;
  const manifest = mf.value;

  const projectBytes = files[PROJECT_PATH];
  if (!projectBytes) return err(fileError('MISSING_PROJECT', 'The archive has no project data.'));

  const warnings: FileWarning[] = [];
  for (const [path, { sha256 }] of Object.entries(manifest.files)) {
    const f = files[path];
    if (!f)
      warnings.push({
        code: 'MISSING_FILE',
        path,
        message: `'${path}' is listed in the manifest but missing from the file.`,
      });
    else if (sha256Hex(f) !== sha256)
      warnings.push({
        code: 'CHECKSUM_MISMATCH',
        path,
        message: `'${path}' does not match its checksum; the file may be corrupt.`,
      });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(strFromU8(projectBytes));
  } catch {
    return err(fileError('INVALID_JSON', 'The project data is damaged and cannot be read.'));
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return err(fileError('INVALID_JSON', 'The project data is damaged and cannot be read.'));

  let migratedFrom: number | undefined;
  const fileSchema =
    typeof (raw as { schemaVersion?: unknown }).schemaVersion === 'number'
      ? (raw as { schemaVersion: number }).schemaVersion
      : manifest.schemaVersion;
  if (fileSchema > currentSchema) {
    return err(
      fileError(
        'NEWER_SCHEMA',
        `This file was created with a newer version of HomeCAD (project format v${fileSchema}). ${NEWER_APP}`,
      ),
    );
  }
  if (fileSchema < currentSchema) {
    const m = migrateProject(
      raw as Record<string, unknown>,
      fileSchema,
      currentSchema,
      options.migrations ?? MIGRATIONS,
    );
    if (!m.ok) return m;
    raw = m.value;
    migratedFrom = fileSchema;
  }

  const parsed = parseStrippingUnknown(raw, warnings);
  if (!parsed.ok) return parsed;

  const assets: Record<string, Uint8Array> = {};
  for (const [path, data] of Object.entries(files)) {
    if (
      path.startsWith(ASSET_PREFIX) &&
      !path.includes('..') &&
      !path.slice(ASSET_PREFIX.length).includes('/')
    )
      assets[path.slice(ASSET_PREFIX.length)] = data;
  }
  return ok({
    doc: parsed.value,
    manifest,
    warnings,
    assets,
    thumbnail: files[THUMBNAIL_PATH],
    migratedFrom,
  });
}

/** Reads just the manifest and thumbnail (no project parsing), for recent-files lists. */
export function peekHcad(
  bytes: Uint8Array,
): Result<{ manifest: Manifest; thumbnail: Uint8Array | undefined }, FileFormatError> {
  const unzipped = unzip(bytes, (n) => n === MANIFEST_PATH || n === THUMBNAIL_PATH);
  if (!unzipped.ok) return unzipped;
  const mf = parseManifest(unzipped.value, Number.MAX_SAFE_INTEGER);
  return mf.ok ? ok({ manifest: mf.value, thumbnail: unzipped.value[THUMBNAIL_PATH] }) : mf;
}

/**
 * Strict validation, except that fields this version does not know (written by a newer build of the same schema
 * version) are dropped with a warning instead of failing the whole file.
 */
function parseStrippingUnknown(
  raw: unknown,
  warnings: FileWarning[],
): Result<ProjectDocument, FileFormatError> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const r = ProjectDocument.safeParse(raw);
    if (r.success) return ok(r.data);
    const unknown = r.error.issues.filter((i) => i.code === 'unrecognized_keys');
    if (unknown.length === 0) {
      const i = r.error.issues[0];
      return err(
        fileError(
          'INVALID_PROJECT',
          `The project data is not valid (${i?.path.join('.') || 'root'}: ${i?.message ?? 'invalid'}).`,
        ),
      );
    }
    for (const issue of unknown) {
      let node: unknown = raw;
      for (const key of issue.path)
        node = (node as Record<string | number, unknown> | undefined)?.[key as string | number];
      if (node && typeof node === 'object') {
        for (const k of (issue as { keys: string[] }).keys) {
          delete (node as Record<string, unknown>)[k];
          warnings.push({
            code: 'UNKNOWN_FIELD',
            path: [...issue.path, k].join('.'),
            message: `Ignored unknown field '${[...issue.path, k].join('.')}'.`,
          });
        }
      }
    }
  }
  return err(fileError('INVALID_PROJECT', 'The project data is not valid.'));
}
