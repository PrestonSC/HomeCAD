/// <reference types="vite/client" />

import type { BenchReport } from './bench/instancing';
declare global {
  /** Set by `vite.config.ts` from `package.json`. */
  const __APP_VERSION__: string;
  interface Window {
    __HOMECAD_BENCH__?: BenchReport;
  }
}

interface ImportMetaEnv {
  /** The Supabase project that holds published lists; with the key below, set when building the app. */
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Where the phone app lives, shown after publishing. */
  readonly VITE_MOBILE_URL?: string;
}
