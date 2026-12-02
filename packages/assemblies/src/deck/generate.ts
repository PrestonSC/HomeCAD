import { parseModel } from '../furnishing/models';
import {
  TRANSFORM_IDENTITY,
  transformPoint,
  type Diagnostic,
  type FasteningSpec,
  type PartDims,
  type Transform,
  type Vec2,
} from '@homecad/core';
import {
  bounds,
  clipSegment,
  offsetPolygons,
  pointInPolygon,
  type Polygon,
} from '@homecad/geometry';
import type { z } from 'zod';
import { generateFooting } from '../footing/generate';
import { boardRuns } from '../lib/fill';
import { gridIndex, layoutOnCenter, placeLinear, placeUpright } from '../lib/layout';
import { DECK_JOIST_TABLE, maxSpan, nominalOf, spanGroupFor } from '../lib/span-tables';
import { longestStock, profileSize, splitAtSupports, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';
import { DeckParams } from './params';

const EPS = 1e-6;
const MM_PER_FT = 304.8;
const ft = (mm: number): string => {
  const inches = Math.round(mm / 25.4);
  return `${Math.floor(inches / 12)}'-${inches % 12}"`;
};

interface Frame {
  readonly toUV: (p: Vec2) => { u: number; v: number };
  readonly P: (u: number, v: number, z: number) => { x: number; y: number; z: number };
}

const signedArea = (r: readonly Vec2[]): number =>
  r.reduce((s, a, i) => {
    const b = r[(i + 1) % r.length]!;
    return s + (a.x * b.y - b.x * a.y) / 2;
  }, 0);

const at = (x: number, y: number, z: number): Transform => ({
  position: { x, y, z },
  rotation: TRANSFORM_IDENTITY.rotation,
});

/**
 * Role keys (ADR-0004): `ledger/<i>`, `flashing/<i>`, `joists/<grid>[/<piece>]`, `joists/end`, `rim/<end>/<i>`, `hangers/<grid>`,
 * `blocking/<span>/<bay>`, `beams/<b>/ply/<k>/<seg>`, `posts/<b>/<p>`, `postBases/<b>/<p>`, `footings/<b>/<p>/<role>`,
 * `decking/<row>/<seg>/<piece>`, `border/<edge>/<i>`, `fascia/<edge>/<i>`, `tape`.
 * Joist grid index n = floor(offset / spacing) from the first joist, so a deck made wider keeps the keys it had.
 */
/** How far a Simpson post base holds the post above the footing (1 inch). */
const POST_BASE_STANDOFF = 25.4;

export function generateDeck(p: DeckParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const say = (severity: Diagnostic['severity'], code: string, message: string): void => {
    diagnostics.push({ severity, code, message });
  };
  const item = (id: string) => ctx.catalog.get(id);

  const ringIn = p.outline.outer;
  const ring = signedArea(ringIn) >= 0 ? [...ringIn] : [...ringIn].reverse();
  const n = ring.length;

  const joistItem = item(p.joists.item);
  const beamItem = item(p.beams.item);
  const deckItem = item(p.decking.item);
  const [jw, jt] = profileSize(joistItem);
  const [bw, bt] = profileSize(beamItem);
  const [dw, dt] = profileSize(deckItem);
  const [, ledgerT] =
    p.attachment.kind === 'ledger' && p.attachment.ledgerItem
      ? profileSize(item(p.attachment.ledgerItem))
      : [0, jt];

  // ── the joist frame: u runs along the joists, v across them ──
  let theta = 0;
  let ledgerEdge = -1;
  if (p.attachment.kind === 'ledger') {
    ledgerEdge = p.attachment.edgeIndex % n;
    const a = ring[ledgerEdge]!;
    const b = ring[(ledgerEdge + 1) % n]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // for a counter-clockwise outline the inside is to the left of each edge
    theta = Math.atan2((b.x - a.x) / d, -(b.y - a.y) / d);
  } else theta = p.attachment.joistAngle;
  const ex = { x: Math.cos(theta), y: Math.sin(theta) };
  const ey = { x: -Math.sin(theta), y: Math.cos(theta) };
  const frame: Frame = {
    toUV: (q) => ({ u: q.x * ex.x + q.y * ex.y, v: q.x * ey.x + q.y * ey.y }),
    P: (u, v, z) => ({ x: ex.x * u + ey.x * v, y: ex.y * u + ey.y * v, z }),
  };
  const surface: Polygon = {
    outer: ring.map((q) => {
      const { u, v } = frame.toUV(q);
      return { x: u, y: v };
    }),
  };
  const sb = bounds(surface.outer);
  const framing = offsetPolygons([surface], -p.decking.overhang)[0] ?? surface;
  const fb = bounds(framing.outer);
  const isLedger = p.attachment.kind === 'ledger';
  // against the house the framing runs right up to the wall
  const u0 = isLedger ? sb.x0 : fb.x0;
  const u1 = fb.x1;
  const v0 = fb.y0;
  const v1 = fb.y1;
  const W = v1 - v0;

  // ── heights ──
  const zTop = p.height;
  const zJoistTop = zTop - dt;
  const zJoistC = zJoistTop - jw / 2;
  const zBeamTop = zJoistTop - jw;
  const zBeamC = zBeamTop - bw / 2;
  const zBeamBottom = zBeamTop - bw;
  const groundAt = (x: number, y: number): number => {
    const w = transformPoint(ctx.world, { x, y, z: 0 });
    return ctx.site.elevationAt(w.x, w.y) - ctx.world.position.z;
  };

  // ── spans and beams ──
  const group = spanGroupFor(p.joists.item);
  const size = nominalOf(p.joists.item);
  const allowed = size ? maxSpan(DECK_JOIST_TABLE, group, size, p.joists.spacing) : undefined;
  const cant = p.joists.cantilever;
  const ledgerRef = u0;
  const mainLen = isLedger ? u1 - cant - ledgerRef : u1 - u0 - 2 * cant;
  const beamUs: number[] = [];
  if (mainLen <= EPS) {
    say(
      'error',
      'DECK_TOO_SHALLOW',
      'The cantilever leaves no room for a beam: shorten it or make the deck deeper',
    );
  } else {
    const spansFor = (nb: number): number => (isLedger ? nb : nb - 1);
    let nb = typeof p.beams.count === 'number' ? p.beams.count : isLedger ? 1 : 2;
    if (p.beams.count === 'auto' && allowed)
      while (nb < 6 && mainLen / Math.max(1, spansFor(nb)) > allowed) nb++;
    if (!isLedger && nb < 2) nb = 2;
    for (let i = 1; i <= nb; i++)
      beamUs.push(
        isLedger ? ledgerRef + (mainLen * i) / nb : u0 + cant + (mainLen * (i - 1)) / (nb - 1),
      );
    const span = mainLen / spansFor(nb);
    if (allowed === undefined)
      say(
        'info',
        'JOIST_SPAN_UNCHECKED',
        `No span table for ${p.joists.item}: the joist span was not checked`,
      );
    else if (span > allowed + 1)
      say(
        'warning',
        'JOIST_SPAN_EXCEEDED',
        `Joists span ${ft(span)} but a ${size} at ${Math.round(p.joists.spacing / 25.4)}" allows about ${ft(allowed)}: add a beam, use deeper joists or close the spacing`,
      );
    if (cant > span / 4 + 1)
      say(
        'error',
        'JOIST_CANTILEVER',
        `Joists reach ${ft(cant)} past the beam; the limit is a quarter of the back span (${ft(span / 4)})`,
      );
    say(
      'info',
      'BEAM_SPAN_UNCHECKED',
      'Beam sizes are not checked yet: confirm them against the code table for your joist span',
    );
  }
  const frost = ctx.settings.defaults.frostDepth ?? 914.4;
  if (p.footings.depth < frost - 1)
    say(
      'warning',
      'FOOTING_ABOVE_FROST',
      `Footings go ${ft(p.footings.depth)} down; frost depth here is ${ft(frost)}`,
    );

  const full = ctx.mode === 'full';
  const massing = ctx.lod === 'massing';

  // ── ledger ──
  const joistStart = isLedger ? u0 + ledgerT : u0 + jt;
  const joistEnd = u1 - jt;
  if (isLedger && p.attachment.kind === 'ledger') {
    const lItemId = p.attachment.ledgerItem ?? p.joists.item;
    const max = longestStock(item(lItemId));
    const fasten: FasteningSpec = {
      rules: [{ catalogItemId: p.attachment.fastener, pattern: 'perInch', value: 2 / 16 }],
    } as FasteningSpec;
    splitRun(W, max, 0).forEach(([s, e], i) => {
      const a = frame.P(u0 + ledgerT / 2, v0 + s, zJoistC);
      const b = frame.P(u0 + ledgerT / 2, v0 + e, zJoistC);
      parts.push({
        roleKey: `ledger/${i}`,
        catalogItemId: lItemId,
        transform: placeLinear(a, b, { roll: Math.PI / 2 }).transform,
        dims: { kind: 'linear', length: e - s },
        fastening: fasten,
        layer: 'framing',
      });
    });
    // flashing along the whole ledger, in its own stock lengths
    if (p.attachment.flashing) {
      const fMax = longestStock(item(p.attachment.flashing), 3048);
      splitRun(W, fMax, 0).forEach(([s, e], i) => {
        parts.push({
          roleKey: `flashing/${i}`,
          catalogItemId: p.attachment.kind === 'ledger' ? (p.attachment.flashing as string) : '',
          transform: placeLinear(
            frame.P(u0, v0 + s, zJoistTop + 20),
            frame.P(u0, v0 + e, zJoistTop + 20),
          ).transform,
          dims: { kind: 'linear', length: e - s },
          layer: 'framing',
        });
      });
    }
  }

  // ── joists ──
  const joistPos = layoutOnCenter(Math.max(0, W - jt), p.joists.spacing);
  const joistVs: number[] = [];
  const hangerItem = ctx.catalog.get(`hardware.hanger.${size ?? ''}`)
    ? `hardware.hanger.${size}`
    : undefined;
  const joistMax = longestStock(joistItem);
  const hangerSize = hangerItem ? item(hangerItem)?.unit?.size : undefined;
  let tapeLength = 0;
  joistPos.forEach((pos, i) => {
    const v = v0 + jt / 2 + pos;
    joistVs.push(v);
    const onGrid = Math.abs(pos - Math.round(pos / p.joists.spacing) * p.joists.spacing) < 1;
    const key = onGrid || i === 0 ? `joists/${gridIndex(pos, p.joists.spacing)}` : 'joists/end';
    const segs = clipSegment(framing, { x: u0 - 1, y: v }, { x: u1 + 1, y: v });
    segs.forEach(([sa, sb2], si) => {
      const a = Math.max(sa.x, joistStart);
      const b = Math.min(sb2.x, joistEnd);
      if (b - a < 1) return;
      const supports = beamUs.map((bu) => bu - a);
      const { pieces, unsupported } = splitAtSupports(b - a, supports, joistMax);
      if (unsupported > 0 && i === 0)
        say(
          'error',
          'JOIST_TOO_LONG',
          `Joists are longer than ${p.joists.item} comes and cannot be spliced over a beam`,
        );
      pieces.forEach(([s, e], k) => {
        parts.push({
          roleKey: `${key}${si ? `.${si}` : ''}${pieces.length > 1 ? `/${k}` : ''}`,
          catalogItemId: p.joists.item,
          transform: placeLinear(frame.P(a + s, v, zJoistC), frame.P(a + e, v, zJoistC), {
            roll: Math.PI / 2,
          }).transform,
          dims: { kind: 'linear', length: e - s },
          layer: 'framing',
        });
      });
      tapeLength += b - a;
      if (isLedger && p.joists.hangers && hangerItem && si === 0)
        parts.push({
          roleKey: `hangers/${gridIndex(pos, p.joists.spacing)}${key === 'joists/end' ? 'e' : ''}`,
          catalogItemId: hangerItem,
          // the hanger's seat is under the joist, its back flange on the ledger's face (its -y side) and its walls round the joist, so it is
          // turned to the joist: its +y runs out along the joist (the frame's u) and its x across it
          transform: {
            position: {
              ...frame.P(a + (hangerSize?.y ?? 44.45) / 2, v, zJoistC - jw / 2 - 1.3),
            },
            rotation: {
              x: 0,
              y: 0,
              z: Math.sin((theta - Math.PI / 2) / 2),
              w: Math.cos((theta - Math.PI / 2) / 2),
            },
          },
          dims: { kind: 'unit' },
          ...withNails([HANGER_NAIL, NAILS_PER_HANGER]),
          layer: 'hardware',
        });
    });
  });
  if (p.joists.tape)
    parts.push({
      roleKey: 'tape',
      catalogItemId: p.joists.tape,
      transform: at(0, 0, zJoistTop),
      dims: { kind: 'coverage', area: tapeLength * jt },
      layer: 'framing',
    });

  // ── rim ──
  const rimEnds: Array<[string, number]> = [['far', u1 - jt / 2]];
  if (!isLedger) rimEnds.push(['near', u0 + jt / 2]);
  for (const [end, ru] of rimEnds)
    splitRun(W, joistMax, 0).forEach(([s, e], i) => {
      parts.push({
        roleKey: `rim/${end}/${i}`,
        catalogItemId: p.joists.item,
        // turned so its face (where the screws are driven) is the outer one, away from the joists
        transform: placeLinear(frame.P(ru, v0 + s, zJoistC), frame.P(ru, v0 + e, zJoistC), {
          roll: end === 'far' ? -Math.PI / 2 : Math.PI / 2,
        }).transform,
        dims: { kind: 'linear', length: e - s },
        // three 3" structural screws through the rim into the end of every joist it holds
        // (drawn over the joists it holds, three to each, high, middle and low)
        ...(i === 0
          ? {
              fastening: {
                rules: [
                  {
                    catalogItemId: 'fastener.screw.structural-3in',
                    pattern: 'count',
                    value: 3 * joistVs.length,
                  },
                ],
                supports: {
                  x: joistVs
                    .map((jv) => jv - (v0 + s))
                    .filter((t) => t > 0 && t < e - s)
                    .map((at) => ({ at, from: -1, to: 1 })),
                  y: [-jw / 4, 0, jw / 4].map((at) => ({ at, from: -1, to: 1 })),
                },
              } as FasteningSpec,
            }
          : {}),
        layer: 'framing',
      });
    });

  // ── blocking ──
  if (p.joists.blocking === 'midspan' && full && !massing) {
    const supportUs = [isLedger ? ledgerRef : u0 + cant, ...beamUs].sort((a, b) => a - b);
    for (let s = 0; s < supportUs.length - 1; s++) {
      const mid = (supportUs[s]! + supportUs[s + 1]!) / 2;
      for (let k = 0; k < joistVs.length - 1; k++) {
        const len = joistVs[k + 1]! - joistVs[k]! - jt;
        if (len < 20) continue;
        parts.push({
          roleKey: `blocking/${s}/${k}`,
          catalogItemId: p.joists.item,
          transform: placeLinear(
            frame.P(mid, joistVs[k]! + jt / 2, zJoistC),
            frame.P(mid, joistVs[k + 1]! - jt / 2, zJoistC),
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: len },
          // two 16d nails through each joist into the end of the block
          // (driven from the face of each joist into the block's end: two at each end, drawn there)
          fastening: {
            rules: [{ catalogItemId: 'fastener.nail.galv-16d', pattern: 'count', value: 4 }],
            drive: 'ends',
          } as FasteningSpec,
          layer: 'framing',
        });
      }
    }
  }

  // ── skirting: boards round the open sides of the deck, from under the decking to near the ground ──
  if (p.skirting.kind !== 'none' && full && !massing) {
    const sk = p.skirting;
    const [sw, st] = profileSize(item(sk.item));
    const [bw, bt] = profileSize(item(sk.backer));
    const ring2 = framing.outer;
    // which way round the outline goes decides which side of an edge is outside
    let area2 = 0;
    ring2.forEach((q, i) => {
      const n2 = ring2[(i + 1) % ring2.length]!;
      area2 += q.x * n2.y - n2.x * q.y;
    });
    const ccw = area2 > 0;
    const top = zJoistTop;
    // the gate goes on the chosen side, or the longest open one
    const openEdge = (e: number): boolean => {
      const a = ring2[e]!;
      const b = ring2[(e + 1) % ring2.length]!;
      if (Math.hypot(b.x - a.x, b.y - a.y) < 50) return false;
      return !(isLedger && Math.abs(a.x - fb.x0) < 2 && Math.abs(b.x - fb.x0) < 2);
    };
    let gateEdge = -1;
    if (sk.gateWidth > 0) {
      if (sk.gateEdge >= 0 && sk.gateEdge < ring2.length && openEdge(sk.gateEdge))
        gateEdge = sk.gateEdge;
      else
        ring2.forEach((q, e) => {
          if (!openEdge(e)) return;
          const len = (e2: number) =>
            Math.hypot(
              ring2[(e2 + 1) % ring2.length]!.x - ring2[e2]!.x,
              ring2[(e2 + 1) % ring2.length]!.y - ring2[e2]!.y,
            );
          if (gateEdge < 0 || len(e) > len(gateEdge)) gateEdge = e;
        });
    }
    ring2.forEach((q, e) => {
      const n2 = ring2[(e + 1) % ring2.length]!;
      const len = Math.hypot(n2.x - q.x, n2.y - q.y);
      if (len < 50) return;
      // not on the side against the house
      if (isLedger && Math.abs(q.x - fb.x0) < 2 && Math.abs(n2.x - fb.x0) < 2) return;
      const d = { x: (n2.x - q.x) / len, y: (n2.y - q.y) / len };
      const out = ccw ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };
      // a point on this edge, `s` along it, `off` out from the framing, at height `z`
      const P = (s: number, off: number, z: number) =>
        frame.P(q.x + d.x * s + out.x * off, q.y + d.y * s + out.y * off, z);
      const groundAtS = (s: number): number => {
        const w = P(s, 0, 0);
        return groundAt(w.x, w.y);
      };
      const minGround = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((t) => groundAtS(len * t)));
      const w0 = frame.P(0, 0, 0);
      const wo = frame.P(out.x, out.y, 0);
      const outW = { x: wo.x - w0.x, y: wo.y - w0.y };
      const key = `skirting/${e}`;
      // the gate's window along this side (with a little clear each side), when this is the gate's side
      const gate =
        e === gateEdge && sk.gateWidth < len - 200
          ? (() => {
              const c = Math.min(
                Math.max(len * sk.gateAt, sk.gateWidth / 2 + 50),
                len - sk.gateWidth / 2 - 50,
              );
              return { s0: c - sk.gateWidth / 2, s1: c + sk.gateWidth / 2 };
            })()
          : null;
      const inGate = (s: number): boolean => !!gate && s > gate.s0 && s < gate.s1;
      if (gate) {
        // the gate swings on two hinges at one side of the window and latches at the other
        const hz = [top - 200, minGround + sk.groundClearance + 200];
        for (const [k, z] of hz.entries())
          if (ctx.catalog.get('hardware.gate.hinge-heavy'))
            parts.push({
              roleKey: `${key}/gate/hinge/${k}`,
              catalogItemId: 'hardware.gate.hinge-heavy',
              transform: at(...(Object.values(P(gate.s0, st, z)) as [number, number, number])),
              dims: { kind: 'unit' },
              layer: 'hardware',
            });
        if (ctx.catalog.get('hardware.gate.latch'))
          parts.push({
            roleKey: `${key}/gate/latch`,
            catalogItemId: 'hardware.gate.latch',
            transform: at(
              ...(Object.values(P(gate.s1, st, (top + minGround) / 2)) as [number, number, number]),
            ),
            dims: { kind: 'unit' },
            layer: 'hardware',
          });
      }
      if (sk.kind === 'vertical') {
        // two rails (under the rim and near the ground) with a board at every pitch down their faces
        const railZ = [top - bw / 2 - 10, minGround + sk.groundClearance + bw / 2 + 10];
        railZ.forEach((z, k) => {
          // the rail stops at the gate; the gate carries its own cleats at the same heights
          const runs: Array<[number, number, string]> = gate
            ? [
                [0, gate.s0 - 3, `${key}/rail/${k}`],
                [gate.s1 + 3, len, `${key}/rail/${k}/b`],
                [gate.s0 + 3, gate.s1 - 3, `${key}/gate/cleat/${k}`],
              ]
            : [[0, len, `${key}/rail/${k}`]];
          for (const [r0, r1, rk] of runs)
            if (r1 - r0 > 30)
              parts.push({
                roleKey: rk,
                catalogItemId: sk.backer,
                transform: placeLinear(P(r0, -bt / 2, z), P(r1, -bt / 2, z), { roll: Math.PI / 2 })
                  .transform,
                dims: { kind: 'linear', length: r1 - r0 },
                ...withNails(['fastener.screw.deck-3_0in', Math.ceil((r1 - r0) / 406.4) + 1]),
                layer: 'framing',
              });
        });
        const pitch = sw + sk.gap;
        const n = Math.max(1, Math.floor((len + sk.gap) / pitch));
        const margin = (len - (n * sw + (n - 1) * sk.gap)) / 2;
        for (let j = 0; j < n; j++) {
          const s = margin + sw / 2 + j * pitch;
          const bottom = groundAtS(s) + sk.groundClearance;
          if (top - bottom < 60) continue;
          parts.push({
            roleKey: inGate(s) ? `${key}/gate/${j}` : `${key}/${j}`,
            catalogItemId: sk.item,
            transform: placeUpright(P(s, st / 2, bottom), P(s, st / 2, top), outW).transform,
            dims: { kind: 'linear', length: top - bottom },
            // two screws at each rail
            ...withNails(['fastener.screw.deck-2_0in', 4]),
            layer: 'finish',
          });
        }
      } else {
        // upright furring every 24 in, with boards stacked across it, top to bottom
        const stripN = Math.max(2, Math.ceil(len / 609.6) + 1);
        const stripS = (j: number): number =>
          Math.min(Math.max((j * len) / (stripN - 1), bw / 2), len - bw / 2);
        const bottom = minGround + sk.groundClearance;
        for (let j = 0; j < stripN; j++) {
          const s = stripS(j);
          if (inGate(s)) continue;
          const b2 = Math.max(bottom, groundAtS(s) + sk.groundClearance);
          parts.push({
            roleKey: `${key}/furring/${j}`,
            catalogItemId: sk.backer,
            transform: placeUpright(P(s, -bt / 2, b2), P(s, -bt / 2, top), outW).transform,
            dims: { kind: 'linear', length: top - b2 },
            ...withNails(['fastener.screw.deck-3_0in', 2]),
            layer: 'framing',
          });
        }
        if (gate)
          [gate.s0 + bw / 2 + 3, gate.s1 - bw / 2 - 3].forEach((s, k) =>
            parts.push({
              roleKey: `${key}/gate/cleat/${k}`,
              catalogItemId: sk.backer,
              transform: placeUpright(P(s, -bt / 2, bottom), P(s, -bt / 2, top), outW).transform,
              dims: { kind: 'linear', length: top - bottom },
              ...withNails(['fastener.screw.deck-3_0in', 2]),
              layer: 'framing',
            }),
          );
        const pitch = sw + sk.gap;
        // from the decking down; the last board is ripped to the height that is left above the ground
        const rows = Math.max(1, Math.ceil((top - bottom) / pitch - 1e-9));
        for (let j = 0; j < rows; j++) {
          const rowTop = top - j * pitch;
          const h = Math.min(sw, rowTop - bottom);
          if (h < 20) continue;
          const z = rowTop - h / 2;
          // a row runs in lengths of stock; at the gate it is cut, and the cut piece is the gate's
          const spans: Array<[number, number, boolean]> = gate
            ? [
                [0, gate.s0 - 3, false],
                [gate.s1 + 3, len, false],
                [gate.s0 + 3, gate.s1 - 3, true],
              ]
            : [[0, len, false]];
          for (const [a0, a1, isGate] of spans) {
            if (a1 - a0 < 30) continue;
            const pieces = splitRun(a1 - a0, joistMax, 0);
            pieces.forEach(([s0, s1], k) =>
              parts.push({
                roleKey: `${key}/${isGate ? 'gate/' : ''}${j}${a0 > 0 && !isGate ? 'b' : ''}${pieces.length > 1 ? `/${k}` : ''}`,
                catalogItemId: sk.item,
                transform: placeLinear(P(a0 + s0, st / 2, z), P(a0 + s1, st / 2, z), {
                  roll: Math.PI / 2,
                }).transform,
                dims: {
                  kind: 'linear',
                  length: s1 - s0,
                  ...(h < sw - 0.5 ? { ripWidth: h } : {}),
                },
                ...withNails(['fastener.screw.deck-2_0in', 2 * stripN]),
                layer: 'finish',
              }),
            );
          }
        }
      }
    });
  }

  // ── ties where the joists sit on a beam: a strap up the joist's side and over the beam's top, down its outer face ──
  if (full && !massing) {
    const tieId = `hardware.joist-tie.${Math.min(4, Math.max(1, p.beams.plies))}ply`;
    beamUs.forEach((bu, b) =>
      joistVs.forEach((jv, j) => {
        if (!pointIn(framing, bu, jv)) return;
        if (!ctx.catalog.get(tieId)) return;
        parts.push({
          roleKey: `ties/${b}/${j}`,
          catalogItemId: tieId,
          // origin at the joist's centre over the beam's top less the strap's lower leg; local x runs along the joist (the frame's u)
          transform: {
            position: frame.P(bu, jv, zBeamTop - 45),
            rotation: { x: 0, y: 0, z: Math.sin(theta / 2), w: Math.cos(theta / 2) },
          },
          dims: { kind: 'unit' },
          ...withNails([HANGER_NAIL, NAILS_PER_TIE]),
          layer: 'hardware',
        });
      }),
    );
  }

  // ── beams, posts, footings ──
  const beamMax = longestStock(beamItem);
  const postsMaxLen: number[] = [];
  beamUs.forEach((bu, b) => {
    const segs = clipSegment(framing, { x: bu, y: v0 - 1 }, { x: bu, y: v1 + 1 });
    let postCounter = 0;
    segs.forEach(([sa, sb2], si) => {
      const from = sa.y;
      const to = sb2.y;
      const L = to - from;
      if (L < 1) return;
      const inset = Math.min(152.4, L / 4);
      const count = Math.max(2, Math.ceil((L - 2 * inset) / p.posts.maxSpacing) + 1);
      const postVs = Array.from(
        { length: count },
        (_, i) => from + inset + ((L - 2 * inset) * i) / (count - 1),
      );
      for (let k = 0; k < p.beams.plies; k++) {
        const du = (k - (p.beams.plies - 1) / 2) * bt;
        const supports = postVs.map((pv) => pv - from);
        const { pieces } = splitAtSupports(
          L,
          supports,
          beamMax,
          (k % 2) * Math.min(beamMax / 3, 900),
        );
        pieces.forEach(([s, e], pi) => {
          parts.push({
            roleKey: `beams/${b}/ply/${k}/${si ? `${si}.` : ''}${pi}`,
            catalogItemId: p.beams.item,
            transform: placeLinear(
              frame.P(bu + du, from + s, zBeamC),
              frame.P(bu + du, from + e, zBeamC),
              { roll: Math.PI / 2 },
            ).transform,
            dims: { kind: 'linear', length: e - s },
            // the plies are nailed together: two rows of 16d every 16" (counted on the plies after the first)
            ...(k > 0
              ? withNails(['fastener.nail.galv-16d', Math.ceil(((e - s) / 25.4) * (2 / 16))])
              : {}),
            layer: 'framing',
          });
        });
      }
      const postSize = /(\dx\d+)$/.exec(p.posts.item)?.[1] ?? '';
      const postBase =
        p.posts.base === undefined
          ? postSize === '4x4' || postSize === '6x6'
            ? `hardware.postbase.${postSize}`
            : ''
          : p.posts.base;
      for (const pv of postVs) {
        const loc = frame.P(bu, pv, 0);
        const ground = groundAt(loc.x, loc.y);
        // a post base lifts the post 1" off the concrete (the ABA pedestal, the ABU standoff) so it never sits in water
        const lift = postBase && p.posts.embed === 0 ? POST_BASE_STANDOFF : 0;
        const length = zBeamBottom - ground + p.posts.embed - lift;
        postsMaxLen.push(length);
        const key = `${b}/${postCounter++}`;
        if (length < 100) {
          say(
            'warning',
            'POST_TOO_SHORT',
            'The beam is almost on the ground at a post: raise the deck or lower the beam',
          );
          continue;
        }
        parts.push({
          roleKey: `posts/${key}`,
          catalogItemId: p.posts.item,
          transform: placeLinear(
            { x: loc.x, y: loc.y, z: ground - p.posts.embed + lift },
            { x: loc.x, y: loc.y, z: zBeamBottom },
          ).transform,
          dims: { kind: 'linear', length },
          layer: 'framing',
        });
        if (postBase) {
          // the base is bolted to the footing with an anchor cast into the concrete (nut and washer on top) and nailed to the post
          parts.push({
            roleKey: `postBases/${key}`,
            catalogItemId: postBase,
            transform: at(loc.x, loc.y, ground),
            dims: { kind: 'unit' },
            ...withNails(
              [HANGER_NAIL, NAILS_PER_BASE],
              ['fastener.nut.hex-1_2', 1],
              ['fastener.washer.flat-1_2', 1],
            ),
            layer: 'hardware',
          });
          if (!massing)
            parts.push({
              roleKey: `anchors/${key}`,
              catalogItemId: 'fastener.anchor.foundation-bolt-1_2x10',
              transform: at(loc.x, loc.y, ground - 178),
              dims: { kind: 'unit' },
              layer: 'hardware',
            });
        }
        // a cap ties the beam to the top of the post: its plate lies on the post's top, its flanges fold up the beam's sides (the beam runs
        // along the frame's v) and down the post's faces. It is turned to the beam, and set so its plate is on the post and not below it.
        const postSize = /(\dx\d+)$/.exec(p.posts.item)?.[1];
        const capId =
          postSize === '6x6'
            ? p.beams.plies === 3
              ? 'hardware.postcap.6x6-3ply'
              : p.beams.plies === 2
                ? 'hardware.postcap.6x6-2ply'
                : null
            : postSize === '4x4'
              ? p.beams.plies === 2
                ? 'hardware.postcap.4x4-2ply'
                : null
              : null;
        if (!massing && capId) {
          const h2 = Number(
            parseModel(ctx.catalog.get(capId)?.unit?.model ?? '').args['h2'] ?? 85.7,
          );
          const ey = frame.P(0, 1, 0);
          const yaw = Math.atan2(ey.y, ey.x) - Math.PI / 2;
          parts.push({
            roleKey: `postCaps/${key}`,
            catalogItemId: capId,
            transform: {
              position: { x: loc.x, y: loc.y, z: zBeamBottom - 1.3 - h2 },
              rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
            },
            dims: { kind: 'unit' },
            ...withNails([HANGER_NAIL, NAILS_PER_CAP]),
            layer: 'hardware',
          });
        }
        if (!massing) {
          const foot = generateFooting(
            {
              kind: 'pier',
              diameter: p.footings.diameter,
              depth: p.footings.depth,
              above: 0,
              gravelBase: p.footings.gravelBase,
              concreteItem: p.footings.concreteItem,
              gravelItem: 'aggregate.gravel.clean-3_4',
            },
            ctx,
          );
          for (const fp of foot.parts)
            parts.push({
              ...fp,
              roleKey: `footings/${key}/${fp.roleKey}`,
              transform: {
                position: {
                  x: loc.x + fp.transform.position.x,
                  y: loc.y + fp.transform.position.y,
                  z: ground + fp.transform.position.z,
                },
                rotation: fp.transform.rotation,
              },
            });
        }
      }
    });
  });
  if (postsMaxLen.some((l) => l > 8 * MM_PER_FT))
    say(
      'info',
      'POST_HEIGHT',
      "Posts taller than 8 ft usually need bracing or an engineer's review",
    );

  // ── decking ──
  generateDecking(p, ctx, frame, surface, sb, joistVs, { dw, dt, zTop, u0 }, parts, diagnostics);

  // ── fascia ──
  if (p.fascia && !massing) {
    const fItem = item(p.fascia.item);
    const [fw, fthick] = profileSize(fItem);
    const max = longestStock(fItem);
    for (let e = 0; e < n; e++) {
      if (e === ledgerEdge) continue;
      const a = ring[e]!;
      const b = ring[(e + 1) % n]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) continue;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const off = fthick / 2 - p.decking.overhang;
      const nx = uy;
      const ny = -ux; // outward for a counter-clockwise ring
      splitRun(len, max, 0).forEach(([s, t], i) => {
        const za = zJoistTop - fw / 2;
        parts.push({
          roleKey: `fascia/${e}/${i}`,
          catalogItemId: p.fascia!.item,
          transform: placeLinear(
            { x: a.x + ux * s + nx * off, y: a.y + uy * s + ny * off, z: za },
            { x: a.x + ux * t + nx * off, y: a.y + uy * t + ny * off, z: za },
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: t - s },
          // face screws every 16" top and bottom, each with a plug in the hole
          ...withNails(
            ['fastener.screw.composite-2_5in', Math.max(2, Math.ceil(((t - s) / 25.4) * (2 / 16)))],
            ['fastener.plug.composite', Math.max(2, Math.ceil(((t - s) / 25.4) * (2 / 16)))],
          ),
          layer: 'finish',
        });
      });
    }
  }
  return { parts, diagnostics };
}

const pointIn = (poly: Polygon, x: number, y: number): boolean => pointInPolygon({ x, y }, poly);

/** Fasteners that go with a part, counted in the material list: `[item, how many]` pairs. */
const withNails = (...rules: Array<[string, number]>): { fastening: FasteningSpec } => ({
  fastening: {
    rules: rules.map(([catalogItemId, value]) => ({ catalogItemId, pattern: 'count', value })),
  } as FasteningSpec,
});

// Typical installation schedules (a manufacturer's sheet for the exact connector has the final say): a single-face joist
// hanger takes 10 hanger nails or SD9 screws, a post base 12, a post cap 12, a hurricane tie 10.
const HANGER_NAIL = 'fastener.nail.hanger-10d';
const NAILS_PER_HANGER = 10;
const NAILS_PER_BASE = 12;
const NAILS_PER_CAP = 12;
const NAILS_PER_TIE = 10;

function generateDecking(
  p: DeckParams,
  ctx: GenContext,
  frame: Frame,
  surface: Polygon,
  sb: { x0: number; x1: number; y0: number; y1: number },
  joistVs: readonly number[],
  g: { dw: number; dt: number; zTop: number; u0: number },
  parts: GeneratedPart[],
  diagnostics: Diagnostic[],
): void {
  const { dw, dt, zTop } = g;
  const deck = ctx.catalog.get(p.decking.item);
  const max = longestStock(deck, 4876.8);
  const zc = zTop - dt / 2;
  const fastenItem =
    p.decking.fastening.item ??
    (p.decking.fastening.kind === 'hiddenClips'
      ? 'fastener.clip.hidden-deck'
      : 'fastener.screw.deck-2_5in');
  const pitch = dw + p.decking.gap;
  const clips = p.decking.fastening.kind === 'hiddenClips';
  // a hidden clip sits in the grooves of a board at every joist it crosses: one each, not two (the count is for screws)
  const perCrossing = clips ? 1 : p.decking.fastening.perJoistCrossing;
  const startClip = 'fastener.clip.hidden-deck-start';
  const plug = 'fastener.plug.composite';
  const faceScrew =
    p.decking.fastening.item && !clips
      ? p.decking.fastening.item
      : 'fastener.screw.composite-2_5in';

  const emit = (
    roleBase: string,
    a: { u: number; v: number },
    b: { u: number; v: number },
    rowIndex: number,
    rip?: number,
    kind: 'field' | 'edge' | 'border' = 'field',
  ): void => {
    const du = b.u - a.u;
    const dv = b.v - a.v;
    const len = Math.hypot(du, dv);
    if (len < 1) return;
    // where the board crosses a joist: those are the places a joint may go and a fastener is driven
    const supports: number[] = [];
    if (Math.abs(dv) > 1e-9)
      for (const jv of joistVs) {
        const t = ((jv - a.v) / dv) * len;
        if (t > -1 && t < len + 1) supports.push(t);
      }
    const { pieces } = splitAtSupports(
      len,
      supports,
      max,
      (((rowIndex % 3) + 3) % 3) * 2 * p.joists.spacing,
    );
    pieces.forEach(([s, e], k) => {
      const from = frame.P(a.u + (du * s) / len, a.v + (dv * s) / len, zc);
      const to = frame.P(a.u + (du * e) / len, a.v + (dv * e) / len, zc);
      const crossings = supports.filter((t) => t >= s - 1 && t <= e + 1).length;
      const dims: PartDims = {
        kind: 'linear',
        length: e - s,
        ...(rip !== undefined ? { ripWidth: rip } : {}),
      };
      parts.push({
        roleKey: pieces.length > 1 ? `${roleBase}/${k}` : roleBase,
        catalogItemId: p.decking.item,
        transform: placeLinear(from, to).transform,
        dims,
        fastening: {
          rules: (() => {
            // boards along the joists (a picture frame's long sides) are screwed down every 16" instead
            const along = Math.abs(dv) < 1e-9;
            const n = along
              ? Math.max(2, Math.ceil((e - s) / p.joists.spacing) + 1)
              : Math.max(2, crossings);
            if (kind === 'border' && clips)
              // a border board cannot take a clip: it is screwed through the face, and every hole gets a plug
              return [
                { catalogItemId: faceScrew, pattern: 'count', value: n * 2 },
                { catalogItemId: plug, pattern: 'count', value: n * 2 },
              ];
            const rules = [{ catalogItemId: fastenItem, pattern: 'count', value: n * perCrossing }];
            // the boards at the edges of the field take start clips on their outside edge
            if (clips && kind === 'edge')
              rules.push({ catalogItemId: startClip, pattern: 'count', value: n });
            return rules;
          })(),
          // where the fasteners go, along the board: over each joist it crosses (or every joist spacing, for a board that runs along them),
          // so the drawn screws and clips sit over framing and not between
          supports: {
            x: (Math.abs(dv) < 1e-9
              ? (() => {
                  const count = Math.max(2, Math.ceil((e - s) / p.joists.spacing) + 1);
                  return Array.from(
                    { length: count },
                    (_, i) => 25 + (i * (e - s - 50)) / Math.max(1, count - 1),
                  );
                })()
              : supports
                  .filter((t) => t >= s - 1 && t <= e + 1)
                  .map((t) => Math.min(Math.max(t - s, 12), e - s - 12))
            ).map((at) => ({ at, from: -1, to: 1 })),
            y: [],
          },
        } as FasteningSpec,
        layer: 'finish',
      });
    });
  };

  let pattern = p.decking.pattern;
  const isRect =
    surface.outer.length === 4 &&
    surface.outer.every(
      (q) =>
        (Math.abs(q.x - sb.x0) < 1 || Math.abs(q.x - sb.x1) < 1) &&
        (Math.abs(q.y - sb.y0) < 1 || Math.abs(q.y - sb.y1) < 1),
    );
  if (pattern === 'pictureFrame' && !isRect) {
    diagnostics.push({
      severity: 'warning',
      code: 'PICTURE_FRAME_NEEDS_RECTANGLE',
      message:
        'A picture-frame border needs a rectangular deck: the decking is laid in parallel boards instead',
    });
    pattern = 'parallel';
  }

  if (pattern === 'pictureFrame') {
    // one border course round the edge, then parallel boards inside it
    const inner: Polygon = {
      outer: [
        { x: sb.x0 + pitch, y: sb.y0 + pitch },
        { x: sb.x1 - pitch, y: sb.y0 + pitch },
        { x: sb.x1 - pitch, y: sb.y1 - pitch },
        { x: sb.x0 + pitch, y: sb.y1 - pitch },
      ],
    };
    const c = dw / 2;
    emit(
      'border/0',
      { u: sb.x0, v: sb.y0 + c },
      { u: sb.x1, v: sb.y0 + c },
      0,
      undefined,
      'border',
    );
    emit(
      'border/1',
      { u: sb.x0, v: sb.y1 - c },
      { u: sb.x1, v: sb.y1 - c },
      1,
      undefined,
      'border',
    );
    emit(
      'border/2',
      { u: sb.x0 + c, v: sb.y0 + pitch },
      { u: sb.x0 + c, v: sb.y1 - pitch },
      2,
      undefined,
      'border',
    );
    emit(
      'border/3',
      { u: sb.x1 - c, v: sb.y0 + pitch },
      { u: sb.x1 - c, v: sb.y1 - pitch },
      3,
      undefined,
      'border',
    );
    const field = boardRuns(inner, { width: dw, gap: p.decking.gap, angle: Math.PI / 2 });
    const lo = Math.min(...field.map((r) => r.row));
    const hi = Math.max(...field.map((r) => r.row));
    for (const r of field)
      emit(
        `decking/${r.row}/${r.seg}`,
        { u: r.a.x, v: r.a.y },
        { u: r.b.x, v: r.b.y },
        r.row,
        undefined,
        r.row === lo || r.row === hi ? 'edge' : 'field',
      );
    return;
  }

  const angle = pattern === 'diagonal45' ? Math.PI / 4 : Math.PI / 2;
  const runs = boardRuns(surface, { width: dw, gap: p.decking.gap, angle });
  const firstRow = Math.min(...runs.map((r) => r.row));
  const lastRow = Math.max(...runs.map((r) => r.row));
  for (const r of runs) {
    let a = { u: r.a.x, v: r.a.y };
    let b = { u: r.b.x, v: r.b.y };
    let rip: number | undefined;
    if (pattern === 'parallel') {
      // boards run along v; the row nearest the house (or the last one) is ripped to fit
      const lo = a.u - dw / 2;
      const hi = a.u + dw / 2;
      if (lo < sb.x0 - 0.5 || hi > sb.x1 + 0.5) {
        const nlo = Math.max(lo, sb.x0);
        const nhi = Math.min(hi, sb.x1);
        const width = nhi - nlo;
        if (width < 25) continue;
        rip = width;
        const cu = (nlo + nhi) / 2;
        a = { u: cu, v: a.v };
        b = { u: cu, v: b.v };
      }
    }
    emit(
      `decking/${r.row}/${r.seg}`,
      a,
      b,
      r.row,
      rip,
      r.row === firstRow || r.row === lastRow ? 'edge' : 'field',
    );
  }
}

export const deckDefinition: AssemblyDefinition<DeckParams> = {
  type: 'deck',
  version: 1,
  paramsSchema: DeckParams as z.ZodType<DeckParams, unknown>,
  migrations: [],
  defaults: (ctx) =>
    DeckParams.parse({
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 4876.8, y: 0 },
          { x: 4876.8, y: 3657.6 },
          { x: 0, y: 3657.6 },
        ],
      },
      joists: { spacing: ctx.settings.defaults.joistSpacing ?? 406.4 },
      footings: { depth: ctx.settings.defaults.frostDepth ?? 914.4 },
    }),
  generate: generateDeck,
  footprint: (p) => p.outline,
};
