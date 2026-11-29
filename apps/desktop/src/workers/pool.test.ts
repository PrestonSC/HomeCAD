import * as Comlink from 'comlink';
import { describe, expect, it } from 'vitest';
import { createBasicJobs, manifoldSelfTest, type ManifoldModule } from './geometry-impl';
import type { GeometryApi } from './geometry-api';
import { JobCancelled, JobTimedOut, WorkerPool, type WorkerHandle } from './pool';

/** A "worker" that lives in this process: the same Comlink protocol over a MessageChannel, killable like a real one. */
function inProcessFactory(log: { spawned: number; terminated: number }) {
  return (): WorkerHandle => {
    log.spawned++;
    const { port1, port2 } = new MessageChannel();
    const api = {
      ...createBasicJobs(),
      manifoldSelfTest: () => Promise.reject(new Error('not in this test')),
      meshPart: () => Promise.reject(new Error('not in this test')),
    } satisfies GeometryApi;
    Comlink.expose(api, port2 as unknown as Comlink.Endpoint);
    return {
      endpoint: port1 as unknown as Comlink.Endpoint,
      terminate() {
        log.terminated++;
        port1.close();
        port2.close();
      },
    };
  };
}

const make = (size: number) => {
  const log = { spawned: 0, terminated: 0 };
  const pool = new WorkerPool<GeometryApi>(inProcessFactory(log), size);
  return { pool, log };
};

describe('WorkerPool', () => {
  it('round-trips a job', async () => {
    const { pool } = make(1);
    expect(await pool.run((api) => api.echo({ a: [1, 2, 3], b: 'x' }))).toEqual({
      a: [1, 2, 3],
      b: 'x',
    });
    pool.dispose();
  });

  it('starts workers only when needed', async () => {
    const { pool, log } = make(3);
    expect(log.spawned).toBe(0);
    await pool.run((api) => api.echo(1));
    expect(log.spawned).toBe(1);
    pool.dispose();
  });

  it('runs jobs side by side up to its size, and queues the rest', async () => {
    const { pool, log } = make(2);
    const jobs = [0, 1, 2, 3].map(() => pool.run((api) => api.sleep(20)));
    await Promise.resolve();
    expect(pool.stats()).toMatchObject({ workers: 2, busy: 2, queued: 2 });
    await Promise.all(jobs);
    expect(log.spawned).toBe(2);
    expect(pool.stats()).toMatchObject({ busy: 0, queued: 0, completed: 4 });
    pool.dispose();
  });

  it('runs higher priority first, otherwise in order', async () => {
    const { pool } = make(1);
    const order: string[] = [];
    const run = (name: string, priority?: number) =>
      pool
        .run((api) => api.echo(name), priority === undefined ? {} : { priority })
        .then((n) => void order.push(String(n)));
    const blocker = pool.run((api) => api.sleep(20));
    const all = [run('low-1'), run('low-2'), run('high', 5), run('mid', 2)];
    await Promise.all([blocker, ...all]);
    expect(order).toEqual(['high', 'mid', 'low-1', 'low-2']);
    pool.dispose();
  });

  it('transfers arrays instead of copying them', async () => {
    const { pool } = make(1);
    const values = new Float64Array([1, 2, 3, 4]);
    const r = await pool.run((api) => api.sumAndReturn(Comlink.transfer(values, [values.buffer])));
    expect(r.sum).toBe(10);
    expect([...r.values]).toEqual([1, 2, 3, 4]);
    expect(values.byteLength).toBe(0); // the buffer moved: it is no longer ours
    pool.dispose();
  });

  it('an error in a job rejects that job and leaves the worker usable', async () => {
    const { pool } = make(1);
    await expect(pool.run((api) => api.manifoldSelfTest())).rejects.toThrow('not in this test');
    expect(await pool.run((api) => api.echo(7))).toBe(7);
    pool.dispose();
  });

  describe('cancellation', () => {
    it('a queued job is dropped without ever running', async () => {
      const { pool } = make(1);
      const blocker = pool.run((api) => api.sleep(30));
      const ctl = new AbortController();
      let ran = false;
      const queued = pool.run(async (api) => ((ran = true), api.echo(1)), { signal: ctl.signal });
      ctl.abort();
      await expect(queued).rejects.toBeInstanceOf(JobCancelled);
      await blocker;
      expect(ran).toBe(false);
      expect(pool.stats()).toMatchObject({ queued: 0, cancelled: 1 });
      pool.dispose();
    });

    it('a running job is cancelled by killing its worker, and the pool recovers', async () => {
      const { pool, log } = make(1);
      const ctl = new AbortController();
      const long = pool.run((api) => api.sleep(60_000), { signal: ctl.signal });
      await new Promise((r) => setTimeout(r, 10));
      ctl.abort();
      await expect(long).rejects.toBeInstanceOf(JobCancelled);
      expect(log.terminated).toBe(1);
      // the next job gets a fresh worker and works
      expect(await pool.run((api) => api.echo('after'))).toBe('after');
      expect(log.spawned).toBe(2);
      pool.dispose();
    });

    it('an already-aborted signal never starts', async () => {
      const { pool, log } = make(1);
      const ctl = new AbortController();
      ctl.abort();
      await expect(pool.run((api) => api.echo(1), { signal: ctl.signal })).rejects.toBeInstanceOf(
        JobCancelled,
      );
      expect(log.spawned).toBe(0);
    });

    it('cancelling one job does not disturb the others', async () => {
      const { pool } = make(2);
      const ctl = new AbortController();
      const doomed = pool.run((api) => api.sleep(60_000), { signal: ctl.signal });
      const fine = pool.run(async (api) => (await api.sleep(30), api.echo('fine')));
      await new Promise((r) => setTimeout(r, 10));
      ctl.abort();
      await expect(doomed).rejects.toBeInstanceOf(JobCancelled);
      expect(await fine).toBe('fine');
      pool.dispose();
    });

    it('a job that takes too long times out and frees its worker', async () => {
      const { pool } = make(1);
      await expect(pool.run((api) => api.sleep(60_000), { timeoutMs: 20 })).rejects.toBeInstanceOf(
        JobTimedOut,
      );
      expect(await pool.run((api) => api.echo(1))).toBe(1);
      pool.dispose();
    });

    it('a job that finishes in time is not timed out later', async () => {
      const { pool } = make(1);
      expect(await pool.run((api) => api.echo(1), { timeoutMs: 200 })).toBe(1);
      await new Promise((r) => setTimeout(r, 250));
      expect(pool.stats().cancelled).toBe(0);
      pool.dispose();
    });
  });

  it('dispose cancels everything and refuses new work', async () => {
    const { pool, log } = make(1);
    const running = pool.run((api) => api.sleep(60_000));
    const queued = pool.run((api) => api.echo(1));
    await new Promise((r) => setTimeout(r, 10));
    pool.dispose();
    await expect(running).rejects.toBeInstanceOf(JobCancelled);
    await expect(queued).rejects.toBeInstanceOf(JobCancelled);
    await expect(pool.run((api) => api.echo(1))).rejects.toBeInstanceOf(JobCancelled);
    expect(log.terminated).toBe(1);
  });

  it('needs at least one worker', () => {
    expect(
      () => new WorkerPool<GeometryApi>(inProcessFactory({ spawned: 0, terminated: 0 }), 0),
    ).toThrow(RangeError);
  });
});

describe('manifold self-test', () => {
  it('passes with the real WebAssembly module', async () => {
    const report = await manifoldSelfTest(async () => {
      const { default: Module } = await import('manifold-3d/manifold');
      return Module() as unknown as Promise<ManifoldModule>;
    });
    expect(report.detail).toBe('manifold-3d works');
    expect(report.ok).toBe(true);
    expect(report.volume).toBeCloseTo(984_375_000, 0);
  }, 30_000);

  it('reports a module that fails to load instead of throwing', async () => {
    const report = await manifoldSelfTest(() => Promise.reject(new Error('no wasm here')));
    expect(report).toMatchObject({ ok: false, detail: 'no wasm here' });
  });

  it('reports a wrong answer', async () => {
    const wrong: ManifoldModule = {
      setup() {},
      Manifold: {
        cube: () => {
          const solid = { volume: () => 1, subtract: () => solid, translate: () => solid };
          return solid;
        },
      },
    };
    expect(await manifoldSelfTest(async () => wrong)).toMatchObject({
      ok: false,
      detail: 'wrong volume',
    });
  });
});
