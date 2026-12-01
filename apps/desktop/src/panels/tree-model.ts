import type { ProjectDocument, SelectionItem } from '@homecad/core';

export interface TreeNode {
  /** Unique and stable: what keeps a row expanded and focused while the document changes. */
  readonly key: string;
  readonly label: string;
  readonly kind:
    'site' | 'structure' | 'level' | 'assembly' | 'part' | 'group' | 'section' | 'more';
  /** What a click selects; `null` for headings. */
  readonly item: SelectionItem | null;
  readonly children: readonly TreeNode[];
  readonly hidden?: boolean;
}

/** A node with more children than this shows the first ones and a "… N more" row, so a 50,000-brick wall cannot freeze the panel. */
export const MAX_CHILDREN = 300;

type Doc = Pick<
  ProjectDocument,
  'structures' | 'levels' | 'assemblies' | 'parts' | 'groups' | 'site'
> &
  Partial<Pick<ProjectDocument, 'annotations'>>;

const byLabel = (a: TreeNode, b: TreeNode): number =>
  a.label.localeCompare(b.label, undefined, { numeric: true }) || a.key.localeCompare(b.key);

function capped(nodes: TreeNode[], parentKey: string): TreeNode[] {
  nodes.sort(byLabel);
  if (nodes.length <= MAX_CHILDREN) return nodes;
  const rest = nodes.length - MAX_CHILDREN;
  return [
    ...nodes.slice(0, MAX_CHILDREN),
    { key: `${parentKey}/more`, label: `… ${rest} more`, kind: 'more', item: null, children: [] },
  ];
}

/**
 * The project as a tree: the site and each structure's levels hold the assemblies built on them; assemblies hold the
 * assemblies they host and the parts they own; parts placed by hand sit directly under their level or the site; groups are
 * listed on their own. Pure data, so the shape of the tree is unit-tested without a browser.
 */
export function buildTree(
  doc: Doc,
  partName: (catalogItemId: string) => string | undefined = () => undefined,
): TreeNode[] {
  const partNode = (id: string): TreeNode => {
    const p = doc.parts[id]!;
    return {
      key: `part:${id}`,
      label: p.name || partName(p.catalogItemId) || p.catalogItemId,
      kind: 'part',
      item: { kind: 'part', id },
      children: [],
      ...(p.hidden ? { hidden: true } : {}),
    };
  };

  const ownedParts = new Map<string, string[]>();
  const looseByHost = new Map<string, string[]>();
  for (const p of Object.values(doc.parts)) {
    if (p.ownerAssemblyId && doc.assemblies[p.ownerAssemblyId]) {
      const list = ownedParts.get(p.ownerAssemblyId) ?? [];
      list.push(p.id);
      ownedParts.set(p.ownerAssemblyId, list);
      continue;
    }
    const h = p.hostRef;
    const host = h?.kind === 'level' && doc.levels[h.levelId] ? `level:${h.levelId}` : 'site';
    const list = looseByHost.get(host) ?? [];
    list.push(p.id);
    looseByHost.set(host, list);
  }

  const childAssemblies = new Map<string, string[]>();
  const assembliesByHost = new Map<string, string[]>();
  for (const a of Object.values(doc.assemblies)) {
    // a grouped assembly is listed under its group, not also where it is built
    if (a.groupId && doc.groups[a.groupId]) continue;
    const h = a.host;
    if (h.kind === 'assembly' && doc.assemblies[h.assemblyId]) {
      const list = childAssemblies.get(h.assemblyId) ?? [];
      list.push(a.id);
      childAssemblies.set(h.assemblyId, list);
    } else {
      const host = h.kind === 'level' && doc.levels[h.levelId] ? `level:${h.levelId}` : 'site';
      const list = assembliesByHost.get(host) ?? [];
      list.push(a.id);
      assembliesByHost.set(host, list);
    }
  }

  const seen = new Set<string>();
  const assemblyNode = (id: string): TreeNode => {
    const a = doc.assemblies[id]!;
    const key = `assembly:${id}`;
    // a hosting cycle in a damaged file must not recurse forever
    const cyc = seen.has(id);
    seen.add(id);
    const children = cyc
      ? []
      : [
          ...(childAssemblies.get(id) ?? []).map(assemblyNode),
          ...(ownedParts.get(id) ?? []).map(partNode),
        ];
    seen.delete(id);
    return {
      key,
      label: a.name || a.type,
      kind: 'assembly',
      item: { kind: 'assembly', id },
      children: capped(children, key),
      ...(a.hidden ? { hidden: true } : {}),
    };
  };

  const under = (host: string, key: string): TreeNode[] =>
    capped(
      [
        ...(assembliesByHost.get(host) ?? []).map(assemblyNode),
        ...(looseByHost.get(host) ?? []).map(partNode),
      ],
      key,
    );

  const structures: TreeNode[] = Object.values(doc.structures).map((s) => {
    const key = `structure:${s.id}`;
    const levels = s.levelIds
      .filter((id) => doc.levels[id])
      .map((id): TreeNode => {
        const l = doc.levels[id]!;
        const lk = `level:${id}`;
        return {
          key: lk,
          label: l.name || 'Level',
          kind: 'level',
          item: { kind: 'level', id },
          children: under(`level:${id}`, lk),
        };
      });
    return {
      key,
      label: s.name || s.kind,
      kind: 'structure',
      item: { kind: 'structure', id: s.id },
      children: levels,
    };
  });
  structures.sort(byLabel);

  const groups: TreeNode[] = Object.values(doc.groups).map((g) => {
    const key = `group:${g.id}`;
    const members = g.memberIds.flatMap((m): TreeNode[] =>
      doc.parts[m] ? [partNode(m)] : doc.assemblies[m] ? [assemblyNode(m)] : [],
    );
    return {
      key,
      label: g.name || 'Group',
      kind: 'group',
      item: { kind: 'group', id: g.id },
      children: capped(
        members.map((n) => ({ ...n, key: `${key}>${n.key}` })),
        key,
      ),
    };
  });
  groups.sort(byLabel);

  const out: TreeNode[] = [
    { key: 'site', label: 'Site', kind: 'site', item: null, children: under('site', 'site') },
    ...structures,
  ];
  const sketches: TreeNode[] = Object.values(doc.annotations ?? {})
    .filter((a) => a.kind === 'sketch')
    .map((a) => ({
      key: `sketch:${a.id}`,
      label: a.label || 'Sketch',
      kind: 'part' as const,
      item: { kind: 'annotation' as const, id: a.id },
      children: [],
    }));
  sketches.sort(byLabel);
  if (sketches.length > 0)
    out.push({
      key: 'sketches',
      label: 'Sketches',
      kind: 'section',
      item: null,
      children: sketches,
    });
  if (groups.length > 0)
    out.push({ key: 'groups', label: 'Groups', kind: 'section', item: null, children: groups });
  return out;
}

export interface Row {
  readonly node: TreeNode;
  readonly depth: number;
  readonly expanded: boolean;
}

/** The rows that are visible given which nodes are expanded, in display order. */
export function flatten(nodes: readonly TreeNode[], expanded: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  const walk = (list: readonly TreeNode[], depth: number): void => {
    for (const node of list) {
      const open = node.children.length > 0 && expanded.has(node.key);
      rows.push({ node, depth, expanded: open });
      if (open) walk(node.children, depth + 1);
    }
  };
  walk(nodes, 0);
  return rows;
}

/** Keys of every ancestor of the node whose item is `target`, so a selection made in the viewport can be revealed. */
export function ancestorsOf(
  nodes: readonly TreeNode[],
  itemKey: (n: TreeNode) => string | null,
  target: string,
): string[] {
  const path: string[] = [];
  const walk = (list: readonly TreeNode[]): boolean => {
    for (const n of list) {
      if (itemKey(n) === target) return true;
      path.push(n.key);
      if (walk(n.children)) return true;
      path.pop();
    }
    return false;
  };
  return walk(nodes) ? [...path] : [];
}

export interface TreeClick {
  readonly items: readonly SelectionItem[];
  readonly mode: 'replace' | 'add' | 'toggle';
  /** The row later range clicks start from. */
  readonly anchor: string;
}

/**
 * What a click on a row of the tree selects: a plain click selects just that item; Ctrl-click selects everything from the last
 * plainly clicked row down (or up) to this one; Shift-click (or Cmd-click) adds this one to what is already selected, or takes it
 * out again if it was.
 */
export function clickSelection(
  rows: readonly Row[],
  anchor: string | null,
  row: Row,
  mods: { ctrl: boolean; shift: boolean; meta: boolean },
): TreeClick | null {
  const item = row.node.item;
  if (!item) return null;
  if (mods.ctrl && anchor) {
    const a = rows.findIndex((r) => r.node.key === anchor);
    const b = rows.findIndex((r) => r.node.key === row.node.key);
    if (a >= 0 && b >= 0) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      const items = rows
        .slice(lo, hi + 1)
        .map((r) => r.node.item)
        .filter((i): i is SelectionItem => i !== null);
      return { items, mode: 'replace', anchor };
    }
  }
  if (mods.shift || mods.meta) return { items: [item], mode: 'toggle', anchor: row.node.key };
  return { items: [item], mode: 'replace', anchor: row.node.key };
}
