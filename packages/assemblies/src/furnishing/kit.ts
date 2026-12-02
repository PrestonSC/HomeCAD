import { quatFromBasis, TRANSFORM_IDENTITY, type Vec3 } from '@homecad/core';
import type { GeneratedPart } from '../types';

/** What a surface looks like: the material class sets the shine, the colour is given with each piece. */
export type Cls =
  | 'matte'
  | 'satin'
  | 'gloss'
  | 'wood'
  | 'metal'
  | 'chrome'
  | 'glass'
  | 'fabric'
  | 'rubber'
  | 'stone'
  | 'screen';

export const IN = 25.4;

const clamp = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));
const toRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const toHex = (r: number, g: number, b: number): string =>
  `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`;

/** A colour made lighter (f > 1) or darker (f < 1). */
export function shade(hex: string, f: number): string {
  const [r, g, b] = toRgb(hex);
  return f >= 1
    ? toHex(r + (255 - r) * (f - 1), g + (255 - g) * (f - 1), b + (255 - b) * (f - 1))
    : toHex(r * f, g * f, b * f);
}

/**
 * Builds a model out of boxes and discs. Every piece is a flat sheet of a `display.mat.*` item (never bought, never in the cut list) with
 * its own thickness and colour, so a refrigerator can have doors, handles and a kick plate without being a block.
 * The frame is the model's own: the middle of the footprint on the floor, the front along +y.
 */
export class Kit {
  readonly parts: GeneratedPart[] = [];
  private n = 0;

  private add(
    role: string,
    cls: Cls,
    color: string,
    outline: ReadonlyArray<{ x: number; y: number }>,
    z0: number,
    z1: number,
  ): void {
    const t = z1 - z0;
    if (!(t > 0.01)) return;
    this.parts.push({
      roleKey: `display/${role}-${this.n++}`,
      catalogItemId: `display.mat.${cls}`,
      transform: { position: { x: 0, y: 0, z: z0 }, rotation: TRANSFORM_IDENTITY.rotation },
      dims: {
        kind: 'sheet',
        outline: { outer: outline.map((p) => ({ x: p.x, y: p.y })) },
        thicknessOverride: t,
      },
      layer: 'furnishing',
      finish: [{ catalogItemId: `display.mat.${cls}`, color }],
    });
  }

  /** A disc standing on its edge, facing the front (+y): a washer door, a fan guard, a clock. It runs from y0 to y1 (y1 further front). */
  discY(
    role: string,
    cls: Cls,
    color: string,
    cx: number,
    cz: number,
    r: number,
    y0: number,
    y1: number,
    sides = 28,
  ): this {
    if (!(y1 - y0 > 0.01)) return this;
    this.parts.push({
      roleKey: `display/${role}-${this.n++}`,
      catalogItemId: `display.mat.${cls}`,
      // turned a quarter about x: the outline's y becomes up, and its thickness runs back from y1
      transform: {
        position: { x: 0, y: y1, z: 0 },
        rotation: { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 },
      },
      dims: {
        kind: 'sheet',
        outline: {
          outer: Array.from({ length: sides }, (_, i) => ({
            x: cx + r * Math.cos((2 * Math.PI * i) / sides),
            y: cz + r * Math.sin((2 * Math.PI * i) / sides),
          })),
        },
        thicknessOverride: y1 - y0,
      },
      layer: 'furnishing',
      finish: [{ catalogItemId: `display.mat.${cls}`, color }],
    });
    return this;
  }

  /**
   * A bar from a to b with a rectangular section `width` wide in the plane it lies in and `thickness` across it. `normal` says which way across
   * (the truss plane's normal): a truss member is 3-1/2 in deep in its plane and 1-1/2 in thick.
   */
  bar(
    role: string,
    cls: Cls,
    color: string,
    a: Vec3,
    b: Vec3,
    width: number,
    thickness: number,
    normal: Vec3 = { x: 1, y: 0, z: 0 },
  ): this {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1) return this;
    const xh = { x: dx / len, y: dy / len, z: dz / len };
    const dot = normal.x * xh.x + normal.y * xh.y + normal.z * xh.z;
    let zh = { x: normal.x - dot * xh.x, y: normal.y - dot * xh.y, z: normal.z - dot * xh.z };
    const zl = Math.hypot(zh.x, zh.y, zh.z) || 1;
    zh = { x: zh.x / zl, y: zh.y / zl, z: zh.z / zl };
    // y = z × x
    const yh = {
      x: zh.y * xh.z - zh.z * xh.y,
      y: zh.z * xh.x - zh.x * xh.z,
      z: zh.x * xh.y - zh.y * xh.x,
    };
    this.parts.push({
      roleKey: `display/${role}-${this.n++}`,
      catalogItemId: `display.mat.${cls}`,
      transform: {
        position: {
          x: a.x - zh.x * (thickness / 2),
          y: a.y - zh.y * (thickness / 2),
          z: a.z - zh.z * (thickness / 2),
        },
        rotation: quatFromBasis(xh, yh, zh),
      },
      dims: {
        kind: 'sheet',
        outline: {
          outer: [
            { x: 0, y: -width / 2 },
            { x: len, y: -width / 2 },
            { x: len, y: width / 2 },
            { x: 0, y: width / 2 },
          ],
        },
        thicknessOverride: thickness,
      },
      layer: 'framing',
      finish: [{ catalogItemId: `display.mat.${cls}`, color }],
    });
    return this;
  }

  /**
   * A round tube (a solid cylinder) from a to b with radius `r`, in any direction: pipe, a bolt, a rod, a handle. Built as a circle outline
   * extruded along the axis.
   */
  tube(role: string, cls: Cls, color: string, a: Vec3, b: Vec3, r: number, sides = 14): this {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.05 || r <= 0) return this;
    const zh = { x: dx / len, y: dy / len, z: dz / len };
    // any vector not parallel to the axis gives the first side direction
    const ref = Math.abs(zh.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
    let xh = {
      x: ref.y * zh.z - ref.z * zh.y,
      y: ref.z * zh.x - ref.x * zh.z,
      z: ref.x * zh.y - ref.y * zh.x,
    };
    const xl = Math.hypot(xh.x, xh.y, xh.z) || 1;
    xh = { x: xh.x / xl, y: xh.y / xl, z: xh.z / xl };
    const yh = {
      x: zh.y * xh.z - zh.z * xh.y,
      y: zh.z * xh.x - zh.x * xh.z,
      z: zh.x * xh.y - zh.y * xh.x,
    };
    this.parts.push({
      roleKey: `display/${role}-${this.n++}`,
      catalogItemId: `display.mat.${cls}`,
      transform: { position: { x: a.x, y: a.y, z: a.z }, rotation: quatFromBasis(xh, yh, zh) },
      dims: {
        kind: 'sheet',
        outline: {
          outer: Array.from({ length: sides }, (_, i) => ({
            x: r * Math.cos((2 * Math.PI * i) / sides),
            y: r * Math.sin((2 * Math.PI * i) / sides),
          })),
        },
        thicknessOverride: len,
      },
      layer: 'furnishing',
      finish: [{ catalogItemId: `display.mat.${cls}`, color }],
    });
    return this;
  }

  /** A box from corner to corner. */
  box(
    role: string,
    cls: Cls,
    color: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ): this {
    const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0];
    const [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
    const [az, bz] = z0 < z1 ? [z0, z1] : [z1, z0];
    if (bx - ax < 0.01 || by - ay < 0.01) return this;
    this.add(
      role,
      cls,
      color,
      [
        { x: ax, y: ay },
        { x: bx, y: ay },
        { x: bx, y: by },
        { x: ax, y: by },
      ],
      az,
      bz,
    );
    return this;
  }

  /** A box from the middle of its bottom face. */
  boxC(
    role: string,
    cls: Cls,
    color: string,
    cx: number,
    cy: number,
    z0: number,
    sx: number,
    sy: number,
    sz: number,
  ): this {
    return this.box(
      role,
      cls,
      color,
      cx - sx / 2,
      cy - sy / 2,
      z0,
      cx + sx / 2,
      cy + sy / 2,
      z0 + sz,
    );
  }

  /** A round disc or post standing up (a knob, a burner, a table top, a pedestal). */
  disc(
    role: string,
    cls: Cls,
    color: string,
    cx: number,
    cy: number,
    r: number,
    z0: number,
    z1: number,
    sides = 20,
  ): this {
    this.add(
      role,
      cls,
      color,
      Array.from({ length: sides }, (_, i) => ({
        x: cx + r * Math.cos((2 * Math.PI * i) / sides),
        y: cy + r * Math.sin((2 * Math.PI * i) / sides),
      })),
      z0,
      z1,
    );
    return this;
  }

  /** An oval (a round table seat that is longer one way). */
  oval(
    role: string,
    cls: Cls,
    color: string,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    z0: number,
    z1: number,
    sides = 24,
  ): this {
    this.add(
      role,
      cls,
      color,
      Array.from({ length: sides }, (_, i) => ({
        x: cx + rx * Math.cos((2 * Math.PI * i) / sides),
        y: cy + ry * Math.sin((2 * Math.PI * i) / sides),
      })),
      z0,
      z1,
    );
    return this;
  }

  /** A pull on a face at y: a bar standing off on two posts. `vertical` for a door that hinges on the side. */
  pull(x: number, y: number, z: number, len: number, color: string, vertical = false): this {
    const out = 22;
    const th = 12;
    if (vertical) {
      this.box('pull', 'chrome', color, x - th / 2, y, z, x + th / 2, y + 8, z + 14);
      this.box('pull', 'chrome', color, x - th / 2, y, z + len - 14, x + th / 2, y + 8, z + len);
      this.box('pull', 'chrome', color, x - th / 2, y + 8, z, x + th / 2, y + out, z + len);
    } else {
      this.box(
        'pull',
        'chrome',
        color,
        x - len / 2,
        y,
        z - th / 2,
        x - len / 2 + 14,
        y + 8,
        z + th / 2,
      );
      this.box(
        'pull',
        'chrome',
        color,
        x + len / 2 - 14,
        y,
        z - th / 2,
        x + len / 2,
        y + 8,
        z + th / 2,
      );
      this.box(
        'pull',
        'chrome',
        color,
        x - len / 2,
        y + 8,
        z - th / 2,
        x + len / 2,
        y + out,
        z + th / 2,
      );
    }
    return this;
  }

  /** A round knob on a front face. */
  knob(x: number, y: number, z: number, r: number, color: string): this {
    return this.discY('knob', 'rubber', color, x, z, r, y, y + r * 1.2, 14);
  }
}

/** The pieces' colours: the product's own, and ones worked out from it. */
export interface Palette {
  /** The product's main colour. */
  readonly main: string;
  readonly dark: string;
  readonly light: string;
  /** A metal finish (stainless): the class for the main body is `metal`. */
  readonly metal: boolean;
}

export function paletteFrom(color: string, metal: boolean): Palette {
  return { main: color, dark: shade(color, 0.55), light: shade(color, 1.35), metal };
}
