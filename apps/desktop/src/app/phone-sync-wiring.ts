import { currentUser, publishMaterialList } from '@homecad/sync';
import { useSyncExternalStore } from 'react';
import type { AppController } from './app-controller';
import { workerBomRunner } from './bom-runner';
import { cloudConfigured, getCloud } from './cloud';
import { PhoneSync, type PhoneSyncState } from './phone-sync';
import { nowIso } from './project-session';

let current: PhoneSync | null = null;

const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* a private window: the choice is just not remembered */
    }
  },
};

/** Starts keeping the phone up to date, if this build knows its Supabase project. Called once, when the app starts. */
export function startPhoneSync(app: AppController): PhoneSync | null {
  if (current || !cloudConfigured()) return current;
  const cloud = getCloud();
  const sync = new PhoneSync({
    store: app.store,
    bus: app.bus,
    runner: workerBomRunner(),
    signedIn: async () => (await currentUser(cloud)) !== null,
    publish: (input) => publishMaterialList(cloud, input),
    now: nowIso,
    storage,
  });
  // signing in (from Send to phone) starts the first sync at once
  cloud.auth.onAuthStateChange((_event, session) => {
    if (session) sync.poke();
  });
  sync.start();
  current = sync;
  return sync;
}

export const phoneSync = (): PhoneSync | null => current;

const NONE = { subscribe: () => () => undefined, snapshot: (): PhoneSyncState | null => null };

/** The automatic sync's state, for the Material List panel; `null` when this build has no Supabase address. */
export function usePhoneSync(): { state: PhoneSyncState | null; sync: PhoneSync | null } {
  const sync = current;
  const state = useSyncExternalStore(
    sync ? sync.subscribe : NONE.subscribe,
    sync ? sync.getSnapshot : NONE.snapshot,
  );
  return { state, sync };
}
