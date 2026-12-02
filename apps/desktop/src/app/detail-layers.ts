import type { Assembly, ProjectDocument } from '@homecad/core';

/** The name of a catalog item, for labels. */
export type NameOf = (catalogItemId: string) => string | undefined;

/** One layer inside an assembly: framing, a layer of sheets, insulation, rebar… */
export interface DetailLayer {
  readonly id: string;
  readonly label: string;
  /** How many parts it has. */
  readonly count: number;
}

/** What a wall's layer is called: its kind and the product ("Drywall · Regular 1/2″"), from the wall's own layer list. */
function wallLayerLabel(a: Assembly, index: number, nameOf: NameOf): string {
  const l = (a.params as { layers?: Array<{ kind?: string; item?: string; side?: string }> })
    .layers?.[index];
  if (!l) return `Layer ${index + 1}`;
  const kind: Record<string, string> = {
    sheathing: 'Sheathing',
    drywall: 'Drywall',
    insulation: 'Insulation',
    wrb: 'House wrap',
    siding: 'Siding',
  };
  const name = l.item ? nameOf(l.item) : undefined;
  const side = l.side === 'interior' ? 'inside' : l.side === 'exterior' ? 'outside' : '';
  const base =
    kind[l.kind ?? ''] ?? (l.kind ? l.kind[0]!.toUpperCase() + l.kind.slice(1) : 'Layer');
  return [base, side && `(${side})`, name && `· ${name}`].filter(Boolean).join(' ');
}

const TITLES: Readonly<Record<string, string>> = {
  plates: 'Plates',
  studs: 'Studs',
  blocking: 'Blocking',
  header: 'Headers',
  patch: 'Patches',
  rebar: 'Rebar',
  course: 'Blocks and bricks',
  cap: 'Cap',
  mortar: 'Mortar',
  grout: 'Grout and fill',
  footing: 'Footing',
  display: 'Surface drawing',
  joists: 'Joists',
  rim: 'Rim joists',
  subfloor: 'Subfloor',
  beams: 'Beams',
  hangers: 'Hangers',
  trimmer: 'Trimmers',
  bolts: 'Bolts',
};

/**
 * Which layer of its assembly a generated part is on, from its role key: a wall's `layer:<i>/…` is that layer (tape and joint compound
 * are their own layer, as are the fasteners drawn on a sheet), openings' framing is the openings, and anything else is named for the
 * first part of its key (studs, plates, rebar, courses…).
 */
export function detailLayerOf(
  doc: ProjectDocument,
  assemblyId: string,
  roleKey: string,
  nameOf: NameOf = () => undefined,
): { id: string; label: string } {
  const a = doc.assemblies[assemblyId];
  const m = /^layer:(\d+)\/(.*)$/.exec(roleKey);
  if (m) {
    const i = Number(m[1]);
    const rest = m[2]!;
    if (/^tape\b/.test(rest)) return { id: `tape:${i}`, label: 'Tape' };
    if (/^mud\b/.test(rest)) return { id: `mud:${i}`, label: 'Joint compound and screw spots' };
    return { id: `layer:${i}`, label: a ? wallLayerLabel(a, i, nameOf) : `Layer ${i + 1}` };
  }
  if (roleKey.startsWith('opening:'))
    return { id: 'openings', label: 'Opening framing (king, jack, header, sill)' };
  const head = roleKey.split('/')[0]!.replace(/#.*$/, '');
  const key = head.split(':')[0]!;
  if (a?.type === 'wall' && /^(plates|studs|blocking)$/.test(key))
    return { id: 'framing', label: 'Framing (plates, studs, blocking)' };
  return { id: key, label: TITLES[key] ?? key[0]!.toUpperCase() + key.slice(1) };
}

/** The layers an assembly's parts fall into, in a stable order (framing first, then by the number of the wall layer). */
export function detailLayersFor(
  doc: ProjectDocument,
  assemblyId: string,
  partIds: readonly string[],
  nameOf: NameOf = () => undefined,
): DetailLayer[] {
  const by = new Map<string, { label: string; count: number }>();
  for (const id of partIds) {
    if (!id.startsWith(`${assemblyId}#`)) continue;
    const l = detailLayerOf(doc, assemblyId, id.slice(assemblyId.length + 1), nameOf);
    const e = by.get(l.id);
    if (e) e.count++;
    else by.set(l.id, { label: l.label, count: 1 });
  }
  // framing first, then the openings, then each wall layer with its tape and compound right after it
  const rank = (id: string): number => {
    if (id === 'framing') return 0;
    if (id === 'openings') return 1;
    const m = /^(layer|tape|mud):(\d+)$/.exec(id);
    return m ? 10 + Number(m[2]) * 3 + (m[1] === 'layer' ? 0 : m[1] === 'tape' ? 1 : 2) : 5;
  };
  return [...by.entries()]
    .sort((x, y) => rank(x[0]) - rank(y[0]) || x[1].label.localeCompare(y[1].label))
    .map(([id, v]) => ({ id, label: v.label, count: v.count }));
}
