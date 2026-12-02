import { describe, expect, it } from 'vitest';
import { GROUPS, TOPICS } from './content';

describe('help topics', () => {
  it('every topic is in a group the index lists, and ids are unique', () => {
    for (const t of TOPICS) expect(GROUPS, `${t.id} is in "${t.group}"`).toContain(t.group);
    const ids = TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
