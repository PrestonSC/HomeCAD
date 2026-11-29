import { createBrowserAdapter } from './browser';
import { createBrowserEnv } from './browser-env';
import { createTauriAdapter } from './tauri';
import { createTauriDeps } from './tauri-deps';
import type { PlatformAdapter } from './types';

export * from './types';
export { addRecent, removeRecent } from './recents';

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Picks the right adapter for where we are running. The only place that knows about both. */
export async function createPlatform(): Promise<PlatformAdapter> {
  if (isTauri()) return createTauriAdapter(createTauriDeps());
  const disable = new URLSearchParams(window.location.search).has('nofsa');
  return createBrowserAdapter(await createBrowserEnv({ disableFileSystemAccess: disable }));
}
