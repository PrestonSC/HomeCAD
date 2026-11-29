import { feetInches, formatLength } from '@homecad/units';

/** Hello-world shell. The real layout lands in P2-03. */
export function App() {
  const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>HomeCAD</h1>
      <p data-testid="runtime">Runtime: {inTauri ? 'desktop (Tauri)' : 'web'}</p>
      <p data-testid="units">12 ft 6 in = {formatLength(feetInches(12, 6))}</p>
    </main>
  );
}
