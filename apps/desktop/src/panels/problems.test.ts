import { describe, expect, it } from 'vitest';
import { itemFor } from './ProblemsPanel';

const doc = {
  parts: { P: 1 },
  assemblies: { A: 1 },
  levels: { L: 1 },
  structures: { S: 1 },
  groups: { G: 1 },
};
describe('itemFor', () => {
  it.each([
    ['P', 'part'],
    ['A', 'assembly'],
    ['L', 'level'],
    ['S', 'structure'],
    ['G', 'group'],
  ])('%s is a %s', (id, kind) => expect(itemFor(id, doc)).toEqual({ kind, id }));
  it('is null for something that is gone, or an inherited property name', () => {
    expect(itemFor('X', doc)).toBeNull();
    expect(itemFor('toString', doc)).toBeNull();
  });
});
