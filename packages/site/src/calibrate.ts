export interface Pt {
  readonly x: number;
  readonly y: number;
}

/**
 * Two-point calibration of an image underlay: the user clicks two places on the picture and says how far apart they really
 * are. Returns the new scale (millimetres per pixel) and the new position of the picture's corner, with the first clicked
 * point staying where it is, so the picture grows or shrinks about it.
 */
export function calibrateUnderlay(
  a: Pt,
  b: Pt,
  knownMm: number,
  current: { readonly scale: number; readonly position: Pt },
): { scale: number; position: Pt } | null {
  const measured = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(measured > 0) || !(knownMm > 0) || !Number.isFinite(knownMm)) return null;
  const k = knownMm / measured;
  return {
    scale: current.scale * k,
    position: {
      x: a.x + (current.position.x - a.x) * k,
      y: a.y + (current.position.y - a.y) * k,
    },
  };
}

/** Pixel size of a PNG or JPEG from its header, without decoding it; `null` for anything else. */
export function imageSize(
  bytes: Uint8Array,
): { width: number; height: number; mime: string } | null {
  const u32 = (i: number): number =>
    ((bytes[i]! << 24) | (bytes[i + 1]! << 16) | (bytes[i + 2]! << 8) | bytes[i + 3]!) >>> 0;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 24 && png.every((v, i) => bytes[i] === v)) {
    const width = u32(16);
    const height = u32(20);
    return width > 0 && height > 0 ? { width, height, mime: 'image/png' } : null;
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = bytes[i + 1]!;
      if (marker === 0xff) {
        i++;
        continue;
      }
      // start-of-frame markers carry the size (not DHT 0xC4, JPG 0xC8, DAC 0xCC)
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        const height = (bytes[i + 5]! << 8) | bytes[i + 6]!;
        const width = (bytes[i + 7]! << 8) | bytes[i + 8]!;
        return width > 0 && height > 0 ? { width, height, mime: 'image/jpeg' } : null;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      i += 2 + ((bytes[i + 2]! << 8) | bytes[i + 3]!);
    }
  }
  return null;
}
