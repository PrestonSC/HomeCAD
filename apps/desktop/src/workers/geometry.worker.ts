/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import Module from 'manifold-3d/manifold';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import type { GeometryApi } from './geometry-api';
import { createBasicJobs, manifoldSelfTest, type ManifoldModule } from './geometry-impl';

const api: GeometryApi = {
  ...createBasicJobs(),
  manifoldSelfTest: () =>
    manifoldSelfTest(
      () => Module({ locateFile: () => wasmUrl }) as unknown as Promise<ManifoldModule>,
    ),
};

Comlink.expose(api);
