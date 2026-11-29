import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import type { BomController, BomState } from './bom-controller';
import type { SelectionState } from '@homecad/core';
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

/** What is selected and hovered; re-renders when either changes. */
export function useSelectionState(): SelectionState {
  const app = useApp();
  return useSyncExternalStore(app.selection.subscribe.bind(app.selection) as never, () =>
    app.selection.state.getState(),
  );
}

/** The material list and its controller. Keeps the list current while a panel that shows it is open. */
export function useBom(): { readonly bom: BomController; readonly state: BomState } {
  const app = useApp();
  const bom = app.bom;
  useEffect(() => {
    bom.start();
    return () => bom.stop();
  }, [bom]);
  const state = useSyncExternalStore(bom.subscribe, bom.getSnapshot);
  return { bom, state };
}
