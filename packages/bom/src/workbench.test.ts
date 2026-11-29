import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { PartDims, Transform } from '@homecad/core';
import { buildMaterialList } from './material-list';
import { ALL_NEW_WORK } from './scope';
import { board, project } from './test-fixtures';

const EXAMPLES = join(dirname(fileURLToPath(import.meta.url)), '../../../examples');
const PROJECT_FILE = join(EXAMPLES, 'workbench.project.json');
const EXPECTED_FILE = join(EXAMPLES, 'workbench.expected-bom.json');

const S = Math.SQRT1_2;
const FLAT = { x: 0, y: 0, z: 0, w: 1 };
const UPRIGHT = { x: 0, y: -S, z: 0, w: S }; // x → z: a board standing on end
const at = (x: number, y: number, z: number, rotation = FLAT): Transform => ({
  position: { x, y, z },
  rotation,
});

/**
 * The workbench, built from parts: a 1500 × 560 mm frame of 2×4s standing 860 mm to the underside of a 3/4" plywood top.
 * Hand takeoff (docs/design/material-lists-and-cutlists.md §10):
 *  - cuts: 4 legs × 860, 2 long rails × 1500, 2 short rails × 560 = 7 560 mm. Studs (2 352.7 mm, $3.95) are the cheapest
 *    stock per mm; 10 ft boards (3 048 mm, $6.10) cost more per mm but two 1 500 mm rails fill one almost exactly
 *    (3 003.2 of 3 048). The cheapest cover is therefore one 10 ft board for the rails (1500 + 1500) and two studs, each
 *    holding 860 + 860 + 560 (2 286.4 of 2 352.7): $6.10 + 2 × $3.95 = $14.00 for 3 pieces.
 *  - waste (5 %): the 10 ft board has 44.8 mm spare against 150 mm wanted → one more; the two studs have 66 + 66 mm spare
 *    against 228 mm wanted → one more. 2 × 10 ft + 3 studs = $12.20 + $11.85.
 *  - the top is 1 219 × 610 mm: one 4 × 8 sheet, with room to spare, so one is bought ($46.00).
 *  - screws: 9 per frame member × 8 members = 72 (0.72 of a 1 lb box at 100 per lb, +10 % waste): one box ($8.50).
 *  - total $78.55.
 */
function buildWorkbench() {
  const p = project();
  const stud = 'lumber.spf.2x4';
  const ply = 'sheet.plywood.cdx.3_4';
  const screw = 'fastener.screw.wood-8-2_0in';
  const fasten = {
    fastening: { rules: [{ catalogItemId: screw, pattern: 'count' as const, value: 9 }] },
  };
  const frame = (length: number, t: Transform) =>
    p.add(stud, board(length), { transform: t, ...fasten });
  for (const [x, y] of [
    [0, 0],
    [1450, 0],
    [0, 510],
    [1450, 510],
  ] as const)
    frame(860, at(x, y, 0, UPRIGHT));
  frame(1500, at(0, 0, 860 - 89));
  frame(1500, at(0, 510, 860 - 89));
  frame(560, at(0, 0, 860 - 38 - 89));
  frame(560, at(1450, 0, 860 - 38 - 89));
  const top: PartDims = {
    kind: 'sheet',
    outline: {
      outer: [
        { x: 0, y: 0 },
        { x: 1219, y: 0 },
        { x: 1219, y: 610 },
        { x: 0, y: 610 },
      ],
    },
  };
  p.add(ply, top, { transform: at(0, 0, 860) });
  return p;
}

const bomOf = (p: ReturnType<typeof buildWorkbench>) => {
  const b = buildMaterialList(p.doc(), p.resolved(), p.resolver, ALL_NEW_WORK, {
    now: '2026-11-29T12:00:00Z',
  });
  return {
    list: b.list,
    cuts: b.cuts.map((c) => c.plan.stock.map((s) => s.cuts.map((x) => x.length))),
  };
};

describe('workbench reference takeoff', () => {
  const p = buildWorkbench();
  const { list } = bomOf(p);

  it('matches the hand takeoff', () => {
    const line = (key: string) => list.lines.find((l) => l.lineKey === key)!;
    expect(line('lumber.spf.2x4|10ft')).toMatchObject({
      netQuantity: 1,
      quantity: 2,
      extPrice: 12.2,
    });
    expect(line('lumber.spf.2x4|stud-92_625in')).toMatchObject({
      netQuantity: 2,
      quantity: 3,
      extPrice: 11.85,
    });
    expect(line('sheet.plywood.cdx.3_4|4x8')).toMatchObject({
      netQuantity: 1,
      quantity: 1,
      extPrice: 46,
    });
    expect(line('fastener.screw.wood-8-2_0in|box-1lb')).toMatchObject({
      quantity: 1,
      extPrice: 8.5,
    });
    expect(list.total).toBe(78.55);
    expect(bomOf(p).cuts).toEqual([
      [
        [1500, 1500],
        [860, 860, 560],
        [860, 860, 560],
      ],
    ]);
  });
  it('writes the example when asked, and the committed files match what the code produces', () => {
    const project = JSON.stringify(p.doc(), null, 2) + '\n';
    const expected = JSON.stringify(bomOf(p), null, 2) + '\n';
    if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1') {
      writeFileSync(PROJECT_FILE, project);
      writeFileSync(EXPECTED_FILE, expected);
    }
    expect(existsSync(PROJECT_FILE)).toBe(true);
    expect(readFileSync(PROJECT_FILE, 'utf8')).toBe(project);
    expect(readFileSync(EXPECTED_FILE, 'utf8')).toBe(expected);
  });
});
