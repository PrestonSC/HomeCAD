import { describe, expect, it } from 'vitest';
import {
  builderEntries,
  projectEntries,
  scoreMatch,
  searchEntries,
  type SearchEntry,
} from './search-model';

const cmd = (title: string, detail = 'Edit'): SearchEntry => ({
  key: title,
  group: 'Commands',
  title,
  detail,
  target: { type: 'action', id: title },
});

describe('scoreMatch', () => {
  it('needs every word', () => {
    expect(scoreMatch('save as', 'Save As…')).toBeGreaterThan(0);
    expect(scoreMatch('save nothing', 'Save As…')).toBe(0);
  });
  it('prefers the start of the title, then word starts, then the middle', () => {
    const start = scoreMatch('rot', 'Rotate');
    const word = scoreMatch('rot', 'Polar Rotate');
    const mid = scoreMatch('rot', 'Protect');
    expect(start).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(mid);
  });
  it('ignores case and extra spaces', () => {
    expect(scoreMatch('  UNDO ', 'Undo Move')).toBeGreaterThan(0);
  });
});

describe('searchEntries', () => {
  const all = [cmd('Save'), cmd('Save As…'), cmd('Open…'), builderEntries()[0]!];
  it('ranks and filters', () => {
    expect(searchEntries(all, 'save').map((e) => e.title)).toEqual(['Save', 'Save As…']);
    expect(searchEntries(all, 'zzz')).toEqual([]);
  });
  it('lists commands before tools, and a few of each with no query', () => {
    const many = Array.from({ length: 20 }, (_, i) => cmd(`Command ${i}`));
    const out = searchEntries([...builderEntries(), ...many], '');
    expect(out[0]!.group).toBe('Commands');
    expect(out.filter((e) => e.group === 'Commands')).toHaveLength(6);
  });
  it('finds a builder by its name', () => {
    expect(searchEntries(builderEntries(), 'draw deck')[0]?.target).toEqual({
      type: 'tool',
      id: 'build-deck',
    });
  });
});

describe('projectEntries', () => {
  it('lists assemblies and hand-named loose parts, not generated ones', () => {
    const doc = {
      assemblies: { a1: { id: 'a1', name: 'Back deck', type: 'deck' } },
      parts: {
        p1: { id: 'p1', name: 'Post', ownerAssemblyId: undefined },
        p2: { id: 'p2', name: 'Joist', ownerAssemblyId: 'a1' },
        p3: { id: 'p3', name: '' },
      },
    } as never;
    const out = projectEntries(doc);
    expect(out.map((e) => e.title)).toEqual(['Back deck', 'Post']);
    expect(out[0]!.target).toEqual({ type: 'select', item: { kind: 'assembly', id: 'a1' } });
  });
});
