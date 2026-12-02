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

function stairTop(h: ReturnType<typeof harness>, id: string): number {
  return Math.max(
    ...[...h.env().parts.values()]
      .filter((p) => p.assemblyId === id && p.drawn)
      .map((p) => p.bbox.max.z),
  );
}
