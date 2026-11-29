import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlatformAdapter } from '../platform';
import {
  DEFAULT_LAYOUT,
  LAYOUT_FILE,
  debounce,
  parseLayout,
  serializeLayout,
  type LayoutState,
} from './layout';

/**
 * The panel layout, remembered between sessions in the `layout.json` app file. `ready` turns true once the saved layout has
 * been read, so the shell does not flash the default layout first. Saves are debounced and flushed when the page is hidden.
 */
export function useLayout(platform: PlatformAdapter) {
  const [layout, setLayout] = useState<LayoutState>(DEFAULT_LAYOUT);
  const [ready, setReady] = useState(false);
  const ref = useRef<LayoutState>(DEFAULT_LAYOUT);

  const persist = useMemo(
    () =>
      debounce((state: LayoutState) => {
        void platform.writeAppFile(LAYOUT_FILE, serializeLayout(state)).catch(() => undefined); // a layout that fails to save is not worth an error
      }, 400),
    [platform],
  );

  useEffect(() => {
    let cancelled = false;
    platform
      .readAppFile(LAYOUT_FILE)
      .then((bytes) => parseLayout(bytes))
      .catch(() => DEFAULT_LAYOUT)
      .then((loaded) => {
        if (cancelled) return;
        ref.current = loaded;
        setLayout(loaded);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [platform]);

  useEffect(() => {
    const flush = (): void => persist.flush();
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
    };
  }, [persist]);

  const update = useCallback(
    (fn: (s: LayoutState) => LayoutState) => {
      const next = fn(ref.current);
      if (next === ref.current) return;
      ref.current = next;
      setLayout(next);
      persist(next);
    },
    [persist],
  );

  return { layout, update, ready } as const;
}
