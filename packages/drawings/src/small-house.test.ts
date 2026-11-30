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
import { PDFDocument } from 'pdf-lib';
import { renderDxf } from './dxf';
import { PT_PER_MM, renderPdf } from './pdf';
import { arrangeViewports, layoutSheet } from './sheet';
import { autoDimensionPlan } from './auto-dimension';
import { dimensionItems, isBroken, resolveDimension } from './dimensions';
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
    expect(drawn.layers.find((l) => l.id === 'cut')!.items.length).toBeGreaterThan(10);
    expect(drawView(doc, result.parts, lookup, { ...view, kind: 'perspective' })).toBeNull();
  });
});

describe('small house dimensions', () => {
  let n = 0;
  const newId = () => `dim${String(++n).padStart(4, '0')}`;
  const dims = autoDimensionPlan(doc, level.id, newId);
  const withDims = (d: typeof doc) => ({
    ...d,
    annotations: { ...d.annotations, ...Object.fromEntries(dims.map((a) => [a.id, a])) },
  });

  it('makes overall dimensions and chains through the openings, all by reference', () => {
    expect(dims.map((d) => d.name)).toEqual(
      expect.arrayContaining(['Overall width', 'Overall depth']),
    );
    expect(dims.length).toBeGreaterThanOrEqual(6);
    expect(dims.every((d) => d.refs!.length === 2 && d.refs!.every((r) => 'entityId' in r))).toBe(
      true,
    );
  });

  it('measures in drafting style', () => {
    const d = withDims(doc);
    const width = Object.values(d.annotations).find((a) => a.name === 'Overall width')!;
    const r = resolveDimension(d, result.parts, width);
    expect(isBroken(r)).toBe(false);
    if (isBroken(r)) return;
    expect(r.value).toBeGreaterThan(5000);
    expect(r.text).toMatch(/^\d+'-\d/);
  });

  it('follows a wall that is made longer', () => {
    const d = withDims(doc);
    const width = Object.values(d.annotations).find((a) => a.name === 'Overall width')!;
    const before = resolveDimension(d, result.parts, width);
    // lengthen the wall that holds the dimension's far end
    const endRef = width.refs![1]! as { entityId: string };
    const wall = d.assemblies[endRef.entityId]!;
    const longer = {
      ...d,
      assemblies: {
        ...d.assemblies,
        [wall.id]: {
          ...wall,
          params: { ...wall.params, length: (wall.params as { length: number }).length + 1000 },
        },
      },
    };
    const after = resolveDimension(longer, result.parts, width);
    if (isBroken(before) || isBroken(after)) throw new Error('should resolve');
    expect(Math.abs(after.value - before.value)).toBeGreaterThan(900);
  });

  it('flags a dimension whose wall is gone', () => {
    const d = withDims(doc);
    const dim = Object.values(d.annotations).find((a) => a.name === 'Overall width')!;
    const gone = (dim.refs![0]! as { entityId: string }).entityId;
    const rest = {
      ...d,
      assemblies: Object.fromEntries(Object.entries(d.assemblies).filter(([id]) => id !== gone)),
    };
    const r = resolveDimension(rest, result.parts, dim);
    expect(isBroken(r)).toBe(true);
    const items = dimensionItems(r, 50);
    expect(items[0]).toMatchObject({ t: 'text', text: '?', color: '#d00' });
  });

  it('a plan view draws them and a text note', () => {
    const d = withDims(doc);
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
      phaseId: doc.phases[0]!.id,
      optionSelection: {},
      style: 'hiddenLine' as const,
    };
    const drawn = drawView(d, result.parts, lookup, view)!;
    const layer = drawn.layers.find((l) => l.id === 'annotations')!;
    expect(layer.items.some((i) => i.t === 'text' && /'/.test(i.text))).toBe(true);
    golden(
      'small-house-plan-dimensioned.svg',
      renderSvg(drawn, { scale: 1 / 48, margin: 2500, hatches: false }),
    );
  });
});

describe('small house sheet', () => {
  const phaseId = doc.phases[0]!.id;
  const mkView = (
    id: string,
    name: string,
    kind: 'plan' | 'elevation',
    look: { x: number; y: number },
  ) => ({
    id,
    name,
    kind,
    camera: {
      position: { x: -look.x * 10000, y: -look.y * 10000, z: kind === 'plan' ? 10000 : 1500 },
      target: { x: 0, y: 0, z: kind === 'plan' ? 0 : 1500 },
      up: { x: 0, y: kind === 'plan' ? 1 : 0, z: kind === 'plan' ? 0 : 1 },
    },
    ...(kind === 'plan' ? { levelId: level.id } : {}),
    phaseId,
    optionSelection: {},
    style: 'hiddenLine' as const,
  });
  const views = {
    plan: mkView('plan', 'Main floor plan', 'plan', { x: 0, y: 0 }),
    south: mkView('south', 'South elevation', 'elevation', { x: 0, y: 1 }),
    east: mkView('east', 'East elevation', 'elevation', { x: -1, y: 0 }),
  };
  const sheet = {
    id: 'sheet1',
    name: 'Plans and elevations',
    number: 'A-101',
    size: 'arch-d' as const,
    orientation: 'landscape' as const,
    titleBlock: { Date: '2026-11-30', Drawn: 'HomeCAD' },
    viewports: [
      { viewId: 'plan', position: { x: 260, y: 330 }, scale: 1 / 48 },
      { viewId: 'south', position: { x: 680, y: 440 }, scale: 1 / 48 },
      { viewId: 'east', position: { x: 680, y: 200 }, scale: 1 / 48 },
    ],
  };
  const withSheet = { ...doc, views, sheets: { sheet1: sheet } };
  const page = layoutSheet(withSheet, result.parts, lookup, sheet);

  it('lays out a sheet with a plan and two elevations at 1/4" = 1\'', () => {
    expect(page.width).toBe(914.4);
    expect(page.height).toBe(609.6);
    expect(page.drawing.layers.map((l) => l.id)).toEqual([
      'frame',
      'viewport-1',
      'viewport-2',
      'viewport-3',
    ]);
    // every viewport is scaled 1:48 and lies inside the border
    for (const l of page.drawing.layers.slice(1)) {
      const pts = l.items.flatMap((i) => (i.t === 'poly' ? i.pts : [i.at]));
      for (const p of pts) {
        expect(p.x).toBeGreaterThan(10);
        expect(p.x).toBeLessThan(page.width - 10);
        expect(p.y).toBeGreaterThan(10);
        expect(p.y).toBeLessThan(page.height - 10);
      }
    }
    const plan = planView(withSheet, result.parts, lookup, { cutZ: level.elevation + 1219.2 });
    const vp1 = page.drawing.layers[1]!.items.filter((i) => i.t === 'poly');
    const xs = vp1.flatMap((i) => (i.t === 'poly' ? i.pts.map((p) => p.x) : []));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(
      (plan.bounds.x1 - plan.bounds.x0) / 48,
      0,
    );
    const text = page.drawing.layers
      .flatMap((l) => l.items)
      .filter((i) => i.t === 'text')
      .map((i) => (i.t === 'text' ? i.text : ''));
    expect(text).toEqual(
      expect.arrayContaining([
        'A-101',
        'Scale: 1/4" = 1\'-0"',
        'MAIN FLOOR PLAN',
        'Date: 2026-11-30',
      ]),
    );
    golden('small-house-sheet.svg', renderSvg(page.drawing, { scale: 1, hatches: false }));
  });

  it('exports the sheet as a one-page PDF and as DXF', async () => {
    const pdf = await PDFDocument.load(await renderPdf([page]));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getSize().width).toBeCloseTo(914.4 * PT_PER_MM, 1);
    const dxf = renderDxf(page.drawing);
    expect(dxf).toContain('VIEWPORT-1');
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
  });
});

describe('arrangeViewports', () => {
  const phaseId = doc.phases[0]!.id;
  const v = (id: string, kind: 'plan' | 'elevation', look: { x: number; y: number }) => ({
    id,
    name: id,
    kind,
    camera: {
      position: { x: -look.x * 10000, y: -look.y * 10000, z: kind === 'plan' ? 10000 : 1500 },
      target: { x: 0, y: 0, z: kind === 'plan' ? 0 : 1500 },
      up: { x: 0, y: kind === 'plan' ? 1 : 0, z: kind === 'plan' ? 0 : 1 },
    },
    ...(kind === 'plan' ? { levelId: level.id } : {}),
    phaseId,
    optionSelection: {},
    style: 'hiddenLine' as const,
  });
  const views = {
    a: v('a', 'plan', { x: 0, y: 0 }),
    b: v('b', 'elevation', { x: 0, y: 1 }),
    c: v('c', 'elevation', { x: -1, y: 0 }),
    d: { ...v('d', 'plan', { x: 0, y: 0 }), kind: 'perspective' as const },
  };
  const d = { ...doc, views };

  it('fits the drawable views on a big sheet at 1/4" and skips 3D views', () => {
    const vps = arrangeViewports(
      d,
      result.parts,
      lookup,
      ['a', 'b', 'c', 'd'],
      'arch-d',
      'landscape',
    );
    expect(vps.map((x) => x.viewId)).toEqual(['a', 'b', 'c']);
    expect(vps.every((x) => x.scale === 1 / 48 || x.scale === 1 / 24)).toBe(true);
  });
  it('uses a smaller scale on a small sheet, and nothing overlaps or leaves the page', () => {
    const vps = arrangeViewports(d, result.parts, lookup, ['a', 'b', 'c'], 'arch-b', 'landscape');
    expect(vps[0]!.scale).toBeLessThanOrEqual(1 / 48);
    const sheet = {
      id: 's',
      name: 'S',
      size: 'arch-b' as const,
      orientation: 'landscape' as const,
      titleBlock: {},
      viewports: vps,
    };
    const page = layoutSheet({ ...d, sheets: { s: sheet } }, result.parts, lookup, sheet);
    const boxes = page.drawing.layers.slice(1).map((l) => {
      const pts = l.items.flatMap((i) => (i.t === 'poly' ? i.pts : []));
      return {
        x0: Math.min(...pts.map((p) => p.x)),
        x1: Math.max(...pts.map((p) => p.x)),
        y0: Math.min(...pts.map((p) => p.y)),
        y1: Math.max(...pts.map((p) => p.y)),
      };
    });
    for (const b of boxes) {
      expect(b.x0).toBeGreaterThan(10);
      expect(b.x1).toBeLessThan(page.width - 10);
      expect(b.y1).toBeLessThan(page.height - 10);
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i]!,
          B = boxes[j]!;
        expect(A.x1 <= B.x0 || B.x1 <= A.x0 || A.y1 <= B.y0 || B.y1 <= A.y0).toBe(true);
      }
  });
});

describe('wall bands and drafted annotations', () => {
  const walls = Object.values(doc.assemblies).filter((a) => a.type === 'wall');
  const cutZ = level.elevation + 1219.2;

  it('a wall becomes one hatched band instead of every stud', () => {
    const studs = planView(doc, result.parts, lookup, { cutZ });
    const bands = planView(doc, result.parts, lookup, { cutZ, wallBands: true });
    const count = (d: typeof studs) => d.layers.find((l) => l.id === 'cut')!.items.length;
    expect(count(bands)).toBeLessThan(count(studs) / 2);
    const bandRefs = bands.layers
      .find((l) => l.id === 'cut')!
      .items.filter((i) => i.t === 'poly' && walls.some((w) => w.id === i.ref));
    expect(bandRefs).toHaveLength(walls.length);
    golden(
      'small-house-plan-bands.svg',
      renderSvg(bands, { scale: 1 / 48, margin: 500, hatches: false }),
    );
  });

  it('a region and a line drafted on the level show on its plan', () => {
    const phaseId = doc.phases[0]!.id;
    const withDrafts = {
      ...doc,
      annotations: {
        r1: {
          id: 'r1',
          kind: 'region' as const,
          levelId: level.id,
          viewId: null,
          polygon: {
            outer: [
              { x: 0, y: 0 },
              { x: 2000, y: 0 },
              { x: 2000, y: 1000 },
              { x: 0, y: 1000 },
            ],
          },
          hatch: 'gravel',
          label: 'Gravel',
          phaseCreatedId: phaseId,
        },
        l1: {
          id: 'l1',
          kind: 'leader' as const,
          levelId: level.id,
          viewId: null,
          points: [
            { x: 0, y: 0, z: 0 },
            { x: 3000, y: 3000, z: 0 },
          ],
          phaseCreatedId: phaseId,
        },
      },
    };
    const view = {
      id: 'p9',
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
    const items = drawView(withDrafts, result.parts, lookup, view)!.layers.find(
      (l) => l.id === 'annotations',
    )!.items;
    expect(items.some((i) => i.t === 'poly' && i.closed && i.hatch === 'gravel')).toBe(true);
    expect(items.some((i) => i.t === 'poly' && !i.closed && i.stroke?.cls === 'visible')).toBe(
      true,
    );
    expect(items.some((i) => i.t === 'text' && i.text === 'Gravel')).toBe(true);
    // and they print
    const svg = renderSvg(drawView(withDrafts, result.parts, lookup, view)!, { scale: 1 / 48 });
    expect(svg).toContain('h-gravel');
  });
});

describe('terrain profile in an elevation', () => {
  it('draws the ground as a profile with earth under it that follows a slope', () => {
    const slope = (x: number, _y: number) => -500 + x * 0.05; // rises 50 mm per metre towards the east
    const d = elevation(result.parts, lookup, {
      side: 'south',
      groundAt: slope,
      featureEdges: false,
    });
    const ground = d.layers.find((l) => l.id === 'ground')!.items;
    const earth = ground.find((i) => i.t === 'poly' && i.hatch === 'earth')!;
    const line = ground.find((i) => i.t === 'poly' && !i.closed)!;
    expect(earth.t === 'poly' && earth.closed).toBe(true);
    if (line.t !== 'poly') throw new Error('line');
    const first = line.pts[0]!;
    const last = line.pts[line.pts.length - 1]!;
    expect(last.y).toBeGreaterThan(first.y + 500);
    // nothing in the ground is above the profile's highest point by more than the building: the line is a polyline over the full width
    expect(line.pts.length).toBeGreaterThan(50);
    golden(
      'small-house-south-slope.svg',
      renderSvg(d, { scale: 1 / 48, margin: 500, hatches: false }),
    );
  });
  it('drawView passes the ground through', () => {
    const view = {
      id: 'e1',
      name: 'S',
      kind: 'elevation' as const,
      camera: {
        position: { x: 0, y: -10000, z: 1500 },
        target: { x: 0, y: 0, z: 1500 },
        up: { x: 0, y: 0, z: 1 },
      },
      phaseId: doc.phases[0]!.id,
      optionSelection: {},
      style: 'hiddenLine' as const,
    };
    const flat = drawView(doc, result.parts, lookup, view)!;
    const sloped = drawView(doc, result.parts, lookup, view, { groundAt: (x) => x * 0.05 })!;
    expect(flat.layers.find((l) => l.id === 'ground')!.items).toHaveLength(1);
    expect(sloped.layers.find((l) => l.id === 'ground')!.items).toHaveLength(2);
  });
});
