import type { GeometryApi } from './geometry-api';
import { WorkerPool, type WorkerHandle } from './pool';

/** One worker in a real Web Worker (module worker, bundled by Vite). */
export function createGeometryWorker(): WorkerHandle {
  const worker = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' });
  return { endpoint: worker, terminate: () => worker.terminate() };
}

/** Leave a core for the UI: at least one worker, at most four (meshing is bursty, not constant). */
export function defaultPoolSize(cores: number = navigator.hardwareConcurrency || 2): number {
  return Math.max(1, Math.min(4, cores - 1));
}

export const createGeometryPool = (size = defaultPoolSize()): WorkerPool<GeometryApi> =>
  new WorkerPool<GeometryApi>(createGeometryWorker, size);
