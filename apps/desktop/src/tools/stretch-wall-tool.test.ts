import { describe, expect, it } from 'vitest';
import { harness } from './test-env';
import { StretchWallTool } from './stretch-wall-tool';

const wall = (h: ReturnType<typeof harness>, id: string, x: number, y: number, yaw: number) =>
  h.run({
    commands: [
      {
        type: 'assembly.create',
        payload: {
          assembly: {
            id,
            type: 'wall',
            name: `Wall ${id.slice(-1)}`,
            typeVersion: 1,
            phaseCreatedId: h.doc().settings.currentPhaseId,
            host: { kind: 'site' },
            placement: {
              position: { x, y, z: 0 },
              rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
            },
            params: {
              length: 4000,
              ends: { start: { kind: 'free' }, end: { kind: 'free' } },
              tees: [],
            },
            relations: [],
            overrides: {},
          },
        },
      },
    ],
  } as never);
const A = '00000000000000000000000001';
const B = '00000000000000000000000002';

describe('stretching a wall end', () => {
  it('needs one wall selected', () => {
    const h = harness();
    expect(new StretchWallTool(h.env()).prompt()).toContain('select one wall');
  });
  it('moves the end nearest the click and leaves the other end where it is', () => {
    const h = harness();
    wall(h, A, 0, 0, 0);
    h.state.selection = [{ kind: 'assembly', id: A }];
    const t = new StretchWallTool(h.env());
    t.click(h.point(3900, 100)); // near the end
    h.run(t.click(h.point(5000, 3000)));
    const w = h.doc().assemblies[A]!;
    expect(w.placement.position.x).toBeCloseTo(0);
    expect((w.params as { length: number }).length).toBeCloseTo(Math.hypot(5000, 3000), 2);
    expect(
      Math.atan2(
        2 * w.placement.rotation.z * w.placement.rotation.w,
        1 - 2 * w.placement.rotation.z ** 2,
      ),
    ).toBeCloseTo(Math.atan2(3000, 5000), 3);
  });
  it('stretching the start moves the wall start and keeps its end', () => {
    const h = harness();
    wall(h, A, 0, 0, 0);
    h.state.selection = [{ kind: 'assembly', id: A }];
    const t = new StretchWallTool(h.env());
    t.click(h.point(100, 0));
    h.run(t.click(h.point(-1000, 0)));
    const w = h.doc().assemblies[A]!;
    expect(w.placement.position.x).toBeCloseTo(-1000);
    expect((w.params as { length: number }).length).toBeCloseTo(5000);
  });
  it('joins the stretched end to a wall it now reaches', () => {
    const h = harness();
    wall(h, A, 0, 0, 0);
    wall(h, B, 6000, -1000, Math.PI / 2); // runs up along x = 6000
    h.state.selection = [{ kind: 'assembly', id: A }];
    const t = new StretchWallTool(h.env());
    t.click(h.point(3900, 0));
    h.run(t.click(h.point(6000, 0)));
    const a = h.doc().assemblies[A]!.params as { ends: { end: { kind: string; meets?: string } } };
    expect(a.ends.end.kind).toBe('butt');
    expect(a.ends.end.meets).toBe(B);
  });
  it('refuses a wall shorter than a foot', () => {
    const h = harness();
    wall(h, A, 0, 0, 0);
    h.state.selection = [{ kind: 'assembly', id: A }];
    const t = new StretchWallTool(h.env());
    t.click(h.point(3900, 0));
    expect(t.click(h.point(100, 0))?.error).toContain('Too short');
  });
});
