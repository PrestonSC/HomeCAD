import type { RecentFile } from './types';

export const MAX_RECENTS = 10;

/** Newest first, no duplicates (same `ref.id`), capped. */
export function addRecent(
  list: readonly RecentFile[],
  entry: RecentFile,
  max = MAX_RECENTS,
): RecentFile[] {
  return [entry, ...list.filter((r) => r.ref.id !== entry.ref.id)].slice(0, max);
}

export const removeRecent = (list: readonly RecentFile[], id: string): RecentFile[] =>
  list.filter((r) => r.ref.id !== id);

/** Parses persisted data defensively: a damaged recents file must never stop the app from starting. */
export function parseRecents(raw: unknown): RecentFile[] {
  if (!Array.isArray(raw)) return [];
  const out: RecentFile[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const ref = r['ref'] as Record<string, unknown> | undefined;
    if (
      !ref ||
      typeof ref['id'] !== 'string' ||
      typeof ref['name'] !== 'string' ||
      typeof r['openedAt'] !== 'string'
    )
      continue;
    out.push({
      ref: {
        id: ref['id'],
        name: ref['name'],
        ...(typeof ref['path'] === 'string' ? { path: ref['path'] } : {}),
      },
      openedAt: r['openedAt'],
      ...(typeof r['projectName'] === 'string' ? { projectName: r['projectName'] } : {}),
    });
  }
  return out.slice(0, MAX_RECENTS);
}

export const serializeRecents = (list: readonly RecentFile[]): Uint8Array =>
  new TextEncoder().encode(JSON.stringify(list));

export function deserializeRecents(bytes: Uint8Array | null): RecentFile[] {
  if (!bytes) return [];
  try {
    return parseRecents(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return [];
  }
}
