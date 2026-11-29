/// <reference types="vite/client" />

import type { BenchReport } from './bench/instancing';
declare global {
  interface Window {
    __HOMECAD_BENCH__?: BenchReport;
  }
}
