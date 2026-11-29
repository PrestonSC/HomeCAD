import type { CatalogItem, Part, Transform, Vec3 } from '@homecad/core';
import { add3, cross3, normalize3, quatFromBasis, scale3 } from '@homecad/core';
import type { Entry, Expected } from './numeric-entry';
import {
  err,
  NO_PREVIEW,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';

/** The rotation that turns a part's +Z (a fastener's head end) to point along `n`. */
export function rotationToward(n: Vec3): Transform['rotation'] {
  const z = normalize3(n);
  const helper: Vec3 = Math.abs(z.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const x = normalize3(cross3(helper, z));
  return quatFromBasis(x, cross3(z, x), z);
}

/**
 * Place Fastener: click a surface and the chosen screw, nail or bolt is driven in there, head flush with the surface and the
 * shank going into the material, square to the face you clicked.
 */
export class FastenerTool implements Tool {
  readonly id = 'fastener';
  readonly name = 'Place fastener';
  private readonly item: CatalogItem | undefined;
  private cursor: Vec3 | null = null;

  constructor(private readonly env: ToolEnv) {
    const item = env.activeItemId ? env.resolver.get(env.activeItemId) : undefined;
    this.item =
      item && item.category === 'fastener' && item.kind === 'unit' && item.unit ? item : undefined;
  }

  prompt(): string {
    return this.item
      ? `${this.item.name}: click a surface to drive it in`
      : 'Choose a screw, nail or bolt in the Catalog first (double-click an item)';
  }
  expects(): Expected | null {
    return null;
  }
  anchor(): Vec3 | null {
    return null;
  }
  pointerMove(input: PointerInput): void {
    this.cursor = input.hit?.point ?? input.point;
  }

  click(input: PointerInput): ToolStep | undefined {
    if (!this.item) return err('Choose a screw, nail or bolt in the Catalog first');
    const hit = input.hit;
    if (!hit) return err('Click on a part: a fastener needs something to go into');
    const length = this.item.unit!.size.z;
    const n = normalize3(hit.normal);
    // the item's origin is its tip: back it into the material by its own length, so the head ends up on the surface
    const position = add3(hit.point, scale3(n, -length));
    const part: Part = {
      id: this.env.ids(),
      phaseCreatedId: this.env.doc.settings.currentPhaseId,
      catalogItemId: this.item.id,
      transform: { position, rotation: rotationToward(n) },
      dims: { kind: 'unit' },
      ops: [],
    };
    return {
      commands: [{ type: 'part.create', payload: { part } }],
      label: `Drive ${this.item.name}`,
    };
  }

  numeric(_entry: Entry, _input?: PointerInput | null): ToolStep | undefined {
    return err('Click on a surface to place a fastener');
  }
  confirm(): ToolStep | undefined {
    return undefined;
  }
  cancel(): boolean {
    return true;
  }
  preview(): Preview {
    return this.cursor ? { boxes: [], lines: [], markers: [this.cursor] } : NO_PREVIEW;
  }
}
