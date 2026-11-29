import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Missing #root element');
const root = createRoot(rootEl);

/** `?bench` (any browser) or `HOMECAD_BENCH=<seconds>` in the environment (Tauri) opens the rendering benchmark. */
async function benchConfig(): Promise<{
  seconds: number;
  instances?: number;
  maxDpr?: number;
  warmupFrames?: number;
  reportToTauri: boolean;
} | null> {
  const params = new URLSearchParams(window.location.search);
  const num = (k: string): number | undefined =>
    params.has(k) && Number.isFinite(Number(params.get(k))) ? Number(params.get(k)) : undefined;
  if (params.has('bench')) {
    return {
      seconds: num('seconds') ?? 8,
      ...(num('instances') !== undefined ? { instances: num('instances')! } : {}),
      ...(num('dpr') !== undefined ? { maxDpr: num('dpr')! } : {}),
      ...(num('warmup') !== undefined ? { warmupFrames: num('warmup')! } : {}),
      reportToTauri: false,
    };
  }
  if ('__TAURI_INTERNALS__' in window) {
    const { invoke } = await import('@tauri-apps/api/core');
    const cfg = await invoke<{
      seconds: number;
      instances: number | null;
      dpr: number | null;
      warmup: number | null;
    } | null>('bench_mode');
    if (cfg) {
      return {
        seconds: cfg.seconds,
        ...(cfg.instances !== null ? { instances: cfg.instances } : {}),
        ...(cfg.dpr !== null ? { maxDpr: cfg.dpr } : {}),
        ...(cfg.warmup !== null ? { warmupFrames: cfg.warmup } : {}),
        reportToTauri: true,
      };
    }
  }
  return null;
}

void benchConfig().then(async (bench) => {
  if (bench) {
    const { BenchPage } = await import('./bench/BenchPage'); // keeps three.js out of the normal bundle
    root.render(<BenchPage {...bench} />);
  } else {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  }
});
