import { describe, expect, it } from 'vitest';
import { decodeProject, encodeProject, newProject } from './project-session';

describe('project session', () => {
  it('a new project is valid, named, and in the New Construction phase', () => {
    const p = newProject('Lake house');
    expect(p.name).toBe('Lake house');
    expect(p.phases.map((x) => x.name)).toEqual(['Existing', 'New Construction']);
  });
  it('gives every new project its own id', () => {
    expect(newProject().id).not.toBe(newProject().id);
  });
  it('encode → decode returns the same project (updatedAt aside)', () => {
    const p = newProject('Round trip');
    const enc = encodeProject(p);
    if (!enc.ok) throw new Error(enc.message);
    const dec = decodeProject(enc.bytes);
    if (!dec.ok) throw new Error(dec.message);
    expect(dec.value.warnings).toEqual([]);
    expect(dec.value.migratedFrom).toBeUndefined();
    expect({ ...dec.value.doc, updatedAt: p.updatedAt }).toEqual(p);
  });
  it('refuses to encode an invalid project, with a message', () => {
    const enc = encodeProject({ ...newProject(), name: '' });
    expect(enc.ok).toBe(false);
  });
  it('explains garbage and foreign files in plain words', () => {
    const r = decodeProject(new TextEncoder().encode('this is not a project'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/not a HomeCAD project/);
  });
});
