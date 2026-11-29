import type { ProjectDocument } from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';

const LETTER: Readonly<Record<string, string>> = {
  wall: 'W',
  opening: 'O',
  floor: 'F',
  slab: 'S',
  roof: 'R',
  stair: 'T',
  deck: 'D',
  railing: 'L',
  patio: 'P',
  fence: 'N',
  foundation: 'U',
  ceiling: 'C',
};

/** Short names for assemblies: `W1`, `W2` for walls, `D1` for a deck… numbered in the order of their ids. */
export function assemblyShortNames(doc: Pick<ProjectDocument, 'assemblies'>): Map<string, string> {
  const byType = new Map<string, string[]>();
  for (const a of Object.values(doc.assemblies)) {
    const list = byType.get(a.type) ?? [];
    list.push(a.id);
    byType.set(a.type, list);
  }
  const out = new Map<string, string>();
  for (const [type, ids] of byType) {
    const letter = LETTER[type] ?? type.charAt(0).toUpperCase();
    ids.sort().forEach((id, i) => out.set(id, `${letter}${i + 1}`));
  }
  return out;
}

/**
 * A label for every part, to write on the piece: `<assembly short name>-<number>`, like `W3-07` (the seventh part of the third
 * wall), or `P-04` for parts that belong to no assembly. Numbered in the order of the part ids, so a label never changes when
 * unrelated things are added.
 */
export function partLabels(
  doc: Pick<ProjectDocument, 'assemblies'>,
  parts: readonly ResolvedPart[],
): Map<string, string> {
  const shorts = assemblyShortNames(doc);
  const groups = new Map<string, string[]>();
  for (const p of parts) {
    const key = p.assemblyId ?? '';
    const list = groups.get(key) ?? [];
    list.push(p.id);
    groups.set(key, list);
  }
  const out = new Map<string, string>();
  for (const [asm, ids] of groups) {
    const short = asm === '' ? 'P' : (shorts.get(asm) ?? 'A');
    ids.sort().forEach((id, i) => out.set(id, `${short}-${String(i + 1).padStart(2, '0')}`));
  }
  return out;
}
