import { createContext, useContext, type ReactNode } from 'react';
import type { PlatformAdapter } from './types';

const PlatformContext = createContext<PlatformAdapter | null>(null);

export function PlatformProvider({
  platform,
  children,
}: {
  readonly platform: PlatformAdapter;
  readonly children: ReactNode;
}) {
  return <PlatformContext.Provider value={platform}>{children}</PlatformContext.Provider>;
}

/** The OS adapter. UI code uses this and never touches Tauri or the File System Access API directly. */
export function usePlatform(): PlatformAdapter {
  const p = useContext(PlatformContext);
  if (!p) throw new Error('usePlatform() must be used inside <PlatformProvider>');
  return p;
}
