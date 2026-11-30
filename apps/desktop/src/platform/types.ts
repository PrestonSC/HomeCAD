/**
 * The only door between the UI and the operating system (docs/architecture/overview.md §2.6).
 * UI code never imports Tauri or touches `window.showOpenFilePicker`; it asks the `PlatformAdapter`.
 * There are two implementations: Tauri (native dialogs, atomic saves) and browser (dev and e2e).
 */

/** Points at a file the user chose. Opaque to the UI. */
export interface FileRef {
  /** Stable key: the absolute path on desktop, a generated id in the browser. */
  readonly id: string;
  /** File name shown in the UI. */
  readonly name: string;
  /** Absolute path (desktop only). */
  readonly path?: string;
}

export interface OpenedFile {
  readonly ref: FileRef;
  readonly bytes: Uint8Array;
}

export interface RecentFile {
  readonly ref: FileRef;
  /** ISO timestamp of the last open or save. */
  readonly openedAt: string;
  readonly projectName?: string;
}

export type PlatformErrorCode =
  'PERMISSION_DENIED' | 'NOT_FOUND' | 'IO' | 'UNSUPPORTED' | 'INVALID_NAME';

export class PlatformError extends Error {
  constructor(
    readonly code: PlatformErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PlatformError';
  }
}

export interface PlatformAdapter {
  readonly kind: 'tauri' | 'browser';
  /** True when `saveProject` can overwrite the opened file. Otherwise it downloads a copy (browser fallback). */
  readonly canSaveInPlace: boolean;

  /** Shows the open dialog. `null` if the user cancels. */
  openProject(): Promise<OpenedFile | null>;
  /** The project file the app was started with (double-click, "Open with…"), if any. Desktop only. */
  launchFile?(): Promise<OpenedFile | null>;
  /** Calls `handler` when the OS asks the running app to open a file. Returns a function that stops listening. Desktop only. */
  onOpenFile?(handler: (file: OpenedFile) => void): () => void;
  /** Reopens a file from the recent list. May ask for permission again in the browser. */
  openRecent(ref: FileRef): Promise<OpenedFile>;
  /** Overwrites `target` safely (desktop: temp file, fsync, `.bak`, rename). */
  saveProject(bytes: Uint8Array, target: FileRef): Promise<FileRef>;
  /** Shows the save dialog. `null` if the user cancels. */
  saveProjectAs(bytes: Uint8Array, suggestedName: string): Promise<FileRef | null>;
  /** Saves a derived file (CSV, PDF, GLB…) via a save dialog or a download. `false` if cancelled. */
  exportFile(bytes: Uint8Array, suggestedName: string, mime: string): Promise<boolean>;

  /** Small private files: settings, user catalog, recovery copies. Flat names: letters, digits, `.`, `_`, `-`. */
  readAppFile(name: string): Promise<Uint8Array | null>;
  writeAppFile(name: string, bytes: Uint8Array): Promise<void>;
  removeAppFile(name: string): Promise<void>;
  listAppFiles(prefix?: string): Promise<string[]>;

  getRecents(): Promise<RecentFile[]>;
  addRecent(entry: RecentFile): Promise<void>;
  removeRecent(id: string): Promise<void>;
  clearRecents(): Promise<void>;

  /** Opens a web page in the person's own browser. Only https links. */
  openExternal(url: string): Promise<void>;

  /** The window's title bar (the page title in a browser). */
  setWindowTitle(title: string): Promise<void>;

  /**
   * Calls `handler` when the user tries to close the window; the window stays open if it resolves to `false`.
   * Returns a function that removes the handler. Absent where the page itself can warn (browsers use `beforeunload`).
   */
  onCloseRequested?(handler: () => Promise<boolean>): () => void;

  /** Native confirmation dialog (e.g. "Discard unsaved changes?"). */
  confirm(
    message: string,
    options?: { title?: string; okLabel?: string; cancelLabel?: string },
  ): Promise<boolean>;
}

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** App file names are flat and boring on purpose: no paths, no traversal. */
export function assertSafeName(name: string): void {
  if (!SAFE_NAME.test(name) || name.includes('..')) {
    throw new PlatformError('INVALID_NAME', `Invalid app file name '${name}'`);
  }
}

export const PROJECT_EXTENSION = '.hcad';

/** `Lake house` → `Lake house.hcad`; leaves names that already end in `.hcad`; strips characters filesystems reject. */
export function projectFileName(projectName: string): string {
  const printable = Array.from(projectName)
    .filter((c) => c.charCodeAt(0) >= 32) // drop control characters
    .join('');
  const cleaned =
    printable
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim()
      .replace(/\.+$/, '') || 'Untitled';
  return cleaned.toLowerCase().endsWith(PROJECT_EXTENSION)
    ? cleaned
    : `${cleaned}${PROJECT_EXTENSION}`;
}
