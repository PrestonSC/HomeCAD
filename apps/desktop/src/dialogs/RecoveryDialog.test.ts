import { describe, expect, it } from 'vitest';
import { ago } from './RecoveryDialog';

const now = Date.parse('2026-11-30T12:00:00Z');
describe('ago', () => {
  it('says it in words', () => {
    expect(ago('2026-11-30T11:59:30Z', now)).toBe('just now');
    expect(ago('2026-11-30T11:40:00Z', now)).toBe('20 minutes ago');
    expect(ago('2026-11-30T10:00:00Z', now)).toBe('2 hours ago');
    expect(ago('2026-11-29T10:00:00Z', now)).toBe('yesterday');
    expect(ago('2026-11-20T12:00:00Z', now)).toBe('10 days ago');
  });
});
