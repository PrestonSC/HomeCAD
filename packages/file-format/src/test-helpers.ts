import { createEmptyProject, createIdGenerator, type ProjectDocument } from '@homecad/core';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { sha256Hex } from './sha256';
import { stableStringify } from './stable-json';

export const NOW = '2026-11-29T12:00:00Z';
let n = 5;
const ids = createIdGenerator({
  now: () => 1_764_000_000_000,
  random: () => ((n = (n * 11 + 3) % 83) % 32) / 32 + 0.01,
});
export const newDoc = (): ProjectDocument =>
  createEmptyProject({ name: 'Lake house', ids, now: '2026-01-02T03:04:05Z' });

export interface Craft {
  /** raw project.json content (object) */
  project?: unknown;
  manifest?: Record<string, unknown>;
  /** extra/overriding files; `null` removes a file */
  files?: Record<string, Uint8Array | null>;
  /** do not write checksums for these paths, or write wrong ones */
  badChecksums?: string[];
  omitManifest?: boolean;
}

/** Builds an archive by hand so tests can produce files the writer would never create. */
export function craftHcad(c: Craft = {}): Uint8Array {
  const project = c.project ?? newDoc();
  const files: Record<string, Uint8Array> = { 'project.json': strToU8(stableStringify(project)) };
  for (const [k, v] of Object.entries(c.files ?? {})) {
    if (v === null) delete files[k];
    else files[k] = v;
  }
  const manifest = {
    format: 'homecad',
    formatVersion: 1,
    schemaVersion: (project as { schemaVersion?: number }).schemaVersion ?? 1,
    appVersion: 'test',
    createdAt: NOW,
    savedAt: NOW,
    files: Object.fromEntries(
      Object.entries(files).map(([p, b]) => [
        p,
        { sha256: c.badChecksums?.includes(p) ? '0'.repeat(64) : sha256Hex(b) },
      ]),
    ),
    ...c.manifest,
  };
  const z: Zippable = {
    ...(c.omitManifest ? {} : { 'manifest.json': strToU8(JSON.stringify(manifest)) }),
  };
  for (const [p, b] of Object.entries(files)) z[p] = b;
  return zipSync(z);
}
