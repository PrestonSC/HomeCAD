import type { Op } from './outbox';
import type { Item, ListSummary } from './model';

/** Browser storage can be missing or full (private windows): every call degrades to "nothing saved". */
function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* nothing to do: the screen still works, it just will not survive a reload offline */
  }
}

export const loadQueue = (): Op[] => read<Op[]>('homecad.queue', []);
export const saveQueue = (q: readonly Op[]): void => write('homecad.queue', q);
export const loadLists = (): ListSummary[] | null =>
  read<ListSummary[] | null>('homecad.lists', null);
export const saveLists = (l: readonly ListSummary[]): void => write('homecad.lists', l);
export const loadItems = (listId: string): Item[] | null =>
  read<Item[] | null>(`homecad.items.${listId}`, null);
export const saveItems = (listId: string, items: readonly Item[]): void =>
  write(`homecad.items.${listId}`, items);
export const clearAll = (): void => {
  try {
    for (const k of Object.keys(window.localStorage))
      if (k.startsWith('homecad.')) window.localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
};
