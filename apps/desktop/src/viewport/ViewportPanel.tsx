import { loadLook, saveLook, type RenderLook } from './render-look';
import { selectionKey, type SelectionItem } from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';
import { contextMenu } from '../app/context-menu';
import { sketchEdges, sketchesOf, type Sketch } from '../app/sketch';
import { sketchWallRows } from '../app/sketch-build';
import { useEffect, useRef, useState } from 'react';
import type { AppController } from '../app/app-controller';
import type { ToolManager } from '../tools/tool-manager';
import { clickItem, drillIn, drillOut, highlightedParts } from './selection-rules';
import type { StandardView, ViewState } from './view-state';
import { EMPTY_SITE, type SiteDrawing } from './site-drawing';
import { createGeometryPool } from '../workers/geometry-pool';
import type { WorkerPool } from '../workers/pool';
import type { GeometryApi } from '../workers/geometry-api';
import { resolverForProject } from '@homecad/catalog';
import { Viewport3D, type GeometrySource, type ToolHooks } from './viewport';

/**
 * Lets actions (menu, keys) drive whichever viewport is currently mounted, keeps the camera and parts when the tab is
 * switched away and back, and turns clicks, hovers and Tab in the viewport into selection changes (and selection back into outlines).
 */
type Mode = '3d' | 'plan' | 'render';

export class ViewportBridge {
  private current: Viewport3D | null = null;
  private readonly saved: Partial<Record<Mode, ViewState>> = {};
  private mode: Mode = '3d';
  private cut: { elevation: number; height: number } | null = null;
  private parts: readonly ResolvedPart[] = [];
  private readonly unsubscribe: () => void;
  private tools: ToolManager | null = null;
  private pool: WorkerPool<GeometryApi> | null = null;
  private resolver: { key: unknown; get: ReturnType<typeof resolverForProject>['get'] } | null =
    null;
  private unsubscribeTools: (() => void) | null = null;

  constructor(private readonly app: AppController) {
    this.unsubscribe = app.selection.subscribe(() => this.syncHighlights());
  }

  /** Connects the tool manager: its state drives the viewport's preview, and the viewport feeds it pointer input. */
  setTools(tools: ToolManager): void {
    this.unsubscribeTools?.();
    this.tools = tools;
    this.unsubscribeTools = tools.subscribe(() => this.current?.refreshPreview());
  }

  /** Parts by id: the tools look up what is selected. Rebuilt only when the parts change. */
  private byId: ReadonlyMap<string, ResolvedPart> | null = null;
  partsById = (): ReadonlyMap<string, ResolvedPart> =>
    (this.byId ??= new Map(this.parts.map((p) => [p.id, p])));

  attach(v: Viewport3D): void {
    this.current = v;
    if (this.tools && v.mode !== 'render') v.setTools(this.hooks(this.tools));
    this.mode = v.mode;
    // the Render tab's first view frames the model (a fresh viewport has no camera of its own yet)
    if (v.mode === 'render' && !this.saved.render) this.fitPending.render = true;
    if (v.mode === 'plan') v.setCutPlane(this.cut);
    v.setParts(this.parts);
    v.setSite(this.site);
    v.setSketch(this.sketch);
    v.setSun(this.sun);
    v.setRealistic(this.realistic);
    v.setPhaseCounts(this.counts);
    if (v.mode === 'render') v.setLook(this.look);
    this.syncHighlights();
    this.fitIfPending();
  }
  private counts: Record<string, number> = {};
  /** How many parts are drawn in each phase style: exposed on the viewport for tests. */
  setPhaseCounts(counts: Record<string, number>): void {
    this.counts = counts;
    this.current?.setPhaseCounts(counts);
  }
  /** Saves the render view as a PNG picture. */
  async savePicture(name: string): Promise<boolean> {
    const bytes = await this.current?.snapshotPng();
    if (!bytes) return false;
    return this.app.exportFile(bytes, name, 'image/png');
  }
  /** How the Render tab dresses the scene, kept across tab switches (and on this computer). */
  look: RenderLook = loadLook();
  setLook(look: RenderLook): void {
    this.look = look;
    saveLook(look);
    this.current?.setLook(look);
  }
  /** The realistic look is the person's choice, kept across tab switches. */
  realistic = false;
  setRealistic(on: boolean): void {
    this.realistic = on;
    this.current?.setRealistic(on);
  }
  private site: SiteDrawing = EMPTY_SITE;
  private sketch: readonly number[] = [];
  /** The sketches as line segments, remembered so a viewport mounted later shows them. */
  setSketch(segments: readonly number[]): void {
    this.sketch = segments;
    this.current?.setSketch(segments);
  }
  private sun: { x: number; y: number; z: number } | null = null;
  /** Remembered like the parts, so a viewport mounted later starts with the lot and the sun. */
  setSite(drawing: SiteDrawing): void {
    this.site = drawing;
    this.current?.setSite(drawing);
  }
  setSun(direction: { x: number; y: number; z: number } | null): void {
    this.sun = direction;
    this.current?.setSun(direction);
  }
  /** Remembered, so a viewport mounted later (after a tab switch) starts with the current parts. */
  setParts(parts: readonly ResolvedPart[]): void {
    this.parts = parts;
    this.byId = null;
    this.current?.setParts(parts);
    this.syncHighlights();
    this.fitIfPending();
  }
  /** A project was just opened: each tab frames it as soon as it has parts to frame. */
  private fitPending: Partial<Record<Mode, boolean>> = {};
  frameNewProject(hasContent: boolean): void {
    for (const k of Object.keys(this.saved) as Mode[]) delete this.saved[k];
    this.fitPending = hasContent ? { '3d': true, plan: true, render: true } : {};
  }
  private fitIfPending(): void {
    const v = this.current;
    if (!v || !this.fitPending[v.mode] || this.parts.length === 0) return;
    delete this.fitPending[v.mode];
    v.fit(undefined, false);
  }
  /** The plan's cut: set by the plan panel, applied to whichever plan viewport is showing (and the next one). */
  setCut(cut: { elevation: number; height: number } | null): void {
    this.cut = cut;
    if (this.current?.mode === 'plan') this.current.setCutPlane(cut);
  }
  detach(): void {
    if (this.current) this.saved[this.mode] = this.current.dispose();
    this.current = null;
  }
  private hooks(t: ToolManager): ToolHooks {
    return {
      active: () => t.active,
      plane: () => t.currentPlane,
      snaps: () => t.getState().snaps,
      gridSize: () => t.getState().gridSize,
      gridAuto: () => t.getState().gridAuto,
      ortho: () => t.getState().ortho,
      snapPoints: () => t.snapPoints(),
      anchor: () => t.anchor,
      pointer: (i) => t.pointer(i),
      click: (i) => t.click(i),
      grab: (partId, i) => {
        if (!t.canGrab()) return false;
        // pressing on something that is not selected picks it (and only it) up
        const sel = this.app.selection;
        if (partId !== null) {
          const item = clickItem(partId, this.app.store.getDoc());
          if (!sel.selection.items.some((x) => selectionKey(x) === selectionKey(item)))
            sel.select([item], 'replace');
        }
        if (sel.selection.items.length === 0) return false;
        t.reselect();
        t.click(i);
        return true;
      },
      preview: () => t.preview(),
      cancel: () => t.cancel(),
      confirm: () => t.confirm(),
      typed: (key) => this.onTyped?.(key),
      focusEntry: () => this.onFocusEntry?.() ?? false,
      key: (key) => t.key(key),
      wantsHit: () => t.wantsHit(),
      rightClick: () => t.rightClick(),
      nameOf: (p) =>
        this.app.store.getDoc().catalog.items.find((i) => i.id === p.catalogItemId)?.name ??
        p.catalogItemId,
    };
  }

  /** Set by the toolbar: focuses the command line and starts it with the typed key. */
  onTyped: ((key: string) => void) | null = null;
  /** Set by the toolbar: Tab in the viewport puts the cursor in the command line; `false` when there is none to go to. */
  onFocusEntry: (() => boolean) | null = null;

  /** Where viewports get exact shapes: the project's catalog, and one worker for parts with cuts (started the first time it is needed). */
  readonly geometry: GeometrySource = {
    lookup: (id) => {
      const doc = this.app.store.getDoc();
      if (!this.resolver || this.resolver.key !== doc.catalog) {
        const r = resolverForProject(doc);
        this.resolver = { key: doc.catalog, get: r.get.bind(r) };
      }
      return this.resolver.get(id);
    },
    pool: () => {
      try {
        return (this.pool ??= createGeometryPool(1));
      } catch {
        return null; // no workers here (a test, an old webview): cuts then stay undrawn
      }
    },
  };

  dispose(): void {
    this.pool?.dispose();
    this.pool = null;
    this.unsubscribeTools?.();
    this.unsubscribe();
  }
  /** Each tab remembers its own camera. */
  lastState(mode: Mode): ViewState | undefined {
    return this.current && this.current.mode === mode ? this.current.state : this.saved[mode];
  }
  /** For tests and tools: the live viewport, if one is showing. */
  get viewport(): Viewport3D | null {
    return this.current;
  }
  groundPoint = (z: number): { x: number; y: number } | null =>
    this.current?.groundPointUnderPointer(z) ?? null;
  goTo = (view: StandardView): void => this.current?.goTo(view);
  frame = (): void => this.current?.fit();
  toggleProjection = (): void => this.current?.toggleProjection();

  // ── selection ──

  readonly onPick = (partId: string | null, toggle: boolean): void => {
    const sel = this.app.selection;
    if (partId === null) {
      if (!toggle) sel.clear();
      return;
    }
    sel.select([clickItem(partId, this.app.store.getDoc())], toggle ? 'toggle' : 'replace');
  };

  /** The move handles were dragged: move the selection (a click-free way to nudge a part along an axis). */
  readonly onGizmoMove = (delta: { x: number; y: number; z: number }): void => {
    this.tools?.moveSelectionBy(delta);
  };

  /** A right click in the view: select what is under the pointer (unless it is already part of the selection) and open the quick actions for the selection. */
  readonly onContextMenu = (partId: string | null, x: number, y: number): void => {
    const sel = this.app.selection;
    if (partId === null && this.sketchMenuAt(x, y)) return;
    if (partId !== null) {
      const item = clickItem(partId, this.app.store.getDoc());
      const there = sel.selection.items.some((i) => selectionKey(i) === selectionKey(item));
      if (!there) sel.select([item], 'replace');
    } else if (sel.selection.items.length === 0) return;
    contextMenu.open({ x, y, items: sel.selection.items, source: 'viewport' });
  };

  /** A right click on a sketch line (and not on a part): offers the walls that can be built on it. True when it did. */
  private sketchMenuAt(x: number, y: number): boolean {
    const vp = this.current;
    if (!vp) return false;
    const doc = this.app.store.getDoc();
    let best: { sketch: Sketch; index: number; d: number } | null = null;
    for (const sk of sketchesOf(doc).filter((s) => !s.hidden)) {
      sketchEdges(sk).forEach((e, index) => {
        const a = vp.screenPointOf(e.a);
        const b = vp.screenPointOf(e.b);
        if (!a || !b) return;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len2 = dx * dx + dy * dy;
        const t =
          len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
        const d = Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
        if (d <= 8 && (!best || d < best.d)) best = { sketch: sk, index, d };
      });
    }
    const hit = best as { sketch: Sketch; index: number; d: number } | null;
    if (!hit) return false;
    const rows = sketchWallRows(this.app, doc, hit.sketch.id, hit.index);
    this.app.selection.clear();
    contextMenu.open({ x, y, items: [], source: 'viewport', rows });
    return true;
  }

  /** Brings the camera to what these items are made of. */
  zoomToItems = (items: readonly SelectionItem[]): void => {
    const doc = this.app.store.getDoc();
    const ids = new Set<string>();
    for (const i of items) {
      if (i.kind === 'part' || i.kind === 'assembly') ids.add(i.id);
      else if (i.kind === 'group') for (const m of doc.groups[i.id]?.memberIds ?? []) ids.add(m);
    }
    const mine = this.parts.filter((p) => {
      if (!p.drawn) return false;
      const owner = p.id.includes('#') ? p.id.slice(0, p.id.indexOf('#')) : null;
      return ids.has(p.id) || (owner !== null && ids.has(owner));
    });
    if (mine.length === 0) return;
    const min = { x: Infinity, y: Infinity, z: Infinity };
    const max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const p of mine)
      for (const k of ['x', 'y', 'z'] as const) {
        min[k] = Math.min(min[k], p.bbox.min[k]);
        max[k] = Math.max(max[k], p.bbox.max[k]);
      }
    this.current?.fit({ min, max });
  };

  readonly onHover = (partId: string | null): void => {
    this.app.selection.hover(
      partId === null ? undefined : clickItem(partId, this.app.store.getDoc()),
    );
  };

  readonly onDrill = (direction: 'in' | 'out', partId: string | null): void => {
    const doc = this.app.store.getDoc();
    const sel = this.app.selection;
    const next: SelectionItem | null =
      direction === 'in'
        ? drillIn(sel.selection, partId, this.parts, doc)
        : drillOut(sel.selection, doc);
    if (next) sel.select([next], 'replace');
  };

  private syncHighlights(): void {
    const v = this.current;
    if (!v) return;
    const doc = this.app.store.getDoc();
    const { selection, hovered } = this.app.selection.state.getState();
    v.setHighlight(
      highlightedParts(selection.items, this.parts, doc),
      hovered ? highlightedParts([hovered], this.parts, doc) : new Set(),
    );
  }
}

const prefersDark = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

export function ViewportPanel({
  bridge,
  mode = '3d',
}: {
  readonly bridge: ViewportBridge;
  readonly mode?: Mode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(null);
  const [dim, setDim] = useState<{ text: string; x: number; y: number } | null>(null);
  const [realistic, setRealistic] = useState(bridge.realistic);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const initial = bridge.lastState(mode);
    const v = new Viewport3D({
      container: el,
      geometry: bridge.geometry,
      mode,
      dark: prefersDark(),
      onPick: mode === 'render' ? () => undefined : bridge.onPick,
      onContextMenu: mode === 'render' ? () => undefined : bridge.onContextMenu,
      onHover: mode === 'render' ? () => undefined : bridge.onHover,
      onDrill: bridge.onDrill,
      onSnap: setTip,
      onGhostLabel: setDim,
      ...(mode === 'render' ? {} : { onGizmoMove: bridge.onGizmoMove }),
      ...(initial ? { initial } : {}),
    });
    if (!initial) v.home(false);
    bridge.attach(v);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onTheme = (): void => v.setDark(mq.matches);
    mq.addEventListener('change', onTheme);
    return () => {
      mq.removeEventListener('change', onTheme);
      bridge.detach();
    };
  }, [bridge, mode]);
  return (
    <div
      ref={host}
      className="viewport"
      data-testid={
        mode === 'plan' ? 'viewport-plan' : mode === 'render' ? 'viewport-render' : 'viewport-3d'
      }
      role="application"
      aria-label="3D viewport. Drag with the middle button to orbit, Shift and middle to pan, wheel to zoom. Click to select, Tab to select inside an assembly."
    >
      {mode === 'render' ? null : (
        <button
          type="button"
          className="viewport-style"
          data-testid="viewport-realistic"
          aria-pressed={realistic}
          title="Show textures and shadows"
          onClick={() => {
            bridge.setRealistic(!realistic);
            setRealistic(!realistic);
          }}
        >
          {realistic ? 'Realistic' : 'Shaded'}
        </button>
      )}
      {dim ? (
        <div className="dim-label" data-testid="dim-label" style={{ left: dim.x, top: dim.y }}>
          {dim.text}
        </div>
      ) : null}
      {tip ? (
        <div
          className="snap-tip"
          data-testid="snap-tip"
          style={{ left: tip.x + 14, top: tip.y + 16 }}
        >
          {tip.label}
        </div>
      ) : null}
    </div>
  );
}
