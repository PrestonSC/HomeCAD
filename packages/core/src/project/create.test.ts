import { describe, expect, it } from 'vitest';
import { createIdGenerator } from '../ids';
import { ProjectDocument } from '../schema';
import { createEmptyProject } from './create';

const ids = () => {
  let n = 0;
  return createIdGenerator({
    now: () => 1_764_000_000_000,
    random: () => ((n = (n * 7 + 3) % 31) + 0.5) / 32,
  });
};
const NOW = '2026-11-29T12:00:00Z';

describe('createEmptyProject', () => {
  it('produces a valid document', () => {
    const doc = createEmptyProject({ name: 'Test', ids: ids(), now: NOW });
    const r = ProjectDocument.safeParse(doc);
    expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
  });
  it('starts in the New Construction phase with Existing before it', () => {
    const doc = createEmptyProject({ name: 'Test', ids: ids(), now: NOW });
    expect(doc.phases.map((p) => [p.name, p.kind, p.order])).toEqual([
      ['Existing', 'existing', 0],
      ['New Construction', 'new', 1],
    ]);
    expect(doc.settings.currentPhaseId).toBe(doc.phases[1]!.id);
  });
  it('uses mm internally: 97-1/8" wall height, 16" spacing', () => {
    const doc = createEmptyProject({ name: 'Test', ids: ids(), now: NOW });
    expect(doc.settings.defaults.wallHeight).toBeCloseTo(2466.975, 6);
    expect(doc.settings.defaults.studSpacing).toBeCloseTo(406.4, 9);
  });
  it('honors address and unit system', () => {
    const doc = createEmptyProject({
      name: 'X',
      ids: ids(),
      now: NOW,
      address: '1 Main St',
      unitSystem: 'metric',
    });
    expect(doc.address).toBe('1 Main St');
    expect(doc.settings.unitSystem).toBe('metric');
  });
  it('is deterministic for the same sources', () => {
    expect(createEmptyProject({ name: 'T', ids: ids(), now: NOW })).toEqual(
      createEmptyProject({ name: 'T', ids: ids(), now: NOW }),
    );
  });
  it('rejects documents that break the schema', () => {
    const doc = createEmptyProject({ name: 'T', ids: ids(), now: NOW });
    expect(ProjectDocument.safeParse({ ...doc, schemaVersion: 2 }).success).toBe(false);
    expect(ProjectDocument.safeParse({ ...doc, phases: [] }).success).toBe(false);
  });
});
