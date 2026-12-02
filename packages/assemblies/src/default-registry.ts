import { ceilingDefinition } from './ceiling/generate';
import { deckDefinition } from './deck/generate';
import { floorDefinition } from './floor/generate';
import { foundationDefinition } from './foundation/generate';
import { gradingPadDefinition } from './grading-pad/generate';
import { fenceDefinition } from './fence/generate';
import { pathDefinition } from './path/generate';
import { masonryWallDefinition } from './masonry-wall/generate';
import { retainingWallDefinition } from './retaining-wall/generate';
import { poolDefinition } from './pool/generate';
import { paintDefinition } from './paint/generate';
import { flooringDefinition } from './flooring/generate';
import { tileDefinition } from './tile/generate';
import { veneerDefinition } from './veneer/generate';
import { trimRunDefinition } from './trim-run/generate';
import { cabinetRunDefinition } from './cabinet-run/generate';
import { openingDefinition } from './opening/generate';
import { closetDefinition } from './closet/generate';
import { wallBoxDefinition } from './wall-box/generate';
import { ceilingFixtureDefinition } from './ceiling-fixture/generate';
import { rackDefinition } from './rack/generate';
import { patioDefinition } from './patio/generate';
import { railingDefinition } from './railing/generate';
import { roofDefinition } from './roof/generate';
import { stairDefinition } from './stair/generate';
import { wallDefinition } from './wall/generate';
import { yardZoneDefinition } from './yard-zone/generate';
import { treeDefinition } from './tree/generate';
import { footingDefinition } from './footing/generate';
import {
  cableRunDefinition,
  ductRunDefinition,
  fixtureDefinition,
  pipeRunDefinition,
} from './plumbing/generate';
import { furnishingDefinition } from './furnishing/generate';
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
    .register(patioDefinition)
    .register(yardZoneDefinition)
    .register(pathDefinition)
    .register(gradingPadDefinition)
    .register(wallDefinition)
    .register(openingDefinition)
    .register(wallBoxDefinition)
    .register(closetDefinition)
    .register(ceilingFixtureDefinition)
    .register(rackDefinition)
    .register(floorDefinition)
    .register(foundationDefinition)
    .register(roofDefinition)
    .register(ceilingDefinition)
    .register(masonryWallDefinition)
    .register(retainingWallDefinition)
    .register(poolDefinition)
    .register(paintDefinition)
    .register(flooringDefinition)
    .register(tileDefinition)
    .register(veneerDefinition)
    .register(trimRunDefinition)
    .register(cabinetRunDefinition)
    .register(fixtureDefinition)
    .register(pipeRunDefinition)
    .register(cableRunDefinition)
    .register(ductRunDefinition)
    .register(furnishingDefinition)
    .register(treeDefinition);
}
