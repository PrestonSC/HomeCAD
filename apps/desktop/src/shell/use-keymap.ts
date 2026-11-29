import { useEffect, useState } from 'react';
import type { PlatformAdapter } from '../platform';
import { DEFAULT_SHORTCUTS } from './actions';
import { buildKeymap, parseUserBindings, type Keymap, type KeymapWarning } from './shortcuts';

export const KEYBINDINGS_FILE = 'keybindings.json';

const initial = (): { keymap: Keymap; warnings: readonly KeymapWarning[] } => ({
  keymap: buildKeymap(DEFAULT_SHORTCUTS),
  warnings: [],
});

/** Default shortcuts, overridden by the user's `keybindings.json` in the app data folder (read once at startup). */
export function useKeymap(platform: PlatformAdapter) {
  const [state, setState] = useState(initial);
  useEffect(() => {
    let cancelled = false;
    platform
      .readAppFile(KEYBINDINGS_FILE)
      .then((bytes) => (bytes ? new TextDecoder().decode(bytes) : null))
      .catch(() => null)
      .then((text) => {
        if (cancelled) return;
        const { bindings, warnings: fileWarnings } = parseUserBindings(text);
        const keymap = buildKeymap(DEFAULT_SHORTCUTS, bindings);
        setState({ keymap, warnings: [...fileWarnings, ...keymap.warnings] });
      });
    return () => {
      cancelled = true;
    };
  }, [platform]);
  return state;
}
