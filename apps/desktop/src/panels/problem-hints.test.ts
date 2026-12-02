import { describe, expect, it } from 'vitest';
import { hintFor } from './problem-hints';

describe('hints for problems', () => {
  it('explains the common ones', () => {
    expect(hintFor('JOIST_SPAN_EXCEEDED')).toMatch(/deeper joists/);
    expect(hintFor('FOOTING_ABOVE_FROST')).toMatch(/frost/);
  });
  it('falls back on the family of the code', () => {
    expect(hintFor('PATIO_NO_UNIT')).toBeNull();
    expect(hintFor('FIXTURE_NO_ITEM')).toMatch(/Catalog/);
    expect(hintFor('PIPE_VENT_SMALL_FOR_DRAIN')).toBeNull();
  });
  it('says nothing for a code it does not know', () => {
    expect(hintFor('SOMETHING_NEW')).toBeNull();
  });
});
