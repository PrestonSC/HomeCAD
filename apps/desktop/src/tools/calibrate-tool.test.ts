import { describe, expect, it } from 'vitest';
import { CalibrateTool } from './calibrate-tool';
import { harness } from './test-env';

const FT = 304.8;

function withUnderlay() {
  const h = harness();
  const id = h.env().ids();
  h.run({
    commands: [
      {
        type: 'underlay.add',
        payload: {
          underlay: {
            id,
            kind: 'image',
            assetPath: 'assets/x.png',
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            scale: 10,
            opacity: 0.6,
            locked: false,
          },
        },
      },
    ],
    error: null,
  } as never);
  return { h, id };
}

describe('calibrate tool', () => {
  it('two clicks and a distance rescale the picture so that distance is true, in one undo step', () => {
    const { h, id } = withUnderlay();
    const t = new CalibrateTool(h.env(), id);
    expect(t.expects()).toBeNull();
    t.click(h.point(0, 0));
    t.click(h.point(50 * FT, 0)); // measures 50 ft at the current scale
    expect(t.expects()).toBe('length');
    const step = t.numeric({ kind: 'length', mm: 100 * FT })!;
    expect(step.done).toBe(true);
    h.run(step);
    expect(h.doc().site.underlays[0]!.scale).toBeCloseTo(20, 9); // twice as big
    h.bus.undo();
    expect(h.doc().site.underlays[0]!.scale).toBe(10);
  });

  it('refuses a second click on the first, and a distance before the clicks', () => {
    const { h, id } = withUnderlay();
    const t = new CalibrateTool(h.env(), id);
    expect(t.numeric({ kind: 'length', mm: 1000 })!.error).toMatch(/Click the two places/);
    t.click(h.point(100, 100));
    expect(t.click(h.point(100, 100))!.error).toMatch(/second place/);
  });

  it('Escape steps back, then leaves', () => {
    const { h, id } = withUnderlay();
    const t = new CalibrateTool(h.env(), id);
    t.click(h.point(0, 0));
    expect(t.cancel()).toBe(false);
    expect(t.cancel()).toBe(true);
  });
});
