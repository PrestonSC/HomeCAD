import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { footingDefinition, tubeFor } from './generate';

const IN = 25.4;
const CUFT = 28_316_846.592;

describe('footing', () => {
  it('a 12" pier 36" deep: concrete over a gravel base, with a form tube', () => {
    const p = project([footingDefinition as never]);
    const id = p.addAssembly('footing', {
      kind: 'pier',
      diameter: 12 * IN,
      depth: 36 * IN,
      gravelBase: 4 * IN,
    });
    const r = p.resolve();
    const parts = new Map(r.parts.map((x) => [x.id.slice(id.length + 1), x] as const));
    const vol = (k: string) => (parts.get(k)!.dims as { volume: { mm3: number } }).volume.mm3;
    expect(vol('concrete') / CUFT).toBeCloseTo(Math.PI * 0.5 ** 2 * (32 / 12), 3); // 32" of concrete, 0.5 ft radius
    expect(vol('gravel') / CUFT).toBeCloseTo(Math.PI * 0.25 * (4 / 12), 3);
    expect(parts.get('tube/0')!.catalogItemId).toBe('concrete.sonotube.12in');
    expect(r.diagnostics).toEqual([]);
  });

  it('splits a tube taller than its stock, and picks the tube by diameter', () => {
    const p = project([footingDefinition as never]);
    const id = p.addAssembly('footing', { kind: 'pier', diameter: 300, depth: 1800, above: 300 });
    const tubes = p.resolve().parts.filter((x) => x.id.startsWith(id) && x.id.includes('#tube/'));
    expect(tubes.length).toBe(2);
    expect(tubeFor(410)).toBe('concrete.sonotube.16in');
    expect(tubeFor(200)).toBe('concrete.sonotube.8in');
  });

  it('a strip footing: concrete by the foot of run, and rebar along it', () => {
    const p = project([footingDefinition as never]);
    const id = p.addAssembly('footing', {
      kind: 'strip',
      path: [
        { x: 0, y: 0 },
        { x: 10000, y: 0 },
      ],
      width: 16 * IN,
      thickness: 8 * IN,
    });
    const r = p.resolve();
    const concrete = r.parts.find((x) => x.id === `${id}#concrete/0`)!;
    expect((concrete.dims as { volume: { mm3: number } }).volume.mm3).toBeCloseTo(
      10000 * 16 * IN * 8 * IN,
      0,
    );
    const bars = r.parts.filter((x) => x.id.includes('#rebar/'));
    // 10 m of bar, two bars, 6.1 m stock with a lap: two pieces each
    expect(bars.length).toBe(4);
    expect(bars.every((b) => (b.dims as { length: number }).length <= 6096)).toBe(true);
  });

  it('uses the project frost depth for a new pier', () => {
    const p = project([footingDefinition as never]);
    const d = footingDefinition.defaults({ settings: p.doc().settings, catalog: p.catalog });
    expect(d).toMatchObject({ kind: 'pier', depth: p.doc().settings.defaults.frostDepth });
  });
});
