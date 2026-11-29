# Platform layer (`apps/desktop/src/platform`)

Everything the app needs from the operating system (open and save dialogs, reading and writing files, recent files, small private
files, confirmation dialogs) goes through one interface, `PlatformAdapter` (`types.ts`). UI code gets it from `usePlatform()` and never
imports Tauri or the browser's file APIs. There are two implementations, chosen at startup by `createPlatform()`.

| | Tauri (`tauri.ts`) | Browser (`browser.ts`) |
|---|---|---|
| Open / Save As | native dialogs (`plugin-dialog`) | File System Access API (Chromium); otherwise `<input type=file>` and a download |
| Save in place | yes, crash-safe (below) | yes with the File System Access API (the browser swaps the file in on close, so a failed write keeps the original); otherwise a download of a copy |
| Recent files | `recent.json` in the app data folder, newest first, max 10 | the same list in IndexedDB, **only files with a stored handle** (the fallback cannot reopen files, so it does not list them) |
| App files (settings, user catalog, recovery copies) | files in the app data folder | IndexedDB |
| Used for | the shipped app | `pnpm dev:web`, e2e tests, anyone without the desktop build |

Both are built from a small `deps`/`env` object (`TauriDeps`, `BrowserEnv`), so all the logic is unit-tested with in-memory fakes and only the thin
wiring (`tauri-deps.ts`, `browser-env.ts`) touches real APIs.

## Crash-safe saves (Tauri)
The fs plugin cannot `fsync`, so saving is the app's own Rust command, `save_atomic` (`src-tauri/src/lib.rs`):
1. write `<file>.tmp` beside the target and `fsync` it,
2. if a backup is wanted and the file exists, **copy** it to `<file>.bak` (a copy, so the real file never goes missing),
3. atomically rename the temp file over the target, then sync the folder.

A crash or power cut leaves the old file or the new one, never a mix. Project saves keep a `.bak`; exports and app files do not. A failed write removes
its temp file and leaves the original alone. The bytes travel as a raw binary body (not a JSON array), and the path as a percent-encoded header.

## What the app may touch
- **The app data folder** (`$APPDATA`): always.
- **Files the user picks in a native dialog:** added to the filesystem scope at runtime by the dialog plugin, and remembered across restarts by the
  persisted-scope plugin, so "Open recent" keeps working.
- **Nothing else.** `save_atomic` refuses relative paths, `..`, and anything outside those two. Note that the `fs:scope` entry in
  `capabilities/default.json` only governs the plugin's own commands; the custom command enforces the same rule itself.

## Self-test
Native dialogs cannot be scripted, but everything behind them can be checked. Running the app with `HOMECAD_SELFTEST=1` runs the platform layer
against the **real** plugins, scopes and Rust command, writes a JSON report (`HOMECAD_SELFTEST_OUT`, default in the temp folder) and exits with
status 0 or 1:

```bash
HOMECAD_SELFTEST=1 xvfb-run -a src-tauri/target/debug/homecad-desktop    # Linux CI; just run the binary on macOS/Windows
```

It covers app files, atomic save with `.bak` and no leftover temp files, a 20 MB binary round trip, a real `.hcad` through `file-format`,
recents, and that writes and reads outside the allowed folders and `..` paths are refused. CI runs it on every PR. It caught a real bug when first run:
the custom command was checking the wrong scope and refusing to write into the app data folder.

## Known limits
- The File System Access API and the native dialogs themselves are not covered by automated tests (they cannot be driven). The logic around them is.
- Symbolic links inside the app data folder are not resolved before the scope check.
- Opening a `.hcad` by double-click or from the command line (file association) is P13-06.
