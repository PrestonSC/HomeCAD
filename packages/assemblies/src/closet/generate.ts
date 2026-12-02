import type { Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { paletteFrom } from '../furnishing/kit';
import { buildModel, hasModel } from '../furnishing/models';
import { placeLinear } from '../lib/layout';
import { profileSize } from '../lib/stock';
import { finishedFace } from '../wall-box/generate';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

/** The closet hardware that comes in stock lengths (rods and wire shelves), mm. */
export const CLOSET_STOCK = [48 * IN, 72 * IN, 96 * IN] as const;

/**
 * A closet fitted out behind an opening: a rod (or two) and shelves across the back, on a wall (`host`), in the wall's frame, x along the
 * wall, y across it (the room +y), z up from the wall's base. The closet's space starts at the finished face on `side` and goes `depth`
 * into the next room. Rods and wire shelves are counted in stock lengths (48, 72 or 96 in) and drawn to the closet's width; wood shelves
 * are 1x12 boards with 1x2 cleats on the back and both sides.
 */
export const ClosetParams = z.object({
  /** Along the wall from its start to the middle of the closet. */
  offset: z.number().default(72 * IN),
  /** Clear width between the side walls. */
  width: z
    .number()
    .positive()
    .default(72 * IN),
  /** Clear depth from the wall's face to the back wall. */
  depth: z
    .number()
    .positive()
    .default(24 * IN),
  /** The side of the wall the closet is on. */
  side: z.enum(['interior', 'exterior']).default('interior'),
  /** Where the rod is above the floor (top of the rod): 66 in for a single, 82 in for a double's top rod. */
  rodHeight: z
    .number()
    .positive()
    .default(66 * IN),
  /** A second rod below the first (a double hang closet): top rod at 82 in, lower at 42 in. */
  doubleRod: z.boolean().default(false),
  /** Shelves above the rod: the top one's height above the floor. */
  shelfHeight: z
    .number()
    .positive()
    .default(84 * IN),
  /** Extra shelves under the top one. */
  extraShelves: z.number().int().min(0).max(8).default(0),
  /** The shelf: ventilated wire, or wood boards. */
  shelfStyle: z.enum(['wire', 'wood', 'builtin']).default('wire'),
  /** A built-in's toe kick: its height above the floor (a bottom shelf sits on it), 0 for none. */
  toeKick: z
    .number()
    .min(0)
    .default(4 * IN),
  /** Drawers in a bank at the left of a built-in, on the toe kick (8 in tall each). */
  drawers: z.number().int().min(0).max(5).default(0),
  /** Doors on the front of a built-in, side by side over the bay (beside the drawers), up to `doorHeight` above the floor. */
  doors: z.number().int().min(0).max(4).default(0),
  doorHeight: z
    .number()
    .positive()
    .default(36 * IN),
  /** Towers at the right end of a built-in: full-depth shelf stacks beside the hanging space, each with its own divider and top. */
  towers: z.number().int().min(0).max(3).default(0),
  towerWidth: z
    .number()
    .positive()
    .default(14 * IN),
  /** How tall the towers are (they can be lower or higher than the hanging space's top shelf). */
  towerHeight: z
    .number()
    .positive()
    .default(84 * IN),
  /** Fixed shelves in each tower, spread over its height. */
  towerShelves: z.number().int().min(0).max(10).default(5),
  /** The pull on each drawer and door (a bar pull in the catalog). */
  pullItem: z.string().default('cabinet.hardware.pull-5-nickel'),
  /** The panel material of a built-in (sides, back and fixed shelves). */
  builtinItem: z.string().default('sheet.plywood.sanded.3_4'),
  /** Clothes on hangers in the drawing. */
  hangers: z.boolean().default(true),
});
export type ClosetParams = z.infer<typeof ClosetParams>;

type Host = { studItem?: string; layers?: Array<{ side?: string; kind?: string; item?: string }> };

/** The stock size to buy for a width: the next one up. */
export const stockFor = (width: number): { id: number; pieces: number } => {
  const k = CLOSET_STOCK.findIndex((s) => s >= width - 1);
  return k >= 0
    ? { id: Math.round(CLOSET_STOCK[k]! / IN), pieces: 1 }
    : { id: 96, pieces: Math.ceil(width / CLOSET_STOCK[2]!) };
};

const rot = (yaw: number) => ({ x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) });

/** Role keys: `rod/<n>`, `shelf/<n>` (counted hardware, or boards), `cleat/<name>`, `display/…` (what is drawn). */
export function generateCloset(p: ClosetParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const host = (Object.values(ctx.deps)[0]?.params ?? {}) as Host;
  const depthOf = (id: string): number =>
    id.startsWith('sheet:')
      ? (ctx.catalog.get(id.slice(6))?.sheet?.thickness ?? 0)
      : profileSize(ctx.catalog.get(id))[0];
  const face = finishedFace(host as never, p.side, depthOf);
  const sign = p.side === 'interior' ? 1 : -1;
  // the closet's frame: x along the wall (across its width), y from the wall's face into the closet; turned half way round on the outside
  const yaw = p.side === 'interior' ? 0 : Math.PI;
  const y0 = sign * face; // the wall face
  const back = sign * (face + p.depth); // the back wall
  const xl = p.offset - p.width / 2;
  const xr = p.offset + p.width / 2;
  const rods = p.doubleRod ? [82 * IN, 42 * IN] : [p.rodHeight];
  const lod = ctx.lod !== 'massing';

  // a built-in: sides, back and fixed shelves of sheet goods, floor to the top shelf, with the rod fitted between the sides
  const builtin = p.shelfStyle === 'builtin';
  const sheet = builtin ? ctx.catalog.get(p.builtinItem) : undefined;
  const bt = sheet?.sheet?.thickness ?? 18.2562;
  const innerL = builtin ? xl + bt : xl;
  // towers take the right end; the hanging space is what is left
  const towers = builtin ? p.towers : 0;
  const towerSpan = towers * (p.towerWidth + bt);
  const innerR = builtin ? xr - bt - towerSpan : xr;
  const innerW = innerR - innerL;
  const innerMid = (innerL + innerR) / 2;
  if (builtin && !sheet?.sheet)
    diagnostics.push({
      severity: 'error',
      code: 'CLOSET_NO_ITEM',
      message: `${p.builtinItem} is not a sheet in the catalog`,
    });
  const ymin = Math.min(y0, back);
  const panel = (
    role: string,
    pos: { x: number; y: number; z: number },
    rotation: { x: number; y: number; z: number; w: number },
    w: number,
    h: number,
  ): void => {
    parts.push({
      roleKey: role,
      catalogItemId: p.builtinItem,
      transform: { position: pos, rotation },
      dims: {
        kind: 'sheet',
        outline: {
          outer: [
            { x: 0, y: 0 },
            { x: w, y: 0 },
            { x: w, y: h },
            { x: 0, y: h },
          ],
        },
      },
      layer: 'furnishing',
    } as GeneratedPart);
  };

  /** Counts hardware on a panel already made: slides, hinges and pulls (nothing is drawn for them). */
  const hardware = (role: string, list: ReadonlyArray<readonly [string, number]>): void => {
    const part = parts.find((x) => x.roleKey === role);
    if (!part) return;
    const rules = list.flatMap(([id, n]) =>
      ctx.catalog.get(id) ? [{ catalogItemId: id, pattern: 'count' as const, value: n }] : [],
    );
    if (rules.length > 0) (part as { fastening?: unknown }).fastening = { rules };
  };

  // rods, about a foot from the back wall (the clothes hang in the middle of the depth, a hanger is 20 in wide)
  const rodY = sign * (face + Math.min(p.depth - 6 * IN, p.depth / 2 + 3 * IN));
  const rodStock = stockFor(p.width);
  rods.forEach((top, i) => {
    const item = ctx.catalog.get(`closet.rod-${rodStock.id}`);
    if (!item?.unit) {
      diagnostics.push({
        severity: 'error',
        code: 'CLOSET_NO_ITEM',
        message: `closet.rod-${rodStock.id} is not in the catalog`,
      });
      return;
    }
    const rodSize = item.unit.size;
    // the model's rod is 0.45 of its height up and 18 mm thick
    const z = top - (rodSize.z * 0.45 + 18);
    parts.push({
      roleKey: `rod/${i}`,
      catalogItemId: item.id,
      transform: { position: { x: builtin ? innerMid : p.offset, y: rodY, z }, rotation: rot(yaw) },
      dims: { kind: 'unit' },
      layer: 'furnishing',
    } as GeneratedPart);
    // a closet wider than the longest stock buys more pieces
    for (let k = 1; k < rodStock.pieces; k++)
      parts.push({ ...parts.at(-1)!, roleKey: `rod/${i}/extra-${k}`, layer: 'furnishing' });
    if (item.unit.model && hasModel(item.unit.model) && lod)
      parts.push(
        ...buildModel(
          item.unit.model,
          { w: builtin ? innerW : p.width, d: rodSize.y, h: rodSize.z },
          paletteFrom(item.appearance?.color ?? '#c0c3c6', false),
          { hangers: String(p.hangers ? Math.max(2, Math.round(p.width / 140)) : 0) },
          { x: builtin ? innerMid : p.offset, y: rodY, z, yaw },
        ).map((g) => ({ ...g, roleKey: g.roleKey.replace('display/', `display/rod${i}-`) })),
      );
  });

  // shelves: the top one at shelfHeight, extras evenly between it and the highest rod
  const rodTop = Math.max(...rods);
  const levels = [p.shelfHeight];
  for (let i = 1; i <= p.extraShelves; i++)
    levels.push(p.shelfHeight - (i * (p.shelfHeight - rodTop - 80)) / (p.extraShelves + 1) - 0);
  levels.forEach((z, i) => {
    if (builtin) {
      // a fixed shelf between the sides, in front of the back panel
      const [ya, yb] = y0 < back ? [y0, back - bt] : [back + bt, y0];
      panel(
        `shelf/${i}`,
        { x: innerL, y: ya, z: z - bt },
        { x: 0, y: 0, z: 0, w: 1 },
        innerW,
        yb - ya,
      );
      return;
    }
    if (p.shelfStyle === 'wire') {
      const item = ctx.catalog.get(`closet.wire-shelf-${rodStock.id}`);
      if (!item?.unit) return;
      const sz = item.unit.size;
      const shelfDepth = Math.min(p.depth, 16 * IN);
      parts.push({
        roleKey: `shelf/${i}`,
        catalogItemId: item.id,
        transform: {
          position: { x: p.offset, y: sign * (face + p.depth - shelfDepth / 2), z: z - sz.z },
          rotation: rot(yaw),
        },
        dims: { kind: 'unit' },
        layer: 'furnishing',
      } as GeneratedPart);
      for (let k = 1; k < rodStock.pieces; k++)
        parts.push({ ...parts.at(-1)!, roleKey: `shelf/${i}/extra-${k}` });
      if (item.unit.model && hasModel(item.unit.model) && lod)
        parts.push(
          ...buildModel(
            item.unit.model,
            { w: p.width, d: shelfDepth, h: sz.z },
            paletteFrom(item.appearance?.color ?? '#f2f2f0', false),
            {},
            { x: p.offset, y: sign * (face + p.depth - shelfDepth / 2), z: z - sz.z, yaw },
          ).map((g) => ({ ...g, roleKey: g.roleKey.replace('display/', `display/shelf${i}-`) })),
        );
    } else {
      // 1x12 boards (11-1/4 in) side by side across the depth, on 1x2 cleats on the back and the sides
      const board = 'lumber.spf.1x12';
      const [bw, bt] = profileSize(ctx.catalog.get(board));
      const cleat = 'lumber.spf.1x2';
      const [cw, ct] = profileSize(ctx.catalog.get(cleat));
      const n = Math.max(1, Math.ceil(p.depth / bw));
      for (let b = 0; b < n; b++) {
        const y =
          sign * (face + bw / 2 + b * ((p.depth - bw) / Math.max(1, n - 1)) * (n > 1 ? 1 : 0));
        parts.push({
          roleKey: `shelf/${i}/${b}`,
          catalogItemId: board,
          transform: placeLinear(
            { x: xl, y, z: z - bt / 2 },
            { x: xr, y, z: z - bt / 2 },
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: p.width },
          layer: 'furnishing',
        });
      }
      const zc = z - bt - ct / 2;
      const yb = sign * (face + p.depth - cw / 2);
      parts.push({
        roleKey: `cleat/${i}/back`,
        catalogItemId: cleat,
        transform: placeLinear(
          { x: xl, y: yb, z: zc },
          { x: xr, y: yb, z: zc },
          { roll: Math.PI / 2 },
        ).transform,
        dims: { kind: 'linear', length: p.width },
        layer: 'furnishing',
      });
      for (const [name, x] of [
        ['left', xl + cw / 2],
        ['right', xr - cw / 2],
      ] as const)
        parts.push({
          roleKey: `cleat/${i}/${name}`,
          catalogItemId: cleat,
          transform: placeLinear({ x, y: y0, z: zc }, { x, y: back, z: zc }, { roll: Math.PI / 2 })
            .transform,
          dims: { kind: 'linear', length: p.depth },
          layer: 'furnishing',
        });
    }
  });

  if (builtin && p.toeKick > 0) {
    // a bottom shelf on the toe kick, and the kick board set back from the front
    const [ya, yb] = y0 < back ? [y0, back - bt] : [back + bt, y0];
    panel(
      'shelf/bottom',
      { x: innerL, y: ya, z: p.toeKick - bt },
      { x: 0, y: 0, z: 0, w: 1 },
      innerW,
      yb - ya,
    );
    const setback = 3 * IN;
    const qk = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
    const yk = sign > 0 ? y0 + setback + bt : y0 - setback;
    panel('kick', { x: innerL, y: yk, z: 0 }, qk, innerW, p.toeKick - bt);
  }
  if (builtin && p.drawers > 0) {
    // each drawer: a front flush with the closet's front, two sides, a back and a bottom, all of the panel material
    const dh = 8 * IN;
    const bankW = Math.min(innerW, 30 * IN);
    const dd = Math.min(Math.max(p.depth - 2 * bt - 2 * IN, 6 * IN), 20 * IN);
    const q = { x: 0.5, y: 0.5, z: 0.5, w: 0.5 };
    const qx = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
    const yFront = sign > 0 ? y0 + bt : y0;
    const boxMin = sign > 0 ? y0 + bt : y0 - bt - dd;
    const boxBack = sign > 0 ? y0 + bt + dd : y0 - bt;
    for (let i = 0; i < p.drawers; i++) {
      const z0 = p.toeKick + i * dh;
      const k = `drawer/${i}`;
      panel(`${k}/front`, { x: innerL + 3, y: yFront, z: z0 + 3 }, qx, bankW - 6, dh - 6);
      // the slides (a pair, in the length that fits) and the pull are counted on the front
      const slide =
        dd >= 22 * IN ? 'cabinet.hardware.slide-full-22' : 'cabinet.hardware.slide-full-18';
      hardware(`${k}/front`, [
        [slide, 1],
        [p.pullItem, 1],
      ]);
      panel(`${k}/left`, { x: innerL + 6, y: boxMin, z: z0 + 6 }, q, dd, dh - 24);
      panel(`${k}/right`, { x: innerL + bankW - 6 - bt, y: boxMin, z: z0 + 6 }, q, dd, dh - 24);
      panel(
        `${k}/back`,
        { x: innerL + 6 + bt, y: sign > 0 ? boxBack : boxMin + bt, z: z0 + 6 },
        qx,
        bankW - 12 - 2 * bt,
        dh - 24,
      );
      panel(
        `${k}/bottom`,
        { x: innerL + 6, y: boxMin, z: z0 + 6 },
        { x: 0, y: 0, z: 0, w: 1 },
        bankW - 12,
        dd,
      );
    }
    if (p.toeKick + p.drawers * dh + 3 * IN > p.shelfHeight)
      diagnostics.push({
        severity: 'warning',
        code: 'CLOSET_DRAWERS_TOO_TALL',
        message: 'The drawers reach nearly to the top shelf: fewer drawers, or a taller built-in',
      });
  }
  if (builtin && p.doors > 0) {
    const bankW = p.drawers > 0 ? Math.min(innerW, 30 * IN) : 0;
    const x0 = innerL + bankW;
    const span = innerW - bankW;
    const z0 = p.toeKick + p.drawers * 8 * IN;
    const h = p.doorHeight - z0;
    const dw = span / p.doors;
    const qx = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
    const yFront = sign > 0 ? y0 + bt : y0;
    if (span < 6 * IN || h < 6 * IN)
      diagnostics.push({
        severity: 'warning',
        code: 'CLOSET_NO_ROOM_FOR_DOORS',
        message: 'There is no room for the doors beside the drawers and under the door height',
      });
    else {
      for (let i = 0; i < p.doors; i++) {
        const k = `door/${i}`;
        panel(k, { x: x0 + i * dw + 1.5, y: yFront, z: z0 + 1.5 }, qx, dw - 3, h - 3);
        // two hinges, three on a tall door, and a pull
        hardware(k, [
          ['cabinet.hardware.hinge-concealed', h > 40 * IN ? 3 : 2],
          [p.pullItem, 1],
        ]);
      }
      if (dw > 24 * IN)
        diagnostics.push({
          severity: 'warning',
          code: 'CLOSET_DOOR_WIDE',
          message: `Each door is ${Math.round(dw / IN)} in wide: doors over 24 in sag on their hinges, use more doors`,
        });
      // the top of the cabinet: a fixed shelf over the doors
      const [ya, yb] = y0 < back ? [y0, back - bt] : [back + bt, y0];
      panel(
        'shelf/doors-top',
        { x: innerL, y: ya, z: p.doorHeight - bt },
        { x: 0, y: 0, z: 0, w: 1 },
        innerW,
        yb - ya,
      );
    }
  }
  if (builtin && towers > 0) {
    const [ya, yb] = y0 < back ? [y0, back - bt] : [back + bt, y0];
    const q = { x: 0.5, y: 0.5, z: 0.5, w: 0.5 };
    const ident = { x: 0, y: 0, z: 0, w: 1 };
    let edge = xr - bt;
    for (let k = 0; k < towers; k++) {
      const xa = edge - p.towerWidth;
      // the divider on the left of the tower, then its fixed shelves and top, between the dividers
      panel(`tower/${k}/divider`, { x: xa - bt, y: ymin, z: 0 }, q, p.depth, p.towerHeight);
      const rise = p.towerHeight - p.toeKick - bt;
      for (let i = 0; i < p.towerShelves; i++)
        panel(
          `tower/${k}/shelf/${i}`,
          { x: xa, y: ya, z: p.toeKick + ((i + 1) * rise) / (p.towerShelves + 1) - bt },
          ident,
          p.towerWidth,
          yb - ya,
        );
      if (p.toeKick > 0)
        panel(
          `tower/${k}/shelf/bottom`,
          { x: xa, y: ya, z: p.toeKick - bt },
          ident,
          p.towerWidth,
          yb - ya,
        );
      panel(
        `tower/${k}/top`,
        { x: xa, y: ya, z: p.towerHeight - bt },
        ident,
        p.towerWidth,
        yb - ya,
      );
      edge = xa - bt;
    }
    if (p.towerHeight < 24 * IN)
      diagnostics.push({
        severity: 'warning',
        code: 'CLOSET_TOWER_LOW',
        message: 'A tower under 2 ft tall is a low cabinet: raise it or use fewer shelves',
      });
    if (innerW < 24 * IN)
      diagnostics.push({
        severity: 'warning',
        code: 'CLOSET_TOWERS_TOO_WIDE',
        message: 'The towers leave less than 2 ft for hanging: use fewer or narrower towers',
      });
  }
  if (builtin) {
    const top = Math.max(p.shelfHeight, ...levels);
    const h = top;
    // the sides stand on the floor and run up to the top shelf: x runs along the wall, so a side's outline runs front to back
    const q = { x: 0.5, y: 0.5, z: 0.5, w: 0.5 };
    panel('side/left', { x: xl, y: ymin, z: 0 }, q, p.depth, h);
    panel('side/right', { x: xr - bt, y: ymin, z: 0 }, q, p.depth, h);
    // the back stands against the back wall, its thickness toward the room
    const qx = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
    panel('back', { x: innerL, y: sign > 0 ? back : back + bt, z: 0 }, qx, innerW, h);
  }
  // checks
  if (p.depth < 22 * IN)
    diagnostics.push({
      severity: 'warning',
      code: 'CLOSET_TOO_SHALLOW',
      message: `A closet ${Math.round(p.depth / IN)} in deep is too shallow for hangers: they need about 24 in`,
    });
  if (rodTop > 72 * IN)
    diagnostics.push({
      severity: 'info',
      code: 'CLOSET_ROD_HIGH',
      message:
        'A rod above 72 in is hard to reach (a double-hang top rod is usually 80 to 82 in, with a lower rod beside it)',
    });
  if (p.shelfHeight < rodTop + 3 * IN)
    diagnostics.push({
      severity: 'error',
      code: 'CLOSET_SHELF_TOO_LOW',
      message: 'The top shelf is less than 3 in over the rod: hangers will not fit',
    });
  if (p.doubleRod && p.width > 0 && p.shelfHeight > 0 && p.shelfHeight < 82 * IN + 3 * IN)
    diagnostics.push({
      severity: 'error',
      code: 'CLOSET_SHELF_TOO_LOW',
      message: 'A double-hang closet needs the top shelf at least 85 in up',
    });
  if (p.shelfStyle === 'wire' && p.width > 72 * IN && !p.doubleRod)
    diagnostics.push({
      severity: 'info',
      code: 'CLOSET_WIRE_LONG',
      message:
        'A wire shelf wider than 6 ft needs a support bracket in the middle (the model draws it)',
    });
  return { parts, diagnostics };
}

export const closetDefinition: AssemblyDefinition<ClosetParams> = {
  type: 'closet',
  version: 1,
  paramsSchema: ClosetParams as z.ZodType<ClosetParams, unknown>,
  migrations: [],
  defaults: () => ClosetParams.parse({}),
  generate: generateCloset,
};
