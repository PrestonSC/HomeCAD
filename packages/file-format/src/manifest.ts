import { z } from 'zod';

/** Version of the zip layout (file names/roles). Bump only when the container itself changes. */
export const FORMAT_VERSION = 1;

export const Manifest = z.looseObject({
  format: z.literal('homecad'),
  formatVersion: z.number().int().min(1),
  /** `schemaVersion` of `project.json`; drives migrations. */
  schemaVersion: z.number().int().min(1),
  appVersion: z.string(),
  createdAt: z.string(),
  savedAt: z.string(),
  /** Duplicated from project.json so recent-files lists can show them without parsing the project. */
  projectId: z.string().optional(),
  projectName: z.string().optional(),
  files: z.record(z.string(), z.strictObject({ sha256: z.string().regex(/^[0-9a-f]{64}$/) })),
});
export type Manifest = z.infer<typeof Manifest>;

export const MANIFEST_PATH = 'manifest.json';
export const PROJECT_PATH = 'project.json';
export const THUMBNAIL_PATH = 'thumbnails/project.png';
export const ASSET_PREFIX = 'assets/';
