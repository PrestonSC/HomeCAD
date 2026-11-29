import { useEffect, useRef, useState } from 'react';
import { formatReport, runInstancingBench, type BenchReport } from './instancing';

interface Props {
  readonly seconds: number;
  readonly instances?: number;
  readonly maxDpr?: number;
  readonly warmupFrames?: number;
  /** In the Tauri harness: send the report to Rust, which writes it to disk and exits the app. */
  readonly reportToTauri?: boolean;
}

/** The P2-01 rendering spike. Open the app with `?bench` (browser) or `HOMECAD_BENCH=8` (Tauri). */
export function BenchPage({ seconds, instances, maxDpr, warmupFrames, reportToTauri }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState<BenchReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    let cancelled = false;
    setReport(null);
    setError(null);
    runInstancingBench(parent, {
      seconds,
      runtime: '__TAURI_INTERNALS__' in window ? 'tauri' : 'web',
      ...(instances !== undefined ? { instances } : {}),
      ...(maxDpr !== undefined ? { maxDpr } : {}),
      ...(warmupFrames !== undefined ? { warmupFrames } : {}),
    })
      .then(async (r) => {
        if (cancelled) return;
        window.__HOMECAD_BENCH__ = r;
        setReport(r);
        if (reportToTauri) {
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('bench_report', { report: JSON.stringify(r, null, 2) });
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [seconds, instances, maxDpr, warmupFrames, reportToTauri, run]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        fontFamily: 'ui-monospace, monospace',
        color: '#e5e7eb',
      }}
    >
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          background: 'rgba(17,24,39,0.88)',
          padding: 12,
          borderRadius: 8,
          maxWidth: 640,
          fontSize: 12,
        }}
      >
        <strong>HomeCAD rendering benchmark (P2-01)</strong>
        {!report && !error && <div>Measuring for {seconds}s while orbiting…</div>}
        {error && (
          <div role="alert" style={{ color: '#fca5a5' }}>
            Failed: {error}
          </div>
        )}
        {report && (
          <>
            <pre data-testid="bench-summary" style={{ whiteSpace: 'pre-wrap', margin: '8px 0' }}>
              {formatReport(report)}
            </pre>
            <button
              onClick={() => void navigator.clipboard?.writeText(JSON.stringify(report, null, 2))}
            >
              Copy JSON
            </button>{' '}
            <button onClick={() => setRun((n) => n + 1)}>Run again</button>
          </>
        )}
      </div>
    </div>
  );
}
