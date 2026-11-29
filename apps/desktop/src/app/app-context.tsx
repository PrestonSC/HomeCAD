import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { AppController, AppSnapshot } from './app-controller';

const AppContext = createContext<AppController | null>(null);

/** The controller is created once, outside React (see main.tsx), so React StrictMode's double effects cannot tear it down. */
export function AppProvider({
  app,
  children,
}: {
  readonly app: AppController;
  readonly children: ReactNode;
}) {
  return <AppContext.Provider value={app}>{children}</AppContext.Provider>;
}

export function useApp(): AppController {
  const app = useContext(AppContext);
  if (!app) throw new Error('useApp() must be used inside <AppProvider>');
  return app;
}

/** The current project, file, history and notices; re-renders when they change. */
export function useAppState(): AppSnapshot {
  const app = useApp();
  return useSyncExternalStore(app.subscribe, app.getSnapshot);
}
