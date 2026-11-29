import { useCallback, useEffect, useState } from 'react';

/**
 * The element's content size, kept current with a ResizeObserver. Returns a callback ref to put on the element, so it also
 * works when the element appears later (e.g. after a loading state), unlike an effect that only looks once at mount.
 */
export function useElementSize(): readonly [
  (el: HTMLElement | null) => void,
  { width: number; height: number },
] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState({ width: 1280, height: 720 });
  const ref = useCallback((node: HTMLElement | null) => setEl(node), []);
  useEffect(() => {
    if (!el) return;
    const read = (): void =>
      setSize((prev) =>
        prev.width === el.clientWidth && prev.height === el.clientHeight
          ? prev
          : { width: el.clientWidth, height: el.clientHeight },
      );
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, size] as const;
}
