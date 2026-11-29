import { openKv } from './idb';
import type { BrowserEnv, FilePickerType, FsaHandle } from './browser';

interface FsaWindow {
  showOpenFilePicker?: (o: {
    types?: FilePickerType[];
    multiple?: boolean;
  }) => Promise<FsaHandle[]>;
  showSaveFilePicker?: (o: {
    suggestedName?: string;
    types?: FilePickerType[];
  }) => Promise<FsaHandle>;
}

export interface BrowserEnvOptions {
  /** Force the `<input>`/download fallback even where the File System Access API exists (used by e2e, which cannot drive native pickers). */
  readonly disableFileSystemAccess?: boolean;
}

/** Real browser wiring for `createBrowserAdapter`. Not unit-tested directly: covered by the Playwright e2e. */
export async function createBrowserEnv(options: BrowserEnvOptions = {}): Promise<BrowserEnv> {
  const w = window as unknown as FsaWindow;
  const useFsa =
    !options.disableFileSystemAccess &&
    typeof w.showOpenFilePicker === 'function' &&
    typeof w.showSaveFilePicker === 'function';
  const kv = await openKv(indexedDB);

  return {
    ...(useFsa
      ? {
          showOpenFilePicker: w.showOpenFilePicker!.bind(window),
          showSaveFilePicker: w.showSaveFilePicker!.bind(window),
        }
      : {}),
    kv,
    confirm: (message) => window.confirm(message),
    setTitle: (title) => {
      document.title = title;
    },
    randomId: () => crypto.randomUUID(),

    pickFileViaInput: (accept) =>
      new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        input.style.display = 'none';
        const finish = (file: File | null): void => {
          input.remove();
          resolve(file);
        };
        input.addEventListener('change', () => finish(input.files?.[0] ?? null));
        input.addEventListener('cancel', () => finish(null));
        document.body.appendChild(input);
        input.click();
      }),

    download: (bytes, name, mime) => {
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
  };
}
