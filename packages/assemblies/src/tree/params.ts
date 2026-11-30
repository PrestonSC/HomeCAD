import { z } from 'zod';

export const TREE_KINDS = ['shade', 'ornamental', 'evergreen', 'columnar', 'shrub'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

export interface TreePreset {
  readonly label: string;
  readonly shape: 'round' | 'conical' | 'columnar';
  /** The planted size and the size it grows to, mm (height, canopy width, trunk width). */
  readonly now: { readonly height: number; readonly canopy: number; readonly trunk: number };
  readonly mature: { readonly height: number; readonly canopy: number; readonly trunk: number };
  /** Share of the height that is bare trunk. */
  readonly trunkShare: number;
  /** The nursery plant that is bought. */
  readonly plantItem: string;
}

/** Typical sizes for the common kinds; every one can be overridden on the assembly. */
export const TREE_PRESETS: Readonly<Record<TreeKind, TreePreset>> = {
  shade: {
    label: 'Shade tree',
    shape: 'round',
    now: { height: 3000, canopy: 2000, trunk: 80 },
    mature: { height: 12000, canopy: 10000, trunk: 400 },
    trunkShare: 0.35,
    plantItem: 'landscape.planted.tree-shade-45gal',
  },
  ornamental: {
    label: 'Ornamental tree',
    shape: 'round',
    now: { height: 2400, canopy: 1500, trunk: 60 },
    mature: { height: 6000, canopy: 5000, trunk: 200 },
    trunkShare: 0.3,
    plantItem: 'landscape.planted.tree-ornamental-15gal',
  },
  evergreen: {
    label: 'Evergreen',
    shape: 'conical',
    now: { height: 2400, canopy: 1500, trunk: 60 },
    mature: { height: 11000, canopy: 5000, trunk: 350 },
    trunkShare: 0.08,
    plantItem: 'landscape.planted.tree-shade-45gal',
  },
  columnar: {
    label: 'Columnar tree',
    shape: 'columnar',
    now: { height: 2000, canopy: 600, trunk: 50 },
    mature: { height: 6000, canopy: 1500, trunk: 150 },
    trunkShare: 0.1,
    plantItem: 'landscape.planted.tree-ornamental-15gal',
  },
  shrub: {
    label: 'Shrub',
    shape: 'round',
    now: { height: 600, canopy: 600, trunk: 0 },
    mature: { height: 1500, canopy: 1500, trunk: 0 },
    trunkShare: 0,
    plantItem: 'landscape.planted.shrub-5gal',
  },
};

const size = z.number().positive().optional();

/** A tree or shrub: where it stands is the assembly's placement. Sizes are in mm. */
export const TreeParams = z.object({
  kind: z.enum(TREE_KINDS).default('shade'),
  /** A name for the species, shown in the project tree ("Red maple"). */
  species: z.string().default(''),
  /** Draw it at its mature size instead of the size it is planted at ("now / mature", site-and-landscape §5). */
  showMature: z.boolean().default(false),
  /** Override the size it is drawn at, whichever of now or mature is showing. */
  height: size,
  canopy: size,
  trunk: size,
  plantItem: z.string().optional(),
});
export type TreeParams = z.infer<typeof TreeParams>;
