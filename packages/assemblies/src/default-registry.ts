import { deckDefinition } from './deck/generate';
import { footingDefinition } from './footing/generate';
import { AssemblyRegistry } from './registry';
import { slabDefinition } from './slab/generate';

/** Every generator HomeCAD ships. Each generator's task adds itself here. */
export function createDefaultRegistry(): AssemblyRegistry {
  return new AssemblyRegistry()
    .register(slabDefinition)
    .register(footingDefinition)
    .register(deckDefinition);
}
