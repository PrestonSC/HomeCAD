/** Adaptive grid spacing: which lines to draw at the current zoom. Pure; the shader draws what this picks. */
export type GridSystem = 'metric' | 'imperial';

/** Candidate spacings in mm, each a round number in its own system. */
export const GRID_LEVELS: Readonly<Record<GridSystem, readonly number[]>> = {
  // each level is ten times the one before, so zooming in keeps finding a finer grid (and so a finer snap)
  // 0.001 mm, 0.01 mm, 0.1 mm, 1 mm, 1 cm, 10 cm, 1 m, 10 m, 100 m, 1 km
  metric: [0.001, 0.01, 0.1, 1, 10, 100, 1_000, 10_000, 100_000, 1_000_000],
  // 0.0001 in, 0.001 in, 0.01 in, 0.1 in, 1 in, 10 in, 100 in, 1000 in, 10000 in, 100000 in
  imperial: [0.00254, 0.0254, 0.254, 2.54, 25.4, 254, 2_540, 25_400, 254_000, 2_540_000],
};

export interface GridSpacing {
  /** Fine lines, at least `minPx` apart on screen. */
  readonly minor: number;
  /** Stronger lines, the next level up. */
  readonly major: number;
}

/**
 * Picks the finest level whose lines are still at least `minPx` pixels apart, so the grid never turns to mush when zoomed out
 * or runs out of lines when zoomed in. `pixelsPerMm` is the screen scale at the point being looked at.
 */
export function gridSpacing(pixelsPerMm: number, system: GridSystem, minPx = 9): GridSpacing {
  const levels = GRID_LEVELS[system];
  let i = levels.findIndex((s) => s * pixelsPerMm >= minPx);
  if (i < 0) i = levels.length - 1;
  return {
    minor: levels[i]!,
    major: levels[Math.min(i + 1, levels.length - 1)]! * (i + 1 < levels.length ? 1 : 10),
  };
}

/** `x` modulo `m`, never negative: where the view's middle sits within one grid cell. */
export const phaseOf = (x: number, m: number): number => ((x % m) + m) % m;

export const pixelsPerMm = (viewportHeightPx: number, halfHeightMm: number): number =>
  viewportHeightPx / Math.max(1e-6, 2 * halfHeightMm);

export const GRID_VERTEX = /* glsl */ `
uniform float uScale;
varying vec2 vRel;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  // measured from the middle of the view, not from the origin: a far-off origin would swallow the small numbers
  vRel = position.xy * uScale;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/** Anti-aliased lines from screen-space derivatives; red X axis, green Y axis; fades out toward the horizon. */
export const GRID_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec2 uCenter;
uniform vec2 uPhaseMinor;
uniform vec2 uPhaseMajor;
uniform float uMinor;
uniform float uMajor;
uniform float uFade;
uniform vec3 uColor;
uniform vec3 uAxisX;
uniform vec3 uAxisY;
varying vec2 vRel;

float lines(vec2 p, float spacing) {
  vec2 c = p / spacing;
  vec2 g = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), vec2(1e-9));
  return 1.0 - min(min(g.x, g.y), 1.0);
}

void main() {
  // the grid's own position, as a small offset from the nearest line, worked out in double precision on the CPU
  float minor = lines(vRel + uPhaseMinor, uMinor);
  float major = lines(vRel + uPhaseMajor, uMajor);
  vec2 vPos = vRel + uCenter;
  float fade = 1.0 - smoothstep(uFade * 0.3, uFade, length(vRel));
  float alpha = max(minor * 0.30, major * 0.60) * fade;
  vec3 color = uColor;
  vec2 fw = max(fwidth(vRel), vec2(1e-9));
  float ax = 1.0 - min(abs(vPos.y) / (fw.y * 1.6), 1.0);
  float ay = 1.0 - min(abs(vPos.x) / (fw.x * 1.6), 1.0);
  if (ax > 0.0) { color = mix(color, uAxisX, ax); alpha = max(alpha, ax * 0.95 * fade); }
  if (ay > 0.0) { color = mix(color, uAxisY, ay); alpha = max(alpha, ay * 0.95 * fade); }
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
}
`;
