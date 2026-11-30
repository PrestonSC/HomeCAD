import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import { ProjectDocument } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { elevation, type Side } from './elevation';
import { planView } from './plan';
import { sectionView } from './section';
import { renderSvg } from './svg';
import { drawView, effectiveView } from './view';

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT = join(HERE, '../../../examples/small-house.project.json');
const GOLDEN = join(HERE, '../golden');

const doc = ProjectDocument.parse(JSON.parse(readFileSync(PROJECT, 'utf8')));
const resolver = new CatalogResolver({ seed: bundledCatalogs() });
const result = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
const lookup = (id: string) => resolver.get(id);
const level = Object.values(doc.levels)[0]!;

function golden(name: string, svg: string): void {
  const file = join(GOLDEN, name);
  if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1') {
    mkdirSync(GOLDEN, { recursive: true });
    writeFileSync(file, svg);
  }
  expect(existsSync(file), `${name} is missing: run with HOMECAD_WRITE_EXAMPLES=1`).toBe(true);
  expect(svg).toBe(readFileSync(file, 'utf8'));
}

describe('small house drawings', () => {
  it('plan at 4 ft above the main floor', () => {
    const t0 = performance.now();
    const plan = planView(doc, result.parts, lookup, { cutZ: level.elevation + 1219.2 });
    const ms = performance.now() - t0;
    const cut = plan.layers.find((l) => l.id === 'cut')!.items;
    expect(cut.length).toBeGreaterThan(50);
    expect(plan.layers.find((l) => l.id === 'openings')!.items.length).toBeGreaterThanOrEqual(2);
    expect(ms).toBeLessThan(process.env['HOMECAD_BENCH'] ? 3000 : 30000);
    golden('small-house-plan.svg', renderSvg(plan, { scale: 1 / 48, margin: 500, hatches: false }));
  });

  const sides: Side[] = ['south', 'north', 'east', 'west'];
  for (const side of sides)
    it(`${side} elevation`, () => {
      const t0 = performance.now();
      const drawing = elevation(result.parts, lookup, { side, featureEdges: false });
      const ms = performance.now() - t0;
      expect(drawing.layers[0]!.items.length).toBeGreaterThan(50);
      expect(ms).toBeLessThan(process.env['HOMECAD_BENCH'] ? 3000 : 30000);
      golden(
        `small-house-${side}.svg`,
        renderSvg(drawing, { scale: 1 / 48, margin: 500, hatches: false }),
      );
    });
});

describe('small house sections and marker-driven views', () => {
  const phaseId = doc.phases[0]!.id;
  const bounds = (() => {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const p of result.parts) {
      x0 = Math.min(x0, p.bbox.min.x);
      x1 = Math.max(x1, p.bbox.max.x);
      y0 = Math.min(y0, p.bbox.min.y);
      y1 = Math.max(y1, p.bbox.max.y);
    }
    return { x0, x1, y0, y1 };
  })();
  const midY = (bounds.y0 + bounds.y1) / 2;

  it('a section through the middle cuts the floor and walls and shows what is beyond', () => {
    const s = sectionView(result.parts, lookup, {
      origin: { x: 0, y: midY },
      look: { x: 0, y: 1 },
    });
    const cut = s.layers.find((l) => l.id === 'cut')!.items;
    expect(cut.length).toBeGreaterThan(20);
    expect(cut.every((i) => i.t === 'poly' && i.hatch)).toBe(true);
    expect(s.layers.find((l) => l.id === 'elevation')!.items.length).toBeGreaterThan(20);
    golden('small-house-section.svg', renderSvg(s, { scale: 1 / 48, margin: 500, hatches: false }));
  });

  it('parts in front of the plane are not drawn', () => {
    const front = sectionView(result.parts, lookup, {
      origin: { x: 0, y: bounds.y1 + 100 },
      look: { x: 0, y: 1 },
    });
    expect(front.layers.find((l) => l.id === 'cut')!.items).toHaveLength(0);
  });

  it('moving a section marker moves its view', () => {
    const view = {
      id: 'v1',
      name: 'A',
      kind: 'section' as const,
      camera: {
        position: { x: 0, y: 0, z: 1500 },
        target: { x: 0, y: 1, z: 1500 },
        up: { x: 0, y: 0, z: 1 },
      },
      phaseId,
      optionSelection: {},
      style: 'hiddenLine' as const,
      clip: { plane: { origin: { x: 0, y: midY, z: 0 }, normal: { x: 0, y: 1, z: 0 } } },
    };
    const marker = (y: number) => ({
      id: 'm1',
      kind: 'sectionMarker' as const,
      viewId: 'v1',
      position: { x: 0, y, z: 0 },
      direction: { x: 0, y: 1, z: 0 },
      phaseCreatedId: phaseId,
    });
    const at = (y: number) => ({ ...doc, views: { v1: view }, annotations: { m1: marker(y) } });
    const a = effectiveView(at(midY), view);
    const b = effectiveView(at(midY + 1500), view);
    expect(a.clip!.plane!.origin.y).toBeCloseTo(midY);
    expect(b.clip!.plane!.origin.y).toBeCloseTo(midY + 1500);
    const da = drawView(at(midY), result.parts, lookup, view)!;
    const db = drawView(at(midY + 1500), result.parts, lookup, view)!;
    expect(renderSvg(da, { scale: 1 / 48 })).not.toBe(renderSvg(db, { scale: 1 / 48 }));
    // a view with no marker is drawn as saved
    expect(effectiveView(doc, view)).toBe(view);
  });

  it('a saved plan view uses the level and the cut height', () => {
    const view = {
      id: 'p1',
      name: 'Main',
      kind: 'plan' as const,
      camera: {
        position: { x: 0, y: 0, z: 10000 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
      },
      levelId: level.id,
      phaseId,
      optionSelection: {},
      style: 'hiddenLine' as const,
    };
    const drawn = drawView(doc, result.parts, lookup, view)!;
    expect(drawn.layers.find((l) => l.id === 'cut')!.items.length).toBeGreaterThan(50);
    expect(drawView(doc, result.parts, lookup, { ...view, kind: 'perspective' })).toBeNull();
  });
});
