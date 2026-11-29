import type { BomApi } from './bom-api';
import { WorkerPool, type WorkerHandle } from './pool';

function createBomWorker(): WorkerHandle {
  const worker = new Worker(new URL('./bom.worker.ts', import.meta.url), { type: 'module' });
  return { endpoint: worker, terminate: () => worker.terminate() };
}

/** One worker is enough: a takeoff is one job at a time, and a newer request cancels the one running. */
export const createBomPool = (size = 1): WorkerPool<BomApi> =>
  new WorkerPool<BomApi>(createBomWorker, size);
