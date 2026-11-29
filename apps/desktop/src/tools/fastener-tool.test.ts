import { quatRotate, type Vec3 } from '@homecad/core';
import { rayBox, type ResolvedPart } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import { FastenerTool, rotationToward } from './fastener-tool';
import { PlaceTool } from './place-tool';
import { harness, seedItem } from './test-env';

const close = (a: Vec3, b: Vec3, d = 5): void => {
  expect(a.x).toBeCloseTo(b.x, d);
  expect(a.y).toBeCloseTo(b.y, d);
  expect(a.z).toBeCloseTo(b.z, d);
};

describe('rotationToward', () => {
  it.each([
    [{ x: 0, y: 0, z: 1 }],
    [{ x: 0, y: 0, z: -1 }],
    [{ x: 1, y: 0, z: 0 }],
    [{ x: 0, y: -1, z: 0 }],
    [{ x: 0.3, y: 0.4, z: 0.5 }],
  ])('turns +Z to point along %j', (n) => {
    const len = Math.hypot(n.x, n.y, n.z);
    close(quatRotate(rotationToward(n), { x: 0, y: 0, z: 1 }), {
      x: n.x / len,
      y: n.y / len,
      z: n.z / len,
    });
  });
});

describe('Place fastener', () => {
  const screw = (i: { category: string; kind: string; unit?: { shape: string } }) =>
    i.category === 'fastener' && i.kind === 'unit' && i.unit?.shape === 'fastener';

  function withSheet() {
    const h = harness();
    h.state.activeItemId = seedItem(
      h,
      ((i: { kind: string; name: string }) => i.kind === 'sheet' && /osb/i.test(i.name)) as never,
    ).id;
    const place = new PlaceTool(h.env());
    place.click(h.point(0, 0));
    h.run(place.click(h.point(1219.2, 2438.4)));
    h.state.activeItemId = seedItem(h, screw as never).id;
    const sheet = h.env().parts.values().next().value!;
    return { h, sheet };
  }
  const hitFrom = (h: ReturnType<typeof harness>, sheet: ResolvedPart, x: number, y: number) => {
    const hit = rayBox(
      { origin: { x, y, z: 1000 }, direction: { x: 0, y: 0, z: -1 } },
      sheet.localBounds,
      sheet.worldTransform,
    )!;
    return {
      ...h.point(x, y),
      hit: { part: sheet, point: hit.point, normal: hit.normal, face: hit.face },
    };
  };

  it('drives a screw into the face you click, head flush, square to the surface', () => {
    const { h, sheet } = withSheet();
    const tool = new FastenerTool(h.env());
    h.run(tool.click(hitFrom(h, sheet, 600, 1200)));
    const placed = Object.values(h.doc().parts).find((p) => p.id !== sheet.id)!;
    const item = h.resolver.get(placed.catalogItemId)!;
    const length = item.unit!.size.z;
    const top = sheet.bbox.max.z;
    // the tip is one screw-length below the surface, and the screw points up out of it
    close(placed.transform.position, { x: 600, y: 1200, z: top - length });
    close(quatRotate(placed.transform.rotation, { x: 0, y: 0, z: 1 }), { x: 0, y: 0, z: 1 });
    expect(h.bus.undoLabel()).toContain('Drive');
  });
  it('a click on the side drives it in sideways', () => {
    const { h, sheet } = withSheet();
    const tool = new FastenerTool(h.env());
    const hit = rayBox(
      { origin: { x: -500, y: 1200, z: sheet.bbox.max.z / 2 }, direction: { x: 1, y: 0, z: 0 } },
      sheet.localBounds,
      sheet.worldTransform,
    )!;
    h.run(
      tool.click({
        ...h.point(0, 1200),
        hit: { part: sheet, point: hit.point, normal: hit.normal, face: hit.face },
      }),
    );
    const placed = Object.values(h.doc().parts).find((p) => p.id !== sheet.id)!;
    close(quatRotate(placed.transform.rotation, { x: 0, y: 0, z: 1 }), { x: -1, y: 0, z: 0 });
  });
  it('needs a surface to go into, and a fastener to place', () => {
    const { h, sheet } = withSheet();
    expect(new FastenerTool(h.env()).click(h.point(0, 0))?.error).toContain('Click on a part');
    h.state.activeItemId = sheet.catalogItemId; // a sheet is not a fastener
    const wrong = new FastenerTool(h.env());
    expect(wrong.prompt()).toContain('Choose a screw');
    expect(wrong.click(hitFrom(h, sheet, 1, 1))?.error).toContain('Choose a screw');
    h.state.activeItemId = null;
    expect(new FastenerTool(h.env()).click(h.point(0, 0))?.error).toContain('Choose');
  });
  it('four screws, each undoable', () => {
    const { h, sheet } = withSheet();
    const tool = new FastenerTool(h.env());
    for (const [x, y] of [
      [100, 100],
      [1100, 100],
      [100, 2300],
      [1100, 2300],
    ] as const)
      h.run(tool.click(hitFrom(h, sheet, x, y)));
    expect(Object.keys(h.doc().parts)).toHaveLength(5);
    h.bus.undo();
    expect(Object.keys(h.doc().parts)).toHaveLength(4);
  });
  it('typing is not meaningful here', () => {
    const { h } = withSheet();
    const tool = new FastenerTool(h.env());
    expect(tool.numeric({ kind: 'length', mm: 5 })?.error).toContain('Click');
    expect(tool.expects()).toBeNull();
  });
});
