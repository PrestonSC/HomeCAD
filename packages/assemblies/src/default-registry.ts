import { AssemblyRegistry } from './registry';

/** Every generator HomeCAD ships. Each generator's task adds itself here. */
export function createDefaultRegistry(): AssemblyRegistry {
  return new AssemblyRegistry();
}
