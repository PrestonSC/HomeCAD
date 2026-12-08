import { unionBounds, type ResolvedPart, type SyncStats } from '@homecad/geometry';
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  LinearToneMapping,
  MeshLambertMaterial,
  NoToneMapping,
  SRGBColorSpace,
  HemisphereLight,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { sunVector, type RenderLook } from './render-look';
import {
  GRID_FRAGMENT,
  GRID_VERTEX,
  gridSpacing,
  phaseOf,
  pixelsPerMm,
  type GridSystem,
} from './grid';
import { startsNumericEntry } from '../tools/numeric-entry';
import { dragMode, navKey, type DragMode } from './input';
import {
  findSnap,
  PartIndex,
  rayBox,
  rayPlane,
  type Ray,
  type SnapKind,
  type SnapResult,
  type WorkingPlane,
} from '@homecad/geometry';
import type { PointerInput, Preview } from '../tools/tool';
import type { CatalogItem, Vec3 } from '@homecad/core';
import type { GeometryApi } from '../workers/geometry-api';
import type { WorkerPool } from '../workers/pool';
import { GeometryCache } from './geometry-cache';
import { Highlights } from './highlights';
import { SketchLayer } from './sketch-layer';
import { PreviewLayer } from './preview-layer';
import type { SiteDrawing } from './site-drawing';
import { SiteLayer } from './site-layer';
import { Picker } from './picker';
import { SceneBatches } from './scene-batches';
import { CUBE_MARGIN_PX, CUBE_SIZE_PX, ViewCube } from './view-cube';
import {
  cameraPose,
  clipPlanes,
  refocus,
  standoffOf,
  currentStandardView,
  defaultView,
  easeInOut,
  frameBounds,
  halfHeightAtTarget,
  lerpView,
  orbit,
  planView,
  pan,
  pixelToNdc,
  sameView,
  standardView,
  toggleProjection,
  wheelFactor,
  zoomAt,
  dollyAt,
  type Bounds,
  type StandardView,
  type ViewState,
} from './view-state';

/** What the viewport needs from the active tool: where to look, what to snap to, and where to send input. */
export interface ToolHooks {
  active(): boolean;
  plane(): WorkingPlane;
  snaps(): ReadonlySet<SnapKind>;
  gridSize(): number | null;
  /** The grid follows the visible lines. */
  gridAuto(): boolean;
  /** Lock to the x or y direction from the last point. */
  ortho(): boolean;
  /** Ends and corners that are not parts (a wall's centre line, a slab's corners). */
  snapPoints(): ReadonlyArray<{
    p: { x: number; y: number; z: number };
    kind: 'endpoint' | 'midpoint';
    name?: string;
  }>;
  anchor(): { x: number; y: number; z: number } | null;
  pointer(input: PointerInput): void;
  click(input: PointerInput): void;
  /** A press with the Move (or Copy) tool before anything is picked up: takes what is under the pointer and starts the move from there; `false` when the tool does not work that way. */
  grab(partId: string | null, input: PointerInput): boolean;
  preview(): Preview;
  cancel(): void;
  confirm(): void;
  /** A digit or sign was typed with the viewport focused: start the command line with it. */
  typed(key: string): void;
  /** Tab with a tool on: move to the command line. `false` when the tool is not waiting for a typed value. */
  focusEntry(): boolean;
  /** A letter key while a tool is active (X, Y, Z hold a move to an axis); `true` when the tool used it. */
  key(key: string): boolean;
  /** The tool wants the part under the cursor on every move (a ghost of what a click would do). */
  wantsHit(): boolean;
  /** Right-click while a tool is on: steps back when it is part-way, else leaves the tool. `true` when the context menu may open. */
  rightClick(): boolean;
  nameOf(part: { catalogItemId: string }): string;
}

/** How the viewport finds the exact shape of parts: the catalog, and a pool of geometry workers for parts with cuts. */
export interface GeometrySource {
  readonly lookup: (catalogItemId: string) => CatalogItem | undefined;
  readonly pool: () => WorkerPool<GeometryApi> | null;
}

export interface ViewportOptions {
  readonly geometry?: GeometrySource;
  readonly container: HTMLElement;
  readonly initial?: ViewState;
  readonly dark?: boolean;
  readonly gridSystem?: GridSystem;
  /** Skip camera animations (also automatic when the user prefers reduced motion). */
  readonly reducedMotion?: boolean;
  /** Called after every change to the camera. */
  readonly onViewChange?: (state: ViewState) => void;
  /** `plan` is the 2D tab: always straight down and orthographic, pan and zoom only, no view cube. Default `3d`. */
  readonly mode?: 'plan' | '3d' | 'render';
  /** The snap under the cursor, for a tooltip (screen position in the canvas), or `null`. */
  readonly onSnap?: (snap: { label: string; x: number; y: number } | null) => void;
  /** What the tool's ghost says (the length being drawn), and where on the canvas to show it: the middle of its last line. */
  readonly onGhostLabel?: (label: { text: string; x: number; y: number } | null) => void;
  /** A click on a part (`id`) or on empty space (`null`); `toggle` when Shift was held. */
  readonly onPick?: (partId: string | null, toggle: boolean) => void;
  /** A right click: the part under the pointer (or `null`), and where the pointer is on the page. */
  readonly onContextMenu?: (partId: string | null, x: number, y: number) => void;
  /** The part under the cursor changed. */
  readonly onHover?: (partId: string | null) => void;
  /** The move handles were dragged and let go: the selection moves by this much (mm, in the project's frame). */
  readonly onGizmoMove?: (delta: { x: number; y: number; z: number }) => void;
  /** Tab (`in`) or Shift+Tab (`out`), with the part under the cursor if there is one. */
  readonly onDrill?: (direction: 'in' | 'out', partId: string | null) => void;
}

/** A box that is framed when there is nothing to look at: a 30 m square lot. */
export const EMPTY_SCENE_BOUNDS: Bounds = {
  min: { x: -15_000, y: -15_000, z: 0 },
  max: { x: 15_000, y: 15_000, z: 4_000 },
};

const ANIMATION_MS = 260;
const THEMES = {
  light: { background: 0xe9edf2, grid: [0.33, 0.38, 0.46] as const },
  dark: { background: 0x141a22, grid: [0.62, 0.68, 0.78] as const },
};

/**
 * The 3D view: a WebGL canvas, a Z-up camera driven by the pure functions in `view-state.ts`, an adaptive grid on the working
 * plane, and the view cube. It renders on demand (only when something changed), which keeps the laptop cool and the battery alive.
 * Plain three.js rather than React Three Fiber (ADR-0007): this is one long-lived imperative object, not a component tree.
 */
export class Viewport3D {
  readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly perspective = new PerspectiveCamera(40, 1, 1, 1000);
  private readonly orthographic = new OrthographicCamera(-1, 1, 1, -1, 1, 1000);
  private readonly grid: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly cube: ViewCube;
  private readonly batches: SceneBatches;
  private readonly shapes: GeometryCache;
  readonly mode: 'plan' | '3d' | 'render';
  private readonly highlights = new Highlights();
  private readonly previewLayer = new PreviewLayer();
  private readonly sketchLayer = new SketchLayer();
  private readonly siteLayer = new SiteLayer();
  private readonly onSiteImage = (): void => {
    this.container.dataset['siteImagesLoaded'] = String(this.siteLayer.loaded);
    this.invalidate();
  };
  private readonly sunLight = new DirectionalLight(0xffffff, 1.6);
  private readonly skyLight = new HemisphereLight(0xffffff, 0x8a8f98, 1.1);
  private groundDisc: Mesh<CircleGeometry, MeshLambertMaterial> | null = null;
  private skyTexture: CanvasTexture | null = null;
  private look: RenderLook | null = null;
  private tools: ToolHooks | null = null;
  private index = new PartIndex([]);
  private parts: readonly ResolvedPart[] = [];
  private lastSnap: SnapResult | null = null;
  private pickWarm = false;
  private readonly picker = new Picker();
  private hoverId: string | null = null;
  private lastPicked: string | null = null;
  private hoverFrame = 0;
  private hoverAt: { x: number; y: number } | null = null;
  private downAt: { x: number; y: number } | null = null;
  /** The right button is down with a tool on: whether it was a click or a drag is known only on release. */
  private rightDown = false;
  /** Where the pointer last was over the view (canvas pixels), or `null` once it leaves. */
  private pointerAt: { x: number; y: number } | null = null;
  private rightPending = false;
  private dragged = false;
  private selectedIds: ReadonlySet<string> = new Set();
  private shownHover: ReadonlySet<string> = new Set();
  private readonly callbacks: Pick<
    ViewportOptions,
    'onPick' | 'onHover' | 'onDrill' | 'onSnap' | 'onGhostLabel' | 'onContextMenu' | 'onGizmoMove'
  >;
  /** A move handle being dragged: its axis, and how far along it the pointer has taken it. */
  /** Move tool: the press that picked something up, and whether it has been dragged (then letting go drops it). */
  private toolGrab: { id: number; x: number; y: number; moved: boolean } | null = null;
  private gizmoDrag: { axis: 0 | 1 | 2; id: number; along: number; grab: number } | null = null;
  private partsBounds: Bounds | null = null;
  private readonly observer: ResizeObserver;

  private view: ViewState;
  private dark: boolean;
  private gridSystem: GridSystem;
  /** The spacing of the fine grid lines on screen now, mm: what an automatic grid snaps to. */
  private gridMinor = 100;
  private gridZ = 0;
  private size = { width: 1, height: 1 };
  private frame = 0;
  private dirty = true;
  private disposed = false;
  private anim: { from: ViewState; to: ViewState; start: number; ms: number } | null = null;
  private drag: {
    mode: Exclude<DragMode, null>;
    x: number;
    y: number;
    id: number;
    /** A plain left-drag in select mode: it pans, but only once the pointer has really moved (so a click still selects). */
    soft?: { x: number; y: number };
  } | null = null;
  private readonly reduced: boolean;
  private readonly onViewChange: ((s: ViewState) => void) | undefined;
  private readonly cleanup: Array<() => void> = [];

  constructor(options: ViewportOptions) {
    this.container = options.container;
    this.siteLayer.onChange = this.onSiteImage;
    this.mode = options.mode ?? '3d';
    this.shapes = new GeometryCache(
      options.geometry?.lookup ?? (() => undefined),
      options.geometry?.pool ?? (() => null),
      (hash) => {
        this.batches.refreshShape(hash);
        this.container.dataset['pendingShapes'] = String(this.batches.pendingShapes);
        this.invalidate();
      },
    );
    this.batches = new SceneBatches(this.shapes);
    this.view = this.constrain(options.initial ?? defaultView());
    this.dark = options.dark ?? false;
    this.gridSystem = options.gridSystem ?? 'imperial';
    this.reduced =
      options.reducedMotion ??
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.onViewChange = options.onViewChange;
    this.callbacks = options;

    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'viewport-canvas';
    this.container.appendChild(this.canvas);
    this.container.tabIndex = 0;

    this.perspective.up.set(0, 0, 1);
    this.orthographic.up.set(0, 0, 1);

    const material = new ShaderMaterial({
      vertexShader: GRID_VERTEX,
      fragmentShader: GRID_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCenter: { value: new Vector2() },
        uPhaseMinor: { value: new Vector2() },
        uPhaseMajor: { value: new Vector2() },
        uScale: { value: 1 },
        uMinor: { value: 1000 },
        uMajor: { value: 10000 },
        uFade: { value: 100000 },
        uColor: { value: new Vector3() },
        uAxisX: { value: new Vector3(0.86, 0.26, 0.26) },
        uAxisY: { value: new Vector3(0.26, 0.66, 0.34) },
      },
    });
    this.grid = new Mesh(new PlaneGeometry(1, 1), material);
    this.grid.frustumCulled = false;
    this.grid.renderOrder = -1;
    this.scene.add(this.grid);

    // Z-up lighting: sky from above, ground bounce from below, one sun for form
    const sky = this.skyLight;
    sky.position.set(0, 0, 1);
    const sun = this.sunLight;
    sun.position.set(-0.5, -0.8, 1.2);
    this.scene.add(
      sky,
      sun,
      sun.target,
      this.siteLayer.group,
      this.batches.group,
      this.highlights.group,
      this.sketchLayer.group,
      this.previewLayer.group,
    );

    this.cube = new ViewCube(this.dark);
    this.applyTheme();

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.container);
    this.resize();
    this.listen();
    this.publish();
    this.invalidate();
  }

  // ───────────────────────────── public API ─────────────────────────────

  /** Outlines the selected parts and the hovered one. Ids that are not drawn are ignored. */
  setHighlight(selected: ReadonlySet<string>, hover: ReadonlySet<string>): void {
    this.selectedIds = selected;
    this.shownHover = hover;
    this.refreshHighlights();
    this.refreshPreview();
  }

  private refreshHighlights(): void {
    this.highlights.update(this.batches.table, this.selectedIds, this.shownHover);
    this.container.dataset['outlines'] = String(this.highlights.count);
    this.invalidate();
  }

  /** The project's sketches: plain lines over the floor. */
  setSketch(segments: readonly number[]): void {
    this.sketchLayer.update(segments);
    this.container.dataset['sketchLines'] = String(this.sketchLayer.count);
    this.invalidate();
  }

  /** The lot, ground, contours and north arrow. */
  setSite(drawing: SiteDrawing): void {
    this.siteLayer.update(drawing, this.mode === 'plan');
    this.container.dataset['siteBoundary'] = String(drawing.boundary?.length ?? 0);
    this.container.dataset['siteContours'] = String(drawing.contours.length / 5);
    this.container.dataset['siteTerrain'] = drawing.terrain ? 'on' : 'off';
    this.container.dataset['siteUnderlay'] = String(drawing.underlay.length / 4);
    this.container.dataset['siteImages'] = String(drawing.images.length);
    this.invalidate();
  }

  /** Lights the scene from the sun: a direction from the scene toward it (project frame), or `null` for the default light. */
  setSun(direction: { x: number; y: number; z: number } | null): void {
    const d = direction ?? { x: -0.5, y: -0.8, z: 1.2 };
    this.sunDir.set(d.x, d.y, Math.max(d.z, 0.05)).normalize();
    this.placeSun();
    this.sunLight.intensity = direction && direction.z <= 0 ? 0.2 : 1.6;
    this.container.dataset['sun'] = direction ? 'on' : 'off';
    this.invalidate();
  }

  /** Connects (or, with `null`, disconnects) the active tool. */
  setTools(hooks: ToolHooks | null): void {
    this.tools = hooks;
    this.container.style.cursor = hooks?.active() ? 'crosshair' : '';
    this.refreshPreview();
  }

  /** Redraws the tool's ghost, the snap marker and the guide. */
  refreshPreview(): void {
    const t = this.tools;
    const marker = Math.max(this.view.distance * 0.008, 5);
    const preview = t?.active() ? t.preview() : this.gizmoPreview();
    this.previewLayer.update(preview, t?.active() ? this.lastSnap : null, marker);
    this.container.dataset['tool'] = t?.active() ? 'on' : '';
    // for tests and the status line: how many ghosts are showing, and what they say
    this.container.dataset['ghosts'] = String(preview?.boxes.length ?? 0);
    this.container.dataset['ghostLabel'] = preview?.label ?? '';
    this.showGhostLabel(preview);
    this.invalidate();
  }

  private showGhostLabel(preview: Preview | null): void {
    const cb = this.callbacks.onGhostLabel;
    if (!cb) return;
    const line = preview?.label && this.tools?.active() ? preview.lines.at(-1) : undefined;
    if (!preview?.label || !line) return cb(null);
    const mid = {
      x: (line[0].x + line[1].x) / 2,
      y: (line[0].y + line[1].y) / 2,
      z: (line[0].z + line[1].z) / 2,
    };
    const at = this.screenPointOf(mid);
    if (!at) return cb(null);
    const r = this.canvas.getBoundingClientRect();
    cb({ text: preview.label, x: at.x - r.left, y: at.y - r.top });
  }

  // ───────────────────────────── move handles ─────────────────────────────

  /** Where the selection is: the middle of its parts' bounds, or `null` when nothing drawn is selected. */
  private selectionCentre(): Vec3 | null {
    if (this.selectedIds.size === 0) return null;
    const picked = this.parts.filter((p) => this.selectedIds.has(p.id));
    const b = picked.length > 0 ? unionBounds(picked) : null;
    return b
      ? { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 }
      : null;
  }

  private readonly AXES: ReadonlyArray<Vec3> = [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
  ];

  /** The arrows of the move handles are about a tenth of the way to the camera long, so they keep their size on screen. */
  private gizmoLength(): number {
    return Math.max(this.view.distance * 0.12, 100);
  }

  private gizmoActive(): boolean {
    return Boolean(
      this.callbacks.onGizmoMove &&
      this.mode === '3d' &&
      !this.tools?.active() &&
      this.selectedIds.size > 0,
    );
  }

  /** The handles as a ghost: three arrows from the middle of the selection, and while one is dragged, the step it makes. */
  private gizmoPreview(): Preview | null {
    if (!this.gizmoActive()) return null;
    const c = this.selectionCentre();
    if (!c) return null;
    const len = this.gizmoLength();
    const lines: Array<[Vec3, Vec3]> = [];
    const markers: Vec3[] = [];
    this.AXES.forEach((d, i) => {
      if (this.gizmoDrag && this.gizmoDrag.axis !== i) return;
      const along = this.gizmoDrag?.axis === i ? this.gizmoDrag.along : 0;
      const o = { x: c.x + d.x * along, y: c.y + d.y * along, z: c.z + d.z * along };
      const tip = { x: o.x + d.x * len, y: o.y + d.y * len, z: o.z + d.z * len };
      lines.push([o, tip]);
      markers.push(tip);
      // an arrow head: two short lines back from the tip
      const side = this.AXES[(i + 1) % 3]!;
      for (const sg of [-1, 1])
        lines.push([
          tip,
          {
            x: tip.x - d.x * len * 0.14 + side.x * sg * len * 0.05,
            y: tip.y - d.y * len * 0.14 + side.y * sg * len * 0.05,
            z: tip.z - d.z * len * 0.14 + side.z * sg * len * 0.05,
          },
        ]);
    });
    const drag = this.gizmoDrag;
    // while an arrow is dragged, a shadow of the whole selection shows where it would land
    const boxes: Array<Preview['boxes'][number]> = [];
    if (drag) {
      const picked = this.parts.filter((p) => this.selectedIds.has(p.id));
      const b = picked.length > 0 ? unionBounds(picked) : null;
      const d = this.AXES[drag.axis]!;
      if (b)
        boxes.push({
          matrix: [
            1,
            0,
            0,
            0,
            0,
            1,
            0,
            0,
            0,
            0,
            1,
            0,
            d.x * drag.along,
            d.y * drag.along,
            d.z * drag.along,
            1,
          ],
          min: b.min,
          max: b.max,
        });
    }
    return {
      boxes,
      lines,
      markers,
      ...(drag ? { label: `${'XYZ'[drag.axis]} ${Math.round(drag.along)} mm` } : {}),
    };
  }

  /** The handle under a pixel, if any: the tip of an arrow, or a point along its shaft. */
  private gizmoAt(x: number, y: number): 0 | 1 | 2 | null {
    const c = this.selectionCentre();
    if (!c || !this.gizmoActive()) return null;
    const len = this.gizmoLength();
    const cam = this.activeCamera();
    const px = (p: Vec3): { x: number; y: number } | null => {
      const v = new Vector3(p.x, p.y, p.z).project(cam);
      return v.z < -1 || v.z > 1
        ? null
        : { x: ((v.x + 1) / 2) * this.size.width, y: ((1 - v.y) / 2) * this.size.height };
    };
    let best: { axis: 0 | 1 | 2; d: number } | null = null;
    this.AXES.forEach((d, i) => {
      // sample the arrow: nearer the tip counts as a hit more than the root, which lies under the part
      for (const f of [0.35, 0.55, 0.75, 1]) {
        const q = px({ x: c.x + d.x * len * f, y: c.y + d.y * len * f, z: c.z + d.z * len * f });
        if (!q) continue;
        const dist = Math.hypot(q.x - x, q.y - y);
        if (dist < 10 && (!best || dist < best.d)) best = { axis: i as 0 | 1 | 2, d: dist };
      }
    });
    return (best as { axis: 0 | 1 | 2 } | null)?.axis ?? null;
  }

  /** How far along an axis the pointer has taken a handle: the nearest point of the axis to the ray through the pixel. */
  private gizmoAlong(axis: 0 | 1 | 2, x: number, y: number): number | null {
    const c = this.selectionCentre();
    if (!c) return null;
    const d = this.AXES[axis]!;
    const r = this.rayAt(x, y);
    const w = { x: c.x - r.origin.x, y: c.y - r.origin.y, z: c.z - r.origin.z };
    const dd = 1;
    const b = d.x * r.direction.x + d.y * r.direction.y + d.z * r.direction.z;
    const dw = d.x * w.x + d.y * w.y + d.z * w.z;
    const ew = r.direction.x * w.x + r.direction.y * w.y + r.direction.z * w.z;
    const denom = dd - b * b;
    if (Math.abs(denom) < 1e-6) return null;
    const t = (b * ew - dw) / denom;
    // to the nearest half inch
    return Math.round(t / 12.7) * 12.7;
  }

  /** A ray through a pixel of the canvas. */
  rayAt(x: number, y: number): Ray {
    const cam = this.activeCamera();
    const near = new Vector3(
      (x / this.size.width) * 2 - 1,
      -(y / this.size.height) * 2 + 1,
      -1,
    ).unproject(cam);
    const far = new Vector3(
      (x / this.size.width) * 2 - 1,
      -(y / this.size.height) * 2 + 1,
      1,
    ).unproject(cam);
    const d = far.sub(near).normalize();
    return { origin: { x: near.x, y: near.y, z: near.z }, direction: { x: d.x, y: d.y, z: d.z } };
  }

  /** The tool's view of a pointer position: the point on its plane, snapped, plus what is under the cursor. */
  private toolInput(
    x: number,
    y: number,
    e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
    withHit: boolean,
  ): PointerInput | null {
    const t = this.tools;
    if (!t) return null;
    const plane = t.plane();
    const ray = this.rayAt(x, y);
    const onPlane =
      rayPlane(ray, plane.origin, plane.normal) ??
      rayPlane(
        {
          origin: ray.origin,
          direction: { x: -ray.direction.x, y: -ray.direction.y, z: -ray.direction.z },
        },
        plane.origin,
        plane.normal,
      );
    if (!onPlane) return null;
    const snapping = !(e.ctrlKey || e.metaKey);
    const snap = snapping
      ? findSnap({
          cursor: { x, y },
          world: onPlane.point,
          plane,
          project: (p) => {
            const v = new Vector3(p.x, p.y, p.z).project(this.activeCamera());
            return v.z < -1 || v.z > 1
              ? null
              : { x: ((v.x + 1) / 2) * this.size.width, y: ((1 - v.y) / 2) * this.size.height };
          },
          index: this.index,
          worldRadius: Math.max(this.view.distance * 0.05, 200),
          enabled: t.snaps(),
          // a grid that follows the lines on screen, or the size chosen
          gridSize: t.gridSize() === null ? null : t.gridAuto() ? this.gridMinor : t.gridSize(),
          gridForce: true,
          points: t.snapPoints(),
          anchor: t.anchor() ?? undefined,
          axisLock: e.shiftKey || t.ortho(),
          rightAngle: 4,
          nameOf: (p) => t.nameOf(p),
        })
      : null;
    this.lastSnap = snap;
    let hit: PointerInput['hit'] = null;
    if (withHit) {
      const id = this.pickAt(x, y);
      const part = id ? this.parts.find((p) => p.id === id) : undefined;
      const h = part ? rayBox(ray, part.localBounds, part.worldTransform) : null;
      if (part && h) hit = { part, point: h.point, normal: h.normal, face: h.face };
    }
    return {
      point: snap?.point ?? onPlane.point,
      snap,
      shift: e.shiftKey,
      ctrl: e.ctrlKey || e.metaKey,
      alt: e.altKey,
      hit,
      ray: { origin: ray.origin, direction: ray.direction },
    };
  }

  private surfaceCache: { x: number; y: number; at: number; point: Vec3 | null } | null = null;

  /**
   * Where the surface under a pixel is, in the project's frame, or `null` over empty space. Remembered for a moment while the pointer
   * stays put, so a spin of the wheel does not read the GPU for every notch.
   */
  private surfaceUnder(x: number, y: number): Vec3 | null {
    const now = performance.now();
    const c = this.surfaceCache;
    if (c && now - c.at < 250 && Math.hypot(c.x - x, c.y - y) < 6) return c.point;
    const id = this.pickAt(x, y);
    const part = id ? this.parts.find((q) => q.id === id) : undefined;
    const hit = part ? rayBox(this.rayAt(x, y), part.localBounds, part.worldTransform) : null;
    this.surfaceCache = { x, y, at: now, point: hit ? hit.point : null };
    return hit ? hit.point : null;
  }

  /** The part under a point of the canvas (CSS pixels from its top-left), found on the GPU. */
  private moveFromDown(e: { clientX: number; clientY: number }): number {
    return this.downAt ? Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) : 0;
  }

  /** Where the pointer is on the horizontal plane at height `z` (mm), or `null` when it is not over the view or looks along it. */
  groundPointUnderPointer(z: number): { x: number; y: number } | null {
    const p = this.pointerAt;
    if (!p) return null;
    const ray = this.rayAt(p.x, p.y);
    const hit = rayPlane(ray, { x: 0, y: 0, z }, { x: 0, y: 0, z: 1 });
    return hit ? { x: hit.point.x, y: hit.point.y } : null;
  }

  /** A right-click that did not drag: Escape for a tool that is on, else the quick-actions menu. */
  private rightClickAt(e: { clientX: number; clientY: number }): void {
    if (this.tools?.active() && !this.tools.rightClick()) {
      this.refreshPreview();
      return;
    }
    const p = this.local(e);
    this.callbacks.onContextMenu?.(this.pickAt(p.x, p.y), e.clientX, e.clientY);
  }

  pickAt(x: number, y: number): string | null {
    const cam = this.activeCamera();
    const once = (): string | null =>
      this.picker.pick(this.renderer, cam, this.batches, x, y, this.size.width, this.size.height);
    const id = once();
    // The very first pick compiles the id shader, and a driver that compiles in the background can leave the first read empty:
    // ask once more so the first click on something is not lost.
    if (id === null && !this.pickWarm) {
      this.pickWarm = true;
      return once();
    }
    this.pickWarm = true;
    return id;
  }

  /** Where a world point appears on screen, in page (client) coordinates, or `null` if it is behind the camera. */
  screenPointOf(world: { x: number; y: number; z: number }): { x: number; y: number } | null {
    const cam = this.activeCamera();
    const v = new Vector3(world.x, world.y, world.z).project(cam);
    if (v.z < -1 || v.z > 1) return null;
    const r = this.canvas.getBoundingClientRect();
    return {
      x: r.left + ((v.x + 1) / 2) * this.size.width,
      y: r.top + ((1 - v.y) / 2) * this.size.height,
    };
  }

  /** Centres on a point at a given distance, keeping the camera's direction. */
  focusOn(target: { x: number; y: number; z: number }, distance: number): void {
    this.setState({ ...this.view, target, distance }, false);
  }

  private readonly sunDir = new Vector3(-0.5, -0.8, 1.2).normalize();
  private realistic = false;

  /** Puts the sun where it shines on the whole model, and fits its shadow to what is built. */
  private placeSun(): void {
    const b = this.partsBounds;
    const centre = b
      ? new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2)
      : new Vector3();
    const radius = b
      ? Math.max(1000, Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2)
      : 10;
    this.sunLight.target.position.copy(centre);
    this.sunLight.position.copy(centre).addScaledVector(this.sunDir, radius * 2);
    const cam = this.sunLight.shadow.camera;
    cam.left = -radius;
    cam.right = radius;
    cam.top = radius;
    cam.bottom = -radius;
    cam.near = radius * 0.5;
    cam.far = radius * 4;
    cam.updateProjectionMatrix();
    this.sunLight.target.updateMatrixWorld();
  }

  /** The phase styles of what is drawn, for tests and the status line. */
  setPhaseCounts(counts: Readonly<Record<string, number>>): void {
    const c = this.container.dataset;
    c['phaseNormal'] = String(counts['normal'] ?? 0);
    c['phaseHighlight'] = String(counts['highlight'] ?? 0);
    c['phaseGhost'] = String(counts['ghost'] ?? 0);
    c['phaseDemolished'] = String(counts['demolished'] ?? 0);
    c['phaseHidden'] = String(counts['hidden'] ?? 0);
  }

  /** The realistic look: textures on what has one, and the sun casting shadows. */
  setRealistic(on: boolean): void {
    this.realistic = on;
    this.renderer.shadowMap.enabled = on;
    this.sunLight.castShadow = on;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 2;
    this.batches.setRealistic(on);
    this.placeSun();
    this.container.dataset['realistic'] = on ? 'on' : 'off';
    this.container.dataset['textured'] = String(this.batches.texturedBatches);
    this.invalidate();
  }

  /** Shows these parts. Only what changed since the last call is touched; returns how much that was. */
  setParts(parts: readonly ResolvedPart[]): SyncStats {
    const stats = this.batches.sync(parts);
    this.partsBounds = unionBounds(parts);
    this.parts = parts;
    if (this.realistic) this.placeSun();
    if (this.look) this.placeGround(this.look);
    this.index = new PartIndex(parts);
    this.refreshHighlights();
    const c = this.container.dataset;
    c['parts'] = String(this.batches.table.partCount);
    c['batches'] = String(this.batches.drawCalls);
    c['pendingShapes'] = String(this.batches.pendingShapes);
    c['lastAdded'] = String(stats.added);
    c['lastRemoved'] = String(stats.removed);
    c['lastWritten'] = String(stats.matricesWritten);
    if (stats.added + stats.removed + stats.moved + stats.rebatched > 0) this.invalidate();
    return stats;
  }

  get state(): ViewState {
    return this.view;
  }

  /** Sets the camera, optionally gliding there. */
  setState(next: ViewState, animate = false): void {
    if (this.disposed) return;
    this.anim = null;
    next = this.constrain(next);
    if (animate && !this.reduced && !sameView(this.view, next, 1e-6)) {
      this.anim = { from: this.view, to: next, start: performance.now(), ms: ANIMATION_MS };
      this.invalidate();
      return;
    }
    this.apply(next);
  }

  goTo(name: StandardView, animate = true): void {
    if (this.mode === 'plan') return;
    this.setState(standardView(this.view, name), animate);
  }

  /** Fits `bounds` (or the default lot) in view without turning the camera. */
  fit(bounds: Bounds = this.partsBounds ?? EMPTY_SCENE_BOUNDS, animate = true): void {
    this.setState(frameBounds(this.view, bounds), animate);
  }

  /** The home view: isometric, framing the default lot. */
  home(animate = true): void {
    this.setState(frameBounds(standardView(this.view, 'iso'), EMPTY_SCENE_BOUNDS), animate);
  }

  toggleProjection(): void {
    if (this.mode === 'plan') return;
    this.setState(toggleProjection(this.view), false);
  }

  setDark(dark: boolean): void {
    if (dark === this.dark) return;
    this.dark = dark;
    this.cube.setDark(dark);
    this.applyTheme();
    this.invalidate();
  }

  setGridSystem(system: GridSystem): void {
    this.gridSystem = system;
    this.invalidate();
  }

  /** Elevation of the working plane the grid lies on (the active level's floor). */
  setGridElevation(zMm: number): void {
    this.gridZ = zMm;
    this.invalidate();
  }

  /** Asks for a redraw on the next animation frame. */
  invalidate(): void {
    this.dirty = true;
    if (this.frame === 0 && !this.disposed) this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  /** Tears everything down and returns the final camera so a new viewport can pick up where this one left off. */
  dispose(): ViewState {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    for (const c of this.cleanup) c();
    if (this.hoverFrame) cancelAnimationFrame(this.hoverFrame);
    this.previewLayer.dispose();
    this.sketchLayer.dispose();
    this.siteLayer.dispose();
    this.picker.dispose();
    this.highlights.dispose();
    this.batches.dispose();
    this.shapes.dispose();
    this.cube.dispose();
    this.grid.geometry.dispose();
    this.grid.material.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    return this.view;
  }

  // ───────────────────────────── drawing ─────────────────────────────

  /**
   * The Render tab's look: no grid, view cube, outlines or tool previews; a sky, a sun you aim, ambient light, soft shadows and exposure.
   * Only in a `render` viewport. `null` puts the ordinary look back.
   */
  setLook(look: RenderLook | null): void {
    if (this.mode !== 'render') return;
    this.look = look;
    this.applyLook();
  }

  private applyLook(): void {
    const look = this.look;
    const on = this.mode === 'render' && look !== null;
    this.grid.visible = !on;
    this.sketchLayer.group.visible = !on;
    this.previewLayer.group.visible = !on;
    this.highlights.group.visible = !on;
    this.siteLayer.group.visible = !on || Boolean(look?.terrain);
    this.container.dataset['look'] = on ? 'render' : 'off';
    if (!on || !look) {
      this.renderer.toneMapping = NoToneMapping;
      this.renderer.toneMappingExposure = 1;
      this.skyLight.intensity = 1.1;
      this.skyLight.color.set(0xffffff);
      this.skyLight.groundColor.set(0x8a8f98);
      this.sunLight.color.set(0xffffff);
      if (this.groundDisc) this.groundDisc.visible = false;
      this.setSun(null);
      this.setRealistic(this.realistic);
      this.applyTheme();
      return;
    }
    this.skyTexture?.dispose();
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, look.skyTop);
      grad.addColorStop(0.62, look.skyHorizon);
      grad.addColorStop(1, look.ground ? look.groundColor : look.skyHorizon);
      g.fillStyle = grad;
      g.fillRect(0, 0, 4, 256);
    }
    this.skyTexture = new CanvasTexture(c);
    this.skyTexture.colorSpace = SRGBColorSpace;
    this.scene.background = this.skyTexture;
    this.skyLight.color.set(look.skyHorizon);
    this.skyLight.groundColor.set(look.ground ? look.groundColor : '#8a8f98');
    this.skyLight.intensity = look.ambient;
    this.renderer.toneMapping = look.exposure === 1 ? LinearToneMapping : ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = look.exposure;
    // the sun, aimed by compass heading and height
    const v = sunVector(look.sunAzimuth, look.sunElevation);
    this.sunDir.set(v.x, v.y, Math.max(v.z, 0.02)).normalize();
    this.sunLight.intensity = look.sunIntensity;
    this.container.dataset['sun'] = 'look';
    this.realistic = look.shadows;
    this.renderer.shadowMap.enabled = look.shadows;
    this.sunLight.castShadow = look.shadows;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 2;
    this.batches.setRealistic(true);
    this.placeSun();
    this.placeGround(look);
    this.container.dataset['realistic'] = 'on';
    this.invalidate();
  }

  /** A big flat disc of ground colour (below anything dug out of the ground, so it can hide a pool). */
  private placeGround(look: RenderLook): void {
    if (!this.groundDisc) {
      this.groundDisc = new Mesh(
        new CircleGeometry(1, 64),
        new MeshLambertMaterial({ color: look.groundColor }),
      );
      this.groundDisc.receiveShadow = true;
      this.groundDisc.frustumCulled = false;
      this.scene.add(this.groundDisc);
    }
    const b = this.partsBounds;
    const radius = Math.max(60_000, b ? Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y) * 8 : 0);
    this.groundDisc.material.color.set(look.groundColor);
    this.groundDisc.visible = look.ground;
    this.groundDisc.scale.set(radius, radius, 1);
    this.groundDisc.position.set(
      b ? (b.min.x + b.max.x) / 2 : 0,
      b ? (b.min.y + b.max.y) / 2 : 0,
      -2,
    );
  }

  private applyTheme(): void {
    if (this.mode === 'render' && this.look) return;
    const t = this.dark ? THEMES.dark : THEMES.light;
    this.scene.background = new Color(t.background);
    (this.grid.material.uniforms['uColor']!.value as Vector3).set(t.grid[0], t.grid[1], t.grid[2]);
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (w === this.size.width && h === this.size.height && !this.firstResize) return;
    const first = this.firstResize;
    this.firstResize = false;
    this.size = { width: w, height: h };
    this.renderer.setSize(w, h, false);
    // Resizing clears the canvas. Drawing in the same turn (the observer runs after layout, before the browser paints) means the
    // new size is shown with the new picture; waiting for the next frame shows a blank or stretched one in between, which flickers
    // while a splitter is dragged.
    if (first) this.invalidate();
    else if (!this.disposed) {
      this.dirty = false;
      this.draw();
    }
  }
  private firstResize = true;

  private tick(now: number): void {
    this.frame = 0;
    if (this.disposed) return;
    if (this.anim) {
      const t = (now - this.anim.start) / this.anim.ms;
      const done = t >= 1;
      this.apply(done ? this.anim.to : lerpView(this.anim.from, this.anim.to, easeInOut(t)), false);
      if (done) this.anim = null;
      else this.invalidate();
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
    if (this.anim) this.invalidate();
  }

  /** What the camera is allowed to be in this mode. */
  private constrain(s: ViewState): ViewState {
    return this.mode === 'plan' ? planView(s) : s;
  }

  /**
   * Cuts the model off at a height so the plan shows what is below it: everything above `elevation + height` is not drawn
   * (or picked), and the grid sits on the floor. `null` turns the cut off.
   */
  setCutPlane(cut: { elevation: number; height: number } | null): void {
    this.renderer.clippingPlanes = cut
      ? [new Plane(new Vector3(0, 0, -1), cut.elevation + cut.height)]
      : [];
    this.gridZ = cut ? cut.elevation : 0;
    this.container.dataset['cut'] = cut ? String(Math.round(cut.elevation + cut.height)) : '';
    this.invalidate();
  }

  private apply(next: ViewState, notify = true): void {
    this.view = this.constrain(next);
    // the move handles keep their size on screen as the camera moves
    if (this.callbacks && this.selectedIds.size > 0 && this.gizmoActive()) this.refreshPreview();
    this.invalidate();
    if (notify) this.publish();
    else this.publishAttributes();
  }

  private publishAttributes(): void {
    this.container.dataset['mode'] = this.mode;
    const s = this.view;
    const c = this.container;
    c.dataset['view'] = currentStandardView(s) ?? 'custom';
    c.dataset['projection'] = s.projection;
    c.dataset['distance'] = String(Math.round(s.distance));
    c.dataset['target'] =
      `${Math.round(s.target.x)},${Math.round(s.target.y)},${Math.round(s.target.z)}`;
    c.dataset['yaw'] = (s.yaw * (180 / Math.PI)).toFixed(1);
    c.dataset['pitch'] = (s.pitch * (180 / Math.PI)).toFixed(1);
  }

  private publish(): void {
    this.publishAttributes();
    this.onViewChange?.(this.view);
  }

  private activeCamera(): PerspectiveCamera | OrthographicCamera {
    const s = this.view;
    const pose = cameraPose(s, standoffOf(s));
    const { near, far } = clipPlanes(s);
    const aspect = this.size.width / this.size.height;
    let cam: PerspectiveCamera | OrthographicCamera;
    if (s.projection === 'perspective') {
      cam = this.perspective;
      this.perspective.fov = s.fovDeg;
      this.perspective.aspect = aspect;
    } else {
      cam = this.orthographic;
      const h = halfHeightAtTarget(s);
      this.orthographic.left = -h * aspect;
      this.orthographic.right = h * aspect;
      this.orthographic.top = h;
      this.orthographic.bottom = -h;
    }
    cam.near = near;
    cam.far = far;
    cam.up.set(pose.up.x, pose.up.y, pose.up.z);
    cam.position.set(pose.position.x, pose.position.y, pose.position.z);
    cam.lookAt(pose.target.x, pose.target.y, pose.target.z);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    return cam;
  }

  /** The picture on screen as PNG bytes (drawn again first, so the canvas is not blank). */
  async snapshotPng(): Promise<Uint8Array | null> {
    this.draw();
    const blob = await new Promise<Blob | null>((res) => this.canvas.toBlob(res, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  }

  private draw(): void {
    const s = this.view;
    const cam = this.activeCamera();
    const spacing = gridSpacing(
      pixelsPerMm(this.size.height, halfHeightAtTarget(s)),
      this.gridSystem,
    );
    this.gridMinor = spacing.minor;
    const u = this.grid.material.uniforms;
    u['uMinor']!.value = spacing.minor;
    u['uMajor']!.value = spacing.major;
    u['uFade']!.value = Math.max(s.distance * 6, 20_000);
    (u['uCenter']!.value as Vector2).set(s.target.x, s.target.y);
    (u['uPhaseMinor']!.value as Vector2).set(
      phaseOf(s.target.x, spacing.minor),
      phaseOf(s.target.y, spacing.minor),
    );
    (u['uPhaseMajor']!.value as Vector2).set(
      phaseOf(s.target.x, spacing.major),
      phaseOf(s.target.y, spacing.major),
    );
    // a flat view only needs the grid as big as what it shows (a huge sheet would lose the small numbers when zoomed right in)
    const aspect = this.size.width / Math.max(1, this.size.height);
    const extent =
      s.projection === 'orthographic'
        ? Math.max(halfHeightAtTarget(s) * 2 * Math.max(aspect, 1) * 8, 1e-3)
        : Math.max(s.distance * 80, Math.min(400_000, s.distance * 2000));
    u['uScale']!.value = extent;
    // the grid fades out before it reaches the edge of its sheet
    u['uFade']!.value = Math.min(u['uFade']!.value as number, extent * 0.5);
    this.grid.scale.set(extent, extent, 1);
    this.grid.position.set(s.target.x, s.target.y, this.gridZ);

    this.renderer.render(this.scene, cam);
    if (this.mode === '3d')
      this.cube.render(
        this.renderer,
        s,
        this.size.width - CUBE_SIZE_PX - CUBE_MARGIN_PX,
        this.size.height - CUBE_SIZE_PX - CUBE_MARGIN_PX,
        CUBE_SIZE_PX,
      );
  }

  // ───────────────────────────── input ─────────────────────────────

  private on<K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    type: K,
    fn: (e: HTMLElementEventMap[K]) => void,
    opts?: AddEventListenerOptions,
  ): void {
    el.addEventListener(type, fn, opts);
    this.cleanup.push(() => el.removeEventListener(type, fn, opts));
  }

  private local(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** The pointer's position within the view cube's square as −1…1, or `null` if it is outside it. */
  private cubeNdc(p: { x: number; y: number }): { x: number; y: number } | null {
    if (this.mode === 'plan') return null;
    const left = this.size.width - CUBE_SIZE_PX - CUBE_MARGIN_PX;
    const top = CUBE_MARGIN_PX;
    if (p.x < left || p.x > left + CUBE_SIZE_PX || p.y < top || p.y > top + CUBE_SIZE_PX)
      return null;
    return { x: ((p.x - left) / CUBE_SIZE_PX) * 2 - 1, y: 1 - ((p.y - top) / CUBE_SIZE_PX) * 2 };
  }

  private setHover(id: string | null): void {
    if (id === this.hoverId) return;
    this.hoverId = id;
    this.container.dataset['hover'] = id ?? '';
    this.callbacks.onHover?.(id);
  }

  /** Picks at most once per frame, so moving the mouse over a big scene does not queue a pick per event. */
  private scheduleHover(p: { x: number; y: number }): void {
    this.hoverAt = p;
    if (this.hoverFrame) return;
    this.hoverFrame = requestAnimationFrame(() => {
      this.hoverFrame = 0;
      const at = this.hoverAt;
      if (!at || this.disposed || this.drag) return;
      this.setHover(this.pickAt(at.x, at.y));
    });
  }

  private listen(): void {
    const el = this.container;

    this.on(el, 'pointerdown', (e) => {
      // Move tool: press on a thing and drag it; letting go puts it down (a plain click still works the two-click way)
      if (
        e.button === 0 &&
        !e.altKey &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        this.tools?.active() &&
        !(e.target as Element | null)?.closest?.('button, input, select, a, label')
      ) {
        const p = this.local(e);
        if (!this.cubeNdc(p)) {
          const input = this.toolInput(p.x, p.y, e, true);
          if (input && this.tools.grab(this.pickAt(p.x, p.y), input)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            el.focus({ preventScroll: true });
            el.setPointerCapture(e.pointerId);
            this.toolGrab = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
            this.dragged = true; // the click that follows is not a second click
            this.refreshPreview();
            return;
          }
        }
      }
      // a move handle takes the press before the scene can pan
      // (Shift and Ctrl are for picking several, so the handles leave those clicks alone)
      if (
        e.button === 0 &&
        !e.altKey &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        this.gizmoActive()
      ) {
        const p = this.local(e);
        const axis = this.gizmoAt(p.x, p.y);
        if (axis !== null) {
          e.preventDefault();
          e.stopImmediatePropagation();
          el.focus({ preventScroll: true });
          el.setPointerCapture(e.pointerId);
          this.gizmoDrag = {
            axis,
            id: e.pointerId,
            along: 0,
            grab: this.gizmoAlong(axis, p.x, p.y) ?? 0,
          };
          this.dragged = true;
          this.container.dataset['gizmo'] = 'dragging';
          this.refreshPreview();
          return;
        }
      }
      let mode = dragMode(e);
      // selecting (no tool): dragging on the scene pans it, like a map; a click without movement still selects
      const soft = !mode && e.button === 0 && !e.altKey && !this.tools?.active();
      if (soft && this.cubeNdc(this.local(e))) return; // the view cube takes its own clicks
      // buttons and fields laid over the scene (the Realistic toggle) get their own clicks
      if (soft && (e.target as Element | null)?.closest?.('button, input, select, a, label'))
        return;
      if (soft) mode = 'pan';
      if (!mode) return;
      if (this.mode === 'plan') mode = 'pan'; // there is nothing to orbit in a plan
      e.preventDefault();
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      this.anim = null;
      this.dragged = false;
      this.drag = {
        mode,
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        ...(soft ? { soft: { x: e.clientX, y: e.clientY } } : {}),
      };
      if (!soft) el.dataset['dragging'] = mode;
    });

    this.on(el, 'pointerdown', (e) => {
      if (e.button === 0 || e.button === 2) {
        this.downAt = { x: e.clientX, y: e.clientY };
        this.dragged = false;
      }
      if (e.button === 2) {
        this.rightDown = true;
        this.rightPending = false;
      }
    });

    this.on(el, 'pointermove', (e) => {
      this.pointerAt = this.local(e);
      const grab = this.toolGrab;
      if (grab && e.pointerId === grab.id && this.tools?.active()) {
        if (Math.hypot(e.clientX - grab.x, e.clientY - grab.y) > 4) grab.moved = true;
        const p = this.local(e);
        const input = this.toolInput(p.x, p.y, e, false);
        if (input) this.tools.pointer(input);
        this.refreshPreview();
        this.callbacks.onSnap?.(
          this.lastSnap ? { label: this.lastSnap.label, x: p.x, y: p.y } : null,
        );
        return;
      }
      const g = this.gizmoDrag;
      if (g && e.pointerId === g.id) {
        const p = this.local(e);
        const along = this.gizmoAlong(g.axis, p.x, p.y);
        // how far from where it was picked up
        if (along !== null) g.along = along - g.grab;
        this.refreshPreview();
        return;
      }
      if (!this.drag && !this.tools?.active() && this.gizmoActive()) {
        const p = this.local(e);
        el.style.cursor = this.gizmoAt(p.x, p.y) !== null ? 'move' : '';
      }
      const d = this.drag;
      if (d && e.pointerId === d.id) {
        if (d.soft) {
          if (Math.hypot(e.clientX - d.soft.x, e.clientY - d.soft.y) <= 4) return;
          delete d.soft; // really dragging now: pan from where the button went down
          el.dataset['dragging'] = d.mode;
          el.style.cursor = 'grabbing';
        }
        this.dragged = true;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        d.x = e.clientX;
        d.y = e.clientY;
        this.apply(
          d.mode === 'orbit' ? orbit(this.view, dx, dy) : pan(this.view, dx, dy, this.size.height),
        );
        return;
      }
      const n = this.cubeNdc(this.local(e));
      const face = n ? this.cube.pick(n, this.view) : null;
      if (this.cube.setHover(face)) this.invalidate();
      el.style.cursor = face ? 'pointer' : this.tools?.active() ? 'crosshair' : '';
      if (face) this.setHover(null);
      else if (this.tools?.active()) {
        // a tool is active: pointer input goes to it (with snapping), not to hover-selection
        if (e.buttons === 0) {
          const p = this.local(e);
          const input = this.toolInput(p.x, p.y, e, this.tools.wantsHit());
          if (input) this.tools.pointer(input);
          this.setHover(null);
          this.refreshPreview();
          this.callbacks.onSnap?.(
            this.lastSnap ? { label: this.lastSnap.label, x: p.x, y: p.y } : null,
          );
        }
      } else if (e.buttons === 0) this.scheduleHover(this.local(e));
    });

    const end = (e: PointerEvent): void => {
      if (e.button === 2 && this.rightDown) {
        this.rightDown = false;
        if (this.rightPending) {
          this.rightPending = false;
          if (!this.dragged && this.moveFromDown(e) <= 4) this.rightClickAt(e);
        }
      }
      const grab = this.toolGrab;
      if (grab && e.pointerId === grab.id) {
        this.toolGrab = null;
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
        if (grab.moved && e.type === 'pointerup' && this.tools?.active()) {
          const p = this.local(e);
          const input = this.toolInput(p.x, p.y, e, true);
          if (input) this.tools.click(input);
        }
        this.refreshPreview();
        return;
      }
      const g = this.gizmoDrag;
      if (g && e.pointerId === g.id) {
        this.gizmoDrag = null;
        delete this.container.dataset['gizmo'];
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
        const d = this.AXES[g.axis]!;
        if (Math.abs(g.along) >= 1 && e.type === 'pointerup')
          this.callbacks.onGizmoMove?.({ x: d.x * g.along, y: d.y * g.along, z: d.z * g.along });
        this.refreshPreview();
        return;
      }
      if (this.drag && e.pointerId === this.drag.id) {
        this.drag = null;
        delete el.dataset['dragging'];
        if (el.style.cursor === 'grabbing') el.style.cursor = '';
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      }
    };
    this.on(el, 'pointerup', end);
    this.on(el, 'pointercancel', end);

    this.on(el, 'pointerleave', () => {
      this.pointerAt = null;
      this.hoverAt = null;
      this.setHover(null);
      this.callbacks.onSnap?.(null);
      if (!this.drag && this.cube.setHover(null)) this.invalidate();
    });

    this.on(el, 'click', (e) => {
      const n = this.cubeNdc(this.local(e));
      const face = n ? this.cube.pick(n, this.view) : null;
      if (face) return this.goTo(face);
      if (this.tools?.active() && e.button === 0 && !e.altKey) {
        const moved0 = this.downAt
          ? Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y)
          : 0;
        if (this.dragged || moved0 > 4) return;
        const p0 = this.local(e);
        const input = this.toolInput(p0.x, p0.y, e, true);
        if (input) this.tools.click(input);
        this.refreshPreview();
        return;
      }
      const moved = this.downAt
        ? Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y)
        : 0;
      if (e.button !== 0 || e.altKey || this.dragged || moved > 4) return;
      const p = this.local(e);
      const id = this.pickAt(p.x, p.y);
      this.lastPicked = id;
      this.callbacks.onPick?.(id, e.shiftKey || e.ctrlKey || e.metaKey);
    });

    this.on(el, 'contextmenu', (e) => {
      // the browser's own menu is never wanted over the model; a right-drag (orbit or pan) is not a request for one
      e.preventDefault();
      const moved = this.downAt
        ? Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y)
        : 0;
      if (this.dragged || moved > 4) return;
      // some systems send this when the button goes down, before it is known whether it is a drag: wait for the release
      if (this.tools?.active() && this.rightDown) {
        this.rightPending = true;
        return;
      }
      this.rightClickAt(e);
    });

    this.on(el, 'dblclick', (e) => {
      if (this.cubeNdc(this.local(e))) return;
      // double-click empty space with the middle button is a common "fit" gesture; left double-click is reserved for tools
      if (e.button === 1) this.fit();
    });

    this.on(
      el,
      'wheel',
      (e) => {
        e.preventDefault();
        const p = this.local(e);
        const ndc = pixelToNdc(p.x, p.y, this.size.width, this.size.height);
        this.anim = null;
        const factor = wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey);
        // zooming in goes toward the surface under the cursor, so the camera can come right up to it
        let view = this.view;
        const aspect = this.size.width / this.size.height;
        if (factor < 1 && view.projection === 'perspective') {
          const surface = this.surfaceUnder(p.x, p.y);
          if (surface) view = refocus(view, surface);
          // nothing under the cursor: fly on instead of closing in on the plane the view is aimed at
          else return void this.apply(dollyAt(view, factor, ndc, aspect));
        }
        this.apply(zoomAt(view, factor, ndc, aspect));
      },
      { passive: false },
    );

    this.on(el, 'keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        if (this.tools?.active() && !e.shiftKey && this.tools.focusEntry()) return;
        this.callbacks.onDrill?.(e.shiftKey ? 'out' : 'in', this.hoverId ?? this.lastPicked);
        return;
      }
      if (this.tools?.active()) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.tools.cancel();
          this.refreshPreview();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          this.tools.confirm();
          this.refreshPreview();
          return;
        }
        if (this.tools.key(e.key)) {
          e.preventDefault();
          this.refreshPreview();
          return;
        }
        if (startsNumericEntry(e.key)) {
          e.preventDefault();
          this.tools.typed(e.key);
          return;
        }
      }
      if (e.key === 'Escape') {
        this.callbacks.onPick?.(null, false);
        return;
      }
      const k = navKey(e.key, e.shiftKey);
      if (!k) return;
      e.preventDefault();
      this.anim = null;
      const aspect = this.size.width / this.size.height;
      if (k.kind === 'orbit' && this.mode === 'plan')
        this.apply(pan(this.view, k.dx * 3, k.dy * 3, this.size.height));
      else if (k.kind === 'orbit') this.apply(orbit(this.view, k.dx, k.dy));
      else if (k.kind === 'pan') this.apply(pan(this.view, k.dx, k.dy, this.size.height));
      else this.apply(zoomAt(this.view, k.factor, { x: 0, y: 0 }, aspect));
    });

    const lost = (e: Event): void => e.preventDefault(); // allow the context to be restored
    this.canvas.addEventListener('webglcontextlost', lost);
    const restored = (): void => this.invalidate();
    this.canvas.addEventListener('webglcontextrestored', restored);
    this.cleanup.push(() => {
      this.canvas.removeEventListener('webglcontextlost', lost);
      this.canvas.removeEventListener('webglcontextrestored', restored);
    });
  }
}
