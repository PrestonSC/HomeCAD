/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import Module from 'manifold-3d/manifold';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { applyOps, buildPartMesh, type Wasm } from '@homecad/geometry';
import type { GeometryApi } from './geometry-api';
import { createBasicJobs, manifoldSelfTest, type ManifoldModule } from './geometry-impl';

let wasm: Promise<Wasm> | undefined;
/** Loaded once per worker, the first time a job needs it. */
const loadWasm = (): Promise<Wasm> =>
  (wasm ??= Module({ locateFile: () => wasmUrl }).then((m) => {
    m.setup();
    return m as unknown as Wasm;
  }));

const api: GeometryApi = {
  ...createBasicJobs(),
  async meshPart(part, item) {
    const base = buildPartMesh(part, item);
    if (!base) return null;
    const result =
      part.ops.length > 0
        ? applyOps(await loadWasm(), base, part)
        : { part: base, applied: 0, skipped: [] };
    const { mesh, featureEdges } = result.part;
    return Comlink.transfer(
      {
        mesh: result.part,
        applied: result.applied,
        skipped: result.skipped.map((s) => ({ reason: s.reason })),
      },
      [mesh.positions.buffer, mesh.normals.buffer, mesh.indices.buffer, featureEdges.buffer],
    );
  },
  manifoldSelfTest: () =>
    manifoldSelfTest(
      () => Module({ locateFile: () => wasmUrl }) as unknown as Promise<ManifoldModule>,
    ),
};

Comlink.expose(api);
