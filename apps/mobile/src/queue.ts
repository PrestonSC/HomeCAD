import { useSyncExternalStore } from 'react';
import { getCloud } from './cloud';
import type { Op } from './outbox';
import { SyncQueue } from './sync-queue';

/** The phone's one queue of changes waiting for the server. */
export const queue = new SyncQueue(getCloud);

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => queue.setOnline(true));
  window.addEventListener('offline', () => queue.setOnline(false));
}

export const usePending = (): readonly Op[] =>
  useSyncExternalStore(queue.subscribe, () => queue.pending);
export const useOnline = (): boolean => useSyncExternalStore(queue.subscribe, () => queue.online);
