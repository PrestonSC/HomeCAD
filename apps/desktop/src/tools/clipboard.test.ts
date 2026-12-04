import { describe, expect, it } from 'vitest';
import { PASTE_STEP, pasteStep, setClip, takeClip } from './clipboard';
import { PlaceTool } from './place-tool';
import { harness, seedItem } from './test-env';

function withBoard() {
  const h = harness();
  h.state.activeItemId = seedItem(
    h,
    ((i: { kind: string; nominal?: string }) =>
      i.kind === 'linear' && i.nominal === '2x4') as never,
  ).id;
  const place = new PlaceTool(h.env());
  place.click(h.point(0, 0));
  h.run(place.click(h.point(1000, 0)));
  const id = Object.keys(h.doc().parts)[0]!;
  h.state.selection = [{ kind: 'part', id }];
  return { h, id };
}

describe('copy and paste', () => {
  it('nothing selected, nothing copied', () => {
    expect(takeClip(harness().env())).toBeNull();
  });

  it('pastes with its middle on the pointer and never changes the height', () => {
    const { h, id } = withBoard();
    const clip = takeClip(h.env())!;
    expect(clip.parts).toHaveLength(1);
    const z = h.doc().parts[id]!.transform.position.z;
    const step = h.run(pasteStep(h.env(), clip, { x: 5000, y: 3000 }))!;
    expect(step.error).toBeUndefined();
    const copy = Object.values(h.doc().parts).find((p) => p.id !== id)!;
    expect(copy.transform.position.z).toBeCloseTo(z, 6);
    // the board ran from x 0 to 1000: its middle (500, ~0) went to (5000, 3000)
    expect(copy.transform.position.x - h.doc().parts[id]!.transform.position.x).toBeCloseTo(
      5000 - clip.centre.x,
      3,
    );
    expect(copy.transform.position.y - h.doc().parts[id]!.transform.position.y).toBeCloseTo(
      3000 - clip.centre.y,
      3,
    );
    expect(Object.keys(h.doc().parts)).toHaveLength(2);
    expect(step.select).toEqual([{ kind: 'part', id: copy.id }]);
    expect(h.bus.undoLabel()).toMatch(/^Paste/);
  });

  it('with no pointer it steps aside, a little further each time, at the same height', () => {
    const { h, id } = withBoard();
    const clip = takeClip(h.env())!;
    const at = h.doc().parts[id]!.transform.position;
    h.run(pasteStep(h.env(), clip, null));
    h.run(pasteStep(h.env(), clip, null));
    const copies = Object.values(h.doc().parts).filter((p) => p.id !== id);
    expect(copies).toHaveLength(2);
    const xs = copies.map((p) => p.transform.position.x - at.x).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(PASTE_STEP, 3);
    expect(xs[1]).toBeCloseTo(PASTE_STEP * 2, 3);
    for (const c of copies) expect(c.transform.position.z).toBeCloseTo(at.z, 6);
  });

  it('a paste almost on top of the original steps aside instead of hiding under it', () => {
    const { h, id } = withBoard();
    const clip = takeClip(h.env())!;
    h.run(pasteStep(h.env(), clip, { x: clip.centre.x + 5, y: clip.centre.y }));
    const copy = Object.values(h.doc().parts).find((p) => p.id !== id)!;
    expect(
      Math.hypot(
        copy.transform.position.x - h.doc().parts[id]!.transform.position.x,
        copy.transform.position.y - h.doc().parts[id]!.transform.position.y,
      ),
    ).toBeGreaterThan(100);
  });

  it('pastes what was taken even after the original is deleted', () => {
    const { h, id } = withBoard();
    const clip = takeClip(h.env())!;
    h.run({ commands: [{ type: 'part.delete', payload: { ids: [id] } } as never], label: 'x' });
    expect(Object.keys(h.doc().parts)).toHaveLength(0);
    h.run(pasteStep(h.env(), clip, { x: 2000, y: 2000 }));
    expect(Object.keys(h.doc().parts)).toHaveLength(1);
  });
});
