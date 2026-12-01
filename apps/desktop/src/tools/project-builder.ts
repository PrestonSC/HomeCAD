import { createDefaultRegistry } from '@homecad/assemblies';
import { levelPlane } from '@homecad/geometry';
import {
  TRANSFORM_IDENTITY,
  type Assembly,
  type Command,
  type ProjectDocument,
} from '@homecad/core';
import { AssemblyTool, isFixtureKind, type AssemblyKind } from './assembly-tool';
import { PlaceTool } from './place-tool';
import { RunTool, type RunMode } from './run-tool';
import { harness } from './test-env';

export const FT = 304.8;
export const IN = 25.4;
export const ft = (n: number): number => n * FT;

/**
 * A project being built the way a person would build it: with the app's own drawing tools, one command at a time, against a
 * real document and catalog. Used to make the example projects, so each is something the app could have made.
 */
export function createBuilder(units: 'imperial' | 'metric' = 'imperial') {
  const h = harness({ units });
  const registry = createDefaultRegistry();
  const run = (c: Command): void => {
    const r = h.bus.dispatch(c);
    if (!r.ok) throw new Error(`${c.type}: ${r.error.message}`);
  };
  const doc = (): ProjectDocument => h.doc();
  const phases = (): { existing: string; fresh: string } => ({
    existing: doc().phases.find((p) => p.kind === 'existing')!.id,
    fresh: doc().phases.find((p) => p.kind === 'new')!.id,
  });
  const inPhase = (id: string): void =>
    run({ type: 'settings.update', payload: { patch: { currentPhaseId: id } } });
  const newest = (type: Assembly['type']): Assembly =>
    Object.values(doc().assemblies)
      .filter((a) => a.type === type)
      .at(-1)!;
  const rename = (a: Assembly, name: string): Assembly => {
    run({ type: 'assembly.update', payload: { id: a.id, patch: { name } } } as Command);
    return doc().assemblies[a.id]!;
  };

  /** Draws with the real tool: the clicks, then Enter if the tool wants it. */
  const draw = (
    kind: AssemblyKind,
    clicks: ReadonlyArray<readonly [number, number]>,
    options: {
      finish?: boolean;
      name?: string;
      params?: Record<string, unknown>;
      /** A stair's total rise, when there is no deck selected to give it. */
      rise?: number;
      /** Select these assemblies first, as a person would before drawing (a deck, for its stairs and railing). */
      select?: readonly string[];
    } = {},
  ): Assembly => {
    // on a level, the clicks are at the level's height, as they are in the app
    const z = h.state.activeLevelId ? (doc().levels[h.state.activeLevelId]?.elevation ?? 0) : 0;
    // the working plane follows the level, as it does in the app
    h.state.plane = levelPlane(z);
    h.state.selection = (options.select ?? []).map((id) => ({ kind: 'assembly' as const, id }));
    const tool = new AssemblyTool(h.env(), kind);
    if (options.rise) tool.riseOverride = options.rise;
    let step;
    for (const [x, y] of clicks) step = tool.click(h.point(x, y, z)) ?? step;
    if (!step?.commands?.length && options.finish !== false) step = tool.confirm();
    if (step?.error) throw new Error(`${kind}: ${step.error}`);
    h.run(step);
    const type =
      kind === 'door' || kind === 'window'
        ? 'opening'
        : kind === 'groundPaint'
          ? 'yardZone'
          : isFixtureKind(kind)
            ? 'fixture'
            : kind;
    const made = newest(type as Assembly['type']);
    if (options.params)
      run({ type: 'assembly.updateParams', payload: { id: made.id, patch: options.params } });
    return options.name ? rename(made, options.name) : doc().assemblies[made.id]!;
  };
  /**
   * Runs a pipe with the real tool: a click on the connection it starts at, then the clicks after it (a waypoint turns the route
   * there, a connection or pipe ends it), then Enter if it is still open.
   */
  const run_ = (
    mode: RunMode,
    from: { x: number; y: number },
    clicks: ReadonlyArray<readonly [number, number]>,
    name?: string,
  ): Assembly => {
    const z = h.state.activeLevelId ? (doc().levels[h.state.activeLevelId]?.elevation ?? 0) : 0;
    h.state.plane = levelPlane(z);
    h.state.selection = [];
    const tool = new RunTool(h.env(), mode);
    const first = tool.click(h.point(from.x, from.y, z));
    if (first?.error) throw new Error(`${mode}: ${first.error}`);
    let step;
    for (const [x, y] of clicks) {
      tool.pointerMove(h.point(x, y, z));
      step = tool.click(h.point(x, y, z)) ?? step;
      if (step?.error) throw new Error(`${mode}: ${step.error}`);
      if (step?.commands?.length) break;
    }
    if (!step?.commands?.length) step = tool.confirm();
    if (!step?.commands?.length) throw new Error(`${mode}: nothing was drawn`);
    h.run(step);
    const made = newest(`${mode.slice(0, mode.indexOf('-'))}Run` as Assembly['type']);
    return name ? rename(made, name) : doc().assemblies[made.id]!;
  };
  /** Runs a pipe with the real tool: a click on the connection it starts at, then the clicks after it (a waypoint turns the route there, a connection or run ends it), then Enter if it is still open. */
  const pipe = (
    system: 'cold' | 'hot' | 'drain' | 'vent' | 'gas',
    from: { x: number; y: number },
    clicks: ReadonlyArray<readonly [number, number]>,
    name?: string,
  ): Assembly => run_(`pipe-${system}`, from, clicks, name);
  /**
   * Places a catalog item the way a person does: Place part, then a click where it goes and, for furniture and appliances, a click
   * for the way its front faces. `z` is the height it stands at (a TV on a stand).
   */
  const place = (
    itemId: string,
    at: readonly [number, number],
    facing?: readonly [number, number],
    z = 0,
  ): Assembly | undefined => {
    const base = h.state.activeLevelId ? (doc().levels[h.state.activeLevelId]?.elevation ?? 0) : 0;
    h.state.plane = levelPlane(base + z);
    h.state.activeItemId = itemId;
    const tool = new PlaceTool(h.env());
    let step = tool.click(h.point(at[0], at[1], base + z));
    if (facing) step = tool.click(h.point(facing[0], facing[1], base + z)) ?? step;
    else if (!step?.commands?.length) step = tool.click(h.point(at[0], at[1], base + z)) ?? step;
    if (step?.error) throw new Error(`place ${itemId}: ${step.error}`);
    if (!step?.commands?.length) throw new Error(`place ${itemId}: nothing was placed`);
    h.run(step);
    h.state.activeItemId = null;
    return undefined;
  };
  const rect = (
    kind: AssemblyKind,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    name?: string,
  ) =>
    draw(
      kind,
      [
        [x0, y0],
        [x1, y1],
      ],
      name ? { name } : {},
    );

  /** A door or window on a wall, made the way the tool makes it. */
  const opening = (
    wall: Assembly,
    kind: 'door' | 'window',
    offset: number,
    width: number,
    name?: string,
  ): Assembly => {
    const def = registry.get('opening')!;
    const base = def.defaults({ settings: doc().settings, catalog: h.resolver }) as Record<
      string,
      unknown
    >;
    const id = h.env().ids();
    const door = kind === 'door';
    run({
      type: 'assembly.create',
      payload: {
        assembly: {
          id,
          type: 'opening',
          name: name ?? `${door ? 'Door' : 'Window'}`,
          typeVersion: def.version,
          phaseCreatedId: doc().settings.currentPhaseId,
          host: { kind: 'assembly', assemblyId: wall.id },
          placement: TRANSFORM_IDENTITY,
          params: {
            ...base,
            kind,
            offset,
            sillHeight: door ? 0 : 36 * IN,
            roughWidth: width,
            roughHeight: door ? 82 * IN : 48 * IN,
          },
          relations: [],
          overrides: {},
        } as Assembly,
      },
    });
    return doc().assemblies[id]!;
  };

  /** Anything the point/rect tools do not cover: defaults from the generator, then what is given. */
  const make = (
    type: Assembly['type'],
    name: string,
    params: Record<string, unknown>,
    extra: Partial<Assembly> = {},
  ): Assembly => {
    const def = registry.get(type)!;
    const base = def.defaults({ settings: doc().settings, catalog: h.resolver }) as Record<
      string,
      unknown
    >;
    const id = h.env().ids();
    run({
      type: 'assembly.create',
      payload: {
        assembly: {
          id,
          type,
          name,
          typeVersion: def.version,
          phaseCreatedId: doc().settings.currentPhaseId,
          host: { kind: 'site' },
          placement: TRANSFORM_IDENTITY,
          params: { ...base, ...params },
          relations: [],
          overrides: {},
          ...extra,
        } as Assembly,
      },
    });
    return doc().assemblies[id]!;
  };
  const at = (x: number, y: number, z = 0, yaw = 0) => ({
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
  });

  return {
    h,
    registry,
    run,
    doc,
    phases,
    inPhase,
    newest,
    rename,
    draw,
    rect,
    pipe,
    runTool: run_,
    place,
    opening,
    make,
    at,
  };
}
