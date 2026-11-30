import { appDataDir, join } from '@tauri-apps/api/path';
import { invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { mkdir, readDir, readFile, remove } from '@tauri-apps/plugin-fs';
import type { TauriDeps } from './tauri';

const FILTERS = [{ name: 'HomeCAD project', extensions: ['hcad'] }];

/**
 * The real OS wiring for the Tauri adapter. Dialogs and reads use the official plugins (their scopes are set in
 * `src-tauri/capabilities/default.json`); the crash-safe write is the app's own `save_atomic` command, because the
 * fs plugin cannot fsync. Exercised by the in-app self-test (`HOMECAD_SELFTEST=1`, see `selftest.ts`), since native
 * dialogs cannot be scripted.
 */
export function createTauriDeps(): TauriDeps {
  return {
    pickOpen: async () => {
      const picked = await open({ multiple: false, directory: false, filters: FILTERS });
      return typeof picked === 'string' ? picked : null;
    },
    pickSave: async (suggestedName) =>
      (await save({ defaultPath: suggestedName, filters: FILTERS })) ?? null,
    readFile: (path) => readFile(path),
    saveAtomic: async (path, bytes, { backup }) => {
      // Raw binary body (no JSON array of numbers); the path travels in a header.
      await invoke('save_atomic', bytes, {
        headers: { 'x-path': encodeURIComponent(path), 'x-backup': backup ? '1' : '0' },
      });
    },
    openUrl: (url) => openUrl(url),
    launchPaths: () => invoke<string[]>('launch_files'),
    onOpenPath: (handler) => listen<string>('open-file', (e) => handler(e.payload)),
    appDataDir: () => appDataDir(),
    join: (...parts) => join(...parts),
    basename: (path) => path.split(/[\\/]/).pop() ?? path,
    mkdirp: (path) => mkdir(path, { recursive: true }),
    readDir: async (path) => (await readDir(path)).filter((e) => e.isFile).map((e) => e.name),
    remove: (path) => remove(path),
    setWindowTitle: (title) => getCurrentWindow().setTitle(title),
    onCloseRequested: (handler) =>
      getCurrentWindow().onCloseRequested(async (event) => {
        // the handler decides; a failure while asking must never trap the user in an unclosable window
        const allow = await handler().catch(() => true);
        if (!allow) event.preventDefault();
      }),
    confirm: (message, options) =>
      ask(message, {
        title: options?.title ?? 'HomeCAD',
        kind: 'warning',
        okLabel: options?.okLabel ?? 'OK',
        cancelLabel: options?.cancelLabel ?? 'Cancel',
      }),
  };
}
