import { selectionOf, type ProjectDocument, type SelectionItem } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import {
  clickItem,
  drillIn,
  drillOut,
  highlightedParts,
  owningAssembly,
  partItem,
} from './selection-rules';

const doc = {
  assemblies: { A1: {}, A2: {} },
  parts: {
    P1: { ownerAssemblyId: 'A1' },
    P2: { ownerAssemblyId: 'A1' },
    P3: {},
    P4: { ownerAssemblyId: 'GONE' },
    P5: { ownerAssemblyId: 'A2' },
  },
  groups: { G1: { memberIds: ['P3', 'A2'] } },
} as unknown as ProjectDocument;
const parts = [
  { id: 'P1', assemblyId: 'A1' },
  { id: 'P2', assemblyId: 'A1' },
  { id: 'P3' },
  { id: 'A1#stud-3', assemblyId: 'A1' },
  { id: 'P5', assemblyId: 'A2' },
];
const asm = (id: string): SelectionItem => ({ kind: 'assembly', id });

describe('clicking', () => {
  it('a part owned by an assembly selects the assembly', () =>
    expect(clickItem('P1', doc)).toEqual(asm('A1')));
  it('a loose part selects itself', () =>
    expect(clickItem('P3', doc)).toEqual({ kind: 'part', id: 'P3' }));
  it('an owner that no longer exists is ignored', () =>
    expect(clickItem('P4', doc)).toEqual({ kind: 'part', id: 'P4' }));
  it('a generated part selects its assembly', () =>
    expect(clickItem('A1#stud-3', doc)).toEqual(asm('A1')));
  it('owningAssembly', () => {
    expect(owningAssembly('A1#x', doc)).toBe('A1');
    expect(owningAssembly('Z#x', doc)).toBeUndefined();
    expect(owningAssembly('P3', doc)).toBeUndefined();
  });
  it('partItem makes generated parts addressable by role key', () =>
    expect(partItem('A1#stud-3')).toEqual({
      kind: 'generatedPart',
      assemblyId: 'A1',
      roleKey: 'stud-3',
    }));
});

describe('Tab drill-in and out', () => {
  it('goes to the part under the cursor', () =>
    expect(drillIn(selectionOf([asm('A1')]), 'P2', parts, doc)).toEqual({
      kind: 'part',
      id: 'P2',
    }));
  it('goes to a generated part under the cursor', () =>
    expect(drillIn(selectionOf([asm('A1')]), 'A1#stud-3', parts, doc)).toEqual({
      kind: 'generatedPart',
      assemblyId: 'A1',
      roleKey: 'stud-3',
    }));
  it('ignores a part that belongs elsewhere and takes the first of the assembly', () =>
    expect(drillIn(selectionOf([asm('A1')]), 'P5', parts, doc)).toEqual({
      kind: 'part',
      id: 'P1',
    }));
  it('with nothing under the cursor takes the first part', () =>
    expect(drillIn(selectionOf([asm('A2')]), null, parts, doc)).toEqual({
      kind: 'part',
      id: 'P5',
    }));
  it('does nothing without an assembly selected', () => {
    expect(drillIn(selectionOf([]), 'P1', parts, doc)).toBeNull();
    expect(drillIn(selectionOf([{ kind: 'part', id: 'P3' }]), 'P1', parts, doc)).toBeNull();
  });
  it('does nothing for an assembly with no parts', () =>
    expect(drillIn(selectionOf([asm('A1')]), null, [{ id: 'P3' }], doc)).toBeNull());
  it('Shift+Tab goes back up', () => {
    expect(drillOut(selectionOf([{ kind: 'part', id: 'P1' }]), doc)).toEqual(asm('A1'));
    expect(drillOut(selectionOf([partItem('A1#stud-3')]), doc)).toEqual(asm('A1'));
  });
  it('Shift+Tab does nothing for loose parts, assemblies or several items', () => {
    expect(drillOut(selectionOf([{ kind: 'part', id: 'P3' }]), doc)).toBeNull();
    expect(drillOut(selectionOf([asm('A1')]), doc)).toBeNull();
    expect(
      drillOut(
        selectionOf([
          { kind: 'part', id: 'P1' },
          { kind: 'part', id: 'P2' },
        ]),
        doc,
      ),
    ).toBeNull();
  });
});

describe('what is highlighted', () => {
  it('an assembly lights all its parts', () =>
    expect([...highlightedParts([asm('A1')], parts, doc)].sort()).toEqual([
      'A1#stud-3',
      'P1',
      'P2',
    ]));
  it('a part lights itself only', () =>
    expect([...highlightedParts([{ kind: 'part', id: 'P1' }], parts, doc)]).toEqual(['P1']));
  it('a generated part lights itself', () =>
    expect([...highlightedParts([partItem('A1#stud-3')], parts, doc)]).toEqual(['A1#stud-3']));
  it('a group lights its members, expanding assemblies', () =>
    expect([...highlightedParts([{ kind: 'group', id: 'G1' }], parts, doc)].sort()).toEqual([
      'P3',
      'P5',
    ]));
  it('nothing selected, nothing lit', () => expect(highlightedParts([], parts, doc).size).toBe(0));
  it('kinds without geometry are ignored', () =>
    expect(highlightedParts([{ kind: 'level', id: 'L' }], parts, doc).size).toBe(0));
});

describe('groups', () => {
  const gdoc = {
    assemblies: {},
    parts: { P1: { groupId: 'G1' }, P2: { groupId: 'G1' }, P3: { groupId: 'DEF' }, P4: {} },
    groups: {
      G1: { memberIds: ['P1', 'P2'] },
      DEF: { memberIds: ['P3'], meta: { component: 'definition' } },
    },
  } as unknown as ProjectDocument;
  const gparts = [{ id: 'P1', groupId: 'G1' }, { id: 'P2', groupId: 'G1' }, { id: 'P4' }];
  it('a click on a grouped part selects the group', () =>
    expect(clickItem('P1', gdoc)).toEqual({ kind: 'group', id: 'G1' }));
  it('a component master copy is not treated as a group', () =>
    expect(clickItem('P3', gdoc)).toEqual({ kind: 'part', id: 'P3' }));
  it('Tab goes into the group, to the part under the cursor or the first', () => {
    const sel = selectionOf([{ kind: 'group', id: 'G1' }]);
    expect(drillIn(sel, 'P2', gparts, gdoc)).toEqual({ kind: 'part', id: 'P2' });
    expect(drillIn(sel, 'P4', gparts, gdoc)).toEqual({ kind: 'part', id: 'P1' });
    expect(drillIn(sel, null, gparts, gdoc)).toEqual({ kind: 'part', id: 'P1' });
  });
  it('Shift+Tab goes back up to the group', () =>
    expect(drillOut(selectionOf([{ kind: 'part', id: 'P1' }]), gdoc)).toEqual({
      kind: 'group',
      id: 'G1',
    }));
  it('a group lights its members', () =>
    expect([...highlightedParts([{ kind: 'group', id: 'G1' }], gparts, gdoc)].sort()).toEqual([
      'P1',
      'P2',
    ]));
});
