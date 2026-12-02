import type { Assembly, ProjectDocument } from '@homecad/core';

export interface MissingProblem {
  readonly severity: 'info' | 'warning';
  readonly code: string;
  readonly message: string;
  readonly entityId: string;
}

type Layer = { kind?: string; side?: string };
const layersOf = (a: Assembly): Layer[] => (a.params as { layers?: Layer[] }).layers ?? [];
const some = (a: Assembly, kind: string, side?: string): boolean =>
  layersOf(a).some((l) => l.kind === kind && (!side || l.side === side));

/**
 * What a house under way is still missing, from the Lowe's department review: not what is wrong with what is drawn, but the steps that are
 * absent (a foundation, house wrap, siding, a roof, gutters, paint…). Only information (a house in the middle of being drawn is not at
 * fault), each saying what to do next. A step is counted once for the whole project, naming how many walls lack it.
 */
export function missingProblems(doc: ProjectDocument): MissingProblem[] {
  const all = Object.values(doc.assemblies);
  const ofType = (...t: string[]) => all.filter((a) => t.includes(a.type));
  const walls = ofType('wall');
  // an exterior wall is clad or sheathed on its outside; interior walls and bare framing are not
  const exterior = walls.filter(
    (w) => some(w, 'sheathing', 'exterior') || some(w, 'siding') || some(w, 'wrb'),
  );
  const out: MissingProblem[] = [];
  const say = (
    code: string,
    list: readonly Assembly[],
    message: (n: number) => string,
    severity: 'info' | 'warning' = 'info',
  ): void => {
    if (list.length > 0)
      out.push({ severity, code, message: message(list.length), entityId: list[0]!.id });
  };
  const walls_ = (n: number): string => (n === 1 ? '1 exterior wall' : `${n} exterior walls`);
  if (exterior.length === 0) return out;

  // site and structure
  if (ofType('foundation', 'slab', 'footing', 'masonryWall').length === 0)
    say(
      'MISSING_FOUNDATION',
      exterior,
      () => 'Nothing is under the walls: draw a foundation, slab or footing for them to stand on',
    );
  // the shell, from the framing out
  say(
    'MISSING_SHEATHING',
    exterior.filter((w) => !some(w, 'sheathing') && (some(w, 'siding') || some(w, 'wrb'))),
    (n) =>
      `${walls_(n)} ${n === 1 ? 'has' : 'have'} siding or house wrap but no sheathing under it: add sheathing`,
    'warning',
  );
  const sheathed = exterior.filter((w) => some(w, 'sheathing'));
  say(
    'MISSING_HOUSEWRAP',
    sheathed.filter((w) => !some(w, 'wrb')),
    (n) =>
      `${walls_(n)} ${n === 1 ? 'has' : 'have'} no house wrap over the sheathing: add a weather barrier layer, with flashing tape at the openings`,
  );
  say(
    'MISSING_SIDING',
    sheathed.filter((w) => !some(w, 'siding')),
    (n) => `${walls_(n)} ${n === 1 ? 'has' : 'have'} no siding yet: add a siding layer`,
  );
  say(
    'MISSING_WALL_INSULATION',
    exterior.filter((w) => !some(w, 'insulation')),
    (n) =>
      `${walls_(n)} ${n === 1 ? 'has' : 'have'} no insulation: add a batt layer between the studs`,
  );
  say(
    'MISSING_DRYWALL',
    exterior.filter((w) => !some(w, 'drywall', 'interior')),
    (n) => `${walls_(n)} ${n === 1 ? 'has' : 'have'} no drywall inside: add a drywall layer`,
  );
  // the envelope: roof, gutters, ways in and light
  const roofs = ofType('roof');
  if (exterior.length >= 3) {
    if (roofs.length === 0)
      say('MISSING_ROOF', exterior, () => 'The walls have no roof over them: draw a roof');
    const doors = ofType('opening').filter((o) => (o.params as { kind?: string }).kind === 'door');
    const outside = new Set(exterior.map((w) => w.id));
    if (!doors.some((d) => d.host.kind === 'assembly' && outside.has(d.host.assemblyId)))
      say('MISSING_EXTERIOR_DOOR', exterior, () => 'No door in an outside wall: add an entry door');
    if (!ofType('opening').some((o) => (o.params as { kind?: string }).kind === 'window'))
      say(
        'MISSING_WINDOWS',
        exterior,
        () => 'No windows yet: add windows for light and ventilation',
      );
  }
  for (const r of roofs) {
    if ((r.params as { underlayment?: unknown }).underlayment === null)
      out.push({
        severity: 'warning',
        code: 'ROOF_NO_UNDERLAYMENT',
        message: `${r.name} has no underlayment: the sheathing needs felt or synthetic underlayment under the shingles`,
        entityId: r.id,
      });
  }
  const hasGutters =
    Object.values(doc.parts).some((p) => p.catalogItemId.startsWith('gutter.')) ||
    all.some((a) => String((a.params as { item?: string }).item ?? '').startsWith('gutter.'));
  if (roofs.length > 0 && !hasGutters)
    say(
      'MISSING_GUTTERS',
      roofs,
      () =>
        'The roof has no gutters or downspouts: add gutters along the eaves to carry water away from the foundation',
    );
  const floors = ofType('floor');
  // systems
  const electrical = ofType('wallBox', 'ceilingFixture');
  const hasPanel = all.some(
    (a) => a.type === 'fixture' && (a.params as { kind?: string }).kind === 'panel',
  );
  if (electrical.length > 0 && !hasPanel)
    say(
      'MISSING_PANEL',
      electrical,
      () => 'There are boxes and lights but no panel to feed them: place the main panel',
    );
  // plumbing: hot water has to come from somewhere, and a house with toilets and sinks needs the water in and the waste out
  const fixtureKinds = new Set(
    all.flatMap((a) =>
      a.type === 'fixture' ? [String((a.params as { kind?: string }).kind ?? '')] : [],
    ),
  );
  const wet = ['kitchenSink', 'lavatory', 'shower', 'tub'].filter((k) => fixtureKinds.has(k));
  if (wet.length > 0 && !fixtureKinds.has('waterHeater') && !fixtureKinds.has('tanklessHeater'))
    say(
      'MISSING_WATER_HEATER',
      all.filter(
        (a) => a.type === 'fixture' && wet.includes(String((a.params as { kind?: string }).kind)),
      ),
      () =>
        'Sinks, showers or tubs but no water heater: place a water heater and run hot water to them',
    );
  const pipes = ofType('pipeRun');
  const plumbed = all.filter(
    (a) =>
      a.type === 'fixture' &&
      ['toilet', 'lavatory', 'kitchenSink', 'tub', 'shower'].includes(
        String((a.params as { kind?: string }).kind),
      ),
  );
  if (plumbed.length > 0 && pipes.length === 0)
    say(
      'MISSING_PIPES',
      plumbed,
      (n) =>
        `${n === 1 ? 'A fixture has' : `${n} fixtures have`} no pipes yet: run supply, drain and vent pipes to them`,
    );
  // stairs: a second floor needs a way up
  if (floors.length > 1 && ofType('stair').length === 0)
    say('MISSING_STAIRS', floors, () => 'There is more than one floor and no stairs between them');
  // the site: bare ground round a building under way washes away without erosion control
  const hasErosion = Object.values(doc.parts).some((p) =>
    p.catalogItemId.startsWith('site.erosion.'),
  );
  if (ofType('foundation', 'slab', 'footing').length > 0 && !hasErosion)
    say(
      'MISSING_EROSION_CONTROL',
      ofType('foundation', 'slab', 'footing'),
      () =>
        'Nothing keeps soil from washing off the site while you build: place a silt fence downhill (many permits require it)',
    );
  // finishes
  const hasDrywall = walls.some((w) => some(w, 'drywall')) || ofType('ceiling').length > 0;
  if (hasDrywall && ofType('paint').length === 0)
    say(
      'MISSING_PAINT',
      walls.filter((w) => some(w, 'drywall')),
      () =>
        'Nothing is painted: add paint to the walls and ceilings (the supplies are counted with it)',
    );
  if (floors.length > 0 && ofType('flooring', 'tile').length === 0)
    say(
      'MISSING_FLOORING',
      floors,
      (n) =>
        `${n === 1 ? 'The floor has' : `${n} floors have`} no floor finish: add flooring or tile`,
    );
  return out;
}

/** The stages of a build, in order, and which "missing" codes belong to each. */
export const STAGES: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly codes: readonly string[];
}> = [
  { id: 'site', label: 'Site', codes: ['MISSING_EROSION_CONTROL'] },
  { id: 'foundation', label: 'Foundation', codes: ['MISSING_FOUNDATION'] },
  { id: 'shell', label: 'Walls and sheathing', codes: ['MISSING_SHEATHING', 'MISSING_HOUSEWRAP'] },
  { id: 'roof', label: 'Roof', codes: ['MISSING_ROOF', 'ROOF_NO_UNDERLAYMENT', 'MISSING_GUTTERS'] },
  {
    id: 'openings',
    label: 'Doors and windows',
    codes: ['MISSING_EXTERIOR_DOOR', 'MISSING_WINDOWS'],
  },
  { id: 'siding', label: 'Siding', codes: ['MISSING_SIDING'] },
  {
    id: 'systems',
    label: 'Plumbing and electrical',
    codes: ['MISSING_WATER_HEATER', 'MISSING_PIPES', 'MISSING_PANEL'],
  },
  { id: 'insulation', label: 'Insulation', codes: ['MISSING_WALL_INSULATION'] },
  { id: 'drywall', label: 'Drywall', codes: ['MISSING_DRYWALL'] },
  {
    id: 'finish',
    label: 'Paint, floors and stairs',
    codes: ['MISSING_PAINT', 'MISSING_FLOORING', 'MISSING_STAIRS'],
  },
];

export interface StageStatus {
  readonly id: string;
  readonly label: string;
  /** What is still to do in this stage (the messages from the missing list). */
  readonly todo: readonly MissingProblem[];
}

/** The build stages with what each still needs: a stage with nothing to do is finished (as far as the checks can tell). */
export function stagesOf(doc: ProjectDocument): StageStatus[] {
  const missing = missingProblems(doc);
  return STAGES.map((s) => ({
    id: s.id,
    label: s.label,
    todo: missing.filter((m) => s.codes.includes(m.code)),
  }));
}
