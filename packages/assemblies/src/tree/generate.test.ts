import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { generateTree, SLICE, treeDefinition, treeSize } from './generate';
import { TreeParams } from './params';

const parse = (o: object) => TreeParams.parse(o);
const widths = (parts: ReturnType<typeof generateTree>['parts'], prefix: string) =>
  parts
    .filter((p) => p.roleKey.startsWith(prefix))
    .map((p) => {
      const o = (p.dims as { outline: { outer: { x: number }[] } }).outline.outer;
      return Math.max(...o.map((q) => q.x)) * 2;
    });

describe('tree', () => {
  it('buys one plant and draws trunk and canopy discs', () => {
    const { parts, diagnostics } = generateTree(parse({ kind: 'shade' }));
    expect(diagnostics).toEqual([]);
    expect(parts.filter((p) => p.dims.kind === 'unit').map((p) => p.catalogItemId)).toEqual([
      'landscape.planted.tree-shade-45gal',
    ]);
    expect(parts.some((p) => p.roleKey.startsWith('trunk/'))).toBe(true);
    expect(parts.some((p) => p.roleKey.startsWith('canopy/'))).toBe(true);
  });

  it('now and mature are different sizes, and overrides win', () => {
    const now = treeSize(parse({ kind: 'shade' }));
    const mature = treeSize(parse({ kind: 'shade', showMature: true }));
    expect(mature.height).toBeGreaterThan(now.height * 3);
    expect(treeSize(parse({ kind: 'shade', height: 5000 })).height).toBe(5000);
  });

  it('a mature tree reaches its height; the canopy is widest in the middle (round) and narrow at the top', () => {
    const p = parse({ kind: 'shade', showMature: true });
    const { parts } = generateTree(p);
    const top = Math.max(...parts.map((x) => x.transform.position.z)) + SLICE;
    expect(top).toBeGreaterThanOrEqual(12000 - SLICE);
    expect(top).toBeLessThanOrEqual(12000 + SLICE);
    const w = widths(parts, 'canopy/');
    expect(Math.max(...w)).toBeGreaterThan(9000);
    expect(w[0]!).toBeLessThan(Math.max(...w));
    expect(w.at(-1)!).toBeLessThan(Math.max(...w));
  });

  it('an evergreen narrows to the top and a shrub has no trunk', () => {
    const w = widths(generateTree(parse({ kind: 'evergreen' })).parts, 'canopy/');
    expect(w[0]!).toBeGreaterThan(w.at(-1)! * 3);
    const shrub = generateTree(parse({ kind: 'shrub' })).parts;
    expect(shrub.some((x) => x.roleKey.startsWith('trunk/'))).toBe(false);
  });

  it('is deterministic and resolves in a project with no diagnostics', () => {
    const p = project([treeDefinition as never]);
    p.addAssembly('tree', { kind: 'ornamental' });
    const r = p.resolve();
    expect(r.diagnostics).toEqual([]);
    expect(r.parts.length).toBeGreaterThan(5);
    expect(JSON.stringify(generateTree(parse({})))).toBe(JSON.stringify(generateTree(parse({}))));
  });
});
