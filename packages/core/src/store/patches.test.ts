import { describe, expect, it } from 'vitest';
import { summarizePatches } from './patches';

describe('summarizePatches', () => {
  it('collects entity ids and sections', () => {
    const s = summarizePatches([
      { op: 'add', path: ['assemblies', 'B', 'params', 'x'], value: 1 },
      { op: 'replace', path: ['assemblies', 'A'], value: {} },
      { op: 'replace', path: ['parts', 'P', 'transform'], value: {} },
      { op: 'replace', path: ['settings', 'unitSystem'], value: 'metric' },
      { op: 'replace', path: ['name'], value: 'x' },
    ]);
    expect(s.ids).toEqual(['A', 'B', 'P']);
    expect(s.sections).toEqual(['assemblies', 'name', 'parts', 'settings']);
  });
  it('reports every key when a whole collection is replaced', () => {
    const s = summarizePatches([{ op: 'replace', path: ['parts'], value: { P1: {}, P2: {} } }]);
    expect(s.ids).toEqual(['P1', 'P2']);
  });
  it('ignores array-index patches (phases) for ids but reports the section', () => {
    const s = summarizePatches([{ op: 'add', path: ['phases', 2], value: {} }]);
    expect(s).toEqual({ ids: [], sections: ['phases'] });
  });
  it('handles empty input and non-string roots', () => {
    expect(summarizePatches([])).toEqual({ ids: [], sections: [] });
    expect(summarizePatches([{ op: 'replace', path: [], value: {} }])).toEqual({
      ids: [],
      sections: [],
    });
  });
});
