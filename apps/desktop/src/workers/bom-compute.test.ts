import { createEmptyProject, type Part } from '@homecad/core';
import { ALL_NEW_WORK } from '@homecad/bom';
import { describe, expect, it } from 'vitest';
import { computeBom } from './bom-compute';
import { appIds } from '../app/project-session';

/** Wall-clock budgets are 10× looser unless HOMECAD_BENCH=1, so a busy machine does not fail the run. */
const SLACK = process.env['HOMECAD_BENCH'] === '1' ? 1 : 10;

describe('the takeoff worker job', () => {
  it('builds a list for 5 000 parts within the 500 ms budget', () => {
    const ids = appIds;
    const empty = createEmptyProject({ name: 'Big', ids, now: '2026-11-29T12:00:00Z' });
    const phase = empty.phases.find((p) => p.kind === 'new')!.id;
    const items = ['lumber.spf.2x4', 'lumber.spf.2x6', 'lumber.spf.2x8', 'lumber.spf.2x10'];
    const parts: Record<string, Part> = {};
    for (let i = 0; i < 5000; i++) {
      const id = ids();
      parts[id] = {
        id,
        phaseCreatedId: phase,
        catalogItemId: items[i % items.length]!,
        transform: { position: { x: i, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        dims: { kind: 'linear', length: 300 + ((i * 37) % 2000) },
        ops: [],
      } as Part;
    }
    const doc = { ...empty, parts };
    const t0 = performance.now();
    const built = computeBom({
      doc,
      scope: ALL_NEW_WORK,
      options: { now: '2026-11-29T12:00:00Z' },
    });
    const ms = performance.now() - t0;
    expect(built.list.lines.length).toBeGreaterThan(0);
    expect(
      built.cuts.reduce((n, c) => n + c.plan.stock.reduce((m, s) => m + s.cuts.length, 0), 0),
    ).toBe(5000);
    expect(ms).toBeLessThan(500 * SLACK);
    console.info(`takeoff of 5000 parts: ${Math.round(ms)} ms`);
  });
});
