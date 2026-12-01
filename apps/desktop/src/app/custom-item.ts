import type { CatalogItem } from '@homecad/core';
import { readLength, type UnitSettings } from '../panels/fields';

/** What can be made by hand: a block or a cylinder of a size, with a colour and a price. */
export const CUSTOM_CATEGORIES = ['furniture', 'appliance', 'misc'] as const;

/** What a made item can look like: a plain block, or one of the built-in models drawn to its size. */
export const LOOKS: ReadonlyArray<{ readonly label: string; readonly model: string | null }> = [
  { label: 'A plain block', model: null },
  { label: 'Bed', model: 'bed' },
  { label: 'Chest of drawers', model: 'chest:cols=1,rows=4' },
  { label: 'Wardrobe', model: 'wardrobe' },
  { label: 'Sofa', model: 'sofa' },
  { label: 'Armchair', model: 'sofa:seats=1' },
  { label: 'Table', model: 'table:style=rect' },
  { label: 'Round table', model: 'table:style=round' },
  { label: 'Desk', model: 'table:style=desk' },
  { label: 'Chair', model: 'chair' },
  { label: 'Bookshelf', model: 'shelf:n=5' },
  { label: 'TV stand', model: 'chest:doors=1' },
  { label: 'Cabinet with doors', model: 'cabinet:kind=base' },
  { label: 'Cabinet with drawers', model: 'cabinet:kind=drawers,rows=3' },
  { label: 'Tall cabinet', model: 'cabinet:kind=tall' },
  { label: 'Wall cabinet', model: 'cabinet:kind=wall' },
  { label: 'Refrigerator', model: 'fridge:style=french' },
  { label: 'Range / stove', model: 'range:fuel=gas' },
  { label: 'Dishwasher', model: 'dishwasher' },
  { label: 'Washer or dryer', model: 'laundry' },
  { label: 'Television', model: 'tv' },
  { label: 'Filing cabinet', model: 'filing:rows=3' },
];

export interface CustomItemForm {
  /** An entry of `LOOKS`: the model it is drawn with, or `null` for a block. */
  readonly look?: string | null;
  readonly name: string;
  readonly category: (typeof CUSTOM_CATEGORIES)[number];
  readonly shape: 'box' | 'cylinder';
  /** Lengths as typed ("36", "3'", "90 cm"): bare numbers are in the project's unit. */
  readonly width: string;
  readonly depth: string;
  readonly height: string;
  readonly color: string;
  /** Price in dollars, as typed; blank for none. */
  readonly price: string;
}

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item';

/** The next free id for a name: `custom.my-desk`, then `custom.my-desk-2`. */
export function freeId(name: string, taken: ReadonlySet<string>): string {
  const base = `custom.${slug(name)}`;
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** The form for a new item that starts as a copy of an existing one (so "make my own version of this dresser" is one click). */
export function formFrom(item: CatalogItem, show: (mm: number) => string): CustomItemForm {
  const size = item.unit?.size ?? { x: 600, y: 600, z: 900 };
  return {
    look: item.unit?.model ?? null,
    name: `${item.name} (mine)`,
    category: (CUSTOM_CATEGORIES as readonly string[]).includes(item.category)
      ? (item.category as CustomItemForm['category'])
      : 'misc',
    shape: item.unit?.shape === 'cylinder' ? 'cylinder' : 'box',
    width: show(size.x),
    depth: show(size.y),
    height: show(size.z),
    color: item.appearance?.color ?? '#a67c52',
    price: String(
      item.variants.find((v) => v.default)?.price?.amount ?? item.variants[0]?.price?.amount ?? '',
    ),
  };
}

export function buildCustomItem(
  f: CustomItemForm,
  taken: ReadonlySet<string>,
  u: UnitSettings,
): { ok: true; item: CatalogItem } | { ok: false; message: string } {
  if (!f.name.trim()) return { ok: false, message: 'Give it a name.' };
  const dims: Array<[string, string]> = [
    ['Width', f.width],
    ['Depth', f.depth],
    ['Height', f.height],
  ];
  const mm: number[] = [];
  for (const [label, text] of dims) {
    const r = readLength(text, u);
    if (!r.ok) return { ok: false, message: `${label}: ${r.message}` };
    if (!(r.mm >= 1)) return { ok: false, message: `${label} must be more than zero.` };
    if (r.mm > 30_000) return { ok: false, message: `${label} is over 30 m: is that right?` };
    mm.push(r.mm);
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(f.color)) return { ok: false, message: 'Pick a colour.' };
  const price = f.price.trim() === '' ? undefined : Number(f.price);
  if (price !== undefined && !(price >= 0))
    return { ok: false, message: 'The price must be a number.' };
  const item: CatalogItem = {
    id: freeId(f.name, taken),
    name: f.name.trim(),
    category: f.category,
    kind: 'unit',
    tags: ['custom', f.category, ...(f.look ? ['nodraw'] : [])],
    unit: {
      shape: f.shape,
      size: { x: mm[0]!, y: mm[1]!, z: mm[2]! },
      insertion: 'bottomCenter',
      ...(f.look ? { model: f.look } : {}),
    },
    variants: [
      {
        id: 'each',
        label: 'each',
        purchaseUnit: 'each',
        ...(price !== undefined
          ? {
              price: {
                amount: price,
                currency: 'USD',
                asOf: new Date().toISOString().slice(0, 7),
                source: 'user',
              },
            }
          : {}),
        default: true,
      },
    ],
    appearance: { color: f.color, roughness: 0.6 },
    store: { department: f.category === 'appliance' ? 'Appliances' : 'Furniture' },
    source: 'project',
  };
  return { ok: true, item };
}
