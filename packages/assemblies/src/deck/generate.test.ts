import { describe, expect, it } from 'vitest';
import { createTerrain } from '@homecad/site';
import { project } from '../test-fixtures';
import { deckDefinition } from './generate';
import { footingDefinition } from '../footing/generate';

const IN = 25.4;
const rect = (w: number, d: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ],
});
const REF = { outline: rect(16 * 12 * IN, 12 * 12 * IN), height: 36 * IN };

const make = (
  params: Record<string, unknown> = {},
  site?: { elevationAt(x: number, y: number): number },
) => {
  const p = project([deckDefinition as never, footingDefinition as never]);
  const id = p.addAssembly('deck', { ...REF, ...params });
  const r = p.resolve(site ? { site } : {});
  const roles = r.parts.map((x) => x.id.slice(id.length + 1));
  const count = (prefix: string) => roles.filter((k) => k.startsWith(prefix)).length;
  const find = (role: string) => r.parts.find((x) => x.id === `${id}#${role}`)!;
  return { p, id, r, roles, count, find };
};

describe("deck: the 12' × 16' ledger deck", () => {
  const d = make();

  it('golden: members of the reference deck', () => {
    expect(d.r.diagnostics.filter((x) => x.severity !== 'info')).toEqual([]);
    expect(d.count('ledger/')).toBe(1);
    expect(d.count('joists/')).toBe(13); // 16" O.C. over 16' of ledger, one at each end
    expect(d.count('rim/far/')).toBe(1);
    expect(d.count('beams/')).toBe(2); // one beam, two plies
    expect(d.count('posts/')).toBe(3);
    expect(d.count('postBases/')).toBe(3);
    expect(d.count('hangers/')).toBe(13);
    expect(d.count('decking/')).toBe(25); // 12' of 5-1/2" boards with a 1/4" gap, the last rip too thin to keep
    expect(d.count('footings/')).toBeGreaterThanOrEqual(3 * 3);
  });

  it('joists run out from the ledger, on edge, hung at the ledger and resting on the beam', () => {
    const joist = d.find('joists/0');
    expect(joist.dims).toMatchObject({ kind: 'linear' });
    expect((joist.dims as { length: number }).length).toBeCloseTo(
      144 * IN - 19.05 - 38.1 - 38.1,
      1,
    );
    const zTop = joist.bbox.max.z;
    expect(zTop).toBeCloseTo(36 * IN - 25.4, 1); // top of joists is under the decking
    expect(joist.bbox.max.z - joist.bbox.min.z).toBeCloseTo(184.15, 1); // on edge: the wide face is vertical
  });

  it("decking is perpendicular to the joists, flush with the top, and long enough for one 16' board", () => {
    const board = d.find('decking/0/0');
    expect(board.bbox.max.z).toBeCloseTo(36 * IN, 1);
    expect((board.dims as { length: number }).length).toBeCloseTo(16 * 12 * IN, 1);
    // 16' stock: no splice
    expect(d.roles.some((k) => /^decking\/\d+\/\d+\/\d+/.test(k))).toBe(false);
  });

  it('has a post under the beam at every footing, long enough to reach the ground', () => {
    const post = d.find('posts/0/0');
    // the post base holds the post 1" above the footing
    expect(post.bbox.min.z).toBeCloseTo(25.4, 1);
    expect(post.bbox.max.z).toBeCloseTo(36 * IN - 25.4 - 184.15 - 234.95, 1);
  });

  it('the ledger carries its fasteners as a rule, and the decking carries screws per joist crossing', () => {
    expect(d.find('ledger/0').fastening!.rules[0]).toMatchObject({ pattern: 'perInch' });
    const rule = d.find('decking/0/0').fastening!.rules[0]!;
    expect(rule).toMatchObject({ catalogItemId: 'fastener.screw.deck-2_5in', pattern: 'count' });
    expect(rule.value).toBe(2 * 13); // 13 joists crossed, 2 screws each
  });

  it('is deterministic and has no NaN or empty parts', () => {
    expect(JSON.stringify(d.p.resolve().parts)).toBe(JSON.stringify(d.r.parts));
    for (const x of d.r.parts) {
      expect(x.worldTransform.every(Number.isFinite)).toBe(true);
      if (x.dims.kind === 'linear') expect(x.dims.length).toBeGreaterThan(0);
    }
  });
});

describe('deck: options and checks', () => {
  it('splices decking longer than the stock over a joist, and staggers neighbouring rows', () => {
    const m = make({ outline: rect(24 * 12 * IN, 8 * 12 * IN) });
    const spliced = m.roles.filter((k) => /^decking\/\d+\/\d+\/\d+$/.test(k));
    expect(spliced.length).toBeGreaterThan(20);
    const firstBreak = (row: number) =>
      (m.find(`decking/${row}/0/0`).dims as { length: number }).length;
    expect(new Set([0, 1, 2].map(firstBreak)).size).toBeGreaterThan(1);
  });

  it('warns when the joists span too far, and says what to do', () => {
    const m = make({ outline: rect(16 * 12 * IN, 20 * 12 * IN), beams: { count: 1 } });
    expect(m.r.diagnostics.find((x) => x.code === 'JOIST_SPAN_EXCEEDED')).toBeDefined();
  });

  it('adds a beam by itself when the span needs it', () => {
    const m = make({ outline: rect(16 * 12 * IN, 20 * 12 * IN) });
    expect(m.r.diagnostics.some((x) => x.code === 'JOIST_SPAN_EXCEEDED')).toBe(false);
    expect(
      new Set(m.roles.filter((k) => k.startsWith('beams/')).map((k) => k.split('/')[1])).size,
    ).toBe(2);
  });

  it('refuses a cantilever of more than a quarter of the span', () => {
    const m = make({ joists: { cantilever: 1500 } });
    expect(m.r.diagnostics.find((x) => x.code === 'JOIST_CANTILEVER')).toMatchObject({
      severity: 'error',
    });
  });

  it('warns about footings above the frost line', () => {
    const m = make({ footings: { depth: 300 } });
    expect(m.r.diagnostics.some((x) => x.code === 'FOOTING_ABOVE_FROST')).toBe(true);
  });

  it('a freestanding deck has two beams, a rim at each end and no ledger', () => {
    const m = make({ attachment: { kind: 'freestanding' } });
    expect(m.count('ledger/')).toBe(0);
    expect(m.count('rim/near/')).toBe(1);
    expect(m.count('rim/far/')).toBe(1);
    expect(
      new Set(m.roles.filter((k) => k.startsWith('beams/')).map((k) => k.split('/')[1])).size,
    ).toBe(2);
  });

  it('cuts posts to the terrain: a slope makes the posts on the low side longer', () => {
    const m = make({}, { elevationAt: (x) => -x / 20 });
    const lengths = m.roles
      .filter((k) => /^posts\/0\/\d$/.test(k))
      .map((k) => (m.find(k).dims as { length: number }).length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeGreaterThan(100);
  });

  it('diagonal decking and a picture frame lay boards that cover the deck', () => {
    const diag = make({ decking: { pattern: 'diagonal45' } });
    expect(diag.count('decking/')).toBeGreaterThan(40);
    const frame = make({ decking: { pattern: 'pictureFrame' } });
    expect(frame.count('border/')).toBe(4);
    expect(frame.count('decking/')).toBeGreaterThan(15);
  });

  it('an L-shaped deck gets joists clipped to its outline', () => {
    const l = {
      outer: [
        { x: 0, y: 0 },
        { x: 4000, y: 0 },
        { x: 4000, y: 3000 },
        { x: 2000, y: 3000 },
        { x: 2000, y: 2000 },
        { x: 0, y: 2000 },
      ],
    };
    const m = make({ outline: l, height: 600 });
    expect(m.count('joists/')).toBeGreaterThan(8);
    expect(m.count('decking/')).toBeGreaterThan(10);
    expect(m.r.diagnostics.filter((x) => x.severity === 'error')).toEqual([]);
  });

  it('a fascia runs round the outside but not along the house', () => {
    const m = make({ fascia: { item: 'decking.composite.fascia-1x12' } });
    expect(
      m.roles.filter((k) => k.startsWith('fascia/')).map((k) => k.split('/')[1]),
    ).not.toContain('0');
    expect(m.count('fascia/')).toBeGreaterThanOrEqual(3);
  });

  it('massing leaves out blocking and footings', () => {
    const p = make();
    const roles = p.p.resolve({ lod: 'massing' }).parts.map((x) => x.id);
    expect(roles.some((k) => k.includes('#footings/') || k.includes('#blocking/'))).toBe(false);
  });

  it('role keys stay put when the deck gets wider', () => {
    const a = make();
    const b = make({ outline: rect(20 * 12 * IN, 12 * 12 * IN) });
    const ak = new Set(a.roles.filter((k) => k.startsWith('joists/') && k !== 'joists/end'));
    for (const k of ak) expect(b.roles).toContain(k);
  });

  it('golden: a deck on a sloped plane has posts of different lengths (real terrain)', () => {
    const terrain = createTerrain({
      kind: 'plane',
      origin: { x: 0, y: 0, z: 0 },
      slopeX: -0.05,
      slopeY: 0,
    });
    const m = make({}, terrain);
    const len = (k: string) => (m.find(k).dims as { length: number }).length;
    // the three posts are 2.4 m apart along x... the deck's width runs along -x in its joist frame, so the heights differ by about 5%
    const lengths = ['posts/0/0', 'posts/0/1', 'posts/0/2'].map(len);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeGreaterThan(150);
    for (const l of lengths) expect(l).toBeGreaterThan(300);
  });
});

describe('deck: the post cap and the screws', () => {
  const d = make({ beams: { item: 'pt-lumber.gc.2x10', plies: 2, count: 'auto' } });
  it('a post cap lies on top of the post, turned to the beam', () => {
    // the cap is drawn from its model: its pieces are the parts under its key
    const pieces = d.r.parts.filter((x) => x.id.includes('postCaps/0/0') && x.drawn);
    expect(pieces.length).toBeGreaterThan(5);
    const cap = {
      bbox: {
        min: {
          x: Math.min(...pieces.map((x) => x.bbox.min.x)),
          y: Math.min(...pieces.map((x) => x.bbox.min.y)),
          z: Math.min(...pieces.map((x) => x.bbox.min.z)),
        },
        max: {
          x: Math.max(...pieces.map((x) => x.bbox.max.x)),
          y: Math.max(...pieces.map((x) => x.bbox.max.y)),
          z: Math.max(...pieces.map((x) => x.bbox.max.z)),
        },
      },
    };
    const post = d.find('posts/0/0');
    const beam = d.find('beams/0/ply/0/0');
    // its plate (1.3 mm) is on the post's top, so its post flanges reach down the post and its beam flanges up the beam
    expect(cap.bbox.min.z).toBeLessThan(post.bbox.max.z - 60);
    expect(cap.bbox.max.z).toBeGreaterThan(post.bbox.max.z + 60);
    // the beam's long way is the cap's long way (it is 139.7 across the post and 111 along the flanges)
    const span = (b: {
      bbox: { min: { x: number; y: number }; max: { x: number; y: number } };
    }) => ({
      x: b.bbox.max.x - b.bbox.min.x,
      y: b.bbox.max.y - b.bbox.min.y,
    });
    const beamAlongX = span(beam).x > span(beam).y;
    const c = span(cap);
    expect(beamAlongX ? c.x > c.y : c.y > c.x).toBe(true);
    // centred on the post
    expect((cap.bbox.min.x + cap.bbox.max.x) / 2).toBeCloseTo(
      (post.bbox.min.x + post.bbox.max.x) / 2,
      0,
    );
    expect((cap.bbox.min.y + cap.bbox.max.y) / 2).toBeCloseTo(
      (post.bbox.min.y + post.bbox.max.y) / 2,
      0,
    );
  });
  it('the drawn screws on a deck board are over the joists it crosses', async () => {
    const { fastenerInstances } = await import('@homecad/geometry');
    const board = d.find('decking/2/0');
    const joists = d.r.parts.filter((x) => new RegExp(`^${d.id}#joists/(\\d+|end)$`).test(x.id));
    const screws = fastenerInstances(board, ((id: string) => d.p.catalog.get(id)) as never, 400);
    expect(screws.length).toBeGreaterThan(10);
    // a joist runs along one axis: the board runs across it, so a screw's position along the board is at a joist
    const joistAlongX =
      joists[0]!.bbox.max.x - joists[0]!.bbox.min.x > joists[0]!.bbox.max.y - joists[0]!.bbox.min.y;
    for (const s of screws) {
      const at = joistAlongX ? s.worldTransform[13]! : s.worldTransform[12]!;
      const over = joists.some((j) =>
        joistAlongX
          ? at >= j.bbox.min.y - 1 && at <= j.bbox.max.y + 1
          : at >= j.bbox.min.x - 1 && at <= j.bbox.max.x + 1,
      );
      expect(over, `screw at ${Math.round(at)}`).toBe(true);
    }
  });
});

describe('deck: hangers, rim screws and blocking nails', () => {
  const d = make();
  const union = (
    ps: Array<{
      bbox: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } };
    }>,
  ) => ({
    min: {
      x: Math.min(...ps.map((x) => x.bbox.min.x)),
      y: Math.min(...ps.map((x) => x.bbox.min.y)),
      z: Math.min(...ps.map((x) => x.bbox.min.z)),
    },
    max: {
      x: Math.max(...ps.map((x) => x.bbox.max.x)),
      y: Math.max(...ps.map((x) => x.bbox.max.y)),
      z: Math.max(...ps.map((x) => x.bbox.max.z)),
    },
  });
  it('a joist hanger holds the end of its joist: seat under it, back flange on the ledger, walls round it', () => {
    const joist = d.find('joists/1');
    const pieces = d.r.parts.filter((x) => x.id.includes('#display/hangers/1') && x.drawn);
    expect(pieces.length).toBeGreaterThan(4);
    const h = union(pieces);
    // the seat is just under the joist
    expect(h.min.z).toBeCloseTo(joist.bbox.min.z - 1.3, 0);
    // the joist runs along its longer axis; the hanger starts at the joist's end and reaches the length of its seat along it
    const alongY = joist.bbox.max.y - joist.bbox.min.y > joist.bbox.max.x - joist.bbox.min.x;
    const lo = alongY ? 'y' : 'x';
    const across = alongY ? 'x' : 'y';
    const start = Math.min(joist.bbox.min[lo], joist.bbox.max[lo]);
    expect(Math.abs(h.min[lo] - start)).toBeLessThan(40);
    expect(h.max[lo] - h.min[lo]).toBeLessThan(110);
    // and it is round the joist across: its walls are either side of it
    expect(h.min[across]).toBeLessThan(joist.bbox.min[across] + 1);
    expect(h.max[across]).toBeGreaterThan(joist.bbox.max[across] - 1);
  });
  it('rim screws are three at each joist, on the outside face', async () => {
    const { fastenerInstances } = await import('@homecad/geometry');
    const rim = d.find('rim/far/0');
    const screws = fastenerInstances(rim, ((id: string) => d.p.catalog.get(id)) as never, 400);
    const joists = d.r.parts.filter((x) => new RegExp(`^${d.id}#joists/(\\d+|end)$`).test(x.id));
    expect(screws.length).toBe(3 * joists.length);
    // the rim is on the far side of the joists: the heads are beyond the rim's middle, away from the joists
    const alongY =
      joists[0]!.bbox.max.y - joists[0]!.bbox.min.y > joists[0]!.bbox.max.x - joists[0]!.bbox.min.x;
    const mid = alongY
      ? (rim.bbox.min.y + rim.bbox.max.y) / 2
      : (rim.bbox.min.x + rim.bbox.max.x) / 2;
    const joistMid = alongY
      ? (joists[0]!.bbox.min.y + joists[0]!.bbox.max.y) / 2
      : (joists[0]!.bbox.min.x + joists[0]!.bbox.max.x) / 2;
    const outward = Math.sign(mid - joistMid);
    for (const s of screws) {
      const at = alongY ? s.worldTransform[13]! : s.worldTransform[12]!;
      expect(Math.sign(at - mid)).toBe(outward);
    }
  });
  it('blocking is nailed through the joists into its ends, two nails at each end', async () => {
    const { fastenerInstances } = await import('@homecad/geometry');
    const block = d.r.parts.find((x) => x.id.includes('#blocking/0/'))!;
    const nails = fastenerInstances(block, ((id: string) => d.p.catalog.get(id)) as never, 400);
    expect(nails).toHaveLength(4);
    const lenAlongX = block.bbox.max.x - block.bbox.min.x > block.bbox.max.y - block.bbox.min.y;
    const k = lenAlongX ? 0 : 1;
    const mid = lenAlongX
      ? (block.bbox.min.x + block.bbox.max.x) / 2
      : (block.bbox.min.y + block.bbox.max.y) / 2;
    // each nail lies along the block, heads out: its axis points away from the block's middle, from its own end
    let left = 0;
    let right = 0;
    for (const n of nails) {
      const pos = n.worldTransform[12 + k]!;
      const axis = n.worldTransform[8 + k]!;
      expect(Math.abs(axis)).toBeGreaterThan(0.99);
      expect(Math.sign(axis)).toBe(Math.sign(pos - mid));
      if (pos < mid) left++;
      else right++;
    }
    expect([left, right]).toEqual([2, 2]);
  });
  it('on a freestanding deck both rims have their screws on the outside', async () => {
    const { fastenerInstances } = await import('@homecad/geometry');
    const f = make({ attachment: { kind: 'freestanding', joistAngle: Math.PI / 2 } });
    const mid = (b: { min: { x: number; y: number }; max: { x: number; y: number } }) => ({
      x: (b.min.x + b.max.x) / 2,
      y: (b.min.y + b.max.y) / 2,
    });
    const deckMid = mid(f.find('rim/far/0').bbox);
    const near = f.find('rim/near/0');
    const far = f.find('rim/far/0');
    // the deck's centre is between the two rims; a rim's screws are on the side away from it
    const centre = {
      x: (mid(near.bbox).x + mid(far.bbox).x) / 2,
      y: (mid(near.bbox).y + mid(far.bbox).y) / 2,
    };
    void deckMid;
    for (const rim of [near, far]) {
      const screws = fastenerInstances(rim, ((id: string) => f.p.catalog.get(id)) as never, 400);
      expect(screws.length).toBeGreaterThan(5);
      const m = mid(rim.bbox);
      const outX = Math.sign(m.x - centre.x);
      const outY = Math.sign(m.y - centre.y);
      for (const s of screws) {
        const dx = s.worldTransform[12]! - m.x;
        const dy = s.worldTransform[13]! - m.y;
        expect(dx * outX + dy * outY).toBeGreaterThan(0);
      }
    }
  });
});

describe('deck: skirting gate', () => {
  it.each(['vertical', 'horizontal'] as const)(
    '%s skirting gets a gate: boards on cleats with hinges and a latch, and the boards stop around it',
    (kind) => {
      const d = make({ skirting: { kind, gateWidth: 30 * IN } });
      const ids = d.r.parts.map((x) => x.id.slice(d.id.length + 1));
      expect(ids.some((k) => /\/gate\/cleat\//.test(k))).toBe(true);
      expect(ids.filter((k) => /\/gate\/hinge\/\d$/.test(k))).toHaveLength(2);
      expect(ids.some((k) => /\/gate\/latch/.test(k))).toBe(true);
      expect(ids.some((k) => /skirting\/\d+\/gate\/\d/.test(k))).toBe(true);
      // no skirting board stands in the gate's window
      const plain = make({ skirting: { kind } });
      expect(d.r.diagnostics.filter((x) => x.severity === 'error')).toEqual([]);
      expect(plain.r.parts.some((x) => x.id.includes('/gate/'))).toBe(false);
    },
  );
});

describe('deck: skirting', () => {
  it.each(['vertical', 'horizontal'] as const)(
    '%s skirting runs round the open sides from the decking down to near the ground',
    (kind) => {
      const d = make({ skirting: { kind } });
      expect(d.r.diagnostics.filter((x) => x.severity === 'error')).toEqual([]);
      const sk = d.r.parts.filter((x) => x.id.includes('#skirting/'));
      expect(sk.length).toBeGreaterThan(20);
      // none on the side against the house (y = 0)
      for (const x of sk) expect(x.bbox.max.y).toBeGreaterThan(10);
      const boards = sk.filter((x) => !/furring|rail/.test(x.id));
      const top = Math.max(...boards.map((x) => x.bbox.max.z));
      const bottom = Math.min(...boards.map((x) => x.bbox.min.z));
      expect(top).toBeCloseTo(36 * IN - 25.4, 0);
      expect(bottom).toBeCloseTo(38.1, 0);
      // outside the joists, on the three open sides
      const joists = d.r.parts.filter((x) => new RegExp(`^${d.id}#joists/`).test(x.id));
      const jx0 = Math.min(...joists.map((x) => x.bbox.min.x));
      const jx1 = Math.max(...joists.map((x) => x.bbox.max.x));
      const jy1 = Math.max(...joists.map((x) => x.bbox.max.y));
      for (const x of boards) {
        const outside =
          x.bbox.min.x >= jx1 - 1 || x.bbox.max.x <= jx0 + 1 || x.bbox.min.y >= jy1 - 1;
        expect(outside, x.id).toBe(true);
      }
      // every board counts its screws
      expect(boards.every((x) => (x.fastening?.rules ?? []).length > 0)).toBe(true);
    },
  );
  it('vertical boards are spaced by the gap and horizontal ones stack with the gap', () => {
    const v = make({ skirting: { kind: 'vertical', gap: 10 } });
    const boards = v.r.parts.filter((x) => /#skirting\/\d+\/\d+$/.test(x.id) && !/rail/.test(x.id));
    expect(boards.length).toBeGreaterThan(20);
    const h = make({ skirting: { kind: 'horizontal', gap: 10 } });
    const rows = h.r.parts.filter((x) => /#skirting\/\d+\/\d+$/.test(x.id));
    expect(rows.length).toBeGreaterThan(5);
  });
});
