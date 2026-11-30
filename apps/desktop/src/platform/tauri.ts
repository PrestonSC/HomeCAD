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

/** Everything the Tauri adapter needs from the OS. The real implementation is `tauri-deps.ts`; tests pass a fake. */
export interface TauriDeps {
  /** Native "Open" dialog for a project file; `null` if cancelled. */
  pickOpen(): Promise<string | null>;
  /** Native "Save" dialog; `null` if cancelled. */
  pickSave(suggestedName: string): Promise<string | null>;
  readFile(path: string): Promise<Uint8Array>;
  /** Crash-safe write (Rust): temp file, fsync, optional `.bak` of the previous version, rename. */
  saveAtomic(path: string, bytes: Uint8Array, options: { backup: boolean }): Promise<void>;
  appDataDir(): Promise<string>;
  join(...parts: string[]): Promise<string>;
  basename(path: string): string;
  mkdirp(path: string): Promise<void>;
  readDir(path: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  confirm(
    message: string,
    options?: { title?: string; okLabel?: string; cancelLabel?: string },
  ): Promise<boolean>;
  /** Project files the app was started with (double-clicked in the file manager, "Open with…"). */
  launchPaths(): Promise<string[]>;
  /** Calls `handler` when the OS asks the running app to open a file (macOS). Returns the unregister function. */
  onOpenPath(handler: (path: string) => void): Promise<() => void>;
  /** Opens a link in the default browser. */
  openUrl(url: string): Promise<void>;
  /** The native window's title bar. */
  setWindowTitle(title: string): Promise<void>;
  /** Registers a handler for the window's close button; it may veto the close. Returns the unregister function. */
  onCloseRequested(handler: () => Promise<boolean>): Promise<() => void>;
}

const RECENTS_FILE = 'recent.json';

/** The Tauri plugins report errors as plain strings; map the ones the UI cares about. */
export function mapTauriError(e: unknown, what: string): PlatformError {
  if (e instanceof PlatformError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  if (/no such file|not found|os error 2\b|cannot find the (file|path)|enoent/i.test(msg))
    return new PlatformError('NOT_FOUND', `${what}: the file no longer exists`);
  if (
    /forbidden path|not allowed|permission|access is denied|os error 13\b|eacces|scope/i.test(msg)
  )
    return new PlatformError('PERMISSION_DENIED', `${what}: permission denied`);
  return new PlatformError('IO', `${what}: ${msg}`);
}

const withExtension = (path: string): string =>
  path.toLowerCase().endsWith(PROJECT_EXTENSION) ? path : `${path}${PROJECT_EXTENSION}`;

export function createTauriAdapter(deps: TauriDeps): PlatformAdapter {
  const refFor = (path: string): FileRef => ({ id: path, name: deps.basename(path), path });

  const read = async (path: string): Promise<OpenedFile> => {
    try {
      return { ref: refFor(path), bytes: await deps.readFile(path) };
    } catch (e) {
      throw mapTauriError(e, `Could not open ${deps.basename(path)}`);
    }
  };

  const write = async (path: string, bytes: Uint8Array, backup: boolean): Promise<void> => {
    try {
      await deps.saveAtomic(path, bytes, { backup });
    } catch (e) {
      throw mapTauriError(e, `Could not save ${deps.basename(path)}`);
    }
  };

  const appPath = async (name: string): Promise<string> => {
    assertSafeName(name);
    return deps.join(await deps.appDataDir(), name);
  };

  const adapter: PlatformAdapter = {
    kind: 'tauri',
    canSaveInPlace: true,

    async openProject() {
      const path = await deps.pickOpen();
      return path === null ? null : read(path);
    },

    async launchFile() {
      for (const path of await deps.launchPaths().catch(() => [])) {
        try {
          return await read(path);
        } catch {
          // a file that cannot be read is not worth stopping the app starting for; the rest of the list may be fine
        }
      }
      return null;
    },

    onOpenFile(handler) {
      let off: (() => void) | null = null;
      let stopped = false;
      void deps
        .onOpenPath((path) => void read(path).then(handler, () => undefined))
        .then((un) => (stopped ? un() : (off = un)));
      return () => {
        stopped = true;
        off?.();
      };
    },

    async openRecent(ref) {
      if (!ref.path) throw new PlatformError('UNSUPPORTED', 'This recent file has no path');
      return read(ref.path);
    },

    async saveProject(bytes, target) {
      if (!target.path)
        throw new PlatformError('UNSUPPORTED', 'This file has no path on disk; use Save As');
      await write(target.path, bytes, true);
      return target;
    },

    async saveProjectAs(bytes, suggestedName) {
      const picked = await deps.pickSave(suggestedName);
      if (picked === null) return null;
      const path = withExtension(picked);
      await write(path, bytes, true);
      return refFor(path);
    },

    async exportFile(bytes, suggestedName) {
      const path = await deps.pickSave(suggestedName);
      if (path === null) return false;
      await write(path, bytes, false); // exports are derived files: no .bak clutter
      return true;
    },

    async readAppFile(name) {
      const path = await appPath(name);
      try {
        return await deps.readFile(path);
      } catch (e) {
        const err = mapTauriError(e, `Could not read ${name}`);
        if (err.code === 'NOT_FOUND') return null;
        throw err;
      }
    },

    async writeAppFile(name, bytes) {
      const path = await appPath(name);
      await deps.mkdirp(await deps.appDataDir());
      await write(path, bytes, false);
    },

    async removeAppFile(name) {
      const path = await appPath(name);
      try {
        await deps.remove(path);
      } catch (e) {
        const err = mapTauriError(e, `Could not remove ${name}`);
        if (err.code !== 'NOT_FOUND') throw err;
      }
    },

    async listAppFiles(prefix = '') {
      try {
        const names = await deps.readDir(await deps.appDataDir());
        return names
          .filter((n) => n.startsWith(prefix) && !n.endsWith('.tmp') && !n.endsWith('.bak'))
          .sort();
      } catch (e) {
        const err = mapTauriError(e, 'Could not list app files');
        if (err.code === 'NOT_FOUND') return [];
        throw err;
      }
    },

    async getRecents() {
      return deserializeRecents(await adapter.readAppFile(RECENTS_FILE));
    },
    async addRecent(entry: RecentFile) {
      await adapter.writeAppFile(
        RECENTS_FILE,
        serializeRecents(addRecent(await adapter.getRecents(), entry)),
      );
    },
    async removeRecent(id) {
      await adapter.writeAppFile(
        RECENTS_FILE,
        serializeRecents(removeRecent(await adapter.getRecents(), id)),
      );
    },
    async clearRecents() {
      await adapter.removeAppFile(RECENTS_FILE);
    },

    confirm: (message, options) => deps.confirm(message, options),
    openExternal: async (url) => {
      if (!url.startsWith('https://'))
        throw new PlatformError('UNSUPPORTED', 'Only https links can be opened');
      await deps.openUrl(url);
    },
    setWindowTitle: (title) => deps.setWindowTitle(title),
    onCloseRequested(handler) {
      let off: (() => void) | undefined;
      let stopped = false;
      void deps
        .onCloseRequested(handler)
        .then((unregister) => (stopped ? unregister() : (off = unregister)))
        .catch(() => undefined);
      return () => {
        stopped = true;
        off?.();
      };
    },
  };
  return adapter;
}
