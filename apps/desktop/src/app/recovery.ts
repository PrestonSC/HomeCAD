import type { ProjectDocument } from '@homecad/core';
import type { FileRef, PlatformAdapter } from '../platform/types';
import { decodeProject, encodeProject } from './project-session';

/** What is remembered about an unsaved project so it can be offered back after a crash. */
export interface RecoveryEntry {
  readonly projectId: string;
  readonly projectName: string;
  /** The file it was opened from, if any: recovering puts the work back on top of it. */
  readonly file: FileRef | null;
  readonly savedAt: string;
}

const PREFIX = 'recovery-';
const dataName = (projectId: string): string => `${PREFIX}${projectId}.hcad`;
const metaName = (projectId: string): string => `${PREFIX}${projectId}.json`;

/** Writes (or replaces) the recovery copy of `doc`. The data file goes first, so a half-written entry is never listed. */
export async function writeRecovery(
  platform: PlatformAdapter,
  doc: ProjectDocument,
  file: FileRef | null,
  now: string,
): Promise<void> {
  const enc = encodeProject(doc);
  if (!enc.ok) throw new Error(enc.message);
  const entry: RecoveryEntry = { projectId: doc.id, projectName: doc.name, file, savedAt: now };
  await platform.writeAppFile(dataName(doc.id), enc.bytes);
  await platform.writeAppFile(metaName(doc.id), new TextEncoder().encode(JSON.stringify(entry)));
}

export async function clearRecovery(platform: PlatformAdapter, projectId: string): Promise<void> {
  await platform.removeAppFile(metaName(projectId)); // the meta file is what lists it, so it goes first
  await platform.removeAppFile(dataName(projectId));
}

/** Every recovery copy that can still be opened, newest first. Damaged entries are skipped, never thrown on. */
export async function listRecoveries(platform: PlatformAdapter): Promise<RecoveryEntry[]> {
  const names = (await platform.listAppFiles(PREFIX)).filter((n) => n.endsWith('.json'));
  const out: RecoveryEntry[] = [];
  for (const name of names) {
    try {
      const bytes = await platform.readAppFile(name);
      if (!bytes) continue;
      const e = JSON.parse(new TextDecoder().decode(bytes)) as Partial<RecoveryEntry>;
      if (
        typeof e.projectId !== 'string' ||
        typeof e.projectName !== 'string' ||
        typeof e.savedAt !== 'string'
      )
        continue;
      if (!(await platform.readAppFile(dataName(e.projectId)))) continue;
      out.push({
        projectId: e.projectId,
        projectName: e.projectName,
        file: e.file ?? null,
        savedAt: e.savedAt,
      });
    } catch {
      /* a damaged entry is not worth failing startup for */
    }
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function loadRecovery(
  platform: PlatformAdapter,
  projectId: string,
): Promise<{ ok: true; doc: ProjectDocument } | { ok: false; message: string }> {
  const bytes = await platform.readAppFile(dataName(projectId));
  if (!bytes) return { ok: false, message: 'The recovery copy is gone.' };
  const r = decodeProject(bytes);
  return r.ok ? { ok: true, doc: r.value.doc } : { ok: false, message: r.message };
}
