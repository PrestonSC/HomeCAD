import type { Cloud } from '@homecad/sync';
import { addAdHoc, setNotes, setPurchased } from './data';
import { enqueue, flush, isNetworkError, type Op } from './outbox';
import { loadQueue, saveQueue } from './storage';

type Listener = () => void;

/**
 * The changes made on this phone that the server has not confirmed. Each change is sent at once when there is a
 * connection and kept (and saved to the phone) when there is not; it is sent again when the connection returns.
 */
export class SyncQueue {
  private queue: Op[] = loadQueue();
  private listeners = new Set<Listener>();
  private flushing = false;
  online = typeof navigator === 'undefined' ? true : navigator.onLine;
  lastRefused: string | null = null;

  constructor(private readonly cloud: () => Cloud) {}

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  private emit(): void {
    for (const l of this.listeners) l();
  }
  get pending(): readonly Op[] {
    return this.queue;
  }
  /** Replaces the queue wholesale (used when a not-yet-sent offline item is removed). */
  set(queue: Op[]): void {
    this.queue = queue;
    saveQueue(queue);
    this.emit();
  }

  setOnline(online: boolean): void {
    this.online = online;
    this.emit();
    if (online) void this.flush();
  }

  /** Records a change and tries to send it. Always succeeds from the screen's point of view unless the server refuses. */
  async submit(op: Op): Promise<string | null> {
    if (this.online && this.queue.length === 0) {
      const error = await this.send(op);
      if (error === null) return null;
      if (!isNetworkError(error)) return error;
      this.online = false;
    }
    this.set(enqueue(this.queue, op));
    return null;
  }

  private send(op: Op): Promise<string | null> {
    const c = this.cloud();
    const run = async (): Promise<string | null> => {
      const r =
        op.kind === 'purchased'
          ? await setPurchased(c, op.itemId, op.qty)
          : op.kind === 'notes'
            ? await setNotes(c, op.itemId, op.text)
            : await addAdHoc(
                c,
                op.listId,
                {
                  name: op.name,
                  quantity: op.quantity,
                  ...(op.purchasedQty ? { purchasedQty: op.purchasedQty } : {}),
                  ...(op.note ? { note: op.note } : {}),
                },
                () => op.key,
              );
      return r.ok ? null : r.message;
    };
    return run().catch((e: unknown) => (e instanceof Error ? e.message : 'network error'));
  }

  async flush(): Promise<void> {
    if (this.flushing || this.queue.length === 0) return;
    this.flushing = true;
    try {
      const r = await flush(this.queue, (op) => this.send(op));
      this.queue = r.remaining;
      saveQueue(this.queue);
      if (r.refused.length > 0) this.lastRefused = r.refused[0]!;
      if (r.remaining.length > 0) this.online = false;
    } finally {
      this.flushing = false;
      this.emit();
    }
  }
}
