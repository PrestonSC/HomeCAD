import * as Comlink from 'comlink';
import type { GeometryApi, ManifoldReport } from './geometry-api';

/** The pure jobs, separated from the worker wiring so they can be tested without a worker. */
export function createBasicJobs(): Pick<GeometryApi, 'echo' | 'sumAndReturn' | 'sleep'> {
  return {
    echo: (value) => value,
    sumAndReturn(values) {
      let sum = 0;
      for (const v of values) sum += v;
      return Comlink.transfer({ sum, values }, [values.buffer]);
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

export interface ManifoldModule {
  setup(): void;
  Manifold: {
    cube(size: [number, number, number], center?: boolean): ManifoldSolid;
  };
}
interface ManifoldSolid {
  volume(): number;
  subtract(other: ManifoldSolid): ManifoldSolid;
  translate(v: [number, number, number]): ManifoldSolid;
}

const EXPECTED = 1000 ** 3 - 250 ** 3;

/** Builds the check from whatever loads the module, so the same code runs in the worker and in unit tests. */
export async function manifoldSelfTest(
  load: () => Promise<ManifoldModule>,
): Promise<ManifoldReport> {
  const t0 = Date.now();
  try {
    const wasm = await load();
    wasm.setup();
    const loadMs = Date.now() - t0;
    const big = wasm.Manifold.cube([1000, 1000, 1000]);
    const notch = wasm.Manifold.cube([500, 500, 500]).translate([-250, -250, -250]);
    // the notch overlaps the corner by 250 mm in each direction: 250³ is removed, not 500³
    const volume = big.subtract(notch).volume();
    const expected = EXPECTED;
    const ok = Math.abs(volume - expected) < 1;
    return {
      ok,
      volume,
      expectedVolume: expected,
      loadMs,
      detail: ok ? 'manifold-3d works' : 'wrong volume',
    };
  } catch (e) {
    return {
      ok: false,
      volume: 0,
      expectedVolume: EXPECTED,
      loadMs: Date.now() - t0,
      detail: e instanceof Error ? e.message : String(e),
    };
  }
}
