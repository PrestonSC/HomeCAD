import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { AppProvider } from './app/app-context';
import { startPhoneSync } from './app/phone-sync-wiring';
import { AppController } from './app/app-controller';
import { createPlatform } from './platform';
import { PlatformProvider } from './platform/context';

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

/** `HOMECAD_SELFTEST=1` (Tauri only) runs the platform self-test against the real plugins, writes a report and exits. */
async function runSelfTestIfRequested(): Promise<boolean> {
  if (!('__TAURI_INTERNALS__' in window)) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  if (!(await invoke<boolean>('selftest_mode'))) return false;
  const { runPlatformSelfTest } = await import('./platform/selftest');
  const { createTauriDeps } = await import('./platform/tauri-deps');
  let report;
  try {
    report = await runPlatformSelfTest(createTauriDeps());
  } catch (e) {
    report = {
      passed: false,
      steps: [
        {
          name: 'self-test crashed',
          ok: false,
          detail: e instanceof Error ? e.message : String(e),
          ms: 0,
        },
      ],
      appDataDir: '',
    };
  }
  await invoke('selftest_report', {
    report: JSON.stringify(report, null, 2),
    passed: report.passed,
  });
  return true;
}

void (async () => {
  if (await runSelfTestIfRequested()) return; // the Rust side exits the app once the report is written
  const bench = await benchConfig();
  if (bench) {
    const { BenchPage } = await import('./bench/BenchPage'); // keeps three.js out of the normal bundle
    root.render(<BenchPage {...bench} />);
    return;
  }
  const platform = await createPlatform();
  // Created once, outside React, so StrictMode's double-mounting cannot tear it down.
  const app = new AppController(platform);
  await app.init();
  startPhoneSync(app);
  // End-to-end tests drive the real app through its command bus; this is off unless `?testhooks` is in the URL.
  if (new URLSearchParams(window.location.search).has('testhooks'))
    (window as unknown as { __homecad: unknown }).__homecad = app;
  // Lets end-to-end tests run jobs in the real web workers (and check that WebAssembly loads in the built bundle).
  if (new URLSearchParams(window.location.search).has('testhooks'))
    (window as unknown as { __homecadWorkers: unknown }).__homecadWorkers = async () => {
      const [{ createGeometryPool }, { transfer }] = await Promise.all([
        import('./workers/geometry-pool'),
        import('comlink'),
      ]);
      return Object.assign(createGeometryPool(2), { transfer });
    };
  root.render(
    <StrictMode>
      <PlatformProvider platform={platform}>
        <AppProvider app={app}>
          <App />
        </AppProvider>
      </PlatformProvider>
    </StrictMode>,
  );
})();
