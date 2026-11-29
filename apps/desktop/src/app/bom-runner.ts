import type { WorkerPool } from '../workers/pool';
import type { BomApi } from '../workers/bom-api';
import type { BomRunner } from './bom-controller';

/** Runs takeoffs in a Web Worker. The worker is created on the first build and lives as long as the page. */
export function workerBomRunner(): BomRunner {
  let pool: Promise<WorkerPool<BomApi>> | undefined;
  return async (request, signal) => {
    pool ??= import('../workers/bom-pool').then((m) => m.createBomPool(1));
    const p = await pool;
    return p.run((api) => api.build(request), { signal });
  };
}
