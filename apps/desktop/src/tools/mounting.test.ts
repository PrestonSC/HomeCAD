import { describe, expect, it } from 'vitest';
import { PlaceTool } from './place-tool';
import { SpeakerLayoutTool } from './speaker-layout-tool';
import { layoutSpots, mountOf, rayToRing, wallHeightOf } from './mounting';
import { harness } from './test-env';
import { AssemblyTool } from './assembly-tool';

const IN = 25.4;
const item = (h: ReturnType<typeof harness>, id: string) => h.env().resolver.get(id)!;

describe('what fixes to a wall or a ceiling', () => {
  const h = harness();
  it('sorts lights, speakers and screens by how they are fixed', () => {
    expect(mountOf(item(h, 'electrical.light.chandelier-tiered-24-black'))).toEqual({
      mode: 'ceiling',
    });
    expect(mountOf(item(h, 'electrical.light.flush-disc-12-white'))).toEqual({ mode: 'ceiling' });
    expect(mountOf(item(h, 'electrical.alarm.smoke-photo'))).toEqual({ mode: 'ceiling' });
    expect(mountOf(item(h, 'electrical.alarm.co-plugin'))).toEqual({ mode: 'wall' });
    expect(mountOf(item(h, 'electrical.light.sconce-bar-3-black'))).toEqual({ mode: 'wall' });
    expect(mountOf(item(h, 'audio.inceiling-8'))).toEqual({ mode: 'ceiling' });
    expect(mountOf(item(h, 'audio.inwall-lcr'))).toEqual({ mode: 'wall' });
    expect(mountOf(item(h, 'audio.tower-black'))).toBeNull();
    expect(mountOf(item(h, 'appliance.tv-75-wall'))).toEqual({ mode: 'wall' });
    expect(mountOf(item(h, 'appliance.tv-75'))).toBeNull();
    expect(mountOf(item(h, 'video.projector-ceiling'))).toEqual({ mode: 'ceiling' });
    expect(mountOf(item(h, 'video.projector-shelf'))).toBeNull();
  });

  it('has usual heights: a vanity bar above a mirror, a TV centred at eye level', () => {
    expect(wallHeightOf(item(h, 'electrical.light.sconce-bar-3-black'))).toBe(1850);
    const tv = item(h, 'appliance.tv-110-wall');
    expect(wallHeightOf(tv) + tv.unit!.size.z / 2).toBeCloseTo(1450, 0);
  });
});

describe('placing a mounted item', () => {
  const room = () => {
    const h = harness({ generated: true });
    const w = new AssemblyTool(h.env(), 'wall');
    w.click(h.point(0, 0));
    w.click(h.point(5000, 0));
    h.run(w.confirm());
    const id = Object.values(h.doc().assemblies)[0]!.id;
    return { h, id };
  };
  const hit = (
    h: ReturnType<typeof harness>,
    id: string,
    x: number,
    z: number,
    ny: number,
    nz = 0,
  ) => ({
    ...h.point(x, 0),
    hit: {
      part: { id: `${id}#studs/field/1` } as never,
      point: { x, y: 0, z },
      normal: { x: 0, y: ny, z: nz },
      face: 'front' as never,
    },
  });

  it('a sconce fixes to the wall at its usual height, back to the wall, facing out', () => {
    const { h, id } = room();
    h.state.activeItemId = 'electrical.light.sconce-candle-black';
    const tool = new PlaceTool(h.env());
    expect(tool.wantsHit()).toBe(true);
    h.run(tool.click(hit(h, id, 2000, 900, 1)));
    const a = Object.values(h.doc().assemblies).find((x) => x.type === 'furnishing')!;
    expect(a.placement.position.z).toBeCloseTo(1500, 0);
    expect(a.placement.position.y).toBeGreaterThan(0); // half its depth out from the face
    expect(a.placement.rotation.z).toBeCloseTo(0, 5); // faces +y
  });

  it('Alt puts it at the height clicked, and a click off a wall says what to click', () => {
    const { h, id } = room();
    h.state.activeItemId = 'electrical.light.sconce-candle-black';
    const tool = new PlaceTool(h.env());
    h.run(tool.click({ ...hit(h, id, 2000, 1234, 1), alt: true }));
    const a = Object.values(h.doc().assemblies).find((x) => x.type === 'furnishing')!;
    expect(a.placement.position.z).toBeCloseTo(1234, 0);
    expect(tool.click(h.point(100, 100))?.error).toMatch(/face of a wall/);
  });

  it('a chandelier hangs from the underside of a ceiling', () => {
    const { h, id } = room();
    h.state.activeItemId = 'electrical.light.chandelier-tiered-24-black';
    const tool = new PlaceTool(h.env());
    h.run(tool.click(hit(h, id, 2000, 2400, 0, -1)));
    const a = Object.values(h.doc().assemblies).find((x) => x.type === 'furnishing')!;
    const size = item(h, 'electrical.light.chandelier-tiered-24-black').unit!.size;
    expect(a.placement.position.z).toBeCloseTo(2400 - size.z, 0);
    expect(tool.click(hit(h, id, 2000, 900, 1))?.error).toMatch(/ceiling/);
  });
});

describe('surround speaker layouts', () => {
  it('5.1 has fronts at 0 and ±30 degrees and sides near 110; 7.1.4 adds rears and four heights', () => {
    const az = (l: '5.1' | '7.1.4') =>
      layoutSpots(l)
        .map((s) => s.azimuth)
        .sort((a, b) => a - b);
    expect(az('5.1')).toContain(30);
    expect(az('5.1')).toContain(-110);
    expect(layoutSpots('7.1.4').filter((s) => s.role === 'top')).toHaveLength(4);
    expect(layoutSpots('7.1.4').filter((s) => s.role === 'rear')).toHaveLength(2);
  });

  it('a ray meets the edge of a ring', () => {
    const ring = [
      { x: 0, y: 0 },
      { x: 5000, y: 0 },
      { x: 5000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    expect(rayToRing(ring, { x: 2500, y: 2000 }, { x: 0, y: 1 })).toBeCloseTo(2000, 3);
    expect(rayToRing(ring, { x: 2500, y: 2000 }, { x: 1, y: 0 })).toBeCloseTo(2500, 3);
  });

  it('the tool puts every speaker inside a walled room, facing the listener', () => {
    const h = harness({ generated: true });
    const w = new AssemblyTool(h.env(), 'wall');
    for (const [x, y] of [
      [0, 0],
      [5000, 0],
      [5000, 4000],
      [0, 4000],
      [0, 0],
    ] as const)
      h.run(w.click(h.point(x, y)));
    h.run(w.confirm());
    const tool = new SpeakerLayoutTool(h.env(), '7.1.4');
    tool.click(h.point(2500, 1000));
    const step = tool.click(h.point(2500, 3900));
    expect(step?.error).toBeUndefined();
    h.run(step);
    const made = Object.values(h.doc().assemblies).filter((a) => a.type === 'furnishing');
    expect(made.length).toBe(4 + 2 + 2 + 4);
    for (const a of made) {
      expect(a.placement.position.x).toBeGreaterThan(0);
      expect(a.placement.position.x).toBeLessThan(5000);
      expect(a.placement.position.y).toBeGreaterThan(0);
      expect(a.placement.position.y).toBeLessThan(4000);
    }
    const centre = made.find((a) => (a.params as { item: string }).item === 'audio.center-black')!;
    expect(centre.placement.position.y).toBeGreaterThan(3000); // at the front wall
    expect(centre.placement.position.z).toBeCloseTo(0, 0);
    void IN;
  });
});
