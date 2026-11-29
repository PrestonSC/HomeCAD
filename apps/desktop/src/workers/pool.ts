import * as Comlink from 'comlink';

/** What the pool needs from a worker: the message port to talk to, and a way to kill it. */
export interface WorkerHandle {
  readonly endpoint: Comlink.Endpoint;
  terminate(): void;
}
export type WorkerFactory = () => WorkerHandle;

export class JobCancelled extends Error {
  constructor(message = 'The job was cancelled') {
    super(message);
    this.name = 'JobCancelled';
  }
}
export class JobTimedOut extends Error {
  constructor(ms: number) {
    super(`The job did not finish in ${ms} ms`);
    this.name = 'JobTimedOut';
  }
}

export interface RunOptions {
  /** Aborting cancels the job: dropped if it is still queued, and the worker running it is killed and replaced if not. */
  readonly signal?: AbortSignal;
  /** Higher runs first; equal priorities run in the order they were submitted. Default 0. */
  readonly priority?: number;
  /** Cancels the job (as `JobTimedOut`) if it takes longer than this. */
  readonly timeoutMs?: number;
}

interface Slot<Api extends object> {
  readonly handle: WorkerHandle;
  readonly remote: Comlink.Remote<Api>;
  job: Job<Api> | null;
}

interface Job<Api extends object> {
  readonly call: (api: Comlink.Remote<Api>) => Promise<unknown>;
  readonly priority: number;
  readonly seq: number;
  readonly resolve: (v: unknown) => void;
  readonly reject: (e: unknown) => void;
  readonly signal: AbortSignal | undefined;
  readonly timeoutMs: number | undefined;
  /** Removes the job's abort and timeout listeners. */
  cleanup: () => void;
  settled: boolean;
}

export interface PoolStats {
  readonly workers: number;
  readonly busy: number;
  readonly queued: number;
  readonly completed: number;
  readonly cancelled: number;
}

/**
 * A fixed-size pool of workers that all expose the same Comlink API. Jobs queue when every worker is busy. Because a running
 * WebAssembly job cannot be interrupted politely, *cancelling a running job terminates its worker* and a fresh one is started
 * the next time it is needed. Large arrays travel without copying: wrap them with `Comlink.transfer`.
 */
export class WorkerPool<Api extends object> {
  private readonly slots: Array<Slot<Api> | null>;
  private readonly queue: Array<Job<Api>> = [];
  private seq = 0;
  private completed = 0;
  private cancelled = 0;
  private disposed = false;

  constructor(
    private readonly factory: WorkerFactory,
    readonly size: number,
  ) {
    if (!Number.isInteger(size) || size < 1)
      throw new RangeError('A pool needs at least one worker');
    this.slots = Array.from({ length: size }, () => null);
  }

  /** Runs `call` on a free worker (waiting for one if needed). Rejects with `JobCancelled` or `JobTimedOut` if cancelled. */
  run<R>(call: (api: Comlink.Remote<Api>) => Promise<R>, options: RunOptions = {}): Promise<R> {
    if (this.disposed) return Promise.reject(new JobCancelled('The pool has been shut down'));
    if (options.signal?.aborted) return Promise.reject(new JobCancelled());
    return new Promise<R>((resolve, reject) => {
      const job: Job<Api> = {
        call,
        priority: options.priority ?? 0,
        seq: this.seq++,
        resolve: resolve as (v: unknown) => void,
        reject,
        signal: options.signal,
        timeoutMs: options.timeoutMs,
        cleanup: () => undefined,
        settled: false,
      };
      const onAbort = (): void => this.cancel(job, new JobCancelled());
      options.signal?.addEventListener('abort', onAbort, { once: true });
      const timer =
        options.timeoutMs === undefined
          ? undefined
          : setTimeout(
              () => this.cancel(job, new JobTimedOut(options.timeoutMs!)),
              options.timeoutMs,
            );
      job.cleanup = () => {
        options.signal?.removeEventListener('abort', onAbort);
        clearTimeout(timer);
      };
      this.queue.push(job);
      this.queue.sort((a, b) => b.priority - a.priority || a.seq - b.seq);
      this.pump();
    });
  }

  stats(): PoolStats {
    return {
      workers: this.slots.filter(Boolean).length,
      busy: this.slots.filter((s) => s?.job).length,
      queued: this.queue.length,
      completed: this.completed,
      cancelled: this.cancelled,
    };
  }

  /** Stops every worker and cancels everything that is waiting or running. */
  dispose(): void {
    this.disposed = true;
    for (const job of [...this.queue])
      this.cancel(job, new JobCancelled('The pool has been shut down'));
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot) continue;
      if (slot.job) this.cancel(slot.job, new JobCancelled('The pool has been shut down'));
      else this.kill(i);
    }
  }

  // ───────────────────────────── internals ─────────────────────────────

  private pump(): void {
    while (this.queue.length > 0) {
      let index = this.slots.findIndex((s) => s !== null && s.job === null);
      if (index < 0) index = this.slots.findIndex((s) => s === null);
      if (index < 0) return; // every worker is busy: wait
      const job = this.queue.shift()!;
      const slot = (this.slots[index] ??= this.spawn());
      this.start(index, slot, job);
    }
  }

  private spawn(): Slot<Api> {
    const handle = this.factory();
    return { handle, remote: Comlink.wrap<Api>(handle.endpoint), job: null };
  }

  private start(index: number, slot: Slot<Api>, job: Job<Api>): void {
    slot.job = job;
    let result: Promise<unknown>;
    try {
      result = job.call(slot.remote);
    } catch (e) {
      result = Promise.reject(e);
    }
    result.then(
      (value) => this.finish(index, slot, job, () => job.resolve(value)),
      (error) => this.finish(index, slot, job, () => job.reject(error)),
    );
  }

  private finish(index: number, slot: Slot<Api>, job: Job<Api>, settle: () => void): void {
    if (job.settled) return; // already cancelled: its worker was killed
    job.settled = true;
    job.cleanup();
    slot.job = null;
    this.completed++;
    settle();
    if (this.slots[index] === slot) this.pump();
  }

  private cancel(job: Job<Api>, reason: Error): void {
    if (job.settled) return;
    job.settled = true;
    job.cleanup();
    this.cancelled++;
    const queued = this.queue.indexOf(job);
    if (queued >= 0) this.queue.splice(queued, 1);
    else {
      const index = this.slots.findIndex((s) => s?.job === job);
      if (index >= 0) this.kill(index);
    }
    job.reject(reason);
    if (!this.disposed) this.pump();
  }

  private kill(index: number): void {
    const slot = this.slots[index];
    if (!slot) return;
    this.slots[index] = null;
    slot.remote[Comlink.releaseProxy]();
    slot.handle.terminate();
  }
}
