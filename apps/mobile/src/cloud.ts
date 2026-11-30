import { createCloud, type Cloud } from '@homecad/sync';

/** The project's address and public key, baked in at build time (Render's environment settings; `.env.local` for development). */
export const config = {
  url: (import.meta.env['VITE_SUPABASE_URL'] as string | undefined) ?? '',
  anonKey: (import.meta.env['VITE_SUPABASE_ANON_KEY'] as string | undefined) ?? '',
};
export const configured = (): boolean =>
  /^https?:\/\//.test(config.url) && config.anonKey.length > 10;

let cloud: Cloud | undefined;
/** One client for the whole app: it keeps the session. */
export const getCloud = (): Cloud =>
  (cloud ??= createCloud({ url: config.url, anonKey: config.anonKey }));
