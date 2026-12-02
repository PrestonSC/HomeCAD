import { describe, expect, it } from 'vitest';
import { AssemblyTool } from './assembly-tool';
import { harness } from './test-env';

const IN = 25.4;

function deckHarness() {
  const h = harness({ generated: true });
  const d = new AssemblyTool(h.env(), 'deck');
  d.click(h.point(0, 0));
  h.run(d.click(h.point(16 * 12 * IN, 12 * 12 * IN)));
  const deck = Object.values(h.doc().assemblies).find((a) => a.type === 'deck')!;
  h.state.selection = [{ kind: 'assembly', id: deck.id }];
  return { h, deck };
}

describe('stairs on a deck', () => {
  it('one click near the open edge puts stairs there, going down from the deck', () => {
    const { h } = deckHarness();
    const s = new AssemblyTool(h.env(), 'stair');
    h.run(s.click(h.point(16 * 12 * IN + 120, 6 * 12 * IN + 40)));
    const stairs = Object.values(h.doc().assemblies).filter((a) => a.type === 'stair');
    expect(stairs).toHaveLength(1);
    expect(Number(stairs[0]!.params['totalRise'])).toBeGreaterThan(300);
  });

  it('keeps the connectors inside the rim joist depth', () => {
    const { h } = deckHarness();
    const s = new AssemblyTool(h.env(), 'stair');
    h.run(s.click(h.point(16 * 12 * IN + 120, 6 * 12 * IN + 40)));
    const env = h.env();
    const stair = Object.values(h.doc().assemblies).find((a) => a.type === 'stair')!;
    const conns = [...env.parts.values()].filter(
      (p) => p.assemblyId === stair.id && p.drawn && /connectors/.test(p.id),
    );
    expect(conns.length).toBeGreaterThan(0);
    for (const c of conns) expect(c.bbox.max.z).toBeLessThanOrEqual(stairTop(h, stair.id) + 1);
  });
});

describe('railing snaps to a deck', () => {
  it('a point drawn near a corner jumps to the corner', () => {
    const { h } = deckHarness();
    const r = new AssemblyTool(h.env(), 'railing');
    r.pointerMove(h.point(16 * 12 * IN + 200, 100));
    expect(r.anchor()).toBeNull();
    r.click(h.point(16 * 12 * IN + 200, 100));
    const a = r.anchor()!;
    expect(a.x).toBeCloseTo(16 * 12 * IN, 0);
    expect(a.y).toBeCloseTo(0, 0);
  });
});

describe('railing on a deck', () => {
  it('two points along an edge make a railing hosted on the deck, posts on the rim', () => {
    const { h, deck } = deckHarness();
    const r = new AssemblyTool(h.env(), 'railing');
    r.click(h.point(100, 12 * 12 * IN - 80));
    r.click(h.point(16 * 12 * IN - 90, 12 * 12 * IN - 60));
    h.run(r.confirm());
    const rail = Object.values(h.doc().assemblies).find((a) => a.type === 'railing')!;
    expect(rail.host).toMatchObject({ assemblyId: deck.id });
    const path = rail.params['path'] as Array<{ x: number; y: number; z: number }>;
    expect(path).toHaveLength(2);
    // the corners of the deck, set in by the rim
    expect(path[0]!.x).toBeLessThan(200);
    expect(path[1]!.x).toBeGreaterThan(16 * 12 * IN - 200);
    expect(path[0]!.z).toBeCloseTo(Number(deck.params['height']), 3);
  });
});

describe('a railing round a deck with stairs', () => {
  it('leaves the side the stairs arrive on open, over their width', () => {
    const { h, deck } = deckHarness();
    const s = new AssemblyTool(h.env(), 'stair');
    h.run(s.click(h.point(16 * 12 * IN + 120, 6 * 12 * IN)));
    const stair = Object.values(h.doc().assemblies).find((a) => a.type === 'stair')!;
    const sp = [...h.env().parts.values()].filter((p) => p.assemblyId === stair.id && p.drawn);
    const y0 = Math.min(...sp.map((p) => p.bbox.min.y));
    const y1 = Math.max(...sp.map((p) => p.bbox.max.y));
    const r = new AssemblyTool(h.env(), 'railing');
    h.run(r.railingRound(deck.id));
    const rails = Object.values(h.doc().assemblies).filter((a) => a.type === 'railing');
    expect(rails.length).toBeGreaterThanOrEqual(2);
    for (const rail of rails)
      for (const q of rail.params['path'] as Array<{ x: number; y: number }>)
        if (q.x > 16 * 12 * IN - 200) expect(q.y <= y0 + 40 || q.y >= y1 - 40).toBe(true);
  });
});

describe('railing ghost', () => {
  it('shows a post at the cursor, then posts and railing between points', () => {
    const { h } = deckHarness();
    const r = new AssemblyTool(h.env(), 'railing');
    r.pointerMove(h.point(2000, 3600));
    expect(r.preview().boxes).toHaveLength(1);
    r.click(h.point(2000, 3600));
    r.pointerMove(h.point(4000, 3600));
    const pv = r.preview();
    expect(pv.boxes).toHaveLength(2);
    expect(pv.lines.length).toBeGreaterThan(10);
  });
});

function stairTop(h: ReturnType<typeof harness>, id: string): number {
  return Math.max(
    ...[...h.env().parts.values()]
      .filter((p) => p.assemblyId === id && p.drawn)
      .map((p) => p.bbox.max.z),
  );
}
