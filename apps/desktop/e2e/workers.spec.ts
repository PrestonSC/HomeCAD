import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

/** Runs `script` against a pool of real web workers started from the production bundle. */
async function withPool<T>(page: Page, script: string): Promise<T> {
  return page.evaluate(async (code) => {
    type Pool = {
      run<R>(fn: (api: unknown) => Promise<R>, o?: unknown): Promise<R>;
      dispose(): void;
      stats(): unknown;
    };
    const make = (window as unknown as { __homecadWorkers: () => Promise<Pool> }).__homecadWorkers;
    const pool = await make();
    try {
      return await new Function('pool', `return (async () => { ${code} })()`)(pool);
    } finally {
      pool.dispose();
    }
  }, script) as Promise<T>;
}

test.describe('worker pool in the browser', () => {
  test('a job round-trips through a real worker', async ({ page }) => {
    await open(page, '/?testhooks');
    const r = await withPool<{ a: number[] }>(
      page,
      `return pool.run((api) => api.echo({ a: [1, 2, 3] }));`,
    );
    expect(r).toEqual({ a: [1, 2, 3] });
  });

  test('manifold-3d (WebAssembly) loads in a worker and does a boolean', async ({ page }) => {
    await open(page, '/?testhooks');
    const report = await withPool<{ ok: boolean; volume: number; detail: string }>(
      page,
      `return pool.run((api) => api.manifoldSelfTest());`,
    );
    expect(report.detail).toBe('manifold-3d works');
    expect(report.ok).toBe(true);
    expect(report.volume).toBeCloseTo(984_375_000, 0);
  });

  test('arrays are transferred, not copied', async ({ page }) => {
    await open(page, '/?testhooks');
    const r = await withPool<{ sum: number; length: number; left: number }>(
      page,
      `
      const values = new Float64Array([1, 2, 3, 4]);
      const out = await pool.run((api) => api.sumAndReturn(pool.transfer(values, [values.buffer])));
      return { sum: out.sum, length: out.values.length, left: values.byteLength };
    `,
    );
    expect(r.sum).toBe(10);
    expect(r.length).toBe(4);
    expect(r.left).toBe(0); // the buffer moved to the worker: it is gone from this side
  });

  test('cancelling a running job kills its worker and the pool carries on', async ({ page }) => {
    await open(page, '/?testhooks');
    const r = await withPool<{ cancelled: string; after: string }>(
      page,
      `
      const ctl = new AbortController();
      const long = pool.run((api) => api.sleep(60000), { signal: ctl.signal });
      await new Promise((r) => setTimeout(r, 100));
      ctl.abort();
      const cancelled = await long.then(() => 'finished', (e) => e.name);
      const after = await pool.run((api) => api.echo('still works'));
      return { cancelled, after };
    `,
    );
    expect(r).toEqual({ cancelled: 'JobCancelled', after: 'still works' });
  });
});

test('a worker builds a mitered board: the cut is applied by manifold', async ({ page }) => {
  await open(page, '/?testhooks');
  const r = await withPool<{ volume: number; applied: number; skipped: number; base: number }>(
    page,
    `
    const item = { id: 'test.board', kind: 'linear', profile: { type: 'rect', width: 100, thickness: 50 } };
    const dims = { kind: 'linear', length: 1000 };
    const plain = await pool.run((api) => api.meshPart({ catalogItemId: item.id, dims, ops: [] }, item));
    const cut = await pool.run((api) =>
      api.meshPart({ catalogItemId: item.id, dims, ops: [{ op: 'miter', end: 'end', angle: Math.PI / 4, axis: 'width' }] }, item));
    return { volume: cut.mesh.volume, applied: cut.applied, skipped: cut.skipped.length, base: plain.mesh.volume };
  `,
  );
  expect(r.base).toBeCloseTo(5_000_000, -2);
  expect(r.applied).toBe(1);
  expect(r.skipped).toBe(0);
  expect(r.volume).toBeCloseTo(5_000_000 - 0.5 * 100 * 100 * 50, -3);
});
