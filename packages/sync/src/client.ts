import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

export type Cloud = SupabaseClient<Database>;

export interface CloudOptions {
  readonly url: string;
  /** The project's public (anon) key. Never the service key. */
  readonly anonKey: string;
  /** Where the session is kept: the browser's localStorage by default; the desktop app passes its secure store. */
  readonly storage?: {
    getItem(key: string): string | null | Promise<string | null>;
    setItem(key: string, value: string): void | Promise<void>;
    removeItem(key: string): void | Promise<void>;
  };
  /** `false` for a one-shot client (tests, publishing from a script). */
  readonly persistSession?: boolean;
}

/** A typed client for the project's Supabase. The session refreshes itself; the one place that decides how it is stored. */
export function createCloud(o: CloudOptions): Cloud {
  return createClient<Database>(o.url, o.anonKey, {
    auth: {
      persistSession: o.persistSession ?? true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'implicit',
      ...(o.storage ? { storage: o.storage } : {}),
    },
  });
}
