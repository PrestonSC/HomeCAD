import type { WallParams } from './generate';

type Layers = WallParams['layers'];

const DRYWALL = 'drywall.regular.1_2';
const OSB = 'sheet.osb.7_16';
const BATT = 'insulation.batt.r13';

/**
 * What a wall is clad with, by what it is: an outside wall has sheathing outside and drywall inside, an inside wall has drywall on both
 * faces and no sheathing, a bare wall is framing alone (for a partition that will be finished later, or one that is being framed now).
 * Any of them can be edited layer by layer afterwards.
 */
export const WALL_PRESETS: ReadonlyArray<{ id: string; label: string; layers: Layers }> = [
  {
    id: 'exterior',
    label: 'Exterior wall (OSB, insulation, drywall)',
    layers: [
      { kind: 'sheathing', item: OSB, side: 'exterior', orientation: 'vertical', stagger: false },
      { kind: 'insulation', item: BATT, side: 'interior', orientation: 'vertical', stagger: false },
      { kind: 'drywall', item: DRYWALL, side: 'interior', orientation: 'vertical', stagger: false },
    ],
  },
  {
    id: 'exterior-siding',
    label: 'Exterior wall with siding (siding, house wrap, OSB, batts, drywall)',
    layers: [
      {
        kind: 'siding',
        item: 'siding.lap.fibercement-8_25',
        side: 'exterior',
        orientation: 'vertical',
        stagger: false,
      },
      {
        kind: 'wrb',
        item: 'siding.housewrap',
        side: 'exterior',
        orientation: 'vertical',
        stagger: false,
      },
      { kind: 'sheathing', item: OSB, side: 'exterior', orientation: 'vertical', stagger: false },
      { kind: 'insulation', item: BATT, side: 'interior', orientation: 'vertical', stagger: false },
      { kind: 'drywall', item: DRYWALL, side: 'interior', orientation: 'vertical', stagger: false },
    ],
  },
  {
    id: 'interior',
    label: 'Interior wall (drywall both sides)',
    layers: [
      { kind: 'drywall', item: DRYWALL, side: 'exterior', orientation: 'vertical', stagger: false },
      { kind: 'drywall', item: DRYWALL, side: 'interior', orientation: 'vertical', stagger: false },
    ],
  },
  {
    id: 'interior-insulated',
    label: 'Interior wall, sound-insulated (batts, drywall both sides)',
    layers: [
      { kind: 'drywall', item: DRYWALL, side: 'exterior', orientation: 'vertical', stagger: false },
      { kind: 'insulation', item: BATT, side: 'interior', orientation: 'vertical', stagger: false },
      { kind: 'drywall', item: DRYWALL, side: 'interior', orientation: 'vertical', stagger: false },
    ],
  },
  {
    id: 'one-side',
    label: 'Drywall one side only (the other is still open)',
    layers: [
      { kind: 'drywall', item: DRYWALL, side: 'interior', orientation: 'vertical', stagger: false },
    ],
  },
  { id: 'bare', label: 'Bare framing', layers: [] },
];

export const wallPreset = (id: string): Layers | undefined =>
  WALL_PRESETS.find((p) => p.id === id)?.layers;

/** Which catalog items suit each layer kind (by category and a word in the id or name). */
export const WALL_LAYER_KINDS = [
  'sheathing',
  'drywall',
  'insulation',
  'wrb',
  'siding',
  'finish',
] as const;
