import { describe, expect, it } from 'vitest';
import { SpotTool } from './spot-tool';
import { harness } from './test-env';

describe('spot elevation tool', () => {
  it('click, type a height, repeat, Enter makes a surveyed terrain (one undo step)', () => {
    const h = harness();
    const t = new SpotTool(h.env());
    expect(t.prompt()).toMatch(/Click a place/);
    for (const [x, y, z] of [
      [0, 0, 100],
      [1000, 0, 120],
      [0, 1000, 90],
    ] as const) {
      t.click(h.point(x, y));
      expect(t.expects()).toBe('length');
      expect(t.numeric({ kind: 'length', mm: z })).toBeUndefined();
    }
    expect(h.run(t.confirm())!.done).toBe(true);
    const terrain = h.doc().site.terrain;
    expect(terrain.kind).toBe('tin');
    expect(terrain.kind === 'tin' && terrain.points).toEqual([
      { x: 0, y: 0, z: 100 },
      { x: 1000, y: 0, z: 120 },
      { x: 0, y: 1000, z: 90 },
    ]);
    h.bus.undo();
    expect(h.doc().site.terrain.kind).toBe('flat');
  });
  it('adds to a survey that is already there', () => {
    const h = harness();
    h.bus.dispatch({
      type: 'site.update',
      payload: {
        terrain: {
          kind: 'tin',
          points: [
            { x: 0, y: 0, z: 0 },
            { x: 1, y: 0, z: 0 },
            { x: 0, y: 1, z: 0 },
          ],
        },
      },
    });
    const t = new SpotTool(h.env());
    t.numeric({ kind: 'point', relative: false, values: [5, 5, 7] });
    h.run(t.confirm());
    const terrain = h.doc().site.terrain;
    expect(terrain.kind === 'tin' && terrain.points).toHaveLength(4);
  });
  it('fewer than three points is refused, with nothing collected too', () => {
    const h = harness();
    const t = new SpotTool(h.env());
    t.numeric({ kind: 'point', relative: false, values: [0, 0, 5] });
    t.numeric({ kind: 'point', relative: false, values: [1, 1, 6] });
    expect(t.confirm()!.error).toMatch(/at least 3/);
    expect(new SpotTool(h.env()).confirm()!.error).toMatch(/Click a place/);
  });
  it('Escape clears what was collected, then leaves; a length with no place is refused', () => {
    const h = harness();
    const t = new SpotTool(h.env());
    t.click(h.point(0, 0));
    expect(t.cancel()).toBe(false);
    expect(t.cancel()).toBe(true);
    expect(t.numeric({ kind: 'length', mm: 5 })!.error).toBeDefined();
  });
});
