import {
  AssemblyEngine,
  CEILING_KINDS,
  createDefaultRegistry,
  explodeCommand,
  worldTransformOf,
  type EngineResult,
} from '@homecad/assemblies';
import { floorOnWalls } from './floor-on-walls';
import {
  joistExtentsOf,
  recessedGrid,
  slopedPlacement,
  snapRecessedOffJoists,
} from '../tools/stud-snap';
import { connectionsOf } from './plumbing';
import { circuitsOf, nmCable, travellerChainProblem } from './utilities';
import { upgradeLegacyParts } from './legacy-upgrade';
import { analyseFraming, withHoles } from './penetrations';
import { plumbingProblems, ventSizeProblems } from './plumbing';
import { LIBRARY_FILE, mergeLibrary, parseLibrary, serializeLibrary } from './user-library';
import { pricesCsv, pricesFromCsv } from './price-csv';
import { utilityProblems } from './utilities';
import { missingProblems } from './completeness';
import { houseCodeProblems } from './house-code';
import { createTerrain, setbackViolations, type TerrainQuery } from '@homecad/site';
import { resolverForProject, type CatalogResolver } from '@homecad/catalog';
import {
  CommandBus,
  DocumentStore,
  SelectionStore,
  builtinCommands,
  type CatalogItem,
  type PhaseFilter,
  type ProjectDocument,
  type SelectionItem,
  invertTransform,
} from '@homecad/core';
import {
  PlatformError,
  projectFileName,
  type FileRef,
  type PlatformAdapter,
  type RecentFile,
} from '../platform/types';
import { createProject, type NewProjectOptions } from './new-project';
import { existingLock } from './existing-lock';
import { phasedParts } from './phase-view';
import { assemblyGroupsOf, selectedIds } from './selected-parts';
import { safeName } from './file-names';
import { exportGlb, exportStl } from '@homecad/geometry';
import { sha256Hex } from '@homecad/file-format';
import { imageSize, parseDxf, type DxfImport } from '@homecad/site';
import type { ImageDrawing } from '../viewport/site-drawing';
import { BomController, type BomRunner } from './bom-controller';
import { workerBomRunner } from './bom-runner';
import { appIds, decodeProject, encodeProject, newProject, nowIso } from './project-session';
import {
  clearRecovery,
  listRecoveries,
  loadRecovery,
  writeRecovery,
  type RecoveryEntry,
} from './recovery';

export interface Notice {
  readonly kind: 'info' | 'error';
  readonly text: string;
  /** Changes with every notice so the UI can tell two identical messages apart. */
  readonly id: number;
}

/** Whether fasteners are drawn: not at all, only on what is selected, or on everything (capped). */
export type FastenerMode = 'off' | 'selection' | 'all';

/** How the site is shown: contour spacing (mm, or `null` for none) and the sun. A view setting, not part of the project. */
export interface SiteView {
  readonly contourInterval: number | null;
  readonly sun: { readonly on: boolean; readonly date: string; readonly hour: number };
}
export const DEFAULT_SITE_VIEW: SiteView = {
  contourInterval: 500,
  sun: { on: false, date: '2026-06-21', hour: 12 },
};

export interface AppSnapshot {
  readonly doc: ProjectDocument;
  readonly file: FileRef | null;
  readonly dirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoLabel: string | undefined;
  /** Every undo and redo step's label (see `CommandBus.history`). */
  readonly history: { readonly undo: readonly string[]; readonly redo: readonly string[] };
  readonly redoLabel: string | undefined;
  readonly recents: readonly RecentFile[];
  /** Unsaved work found at startup that the user can bring back. */
  readonly recoverable: readonly RecoveryEntry[];
  /** The person's own catalog items, kept on this computer for every project. */
  readonly library: readonly CatalogItem[];
  /** The catalog item chosen in the browser: what the Place Part tool will place. */
  readonly activeCatalogItemId: string | null;
  /** The group new things are put into as they are made, or `null` for none. */
  readonly activeGroupId: string | null;
  readonly notice: Notice | null;
  readonly title: string;
  readonly fasteners: FastenerMode;
  /** Layers hidden inside particular assemblies (a view setting: the "Inside this object" toggles), by assembly id. */
  readonly hiddenDetail: ReadonlyMap<string, ReadonlySet<string>>;
  /** Assemblies whose fasteners are drawn whatever the global fastener mode is. */
  readonly fastenerAssemblies: ReadonlySet<string>;
  readonly siteView: SiteView;
  /** Which phases the viewport shows and how (a view setting). */
  readonly phaseFilter: PhaseFilter;
  /** Allow edits to construction made in the Existing phase while working in a new one. */
  readonly editExisting: boolean;
  /** The design option new work goes in, if the person is working inside one. */
  readonly editOption: { readonly setId: string; readonly optionId: string } | null;
  /** The level new work is drawn on, and the plan shows (`null`: the ground). */
  readonly activeLevelId: string | null;
}

/** Adds a warning for every assembly that stands outside the lot or inside a setback. */
export function withSetbacks(doc: ProjectDocument, result: EngineResult): EngineResult {
  const boundary = doc.site.boundary?.polygon;
  if (!boundary || boundary.length < 3) return result;
  const footprints = new Map<string, { outer: Array<{ x: number; y: number }> }>();
  for (const [id, o] of result.outputs)
    if (o.footprint) footprints.set(id, { outer: [...o.footprint.outer] });
  const bad = setbackViolations(boundary, doc.site.setbacks, footprints);
  if (bad.size === 0) return result;
  const extra = [...bad].map(([id, area]) => ({
    severity: 'warning' as const,
    code: 'SETBACK_VIOLATION',
    message: `${doc.assemblies[id]?.name ?? 'An assembly'} reaches outside the buildable area by about ${Math.round(area / 92_903.04)} sq ft`,
    entityId: id,
  }));
  return { ...result, diagnostics: [...result.diagnostics, ...extra] };
}

/** Adds what only the whole project can know about its plumbing: a fixture with nothing joined to it. */
export function withPlumbing(
  doc: ProjectDocument,
  result: EngineResult,
  item: (id: string) => CatalogItem | undefined = () => undefined,
): EngineResult {
  const framing = analyseFraming(doc, result, item);
  const extra = [
    ...plumbingProblems(doc),
    ...ventSizeProblems(doc),
    ...utilityProblems(doc),
    ...missingProblems(doc),
    ...houseCodeProblems(doc),
    ...framing.problems,
  ];
  // the holes the runs make are cut in the joists and studs they pass through
  const cut = withHoles(result, framing.holes);
  return extra.length === 0 ? cut : { ...cut, diagnostics: [...cut.diagnostics, ...extra] };
}

export const windowTitle = (name: string, dirty: boolean): string =>
  `${dirty ? '● ' : ''}${name} — HomeCAD`;

/**
 * The open project and everything you do to it: the document store, the command bus (the only way to edit it), the
 * selection, and the file actions. Plain TypeScript with no React, so it is unit-tested directly; the UI subscribes through
 * `subscribe`/`getSnapshot` (compatible with `useSyncExternalStore`).
 */
export class AppController {
  readonly store: DocumentStore;
  readonly bus: CommandBus;
  readonly selection = new SelectionStore();

  private file: FileRef | null = null;
  private recents: readonly RecentFile[] = [];
  private recoverable: readonly RecoveryEntry[] = [];
  private library: readonly CatalogItem[] = [];
  /** A recovered project counts as unsaved until it is saved, even though its history is empty. */
  private recovered = false;
  /** Files that go into the saved project beside it (imported underlays), by bare name. */
  private assets = new Map<string, Uint8Array>();
  private dxfCache = new Map<string, DxfImport>();
  private activeCatalogItemId: string | null = null;
  private activeGroup: string | null = null;
  private fastenerMode: FastenerMode = 'off';
  private hiddenDetailState: ReadonlyMap<string, ReadonlySet<string>> = new Map();
  private fastenerAssembliesState: ReadonlySet<string> = new Set();
  private phaseFilterState: PhaseFilter = 'complete';
  private editExistingState = false;
  private editOptionState: { setId: string; optionId: string } | null = null;
  private siteViewState: SiteView = DEFAULT_SITE_VIEW;
  private activeLevel: string | null = null;
  private autosaveTimer: ReturnType<typeof setInterval> | undefined;
  private notice: Notice | null = null;
  private noticeSeq = 0;
  private busy = false;
  private snapshot: AppSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly detach: Array<() => void> = [];
  private lastTitle = '';

  constructor(
    private readonly platform: PlatformAdapter,
    private readonly options: {
      readonly autosaveMs?: number;
      /** Builds material lists; the app uses a Web Worker, tests pass a plain function. */
      readonly bomRunner?: BomRunner;
    } = {},
  ) {
    this.store = new DocumentStore(newProject());
    this.bus = new CommandBus(this.store, {
      guard: (command, doc) => existingLock(command, doc, this.editExistingState),
    }).registerAll(builtinCommands);
    this.detach.push(
      this.selection.attach(this.store),
      this.store.subscribe(() => this.refresh()),
    );
    this.snapshot = this.compute();
    void this.syncTitle();
    void this.loadLibrary();
  }

  private readonly engine = new AssemblyEngine(createDefaultRegistry());
  private resolved: { doc: ProjectDocument; result: EngineResult } | undefined;
  private terrainMemo:
    { terrain: ProjectDocument['site']['terrain']; query: TerrainQuery } | undefined;
  private resolverMemo: { key: readonly unknown[]; resolver: CatalogResolver } | undefined;

  /** The catalog lookup for the open project; rebuilt only when its catalog sections change. */
  catalog(): CatalogResolver {
    const doc = this.store.getDoc();
    const key = [doc.catalog, doc.settings.catalogIds];
    if (!this.resolverMemo || this.resolverMemo.key.some((k, i) => k !== key[i]))
      this.resolverMemo = { key, resolver: resolverForProject(doc) };
    return this.resolverMemo.resolver;
  }

  /**
   * Every part of the project, hand-placed and generated, with what the generators had to say. Worked out once per edit and
   * shared by the viewport and the Problems panel.
   */
  /** The ground, rebuilt only when the site's terrain changes. */
  terrain(): TerrainQuery {
    const terrain = this.store.getDoc().site.terrain;
    if (this.terrainMemo?.terrain !== terrain)
      this.terrainMemo = { terrain, query: createTerrain(terrain) };
    return this.terrainMemo.query;
  }

  parts(): EngineResult {
    const doc = this.store.getDoc();
    if (this.resolved?.doc !== doc)
      this.resolved = {
        doc,
        result: withPlumbing(
          doc,
          withSetbacks(doc, this.engine.resolve(doc, this.catalog(), { site: this.terrain() })),
          (id) => this.catalog().get(id),
        ),
      };
    return this.resolved.result;
  }

  private bomController: BomController | undefined;

  /** The material list. Created the first time something asks for it, so the worker only starts when a panel needs it. */
  get bom(): BomController {
    return (this.bomController ??= new BomController(
      this.store,
      this.selection,
      this.options.bomRunner ?? workerBomRunner(),
      nowIso,
    ));
  }

  /** Saves a file the user asked for (a CSV, a PDF…) through the platform's save dialog or a download. */
  async exportFile(bytes: Uint8Array, suggestedName: string, mime: string): Promise<boolean> {
    try {
      const saved = await this.platform.exportFile(bytes, suggestedName, mime);
      if (saved) this.say('info', `Saved ${suggestedName}`);
      return saved;
    } catch (e) {
      this.say(
        'error',
        `Could not save ${suggestedName}: ${e instanceof Error ? e.message : String(e)}`,
      );
      return false;
    }
  }

  /** Brings a surveyor's DXF in as linework to trace over, in millimetres; it is saved inside the project file. */
  async importDxf(fileName: string, bytes: Uint8Array): Promise<boolean> {
    const text = new TextDecoder().decode(bytes);
    const parsed = parseDxf(text);
    if (parsed.polylines.length === 0) {
      this.say('error', parsed.warnings[0] ?? 'No lines were found in that file.');
      return false;
    }
    const name = `${sha256Hex(bytes)}.dxf`;
    this.assets.set(name, bytes);
    this.dxfCache.set(`assets/${name}`, parsed);
    const r = this.bus.dispatch({
      type: 'underlay.add',
      payload: {
        underlay: {
          id: appIds(),
          kind: 'dxf',
          assetPath: `assets/${name}`,
          transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          scale: 1,
          opacity: 0.6,
          locked: false,
        },
      },
    });
    if (!r.ok) {
      this.say('error', r.error.message);
      return false;
    }
    const note = parsed.warnings.length > 0 ? ` ${parsed.warnings[0]}` : '';
    this.say('info', `Imported ${parsed.polylines.length} lines from ${fileName}.${note}`);
    return true;
  }

  /** Brings a picture (a plat, a site plan, an aerial) in to trace over. It starts about 30 m wide: calibrate it to scale. */
  importImage(fileName: string, bytes: Uint8Array): boolean {
    const size = imageSize(bytes);
    if (!size) {
      this.say(
        'error',
        'That is not a PNG or JPEG picture. (A PDF can be saved as a picture first.)',
      );
      return false;
    }
    const name = `${sha256Hex(bytes)}.${size.mime === 'image/png' ? 'png' : 'jpg'}`;
    this.assets.set(name, bytes);
    const r = this.bus.dispatch({
      type: 'underlay.add',
      payload: {
        underlay: {
          id: appIds(),
          kind: 'image',
          assetPath: `assets/${name}`,
          transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          scale: 30_000 / size.width,
          opacity: 0.6,
          locked: false,
        },
      },
    });
    if (!r.ok) {
      this.say('error', r.error.message);
      return false;
    }
    this.say('info', `Imported ${fileName}. Use Calibrate to set its scale from a known distance.`);
    return true;
  }

  /** Walls and slabs from an IFC model, as massing to build on or trace over: one undo step. */
  async importIfc(fileName: string, bytes: Uint8Array): Promise<boolean> {
    try {
      const [{ readIfc }, { massingFromIfc }, wasm] = await Promise.all([
        import('./ifc-read'),
        import('./ifc-massing'),
        import('web-ifc/web-ifc.wasm?url'),
      ]);
      const read = await readIfc(bytes, (name) => (name.endsWith('.wasm') ? wasm.default : name));
      const made = massingFromIfc(read.elements, this.store.getDoc(), appIds);
      if (made.assemblies.length === 0) {
        this.say('error', 'No walls or slabs were found in that IFC file.');
        return false;
      }
      const r = this.bus.transaction(`Import ${fileName}`, (tx) => {
        for (const assembly of made.assemblies)
          tx.dispatch({ type: 'assembly.create', payload: { assembly } });
      });
      if (!r.ok) {
        this.say('error', r.error.message);
        return false;
      }
      const other = Object.values(read.ignored).reduce((a, b) => a + b, 0);
      const parts = [
        `${made.walls} ${made.walls === 1 ? 'wall' : 'walls'}`,
        `${made.slabs} ${made.slabs === 1 ? 'slab' : 'slabs'}`,
      ];
      this.say(
        'info',
        `Imported ${parts.join(' and ')} from ${fileName} as massing.` +
          (other + made.skipped > 0 ? ` Left out ${other + made.skipped} other elements.` : ''),
      );
      return true;
    } catch (e) {
      this.say(
        'error',
        `Could not read ${fileName}: ${e instanceof Error ? e.message : String(e)}`,
      );
      return false;
    }
  }

  /** A PDF (a county plat, a site plan) becomes a picture of its first page to trace over. */
  async importPdf(fileName: string, bytes: Uint8Array): Promise<boolean> {
    try {
      const { renderPdfPage } = await import('./pdf-render');
      const page = await renderPdfPage(bytes);
      const note = page.pageCount > 1 ? ` (page 1 of ${page.pageCount})` : '';
      const ok = this.importImage(fileName.replace(/\.pdf$/i, '.png'), page.png);
      if (ok && note)
        this.say('info', `Imported ${fileName}${note}. Use Calibrate to set its scale.`);
      return ok;
    } catch (e) {
      this.say(
        'error',
        `Could not read ${fileName}: ${e instanceof Error ? e.message : String(e)}`,
      );
      return false;
    }
  }

  /** The picture underlays, ready to draw: where each stands and how big a pixel is. */
  imageUnderlays(): ImageDrawing[] {
    const out: ImageDrawing[] = [];
    for (const u of this.store.getDoc().site.underlays) {
      if (u.kind !== 'image') continue;
      const bytes = this.assets.get(u.assetPath.slice('assets/'.length));
      const size = bytes ? imageSize(bytes) : null;
      if (!bytes || !size) continue;
      out.push({
        key: u.assetPath,
        bytes,
        mime: size.mime,
        width: size.width,
        height: size.height,
        x: u.transform.position.x,
        y: u.transform.position.y,
        scale: u.scale,
        opacity: u.opacity,
      });
    }
    return out;
  }

  /** The underlays' linework as segments (x0, y0, x1, y1), placed by each underlay's offset and scale. */
  underlaySegments(): Float32Array {
    const out: number[] = [];
    for (const u of this.store.getDoc().site.underlays) {
      if (u.kind !== 'dxf') continue;
      let parsed = this.dxfCache.get(u.assetPath);
      if (!parsed) {
        const bytes = this.assets.get(u.assetPath.slice('assets/'.length));
        if (!bytes) continue;
        parsed = parseDxf(new TextDecoder().decode(bytes));
        this.dxfCache.set(u.assetPath, parsed);
      }
      const at = (p: { x: number; y: number }): [number, number] => [
        p.x * u.scale + u.transform.position.x,
        p.y * u.scale + u.transform.position.y,
      ];
      for (const line of parsed.polylines) {
        const n = line.closed ? line.pts.length : line.pts.length - 1;
        for (let i = 0; i < n; i++)
          out.push(...at(line.pts[i]!), ...at(line.pts[(i + 1) % line.pts.length]!));
      }
    }
    return Float32Array.from(out);
  }

  /** A 3D model of what the viewport shows, as GLB (metres, Y up, shapes shared): opens in Blender and most viewers. */
  async exportGlb(): Promise<boolean> {
    const doc = this.store.getDoc();
    const { shown } = phasedParts(doc, this.parts().parts, this.phaseFilterState);
    if (shown.length === 0) {
      this.say('info', 'There is nothing to export yet.');
      return false;
    }
    const lookup = (id: string) => this.catalog().get(id);
    const { bytes, stats } = exportGlb(shown, lookup);
    const ok = await this.exportFile(bytes, `${safeName(doc.name)}.glb`, 'model/gltf-binary');
    if (ok && stats.skipped > 0)
      this.say(
        'info',
        `Saved ${stats.parts} parts; ${stats.skipped} without a shape were left out.`,
      );
    return ok;
  }

  /** The selected parts (or everything, with nothing selected) as binary STL, in millimetres, Z up. */
  async exportStl(): Promise<boolean> {
    const doc = this.store.getDoc();
    const { shown } = phasedParts(doc, this.parts().parts, this.phaseFilterState);
    const chosen = this.selection.selection.items;
    const only = chosen.length > 0 ? selectedIds(chosen, shown, assemblyGroupsOf(doc)) : null;
    const parts = only ? shown.filter((p) => only.has(p.id)) : shown;
    if (parts.length === 0) {
      this.say('info', 'There is nothing to export yet.');
      return false;
    }
    const { bytes } = exportStl(parts, (id) => this.catalog().get(id));
    return this.exportFile(bytes, `${safeName(doc.name)}.stl`, 'model/stl');
  }

  // ───────────────────────────── observable state ─────────────────────────────

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): AppSnapshot => this.snapshot;

  private compute(): AppSnapshot {
    const doc = this.store.getDoc();
    const dirty = this.bus.isDirty() || this.recovered;
    return {
      doc,
      file: this.file,
      dirty,
      canUndo: this.bus.canUndo(),
      canRedo: this.bus.canRedo(),
      undoLabel: this.bus.undoLabel(),
      history: this.bus.history(),
      redoLabel: this.bus.redoLabel(),
      recents: this.recents,
      recoverable: this.recoverable,
      library: this.library,
      activeCatalogItemId: this.activeCatalogItemId,
      activeGroupId:
        this.activeGroup && this.store.getDoc().groups[this.activeGroup] ? this.activeGroup : null,
      fasteners: this.fastenerMode,
      hiddenDetail: this.hiddenDetailState,
      fastenerAssemblies: this.fastenerAssembliesState,
      siteView: this.siteViewState,
      phaseFilter: this.phaseFilterState,
      editExisting: this.editExistingState,
      editOption: this.editOptionState,
      activeLevelId: doc.levels[this.activeLevel ?? ''] ? this.activeLevel : null,
      notice: this.notice,
      title: windowTitle(doc.name, dirty),
    };
  }

  /** Recomputes the snapshot and notifies only if something actually changed (keeps React renders cheap). */
  private refresh(): void {
    const next = this.compute();
    const prev = this.snapshot;
    if (
      Object.keys(next).every((k) => next[k as keyof AppSnapshot] === prev[k as keyof AppSnapshot])
    )
      return;
    this.snapshot = next;
    for (const l of [...this.listeners]) l();
    void this.syncTitle();
  }

  private async syncTitle(): Promise<void> {
    const title = this.snapshot.title;
    if (title === this.lastTitle) return;
    this.lastTitle = title;
    try {
      await this.platform.setWindowTitle(title);
    } catch {
      /* a title is cosmetic: never let it break an action */
    }
  }

  /** Which phases the viewport shows (Complete, Existing + Demo, New only, All phases). */
  setPhaseFilter(filter: PhaseFilter): void {
    if (filter === this.phaseFilterState) return;
    this.phaseFilterState = filter;
    this.refresh();
  }

  /** Lets edits through to construction that already exists. */
  setEditExisting(on: boolean): void {
    if (on === this.editExistingState) return;
    this.editExistingState = on;
    this.refresh();
  }

  /** Work inside a design option: what is drawn from now on belongs to it. `null` to work on the plain project. */
  setEditOption(option: { setId: string; optionId: string } | null): void {
    this.editOptionState = option;
    this.refresh();
  }

  /** Hides or shows one layer inside an assembly (framing, a layer of sheets, tape and mud…). A view setting, not part of the project. */
  setDetailHidden(assemblyId: string, layerId: string, hidden: boolean): void {
    const next = new Map(this.hiddenDetailState);
    const set = new Set(next.get(assemblyId) ?? []);
    if (hidden) set.add(layerId);
    else set.delete(layerId);
    if (set.size === 0) next.delete(assemblyId);
    else next.set(assemblyId, set);
    this.hiddenDetailState = next;
    this.refresh();
  }

  /** Shows only these layers of the assembly (`layerIds` is every layer it has; `keep` stay visible). */
  isolateDetail(assemblyId: string, layerIds: readonly string[], keep: readonly string[]): void {
    const next = new Map(this.hiddenDetailState);
    const hide = layerIds.filter((id) => !keep.includes(id));
    if (hide.length === 0) next.delete(assemblyId);
    else next.set(assemblyId, new Set(hide));
    this.hiddenDetailState = next;
    this.refresh();
  }

  showAllDetail(assemblyId: string): void {
    if (!this.hiddenDetailState.has(assemblyId)) return;
    const next = new Map(this.hiddenDetailState);
    next.delete(assemblyId);
    this.hiddenDetailState = next;
    this.refresh();
  }

  /** Draws (or stops drawing) the screws and nails of one assembly, whatever the global fastener mode is. */
  setAssemblyFasteners(assemblyId: string, on: boolean): void {
    if (this.fastenerAssembliesState.has(assemblyId) === on) return;
    const next = new Set(this.fastenerAssembliesState);
    if (on) next.add(assemblyId);
    else next.delete(assemblyId);
    this.fastenerAssembliesState = next;
    this.refresh();
  }

  /** Draw fasteners on parts that have fastening rules (a view setting, not part of the project). */
  setFastenerMode(mode: FastenerMode): void {
    if (mode === this.fastenerMode) return;
    this.fastenerMode = mode;
    this.refresh();
  }

  /** Chooses the level to draw on: the working plane, new walls and floors, and the plan follow it. */
  setActiveLevel(id: string | null): void {
    if (id === this.activeLevel) return;
    this.activeLevel = id;
    this.refresh();
  }

  setSiteView(patch: { contourInterval?: number | null; sun?: Partial<SiteView['sun']> }): void {
    const next: SiteView = {
      contourInterval:
        patch.contourInterval === undefined
          ? this.siteViewState.contourInterval
          : patch.contourInterval,
      sun: { ...this.siteViewState.sun, ...patch.sun },
    };
    this.siteViewState = next;
    this.refresh();
  }

  /** Off, then selection, then all, then off again. */
  cycleFasteners(): void {
    const next: Record<FastenerMode, FastenerMode> = {
      off: 'selection',
      selection: 'all',
      all: 'off',
    };
    this.setFastenerMode(next[this.fastenerMode]);
  }

  /** Shows a message in the status line. */
  notify(kind: Notice['kind'], text: string): void {
    this.say(kind, text);
  }

  private say(kind: Notice['kind'], text: string): void {
    this.notice = { kind, text, id: ++this.noticeSeq };
    this.refresh();
  }

  dismissNotice(): void {
    if (this.notice) {
      this.notice = null;
      this.refresh();
    }
  }

  private fail(e: unknown): void {
    this.say('error', e instanceof PlatformError || e instanceof Error ? e.message : String(e));
  }

  dispose(): void {
    clearInterval(this.autosaveTimer);
    for (const d of this.detach) d();
    this.listeners.clear();
  }

  // ───────────────────────────── startup ─────────────────────────────

  /** Loads what is remembered between sessions (recent files, unsaved work) and starts autosave. Safe to call more than once. */
  async init(): Promise<void> {
    try {
      this.recents = await this.platform.getRecents();
    } catch {
      this.recents = [];
    }
    try {
      this.recoverable = await listRecoveries(this.platform);
    } catch {
      this.recoverable = [];
    }
    this.refresh();
    clearInterval(this.autosaveTimer);
    const ms =
      this.options.autosaveMs ?? (this.store.getDoc().settings.autosaveSeconds ?? 60) * 1000;
    if (ms > 0) this.autosaveTimer = setInterval(() => void this.autosaveNow(), ms);
  }

  // ───────────────────────────── autosave and recovery ─────────────────────────────

  /** Writes a recovery copy if there is unsaved work (and removes it when there is none). Never throws: it must not get in the way. */
  async autosaveNow(): Promise<void> {
    const doc = this.store.getDoc();
    try {
      if (this.snapshot.dirty) await writeRecovery(this.platform, doc, this.file, nowIso());
      else await clearRecovery(this.platform, doc.id);
    } catch {
      /* a failed autosave is retried on the next tick */
    }
  }

  private async forgetRecovery(projectId: string): Promise<void> {
    try {
      await clearRecovery(this.platform, projectId);
    } catch {
      /* nothing to clean up is fine */
    }
    if (this.recoverable.some((e) => e.projectId === projectId)) {
      this.recoverable = this.recoverable.filter((e) => e.projectId !== projectId);
      this.refresh();
    }
  }

  /** Brings back unsaved work found at startup. The project is shown as unsaved until it is saved. */
  recover = this.guarded(async (projectId: string) => {
    if (!(await this.okToReplace())) return;
    const r = await loadRecovery(this.platform, projectId);
    const entry = this.recoverable.find((e) => e.projectId === projectId);
    if (!r.ok) {
      await this.forgetRecovery(projectId);
      return this.say('error', `Could not recover: ${r.message}`);
    }
    this.replace(r.doc, entry?.file ?? null);
    this.recovered = true;
    // no longer offered, but the copy stays on disk until the work is saved: a second crash must not lose it
    this.recoverable = this.recoverable.filter((e) => e.projectId !== projectId);
    this.refresh();
    this.say('info', `Recovered "${r.doc.name}". Save it to keep it.`);
  });

  discardRecovery = this.guarded(async (projectId: string) => {
    await this.forgetRecovery(projectId);
  });

  /** For the window's close button: `true` when the app may close (nothing unsaved, or the user agreed to discard it). */
  async confirmClose(): Promise<boolean> {
    if (!this.snapshot.dirty) return true;
    const ok = await this.platform.confirm(
      `"${this.store.getDoc().name}" has unsaved changes. Quit without saving?`,
      { title: 'Unsaved changes', okLabel: 'Quit', cancelLabel: 'Cancel' },
    );
    // a recovery copy stays behind on purpose when the user quits with unsaved work after confirming
    if (ok) await this.autosaveNow();
    return ok;
  }

  /** Asks the platform to consult `confirmClose` before the window closes. Returns a function that stops doing so. */
  guardWindowClose(): () => void {
    return this.platform.onCloseRequested?.(() => this.confirmClose()) ?? (() => undefined);
  }

  // ───────────────────────────── editing ─────────────────────────────

  // ───────────────────────────── groups and components ─────────────────────────────

  /** The selected parts and assemblies that are not in a group yet (an assembly's own parts go with it). */
  private freeSelected(): string[] {
    const doc = this.store.getDoc();
    const items = this.selection.selection.items;
    const assemblies = new Set(items.flatMap((i) => (i.kind === 'assembly' ? [i.id] : [])));
    const out: string[] = [];
    for (const i of items) {
      if (i.kind === 'assembly') {
        const a = doc.assemblies[i.id];
        if (a && !a.groupId) out.push(i.id);
      } else if (i.kind === 'part') {
        const p = doc.parts[i.id];
        if (p && !p.groupId && !(p.ownerAssemblyId && assemblies.has(p.ownerAssemblyId)))
          out.push(i.id);
      }
    }
    return out;
  }

  /** The selected parts that are not in a group yet. */
  private freeSelectedParts(): string[] {
    const doc = this.store.getDoc();
    return this.freeSelected().filter((id) => doc.parts[id]);
  }

  /**
   * Deletes the selected parts and assemblies (an assembly takes what is hosted on it, and its own parts, with it): one undo step.
   * Deleting a group removes only the group: what was in it is left where it was, no longer in a group.
   */
  deleteItems(items: readonly SelectionItem[]): void {
    const doc = this.store.getDoc();
    const asm = items.flatMap((i) => (i.kind === 'assembly' && doc.assemblies[i.id] ? [i.id] : []));
    const gone = new Set(asm);
    const parts = items.flatMap((i) => {
      if (i.kind !== 'part') return [];
      const p = doc.parts[i.id];
      // a part an assembly owns goes with the assembly
      return p && !(p.ownerAssemblyId && gone.has(p.ownerAssemblyId)) ? [i.id] : [];
    });
    const groups = items.flatMap((i) =>
      i.kind === 'group' && doc.groups[i.id] && !doc.groups[i.id]!.meta?.['component']
        ? [i.id]
        : [],
    );
    if (asm.length + parts.length + groups.length === 0)
      return this.say('error', 'Select parts, assemblies or groups to delete');
    const freed = groups.flatMap((g) => doc.groups[g]!.memberIds).filter((m) => !gone.has(m));
    const n = asm.length + parts.length;
    const r = this.bus.transaction(
      n === 0
        ? groups.length === 1
          ? 'Delete group'
          : `Delete ${groups.length} groups`
        : n === 1 && groups.length === 0
          ? 'Delete'
          : `Delete ${n + groups.length} things`,
      (tx) => {
        for (const id of groups) tx.dispatch({ type: 'group.ungroup', payload: { id } });
        if (parts.length > 0) tx.dispatch({ type: 'part.delete', payload: { ids: parts } });
        for (const id of asm) tx.dispatch({ type: 'assembly.delete', payload: { id } });
      },
    );
    if (!r.ok) return this.say('error', r.error.message);
    if (n === 0 && freed.length > 0)
      this.selection.select(
        freed.map((id) =>
          doc.assemblies[id] ? { kind: 'assembly' as const, id } : { kind: 'part' as const, id },
        ),
        'replace',
      );
    else this.selection.clear();
  }

  /** Deletes what is selected (the Delete key). */
  deleteSelection(): void {
    this.deleteItems(this.selection.selection.items);
  }

  /** Hides or shows the selected parts and assemblies. */
  setItemsHidden(items: readonly SelectionItem[], hidden: boolean): void {
    const doc = this.store.getDoc();
    const r = this.bus.transaction(hidden ? 'Hide' : 'Show', (tx) => {
      for (const i of items) {
        if (i.kind === 'part' && doc.parts[i.id])
          tx.dispatch({ type: 'part.update', payload: { id: i.id, patch: { hidden } } });
        else if (i.kind === 'assembly' && doc.assemblies[i.id])
          tx.dispatch({ type: 'assembly.update', payload: { id: i.id, patch: { hidden } } });
      }
    });
    if (!r.ok) this.say('error', r.error.message);
  }

  /** Builds a floor on top of the selected walls: no level needed. Returns whether one was made. */
  /** Set by the tool manager: puts a railing round a deck's open sides. */
  railingRoundDeckHook: ((deckId: string) => void) | null = null;

  buildFloorOnWalls(ids: readonly string[]): boolean {
    const doc = this.store.getDoc();
    const f = floorOnWalls(doc, ids);
    if (!f) {
      this.say('info', 'Select some walls first, then build the floor on them.');
      return false;
    }
    const def = createDefaultRegistry().get('floor');
    if (!def) return false;
    const base = def.defaults({
      settings: doc.settings,
      catalog: { get: () => undefined },
    }) as Record<string, unknown>;
    const n = Object.values(doc.assemblies).filter((a) => a.type === 'floor').length;
    const id = appIds();
    const assembly = {
      id,
      type: 'floor',
      name: `Floor ${n + 1}`,
      typeVersion: def.version,
      phaseCreatedId: doc.settings.currentPhaseId,
      host: f.host,
      placement: { position: f.position, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      params: { ...base, outline: { outer: f.outline } },
      relations: [],
      overrides: {},
    };
    const r = this.bus.dispatch({
      type: 'assembly.create',
      payload: { assembly: assembly as never },
    });
    if (!r.ok) {
      this.say('error', r.error.message);
      return false;
    }
    this.selection.select([{ kind: 'assembly', id }], 'replace');
    this.say('info', 'Built a floor on top of the walls. Change it in Properties.');
    return true;
  }

  /**
   * Wires a switch box to the lights it turns on: a power cable from the switch to each light (a switch leg), up the wall and across the
   * ceiling, in the size the switch's circuit needs (14/2 white on a 15 A breaker, 12/2 yellow on 20 A, 10/2 orange on 30 A).
   */
  /** Tilts a ceiling to a pitch (inches of rise in 12) rising toward a direction: 0 makes it level again. */
  setCeilingSlope(ceilingId: string, rise: number, directionDeg: number): boolean {
    const a = this.store.getDoc().assemblies[ceilingId];
    if (!a || a.type !== 'ceiling') return false;
    const r = this.bus.dispatch({
      type: 'assembly.place',
      payload: { id: a.id, placement: slopedPlacement(a.placement.position, rise, directionDeg) },
    });
    if (!r.ok) this.notify('error', r.error.message);
    return r.ok;
  }

  layoutRecessedLights(ceilingId: string, spacing: number, margin: number): number {
    const doc = this.store.getDoc();
    const ceiling = doc.assemblies[ceilingId];
    const outline = (ceiling?.params as { outline?: { outer?: Array<{ x: number; y: number }> } })
      ?.outline?.outer;
    if (!ceiling || ceiling.type !== 'ceiling' || !outline) {
      this.say('info', 'Select a ceiling first.');
      return 0;
    }
    const inv = invertTransform(worldTransformOf(doc, ceiling));
    const joists = joistExtentsOf(this.parts().parts.values(), inv);
    const diameter = CEILING_KINDS.recessed.hole;
    const spots = recessedGrid(outline, spacing, margin).map((at) =>
      snapRecessedOffJoists(joists, at, diameter),
    );
    if (spots.length === 0) {
      this.say('info', 'The ceiling is too small for a grid at that spacing.');
      return 0;
    }
    const existing = Object.values(doc.assemblies).filter(
      (a) => a.type === 'ceilingFixture',
    ).length;
    const def = createDefaultRegistry().get('ceilingFixture')!;
    const r = this.bus.transaction('Lay out recessed lights', (tx) => {
      spots.forEach((s, i) =>
        tx.dispatch({
          type: 'assembly.create',
          payload: {
            assembly: {
              id: appIds(),
              type: 'ceilingFixture',
              name: `Recessed light ${existing + i + 1}`,
              typeVersion: def.version,
              phaseCreatedId: doc.settings.currentPhaseId,
              host: { kind: 'assembly', assemblyId: ceiling.id },
              placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              params: {
                ...(def.defaults({ settings: doc.settings, catalog: this.catalog() }) as Record<
                  string,
                  unknown
                >),
                kind: 'recessed',
                x: s.x,
                y: s.y,
              },
              relations: [],
              overrides: {},
            } as never,
          },
        }),
      );
    });
    if (!r.ok) {
      this.notify('error', r.error.message);
      return 0;
    }
    this.say('info', `${spots.length} recessed lights, ${Math.round(spacing / 304.8)} ft apart`);
    return spots.length;
  }

  /**
   * Wires 3-way (and 4-way) switches as one set, in the order given from the source to the light: a 3-conductor cable between each pair (the
   * two travellers and the neutral), and a 2-conductor cable from the last switch to the light when one is given. The cable is the size
   * the circuit's breaker needs.
   */
  wireTravellers(chain: readonly string[], lightId?: string): boolean {
    const doc = this.store.getDoc();
    const problem = travellerChainProblem(doc, chain);
    if (problem) {
      this.say('info', problem);
      return false;
    }
    const at = new Map(
      connectionsOf(doc)
        .filter((c) => c.system === 'power')
        .map((c) => [c.fixtureId, c.pos] as const),
    );
    const breaker =
      circuitsOf(doc).find((c) => chain.some((id) => c.devices.includes(id)))?.breaker ?? 15;
    const legs: Array<{ from: string; to: string; cable: string; name: string }> = [];
    for (let i = 0; i + 1 < chain.length; i++)
      legs.push({
        from: chain[i]!,
        to: chain[i + 1]!,
        cable: nmCable(breaker, 3),
        name: `Travellers ${i + 1}`,
      });
    if (lightId)
      legs.push({
        from: chain.at(-1)!,
        to: lightId,
        cable: nmCable(breaker, 2),
        name: 'Switch leg',
      });
    const created: string[] = [];
    const r = this.bus.transaction('Wire 3-way switches', (tx) => {
      for (const leg of legs) {
        const a = at.get(leg.from);
        const b = at.get(leg.to);
        if (!a || !b) continue;
        const id = appIds();
        created.push(id);
        tx.dispatch({
          type: 'assembly.create',
          payload: {
            assembly: {
              id,
              type: 'cableRun',
              name: leg.name,
              typeVersion: 1,
              phaseCreatedId: doc.settings.currentPhaseId,
              host: { kind: 'site' },
              placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              params: {
                system: 'power',
                cable: leg.cable,
                from: leg.from,
                to: leg.to,
                breakerAmps: 0,
                points: [a, { x: a.x, y: a.y, z: b.z }, b],
              },
              relations: [],
              overrides: {},
            } as never,
          },
        });
      }
    });
    if (!r.ok) {
      this.say('error', r.error.message);
      return false;
    }
    this.say(
      'info',
      `Wired ${created.length} cable${created.length > 1 ? 's' : ''}: 3-conductor between the switches${lightId ? ', 2-conductor to the light' : ''}. Bring the feed in to the first switch.`,
    );
    return true;
  }

  wireSwitchToLights(switchId: string, lightIds: readonly string[]): boolean {
    const doc = this.store.getDoc();
    const at = new Map(
      connectionsOf(doc)
        .filter((c) => c.system === 'power')
        .map((c) => [c.fixtureId, c.pos] as const),
    );
    const from = at.get(switchId);
    if (!from || lightIds.length === 0) {
      this.say('info', 'Select one switch box (with a switch in it) and the light it controls.');
      return false;
    }
    // the cable for the circuit the switch is on
    const breaker = circuitsOf(doc).find((c) => c.devices.includes(switchId))?.breaker ?? 15;
    const cable =
      breaker >= 30
        ? 'electrical.wire.nm-b-10-2'
        : breaker >= 20
          ? 'electrical.wire.nm-b-12-2'
          : 'electrical.wire.nm-b-14-2';
    const created: string[] = [];
    const r = this.bus.transaction('Wire switch to light', (tx) => {
      for (const lightId of lightIds) {
        const to = at.get(lightId);
        if (!to) continue;
        const id = appIds();
        created.push(id);
        tx.dispatch({
          type: 'assembly.create',
          payload: {
            assembly: {
              id,
              type: 'cableRun',
              name: `Switch leg ${created.length}`,
              typeVersion: 1,
              phaseCreatedId: doc.settings.currentPhaseId,
              host: { kind: 'site' },
              placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              params: {
                system: 'power',
                cable,
                from: switchId,
                to: lightId,
                breakerAmps: 0,
                points: [from, { x: from.x, y: from.y, z: to.z }, to],
              },
              relations: [],
              overrides: {},
            } as never,
          },
        });
      }
    });
    if (!r.ok) {
      this.say('error', r.error.message);
      return false;
    }
    if (created.length === 0) {
      this.say('info', 'That light has no place to wire to yet.');
      return false;
    }
    this.selection.select(
      created.map((id) => ({ kind: 'assembly' as const, id })),
      'replace',
    );
    this.say(
      'info',
      `Wired ${created.length} cable${created.length > 1 ? 's' : ''} from the switch.`,
    );
    return true;
  }

  /** Turns an assembly into ordinary parts (it can be rebuilt from one of them). */
  explodeAssembly(id: string): void {
    const out = this.parts().outputs.get(id);
    if (!out) return;
    const r = this.bus.dispatch(explodeCommand(this.store.getDoc(), id, out, appIds));
    if (!r.ok) this.say('error', r.error.message);
  }

  /** Brings back an assembly that was exploded, replacing the parts made from it. */
  rebuildExploded(id: string): void {
    const r = this.bus.dispatch({ type: 'assembly.restore', payload: { id } });
    if (r.ok) this.selection.select([{ kind: 'assembly', id }], 'replace');
    else this.say('error', r.error.message);
  }

  /** The group new things go into as they are drawn or placed (`null`: they stay loose). */
  setActiveGroup(id: string | null): void {
    if (id && !this.store.getDoc().groups[id]) return;
    if (id === this.activeGroup) return;
    this.activeGroup = id;
    this.refresh();
  }

  /** A new empty group, which becomes the one new things are put into. */
  newGroup(name?: string): string | null {
    const doc = this.store.getDoc();
    const id = appIds();
    const n = Object.values(doc.groups).filter((g) => g.meta?.['component'] === undefined).length;
    const r = this.bus.dispatch({
      type: 'group.new',
      payload: {
        group: {
          id,
          name: name?.trim() || `Group ${n + 1}`,
          phaseCreatedId: doc.settings.currentPhaseId,
          memberIds: [],
        },
      },
    });
    if (!r.ok) {
      this.say('error', r.error.message);
      return null;
    }
    this.setActiveGroup(id);
    return id;
  }

  renameGroup(id: string, name: string): void {
    const trimmed = name.trim();
    const g = this.store.getDoc().groups[id];
    if (!g || trimmed === '' || trimmed === g.name) return;
    const r = this.bus.dispatch({ type: 'group.rename', payload: { id, name: trimmed } });
    if (!r.ok) this.say('error', r.error.message);
  }

  /** Puts these assemblies and loose parts in a group, out of whichever they were in (`null`: out of every group). */
  moveToGroup(items: readonly SelectionItem[], groupId: string | null): void {
    const doc = this.store.getDoc();
    const asm = new Set(items.flatMap((i) => (i.kind === 'assembly' ? [i.id] : [])));
    const ids = items.flatMap((i) => {
      if (i.kind === 'assembly') return doc.assemblies[i.id] ? [i.id] : [];
      if (i.kind !== 'part') return [];
      const p = doc.parts[i.id];
      // an assembly's own parts go with it
      return p && !(p.ownerAssemblyId && asm.has(p.ownerAssemblyId)) && !p.ownerAssemblyId
        ? [i.id]
        : [];
    });
    if (ids.length === 0)
      return this.say('error', 'Only assemblies and loose parts can be put in a group');
    const r = this.bus.dispatch({ type: 'group.moveItems', payload: { ids, to: groupId } });
    if (!r.ok) this.say('error', r.error.message);
  }

  /** Groups the selected parts and assemblies so they select, show and hide as one. */
  groupSelection(): void {
    const ids = this.freeSelected();
    if (ids.length < 2)
      return this.say(
        'error',
        'Select two or more things that are not in a group yet (Shift-click in the project tree)',
      );
    const id = appIds();
    const doc = this.store.getDoc();
    const n = Object.values(doc.groups).filter((g) => g.meta?.['component'] === undefined).length;
    const r = this.bus.dispatch({
      type: 'group.create',
      payload: {
        group: {
          id,
          name: `Group ${n + 1}`,
          phaseCreatedId: doc.settings.currentPhaseId,
          memberIds: ids,
        },
      },
    });
    if (!r.ok) return this.say('error', r.error.message);
    this.selection.select([{ kind: 'group', id }], 'replace');
  }

  /** Breaks the selected groups (and component instances) back into loose parts and assemblies. */
  ungroupSelection(): void {
    const groups = this.selection.selection.items.flatMap((i) =>
      i.kind === 'group' ? [i.id] : [],
    );
    if (groups.length === 0) return this.say('error', 'Select a group first');
    const doc = this.store.getDoc();
    const members = groups.flatMap((g) => doc.groups[g]?.memberIds ?? []);
    const r = this.bus.transaction(
      groups.length === 1 ? 'Ungroup' : `Ungroup ${groups.length} groups`,
      (tx) => {
        for (const id of groups) tx.dispatch({ type: 'group.ungroup', payload: { id } });
      },
    );
    if (!r.ok) return this.say('error', r.error.message);
    this.selection.select(
      members.map((id) =>
        doc.assemblies[id] ? { kind: 'assembly' as const, id } : { kind: 'part' as const, id },
      ),
      'replace',
    );
  }

  /** Saves the selected parts as a reusable component; what is selected becomes its first instance. */
  makeComponent(name: string): void {
    const ids = this.freeSelectedParts();
    const trimmed = name.trim();
    if (ids.length < 1)
      return this.say('error', 'Select the parts to save as a component (not already grouped)');
    if (trimmed === '') return this.say('error', 'Give the component a name');
    const doc = this.store.getDoc();
    const ps = ids.map((id) => doc.parts[id]!.transform.position);
    const origin = {
      position: {
        x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
        y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
        z: Math.min(...ps.map((p) => p.z)),
      },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    };
    const instanceId = appIds();
    const r = this.bus.dispatch({
      type: 'component.create',
      payload: {
        definitionId: appIds(),
        instanceId,
        name: trimmed,
        phaseCreatedId: doc.settings.currentPhaseId,
        partIds: ids,
        definitionPartIds: ids.map(() => appIds()),
        origin,
      },
    });
    if (!r.ok) return this.say('error', r.error.message);
    this.selection.select([{ kind: 'group', id: instanceId }], 'replace');
    this.say('info', `Saved component "${trimmed}"`);
  }

  /** Shows a component's master copies for editing. */
  editComponent(definitionId: string): void {
    const r = this.bus.dispatch({
      type: 'component.setEditing',
      payload: { definitionId, editing: true },
    });
    if (!r.ok) this.say('error', r.error.message);
  }

  /** Hides the masters again and rebuilds every instance from them, as one undo step. */
  finishEditingComponent(definitionId: string): void {
    const r = this.bus.transaction('Update component', (tx) => {
      tx.dispatch({ type: 'component.setEditing', payload: { definitionId, editing: false } });
      const doc = this.store.getDoc();
      void doc;
    });
    if (!r.ok) return this.say('error', r.error.message);
    // instance ids are read after hiding, then every instance is rebuilt
    const doc = this.store.getDoc();
    const def = doc.groups[definitionId];
    if (!def) return;
    const newIds: Record<string, string[]> = {};
    for (const g of Object.values(doc.groups))
      if (g.componentId === definitionId && g.meta?.['component'] !== 'definition')
        newIds[g.id] = def.memberIds.map(() => appIds());
    const s = this.bus.dispatch({ type: 'component.sync', payload: { definitionId, newIds } });
    if (!s.ok) this.say('error', s.error.message);
    else
      this.say(
        'info',
        `Updated ${Object.keys(newIds).length} instance${Object.keys(newIds).length === 1 ? '' : 's'}`,
      );
  }

  deleteComponent(definitionId: string): void {
    const r = this.bus.dispatch({ type: 'component.delete', payload: { definitionId } });
    if (!r.ok) this.say('error', r.error.message);
  }

  /** Reads the personal library from this computer. */
  async loadLibrary(): Promise<void> {
    try {
      const bytes = await this.platform.readAppFile(LIBRARY_FILE);
      const r = bytes ? parseLibrary(new TextDecoder().decode(bytes)) : null;
      this.library = r?.ok ? r.items : [];
    } catch {
      this.library = [];
    }
    this.refresh();
  }

  private async writeLibrary(items: readonly CatalogItem[]): Promise<void> {
    this.library = items;
    this.refresh();
    await this.platform.writeAppFile(
      LIBRARY_FILE,
      new TextEncoder().encode(serializeLibrary(items)),
    );
  }

  /** Keeps an item for every project: it shows in the Catalog whatever is open. */
  saveToLibrary = this.guarded(async (item: CatalogItem) => {
    await this.writeLibrary(mergeLibrary(this.library, [item]));
    this.say('info', `"${item.name}" is in your library: it is in the Catalog of every project.`);
  });

  removeFromLibrary = this.guarded(async (id: string) => {
    await this.writeLibrary(this.library.filter((i) => i.id !== id));
    this.say('info', 'Removed from your library. Projects that already use it keep their copy.');
  });

  /** The library as a file to share or keep: it can be imported on another computer. */
  async exportLibrary(): Promise<void> {
    if (this.library.length === 0)
      return this.say('info', 'Your library is empty: save an item to it first.');
    await this.exportFile(
      new TextEncoder().encode(serializeLibrary(this.library)),
      'homecad-library.json',
      'application/json',
    );
  }

  importLibrary = this.guarded(async (bytes: Uint8Array) => {
    const r = parseLibrary(new TextDecoder().decode(bytes));
    if (!r.ok) return this.say('error', r.message);
    await this.writeLibrary(mergeLibrary(this.library, r.items));
    this.say(
      'info',
      `Added ${r.items.length} item${r.items.length === 1 ? '' : 's'} to your library${r.skipped ? ` (${r.skipped} could not be read)` : ''}.`,
    );
  });

  /** Every price in use as a spreadsheet: change the ones that moved and bring it back with Import prices. */
  async exportPrices(): Promise<void> {
    const csv = pricesCsv(resolverForProject(this.store.getDoc()));
    await this.exportFile(
      new TextEncoder().encode('\uFEFF' + csv),
      'homecad-prices.csv',
      'text/csv',
    );
  }

  /** Takes the prices from an edited sheet as this project's own, in one undo step. */
  importPrices(bytes: Uint8Array): void {
    const r = pricesFromCsv(
      new TextDecoder().decode(bytes),
      resolverForProject(this.store.getDoc()),
    );
    if (r.changes.length === 0)
      return this.say(
        r.skipped > 0 ? 'error' : 'info',
        r.skipped > 0
          ? `No prices were read from that file (${r.skipped} rows could not be matched). Use a sheet saved with Export prices.`
          : 'Every price in that file is the one already in use.',
      );
    const res = this.bus.transaction(`Update ${r.changes.length} prices`, (tx) => {
      for (const c of r.changes)
        tx.dispatch({
          type: 'catalog.setPrice',
          payload: {
            catalogItemId: c.item,
            variantId: c.variant,
            price: { amount: c.amount, currency: c.currency },
          },
        });
    });
    if (!res.ok) return this.say('error', res.error.message);
    this.say(
      'info',
      `Updated ${r.changes.length} price${r.changes.length === 1 ? '' : 's'} for this project${r.skipped ? ` (${r.skipped} rows skipped)` : ''}.`,
    );
  }

  setActiveCatalogItem(id: string | null): void {
    // an item from the library is copied into the project the first time it is used, so the project file carries it
    if (id && !this.catalog().has(id)) {
      const item = this.library.find((i) => i.id === id);
      if (item) this.bus.dispatch({ type: 'catalog.addItem', payload: { item } });
    }
    if (id === this.activeCatalogItemId) return;
    this.activeCatalogItemId = id;
    this.refresh();
  }

  rename(name: string): void {
    const trimmed = name.trim();
    if (trimmed === '' || trimmed === this.store.getDoc().name) return;
    const r = this.bus.dispatch({ type: 'project.rename', payload: { name: trimmed } });
    if (!r.ok) this.say('error', r.error.message);
  }

  undo(): void {
    this.bus.undo();
  }
  /** Jumps back or forward through history: `index` is a position in the undo list, or `-1 - i` for the i-th redo step. */
  goToHistory(position: number): void {
    const { undo } = this.bus.history();
    if (position >= 0) this.bus.undoSteps(undo.length - 1 - position);
    else this.bus.redoSteps(-position);
  }
  redo(): void {
    this.bus.redo();
  }

  // ───────────────────────────── files ─────────────────────────────

  /** `true` if it is fine to replace the open project (nothing unsaved, or the user agreed to discard it). */
  private async okToReplace(): Promise<boolean> {
    if (!this.bus.isDirty()) return true;
    return this.platform.confirm(
      `"${this.store.getDoc().name}" has unsaved changes. Discard them?`,
      { title: 'Unsaved changes', okLabel: 'Discard', cancelLabel: 'Cancel' },
    );
  }

  private guarded<A extends unknown[]>(fn: (...a: A) => Promise<void>): (...a: A) => Promise<void> {
    return async (...a) => {
      if (this.busy) return; // ignore a second click while a dialog or save is in progress
      this.busy = true;
      try {
        await fn(...a);
      } catch (e) {
        this.fail(e);
      } finally {
        this.busy = false;
      }
    };
  }

  newProject = this.guarded(async (options?: NewProjectOptions) => {
    if (!(await this.okToReplace())) return;
    this.replace(options ? createProject(options, appIds, nowIso()) : newProject(), null);
    this.say('info', 'New project');
  });

  openFile = this.guarded(async () => {
    if (!(await this.okToReplace())) return;
    const opened = await this.platform.openProject();
    if (opened) await this.adopt(opened.ref, opened.bytes);
  });

  /** An example project from Help: opens as a new, unsaved project (Save As keeps a copy). */
  openExample = this.guarded(async (name: string, bytes: Uint8Array) => {
    if (!(await this.okToReplace())) return;
    const r = decodeProject(bytes);
    if (!r.ok) return this.say('error', r.message);
    this.replace(r.value.doc, null, r.value.assets);
    this.say(
      'info',
      `Opened the example "${r.value.doc.name}". Use Save As to keep your own copy.`,
    );
    void name;
  });

  /** A file the OS asked us to open (double-click): asks about unsaved work first, like any other open. */
  openLaunched = this.guarded(async (opened: { ref: FileRef; bytes: Uint8Array }) => {
    if (!(await this.okToReplace())) return;
    await this.adopt(opened.ref, opened.bytes);
  });

  openRecent = this.guarded(async (ref: FileRef) => {
    if (!(await this.okToReplace())) return;
    const opened = await this.platform.openRecent(ref);
    await this.adopt(opened.ref, opened.bytes);
  });

  save = this.guarded(async () => this.write(false));
  saveAs = this.guarded(async () => this.write(true));

  /** Told when a different project has been opened, so views can frame it. */
  private readonly loadedListeners = new Set<(doc: ProjectDocument) => void>();
  onProjectLoaded(fn: (doc: ProjectDocument) => void): () => void {
    this.loadedListeners.add(fn);
    return () => void this.loadedListeners.delete(fn);
  }

  private replace(
    doc: ProjectDocument,
    file: FileRef | null,
    assets: Readonly<Record<string, Uint8Array>> = {},
  ): void {
    this.assets = new Map(Object.entries(assets));
    this.dxfCache.clear();
    // whatever was open is either saved or being discarded on purpose: its recovery copy is no longer needed
    void this.forgetRecovery(this.store.getDoc().id);
    this.recovered = false;
    this.file = file;
    // furniture placed before it was drawn from models would be counted but invisible: bring it up to date
    const up = upgradeLegacyParts(doc, resolverForProject(doc), appIds);
    doc = up.doc;
    if (up.changed > 0) this.recovered = true; // changed, so it counts as unsaved
    this.bus.load(doc); // clears undo history and counts as saved
    this.selection.clear();
    this.refresh();
    for (const l of this.loadedListeners) l(doc);
    if (up.changed > 0)
      this.say(
        'info',
        `Updated ${up.changed} piece${up.changed === 1 ? '' : 's'} of furniture and appliances to the new detailed models. Save to keep it.`,
      );
  }

  private async adopt(ref: FileRef, bytes: Uint8Array): Promise<void> {
    const r = decodeProject(bytes);
    if (!r.ok) return this.say('error', r.message);
    this.replace(r.value.doc, ref, r.value.assets);
    const extra =
      r.value.warnings.length > 0
        ? ` (${r.value.warnings.length} warning${r.value.warnings.length === 1 ? '' : 's'}: ${r.value.warnings[0]!.message})`
        : '';
    this.say('info', `Opened ${ref.name}${extra}`);
    void this.remember(ref); // a convenience: it must not keep the app busy (and ignore the next click)
  }

  private async write(asNew: boolean): Promise<void> {
    const doc = this.store.getDoc();
    const kept: Record<string, Uint8Array> = {};
    for (const u of doc.site.underlays) {
      const name = u.assetPath.slice('assets/'.length);
      const bytes = this.assets.get(name);
      if (bytes) kept[name] = bytes;
    }
    const enc = encodeProject(doc, kept);
    if (!enc.ok) return this.say('error', enc.message);
    const inPlace = !asNew && this.file !== null;
    const ref = inPlace
      ? await this.platform.saveProject(enc.bytes, this.file!)
      : await this.platform.saveProjectAs(enc.bytes, projectFileName(doc.name));
    if (!ref) return; // the user cancelled the dialog
    this.file = ref;
    this.recovered = false;
    this.bus.markSaved();
    void this.forgetRecovery(doc.id);
    this.refresh();
    this.say('info', `${this.platform.canSaveInPlace ? 'Saved' : 'Downloaded'} ${ref.name}`);
    void this.remember(ref);
  }

  private async remember(ref: FileRef): Promise<void> {
    try {
      await this.platform.addRecent({
        ref,
        openedAt: nowIso(),
        projectName: this.store.getDoc().name,
      });
      this.recents = await this.platform.getRecents();
      this.refresh();
    } catch {
      /* the recent list is a convenience */
    }
  }
}
