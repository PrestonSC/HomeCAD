import { createIdGenerator, ProjectDocument as ProjectSchema } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { createProject, DEFAULT_NEW_PROJECT, TEMPLATES } from './new-project';

const ids = () => {
  let n = 3;
  return createIdGenerator({
    now: () => 1_764_000_000_000,
    random: () => ((n = (n * 17 + 5) % 97) % 32) / 32 + 0.001,
  });
};
const NOW = '2026-11-29T12:00:00Z';

describe('createProject', () => {
  it.each(TEMPLATES.map((t) => t.id))('the %s template is a valid document', (template) => {
    const doc = createProject({ ...DEFAULT_NEW_PROJECT, template }, ids(), NOW);
    expect(ProjectSchema.safeParse(doc).success).toBe(true);
  });
  it('blank has no structures', () =>
    expect(Object.keys(createProject(DEFAULT_NEW_PROJECT, ids(), NOW).structures)).toHaveLength(0));
  it('house has one structure with its main floor at 0', () => {
    const doc = createProject({ ...DEFAULT_NEW_PROJECT, template: 'house' }, ids(), NOW);
    const [s] = Object.values(doc.structures);
    expect(s).toMatchObject({ name: 'House', kind: 'house' });
    expect(s!.levelIds.map((id) => doc.levels[id])).toEqual([
      expect.objectContaining({ name: 'Main floor', elevation: 0 }),
    ]);
  });
  it('shed is a shed', () => {
    const doc = createProject({ ...DEFAULT_NEW_PROJECT, template: 'shed' }, ids(), NOW);
    expect(Object.values(doc.structures)[0]).toMatchObject({ kind: 'shed' });
  });
  it('uses the chosen units and name, and trims it', () => {
    const doc = createProject(
      { name: '  Lake house ', unitSystem: 'metric', template: 'blank' },
      ids(),
      NOW,
    );
    expect(doc.name).toBe('Lake house');
    expect(doc.settings.unitSystem).toBe('metric');
  });
  it('an empty name falls back to the default', () =>
    expect(createProject({ ...DEFAULT_NEW_PROJECT, name: '   ' }, ids(), NOW).name).toBe(
      'Untitled project',
    ));
});
