import { resolverForProject } from '@homecad/catalog';
import { createEmptyProject, createIdGenerator, type ProjectDocument } from '@homecad/core';
import { readHcad, writeHcad, type FileWarning } from '@homecad/file-format';

/** The app layer owns the clock and randomness that the domain packages are forbidden from reading. */
export const appIds = createIdGenerator({ now: () => Date.now(), random: () => Math.random() });
export const nowIso = (): string => new Date().toISOString();
/** From `package.json`, so a release only has one number to change. */
export const APP_VERSION: string = __APP_VERSION__;

export function newProject(name = 'Untitled project'): ProjectDocument {
  return createEmptyProject({ name, ids: appIds, now: nowIso() });
}

/** Serializes for saving: freezes the catalog items the project uses and stamps `updatedAt`. */
export function encodeProject(
  doc: ProjectDocument,
  assets: Readonly<Record<string, Uint8Array>> = {},
): { ok: true; bytes: Uint8Array } | { ok: false; message: string } {
  const r = writeHcad(doc, {
    appVersion: APP_VERSION,
    now: nowIso(),
    resolver: resolverForProject(doc),
    assets,
  });
  return r.ok ? { ok: true, bytes: r.value } : { ok: false, message: r.error.message };
}

export interface DecodedProject {
  readonly doc: ProjectDocument;
  readonly warnings: readonly FileWarning[];
  readonly migratedFrom: number | undefined;
  /** Files kept with the project (imported underlays), by bare name. */
  readonly assets: Readonly<Record<string, Uint8Array>>;
}

export function decodeProject(
  bytes: Uint8Array,
): { ok: true; value: DecodedProject } | { ok: false; message: string } {
  const r = readHcad(bytes);
  if (!r.ok) return { ok: false, message: r.error.message };
  return {
    ok: true,
    value: {
      doc: r.value.doc,
      warnings: r.value.warnings,
      migratedFrom: r.value.migratedFrom,
      assets: r.value.assets,
    },
  };
}
