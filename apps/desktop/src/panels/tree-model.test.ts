import type { ProjectDocument } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import {
  ancestorsOf,
  buildTree,
  flatten,
  MAX_CHILDREN,
  type TreeNode,
  clickSelection,
  type Row,
} from './tree-model';

const T = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
const base = { phaseCreatedId: 'ph' };
const doc = {
  site: {},
  structures: {
    S1: { ...base, id: 'S1', name: 'House', kind: 'house', transform: T, levelIds: ['L1', 'L2'] },
  },
  levels: {
    L1: { ...base, id: 'L1', name: 'Main', structureId: 'S1', elevation: 0 },
    L2: { ...base, id: 'L2', name: 'Basement', structureId: 'S1', elevation: -2400 },
  },
  assemblies: {
    A1: {
      ...base,
      id: 'A1',
      name: 'North wall',
      type: 'wall',
      host: { kind: 'level', levelId: 'L1' },
    },
    A2: { ...base, id: 'A2', type: 'opening', host: { kind: 'assembly', assemblyId: 'A1' } },
    A3: { ...base, id: 'A3', name: 'Deck', type: 'deck', host: { kind: 'site' }, hidden: true },
  },
  parts: {
    P1: { ...base, id: 'P1', catalogItemId: 'lumber.x', ownerAssemblyId: 'A1' },
    P2: { ...base, id: 'P2', catalogItemId: 'lumber.y', name: 'Header', ownerAssemblyId: 'A1' },
    P3: {
      ...base,
      id: 'P3',
      catalogItemId: 'masonry.brick',
      hostRef: { kind: 'level', levelId: 'L2' },
    },
    P4: { ...base, id: 'P4', catalogItemId: 'fastener.z' },
  },
  groups: { G1: { ...base, id: 'G1', name: 'Stack', memberIds: ['P4', 'A3', 'GONE'] } },
} as unknown as ProjectDocument;
const label = (n: TreeNode): string => n.label;

describe('buildTree', () => {
  const tree = buildTree(doc, (id) => (id === 'lumber.x' ? '2x4' : undefined));
  const find = (key: string, nodes: readonly TreeNode[] = tree): TreeNode | undefined => {
    for (const n of nodes) {
      if (n.key === key) return n;
      const f = find(key, n.children);
      if (f) return f;
    }
    return undefined;
  };

  it('has the site, then structures, then groups', () =>
    expect(tree.map(label)).toEqual(['Site', 'House', 'Groups']));
  it('lists a structure’s levels in its own order', () =>
    expect(find('structure:S1')!.children.map(label)).toEqual(['Main', 'Basement']));
  it('puts assemblies under their level and hosted assemblies and owned parts under them', () => {
    const wall = find('assembly:A1')!;
    expect(find('level:L1')!.children).toContain(wall);
    expect(wall.children.map(label)).toEqual(['2x4', 'Header', 'opening']);
  });
  it('names parts by their own name, then the catalog name, then the catalog id', () => {
    expect(find('part:P2')!.label).toBe('Header');
    expect(find('part:P1')!.label).toBe('2x4');
    expect(find('part:P4')!.label).toBe('fastener.z');
  });
  it('puts hand-placed parts under their level, or the site', () => {
    expect(find('level:L2')!.children.map((n) => n.key)).toEqual(['part:P3']);
    expect(find('site')!.children.map((n) => n.key)).toContain('part:P4');
  });
  it('a site assembly is under Site and flagged when hidden', () =>
    expect(find('assembly:A3')).toMatchObject({ hidden: true }));
  it('groups list their members and skip ones that no longer exist', () =>
    expect(find('group:G1')!.children.map(label)).toEqual(['Deck', 'fastener.z']));
  it('what a click selects', () => {
    expect(find('assembly:A1')!.item).toEqual({ kind: 'assembly', id: 'A1' });
    expect(find('site')!.item).toBeNull();
  });
  it('every key is unique', () => {
    const keys: string[] = [];
    const walk = (l: readonly TreeNode[]): void =>
      l.forEach((n) => (keys.push(n.key), walk(n.children)));
    walk(tree);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('survives an assembly that hosts itself', () => {
    const bad = {
      ...doc,
      assemblies: {
        X: { ...base, id: 'X', type: 'wall', host: { kind: 'assembly', assemblyId: 'X' } },
      },
    } as unknown as ProjectDocument;
    expect(() => buildTree(bad)).not.toThrow();
  });
  it('caps huge lists', () => {
    const parts = Object.fromEntries(
      Array.from({ length: MAX_CHILDREN + 50 }, (_, i) => [
        `B${i}`,
        { ...base, id: `B${i}`, catalogItemId: 'b' },
      ]),
    );
    const t = buildTree({
      ...doc,
      assemblies: {},
      parts,
      groups: {},
    } as unknown as ProjectDocument);
    const site = t[0]!;
    expect(site.children).toHaveLength(MAX_CHILDREN + 1);
    expect(site.children.at(-1)).toMatchObject({ kind: 'more', label: '… 50 more' });
  });
});

describe('flatten and ancestorsOf', () => {
  const tree = buildTree(doc);
  it('shows only the top level when nothing is expanded', () =>
    expect(flatten(tree, new Set()).map((r) => r.node.label)).toEqual(['Site', 'House', 'Groups']));
  it('shows children of expanded nodes with their depth', () => {
    const rows = flatten(tree, new Set(['structure:S1', 'level:L1']));
    expect(rows.map((r) => [r.node.label, r.depth])).toContainEqual(['North wall', 2]);
    expect(rows.find((r) => r.node.key === 'structure:S1')!.expanded).toBe(true);
  });
  it('finds the ancestors to reveal a selection', () => {
    const key = (n: TreeNode): string | null =>
      n.item && n.item.kind !== 'generatedPart' ? `${n.item.kind}:${n.item.id}` : null;
    expect(ancestorsOf(tree, key, 'part:P1')).toEqual(['structure:S1', 'level:L1', 'assembly:A1']);
    expect(ancestorsOf(tree, key, 'part:NOPE')).toEqual([]);
  });
});

describe('clicking rows of the tree', () => {
  const row = (k: string): Row => ({
    node: { key: k, label: k, kind: 'part', item: { kind: 'part', id: k }, children: [] } as never,
    depth: 0,
    expanded: false,
  });
  const rows = ['a', 'b', 'c', 'd', 'e'].map(row);
  const none = { ctrl: false, shift: false, meta: false };

  it('a plain click selects that item alone and sets where ranges start', () => {
    expect(clickSelection(rows, null, rows[1]!, none)).toMatchObject({
      mode: 'replace',
      anchor: 'b',
    });
  });
  it('Ctrl-click selects everything from the last plain click to this row, in either direction', () => {
    const down = clickSelection(rows, 'b', rows[3]!, { ...none, ctrl: true })!;
    expect(down.items.map((i) => (i as { id: string }).id)).toEqual(['b', 'c', 'd']);
    expect(down.anchor).toBe('b');
    const up = clickSelection(rows, 'd', rows[1]!, { ...none, ctrl: true })!;
    expect(up.items.map((i) => (i as { id: string }).id)).toEqual(['b', 'c', 'd']);
  });
  it('Shift-click only adds that one item', () => {
    const c = clickSelection(rows, 'b', rows[4]!, { ...none, shift: true })!;
    expect(c.items).toHaveLength(1);
    expect(c.mode).toBe('toggle');
  });
});
