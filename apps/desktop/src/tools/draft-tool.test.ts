import { describe, expect, it } from 'vitest';
import { DraftTool } from './draft-tool';
import { harness } from './test-env';

describe('draft tools', () => {
  it('a line: click points, Enter makes a leader without text, one undo step', () => {
    const h = harness();
    const t = new DraftTool(h.env(), 'draft-line');
    t.click(h.point(0, 0));
    t.click(h.point(1000, 0));
    t.click(h.point(1000, 500));
    expect(h.run(t.confirm())!.done).toBe(true);
    const a = Object.values(h.doc().annotations);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: 'leader' });
    expect(a[0]!.points).toHaveLength(3);
    expect(a[0]!.text).toBeUndefined();
    h.bus.undo();
    expect(Object.keys(h.doc().annotations)).toHaveLength(0);
  });

  it('a line needs two points, and a region three', () => {
    const h = harness();
    const line = new DraftTool(h.env(), 'draft-line');
    line.click(h.point(0, 0));
    expect(line.confirm()).toMatchObject({ error: expect.stringMatching(/2 points/) });
    const region = new DraftTool(h.env(), 'draft-region');
    region.click(h.point(0, 0));
    region.click(h.point(100, 0));
    expect(region.confirm()).toMatchObject({ error: expect.stringMatching(/3 corners/) });
  });

  it('a region keeps its outline and a hatch', () => {
    const h = harness();
    const t = new DraftTool(h.env(), 'draft-region');
    for (const [x, y] of [
      [0, 0],
      [2000, 0],
      [2000, 1000],
      [0, 1000],
    ] as const)
      t.click(h.point(x, y));
    h.run(t.confirm());
    const a = Object.values(h.doc().annotations)[0]!;
    expect(a.kind).toBe('region');
    expect(a.polygon!.outer).toHaveLength(4);
    expect(a.hatch).toBe('concrete');
  });

  it('a note is made by one click, and the same spot twice is ignored', () => {
    const h = harness();
    const note = new DraftTool(h.env(), 'draft-text');
    expect(h.run(note.click(h.point(300, 400)))!.done).toBe(true);
    expect(Object.values(h.doc().annotations)[0]).toMatchObject({
      kind: 'text',
      text: 'Note',
      position: { x: 300, y: 400 },
    });
    const line = new DraftTool(h.env(), 'draft-line');
    line.click(h.point(5, 5));
    line.click(h.point(5, 5));
    expect(line.preview().markers).toHaveLength(1);
  });

  it('a typed point is accepted, and Escape steps back then leaves', () => {
    const h = harness();
    const t = new DraftTool(h.env(), 'draft-line');
    t.numeric({ kind: 'point', values: [100, 200] } as never);
    expect(t.anchor()).toMatchObject({ x: 100, y: 200 });
    expect(t.cancel()).toBe(false);
    expect(t.cancel()).toBe(true);
  });
});
