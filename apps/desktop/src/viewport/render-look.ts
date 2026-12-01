/** How the Render tab lights and dresses the scene. A view setting: it is remembered on this computer, not part of the project's contents. */
export interface RenderLook {
  /** The sky at the top of the view and at the horizon, `#rrggbb`. */
  readonly skyTop: string;
  readonly skyHorizon: string;
  /** The ground disc (off by default: it would cover anything dug below ground, like a pool). */
  readonly ground: boolean;
  readonly groundColor: string;
  /** The sun: compass heading it shines from (0 = north, clockwise) and height above the horizon, degrees. */
  readonly sunAzimuth: number;
  readonly sunElevation: number;
  /** 0…3 each. */
  readonly sunIntensity: number;
  readonly ambient: number;
  readonly shadows: boolean;
  /** Overall brightness, 0.3…2. */
  readonly exposure: number;
  /** Draws the site's terrain and lot lines too (guides are never drawn). */
  readonly terrain: boolean;
}

export const DEFAULT_LOOK: RenderLook = {
  skyTop: '#6fa3d8',
  skyHorizon: '#dbe9f6',
  ground: false,
  groundColor: '#8fa77a',
  sunAzimuth: 225,
  sunElevation: 48,
  sunIntensity: 2.2,
  ambient: 0.9,
  shadows: true,
  exposure: 1,
  terrain: true,
};

export const LOOK_PRESETS: ReadonlyArray<{ id: string; label: string; look: Partial<RenderLook> }> =
  [
    { id: 'day', label: 'Sunny day', look: {} },
    {
      id: 'golden',
      label: 'Golden hour',
      look: {
        skyTop: '#5a79a8',
        skyHorizon: '#f6c58f',
        sunAzimuth: 270,
        sunElevation: 12,
        sunIntensity: 2.6,
        ambient: 0.55,
        exposure: 1.05,
      },
    },
    {
      id: 'overcast',
      label: 'Overcast',
      look: {
        skyTop: '#b9c1ca',
        skyHorizon: '#e3e6ea',
        sunElevation: 70,
        sunIntensity: 0.5,
        ambient: 1.6,
        shadows: false,
      },
    },
    {
      id: 'night',
      label: 'Dusk',
      look: {
        skyTop: '#0e1a33',
        skyHorizon: '#3b4a6b',
        sunAzimuth: 300,
        sunElevation: 6,
        sunIntensity: 0.6,
        ambient: 0.45,
        exposure: 1.2,
      },
    },
    {
      id: 'studio',
      label: 'Studio',
      look: {
        skyTop: '#f4f5f7',
        skyHorizon: '#e4e6ea',
        sunElevation: 55,
        sunIntensity: 1.6,
        ambient: 1.2,
        ground: true,
        groundColor: '#e9ebee',
        terrain: false,
      },
    },
  ];

const clamp = (v: unknown, lo: number, hi: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const colour = (v: unknown, d: string): string =>
  typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : d;

/** Whatever was stored, made into a usable look (bad or missing values fall back to the defaults). */
export function readLook(raw: unknown): RenderLook {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_LOOK;
  return {
    skyTop: colour(o['skyTop'], d.skyTop),
    skyHorizon: colour(o['skyHorizon'], d.skyHorizon),
    ground: typeof o['ground'] === 'boolean' ? o['ground'] : d.ground,
    groundColor: colour(o['groundColor'], d.groundColor),
    sunAzimuth: clamp(o['sunAzimuth'], 0, 360, d.sunAzimuth),
    sunElevation: clamp(o['sunElevation'], 1, 90, d.sunElevation),
    sunIntensity: clamp(o['sunIntensity'], 0, 3, d.sunIntensity),
    ambient: clamp(o['ambient'], 0, 3, d.ambient),
    shadows: typeof o['shadows'] === 'boolean' ? o['shadows'] : d.shadows,
    exposure: clamp(o['exposure'], 0.3, 2, d.exposure),
    terrain: typeof o['terrain'] === 'boolean' ? o['terrain'] : d.terrain,
  };
}

/** Where the sun is, as the direction from the scene toward it (x east, y north, z up). */
export function sunVector(azimuthDeg: number, elevationDeg: number) {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  return {
    x: Math.sin(az) * Math.cos(el),
    y: Math.cos(az) * Math.cos(el),
    z: Math.sin(el),
  };
}

const KEY = 'homecad.render-look';
export function loadLook(): RenderLook {
  try {
    const t = localStorage.getItem(KEY);
    return readLook(t ? JSON.parse(t) : null);
  } catch {
    return DEFAULT_LOOK;
  }
}
export function saveLook(look: RenderLook): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(look));
  } catch {
    /* a private window: the look just is not remembered */
  }
}
