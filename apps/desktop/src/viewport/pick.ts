/**
 * Picking by colour: every instance is drawn in a colour that encodes *which batch* and *which instance*, one pixel under the
 * cursor is read back, and the colour is decoded. These functions are the CPU half; the shader in `picker.ts` is the GPU half
 * and must agree with them (the e2e tests check that they do).
 *
 * 32 bits: the top 14 are the batch number plus one (so 0 means "nothing here"), the low 18 are the instance index.
 * (A batch is one shape in one material, so a big model with many different sizes of part needs thousands of them.)
 */
export const INSTANCE_BITS = 18;
export const MAX_BATCHES = (1 << (32 - INSTANCE_BITS)) - 2;
export const MAX_INSTANCES = 1 << INSTANCE_BITS;

export interface PickId {
  readonly batch: number;
  readonly instance: number;
}

export function encodePick(batch: number, instance: number): [number, number, number, number] {
  if (!Number.isInteger(batch) || batch < 0 || batch >= MAX_BATCHES)
    throw new RangeError(`batch ${batch} out of range`);
  if (!Number.isInteger(instance) || instance < 0 || instance >= MAX_INSTANCES)
    throw new RangeError(`instance ${instance} out of range`);
  const v = (((batch + 1) << INSTANCE_BITS) | instance) >>> 0;
  return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
}

/** `null` for the background (all zero) and for anything that cannot be an id. */
export function decodePick(r: number, g: number, b: number, a: number): PickId | null {
  const v = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const tag = v >>> INSTANCE_BITS;
  if (tag === 0) return null;
  return { batch: tag - 1, instance: v & (MAX_INSTANCES - 1) };
}

/**
 * Reads a `size`×`size` block of RGBA pixels (row-major, as `readPixels` returns them) and picks the hit nearest the centre,
 * so a thin edge-on board can still be hovered when the cursor is a pixel or two off.
 */
export function nearestHit(pixels: ArrayLike<number>, size: number): PickId | null {
  const c = (size - 1) / 2;
  let best: PickId | null = null;
  let bestD = Infinity;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const hit = decodePick(pixels[o]!, pixels[o + 1]!, pixels[o + 2]!, pixels[o + 3]!);
      if (!hit) continue;
      const d = (x - c) ** 2 + (y - c) ** 2;
      if (d < bestD) {
        bestD = d;
        best = hit;
      }
    }
  return best;
}
