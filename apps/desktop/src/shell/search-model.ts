import type { ProjectDocument, SelectionItem } from '@homecad/core';
import { ASSEMBLY_KINDS, buildToolId } from '../tools/assembly-tool';
import type { ToolId } from '../tools/tool-manager';

/** What choosing a result does. */
export type SearchTarget =
  | { readonly type: 'action'; readonly id: string }
  | { readonly type: 'tool'; readonly id: ToolId }
  | { readonly type: 'select'; readonly item: SelectionItem }
  | { readonly type: 'catalog'; readonly id: string };

export interface SearchEntry {
  readonly key: string;
  readonly group: 'Commands' | 'Tools' | 'In this project' | 'Catalog';
  readonly title: string;
  /** Shown dimmed to the right: a shortcut, a menu, a kind. */
  readonly detail: string;
  readonly target: SearchTarget;
  readonly disabled?: boolean;
}

const GROUP_ORDER: readonly SearchEntry['group'][] = [
  'Commands',
  'Tools',
  'In this project',
  'Catalog',
];

/** 0 = no match. Every word of the query must appear; word starts beat the middle of a word; shorter titles beat longer. */
export function scoreMatch(query: string, text: string): number {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 1;
  const t = text.toLowerCase();
  let score = 0;
  for (const w of words) {
    const at = t.indexOf(w);
    if (at < 0) return 0;
    const wordStart = at === 0 || /[^a-z0-9]/.test(t[at - 1]!);
    score += (at === 0 ? 3 : wordStart ? 2 : 1) * 100;
  }
  return score - Math.min(text.length, 99) * 0.5 + 1;
}

/** The assemblies and parts of a project by name and kind, for "go to". */
export function projectEntries(doc: Pick<ProjectDocument, 'assemblies' | 'parts'>): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const a of Object.values(doc.assemblies)) {
    out.push({
      key: `assembly:${a.id}`,
      group: 'In this project',
      title: a.name || a.type,
      detail: a.type,
      target: { type: 'select', item: { kind: 'assembly', id: a.id } },
    });
  }
  for (const p of Object.values(doc.parts)) {
    if (!p.name || p.ownerAssemblyId) continue; // only parts someone named by hand; generated ones are numerous
    out.push({
      key: `part:${p.id}`,
      group: 'In this project',
      title: p.name,
      detail: 'part',
      target: { type: 'select', item: { kind: 'part', id: p.id } },
    });
  }
  return out;
}

/** One tool entry per assembly builder (the plain tools are already commands in the menus). */
export function builderEntries(): SearchEntry[] {
  return ASSEMBLY_KINDS.map((k) => ({
    key: `build:${k.kind}`,
    group: 'Tools' as const,
    title: `Draw ${k.label.toLowerCase()}`,
    detail: 'build',
    target: { type: 'tool' as const, id: buildToolId(k.kind) },
  }));
}

/** Filters and ranks entries; with no query, lists a few of each group so the palette is useful on open. */
export function searchEntries(
  entries: readonly SearchEntry[],
  query: string,
  limit = 40,
): SearchEntry[] {
  const q = query.trim();
  const scored = entries
    .map((e, i) => ({ e, i, s: scoreMatch(q, `${e.title} ${e.detail}`) }))
    .filter((x) => x.s > 0);
  if (q === '') {
    const per = new Map<string, number>();
    return scored
      .filter(({ e }) => {
        const n = (per.get(e.group) ?? 0) + 1;
        per.set(e.group, n);
        return n <= 6;
      })
      .map((x) => x.e)
      .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  }
  return scored
    .sort(
      (a, b) =>
        GROUP_ORDER.indexOf(a.e.group) - GROUP_ORDER.indexOf(b.e.group) || b.s - a.s || a.i - b.i,
    )
    .slice(0, limit)
    .map((x) => x.e);
}
