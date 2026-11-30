import { describe, expect, it } from 'vitest';
import { decodeProject, encodeProject, newProject } from './project-session';

describe('underlay files travel with the project', () => {
  it('a saved project gives the same asset bytes back when it is opened', () => {
    const doc = newProject();
    const dxf = new TextEncoder().encode('0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n');
    const enc = encodeProject(doc, { 'abc123.dxf': dxf });
    if (!enc.ok) throw new Error(enc.message);
    const dec = decodeProject(enc.bytes);
    if (!dec.ok) throw new Error(dec.message);
    expect(Array.from(dec.value.assets['abc123.dxf']!)).toEqual(Array.from(dxf));
  });
  it('a project without assets still round-trips', () => {
    const enc = encodeProject(newProject());
    if (!enc.ok) throw new Error(enc.message);
    const dec = decodeProject(enc.bytes);
    expect(dec.ok && Object.keys(dec.value.assets)).toEqual([]);
  });
});
