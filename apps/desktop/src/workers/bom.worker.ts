/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import type { BomApi } from './bom-api';
import { computeBom } from './bom-compute';

const api: BomApi = { build: computeBom };
Comlink.expose(api);
