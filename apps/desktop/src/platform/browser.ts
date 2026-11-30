import type { KvStore } from './idb';
import { addRecent, deserializeRecents, removeRecent, serializeRecents } from './recents';
import {
  assertSafeName,
  PROJECT_EXTENSION,
  PlatformError,
  type FileRef,
  type OpenedFile,
  type PlatformAdapter,
  type RecentFile,
} from './types';

// Minimal File System Access API types (not in TypeScript's DOM lib). Chromium only; everyone else uses the fallback.
export interface FsaWritable {
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}
export interface FsaHandle {
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FsaWritable>;
  queryPermission?(d: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(d: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
}
export interface FilePickerType {
  description: string;
  accept: Record<string, string[]>;
}

/** Everything the browser adapter needs from the page. The real values come from `createPlatform`; tests pass fakes. */
export interface BrowserEnv {
  /** Present only where the File System Access API exists and is enabled. */
  readonly showOpenFilePicker?: (o: {
    types?: FilePickerType[];
    multiple?: boolean;
  }) => Promise<FsaHandle[]>;
  readonly showSaveFilePicker?: (o: {
    suggestedName?: string;
    types?: FilePickerType[];
  }) => Promise<FsaHandle>;
  /** Fallback: an `<input type="file">`. `null` if the user cancels. */
  pickFileViaInput(accept: string): Promise<File | null>;
  /** Fallback: hand the user a download. */
  download(bytes: Uint8Array, name: string, mime: string): void;
  kv: KvStore;
  confirm(message: string): boolean;
  setTitle(title: string): void;
  randomId(): string;
}

const RECENTS_KEY = 'app:recent.json';
const PROJECT_TYPES: FilePickerType[] = [
  { description: 'HomeCAD project', accept: { 'application/zip': [PROJECT_EXTENSION] } },
];

const isAbort = (e: unknown): boolean => (e as { name?: string } | null)?.name === 'AbortError';

function mapBrowserError(e: unknown, what: string): PlatformError {
  if (e instanceof PlatformError) return e;
  const name = (e as { name?: string } | null)?.name;
  const msg = e instanceof Error ? e.message : String(e);
  if (name === 'NotFoundError')
    return new PlatformError('NOT_FOUND', `${what}: the file no longer exists`);
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return new PlatformError('PERMISSION_DENIED', `${what}: permission denied`);
  return new PlatformError('IO', `${what}: ${msg}`);
}

const withExtension = (name: string): string =>
  name.toLowerCase().endsWith(PROJECT_EXTENSION) ? name : `${name}${PROJECT_EXTENSION}`;

export function createBrowserAdapter(env: BrowserEnv): PlatformAdapter {
  const fsa = env.showOpenFilePicker !== undefined && env.showSaveFilePicker !== undefined;

  async function ensurePermission(
    h: FsaHandle,
    mode: 'read' | 'readwrite',
    what: string,
  ): Promise<void> {
    if (!h.queryPermission) return;
    let state = await h.queryPermission({ mode });
    if (state === 'prompt' && h.requestPermission) state = await h.requestPermission({ mode });
    if (state !== 'granted')
      throw new PlatformError('PERMISSION_DENIED', `${what}: permission denied`);
  }

  async function writeHandle(h: FsaHandle, bytes: Uint8Array): Promise<void> {
    const w = await h.createWritable();
    try {
      await w.write(bytes);
      await w.close(); // the browser swaps the file in only on close, so a failed write leaves the original intact
    } catch (e) {
      await w.abort?.().catch(() => undefined);
      throw e;
    }
  }

  async function remember(handle: FsaHandle): Promise<FileRef> {
    const ref: FileRef = { id: env.randomId(), name: handle.name };
    await env.kv.set(`handle:${ref.id}`, handle);
    return ref;
  }

  const adapter: PlatformAdapter = {
    kind: 'browser',
    canSaveInPlace: fsa,

    async openProject() {
      if (fsa) {
        let handle: FsaHandle | undefined;
        try {
          [handle] = await env.showOpenFilePicker!({ types: PROJECT_TYPES, multiple: false });
        } catch (e) {
          if (isAbort(e)) return null;
          throw mapBrowserError(e, 'Could not open the file');
        }
        if (!handle) return null;
        try {
          const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
          return { ref: await remember(handle), bytes };
        } catch (e) {
          throw mapBrowserError(e, `Could not open ${handle.name}`);
        }
      }
      const file = await env.pickFileViaInput(PROJECT_EXTENSION);
      if (!file) return null;
      return {
        ref: { id: env.randomId(), name: file.name },
        bytes: new Uint8Array(await file.arrayBuffer()),
      };
    },

    async openRecent(ref): Promise<OpenedFile> {
      const handle = await env.kv.get<FsaHandle>(`handle:${ref.id}`);
      if (!handle)
        throw new PlatformError(
          'NOT_FOUND',
          `${ref.name} cannot be reopened automatically in this browser; use Open`,
        );
      try {
        await ensurePermission(handle, 'read', `Could not open ${ref.name}`);
        return { ref, bytes: new Uint8Array(await (await handle.getFile()).arrayBuffer()) };
      } catch (e) {
        throw mapBrowserError(e, `Could not open ${ref.name}`);
      }
    },

    async saveProject(bytes, target) {
      const handle = await env.kv.get<FsaHandle>(`handle:${target.id}`);
      if (!handle) {
        env.download(bytes, withExtension(target.name), 'application/zip'); // no way to overwrite: hand over a copy
        return target;
      }
      try {
        await ensurePermission(handle, 'readwrite', `Could not save ${target.name}`);
        await writeHandle(handle, bytes);
        return target;
      } catch (e) {
        throw mapBrowserError(e, `Could not save ${target.name}`);
      }
    },

    async saveProjectAs(bytes, suggestedName) {
      const name = withExtension(suggestedName);
      if (!fsa) {
        env.download(bytes, name, 'application/zip');
        return { id: env.randomId(), name };
      }
      let handle: FsaHandle;
      try {
        handle = await env.showSaveFilePicker!({ suggestedName: name, types: PROJECT_TYPES });
      } catch (e) {
        if (isAbort(e)) return null;
        throw mapBrowserError(e, 'Could not save the file');
      }
      try {
        await writeHandle(handle, bytes);
        return await remember(handle);
      } catch (e) {
        throw mapBrowserError(e, `Could not save ${handle.name}`);
      }
    },

    async exportFile(bytes, suggestedName, mime) {
      if (!fsa) {
        env.download(bytes, suggestedName, mime);
        return true;
      }
      try {
        const handle = await env.showSaveFilePicker!({ suggestedName });
        await writeHandle(handle, bytes);
        return true;
      } catch (e) {
        if (isAbort(e)) return false;
        throw mapBrowserError(e, `Could not export ${suggestedName}`);
      }
    },

    async readAppFile(name) {
      assertSafeName(name);
      return (await env.kv.get<Uint8Array>(`app:${name}`)) ?? null;
    },
    async writeAppFile(name, bytes) {
      assertSafeName(name);
      await env.kv.set(`app:${name}`, bytes);
    },
    async removeAppFile(name) {
      assertSafeName(name);
      await env.kv.delete(`app:${name}`);
    },
    async listAppFiles(prefix = '') {
      return (await env.kv.keys(`app:${prefix}`)).map((k) => k.slice('app:'.length));
    },

    async getRecents() {
      return deserializeRecents((await env.kv.get<Uint8Array>(RECENTS_KEY)) ?? null);
    },
    async addRecent(entry: RecentFile) {
      // Without a stored handle (the download/upload fallback) the file could be listed but never reopened.
      if ((await env.kv.get(`handle:${entry.ref.id}`)) === undefined) return;
      await env.kv.set(RECENTS_KEY, serializeRecents(addRecent(await adapter.getRecents(), entry)));
    },
    async removeRecent(id) {
      await env.kv.set(RECENTS_KEY, serializeRecents(removeRecent(await adapter.getRecents(), id)));
      await env.kv.delete(`handle:${id}`);
    },
    async clearRecents() {
      for (const r of await adapter.getRecents()) await env.kv.delete(`handle:${r.ref.id}`);
      await env.kv.delete(RECENTS_KEY);
    },

    async confirm(message) {
      return env.confirm(message);
    },

    async openExternal(url) {
      if (!url.startsWith('https://'))
        throw new PlatformError('UNSUPPORTED', 'Only https links can be opened');
      window.open(url, '_blank', 'noopener,noreferrer');
    },

    async setWindowTitle(title) {
      env.setTitle(title);
    },
  };
  return adapter;
}
