import { deckDefinition } from './deck/generate';
import { fenceDefinition } from './fence/generate';
import { patioDefinition } from './patio/generate';
import { railingDefinition } from './railing/generate';
import { stairDefinition } from './stair/generate';
import { footingDefinition } from './footing/generate';
import { AssemblyRegistry } from './registry';
import { slabDefinition } from './slab/generate';

/** Every generator HomeCAD ships. Each generator's task adds itself here. */
export function createDefaultRegistry(): AssemblyRegistry {
  return new AssemblyRegistry()
    .register(slabDefinition)
    .register(footingDefinition)
    .register(deckDefinition)
    .register(stairDefinition)
    .register(railingDefinition)
    .register(fenceDefinition)
    .register(patioDefinition);
}
