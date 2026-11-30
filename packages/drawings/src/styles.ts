import type { LineClass } from './model';

/**
 * Plotted line weights in millimetres on paper, by line class and by how small the drawing is.
 * Smaller scales use finer lines so detail does not turn to mush.
 */
const WEIGHTS: Readonly<Record<LineClass, readonly [fine: number, normal: number]>> = {
  cut: [0.35, 0.5],
  profile: [0.3, 0.4],
  visible: [0.18, 0.25],
  light: [0.1, 0.13],
  hidden: [0.13, 0.18],
  overhead: [0.13, 0.18],
  dim: [0.1, 0.13],
  grid: [0.08, 0.1],
};

/** The scale as a fraction (1/48 for 1/4" = 1'-0"). Scales smaller than 1/48 use the fine column. */
export function lineWeight(cls: LineClass, scale: number): number {
  const [fine, normal] = WEIGHTS[cls];
  return scale < 1 / 48 - 1e-9 ? fine : normal;
}

export const DASH: Readonly<Partial<Record<LineClass, string>>> = {
  hidden: '3 1.5',
  overhead: '6 2 1 2',
  grid: '8 2 1 2',
};

export interface HatchDef {
  readonly id: string;
  /** Spacing and angle in millimetres on paper. */
  readonly spacing: number;
  readonly angle: number;
  /** Cross-hatch angle, if any. */
  readonly cross?: number;
  /** A flat colour used when the hatch is too fine to read. */
  readonly tint: string;
}

/** Hatch patterns by material class (`CatalogItem.category` names map to these in `hatchFor`). */
export const HATCHES: Readonly<Record<string, HatchDef>> = {
  wood: { id: 'wood', spacing: 1.6, angle: 45, tint: '#d9c7a5' },
  concrete: { id: 'concrete', spacing: 2, angle: 45, cross: 135, tint: '#c9c9c9' },
  masonry: { id: 'masonry', spacing: 2.2, angle: 45, cross: 135, tint: '#cdb7a6' },
  insulation: { id: 'insulation', spacing: 1.4, angle: 0, tint: '#f1e7a8' },
  earth: { id: 'earth', spacing: 2.4, angle: 135, tint: '#c8b79a' },
  gravel: { id: 'gravel', spacing: 2.6, angle: 45, cross: 135, tint: '#d3d3cf' },
  metal: { id: 'metal', spacing: 1.2, angle: 45, tint: '#c7ccd4' },
  glass: { id: 'glass', spacing: 3, angle: 45, tint: '#dbeaf2' },
  solid: { id: 'solid', spacing: 0, angle: 0, tint: '#000000' },
};

/** The hatch for a catalog category (`lumber`, `sheet`, `concrete`, ...). */
export function hatchFor(category: string | undefined): string {
  switch (category) {
    case 'lumber':
    case 'sheet':
    case 'trim':
    case 'decking':
    case 'engineered':
      return 'wood';
    case 'concrete':
    case 'footing':
    case 'foundation':
      return 'concrete';
    case 'masonry':
    case 'brick':
    case 'block':
    case 'paver':
      return 'masonry';
    case 'insulation':
      return 'insulation';
    case 'soil':
    case 'earth':
      return 'earth';
    case 'aggregate':
    case 'gravel':
      return 'gravel';
    case 'metal':
    case 'hardware':
    case 'fastener':
      return 'metal';
    case 'glass':
    case 'window':
      return 'glass';
    default:
      return 'wood';
  }
}
