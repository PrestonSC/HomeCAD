import {
  FIXTURES,
  GAUGE_ORDER,
  RECEPTACLE_RATING,
  CeilingFixtureParams,
  WallBoxParams,
  cableFacts,
  gaugeFor,
  type FixtureKind,
} from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';

export interface UtilityProblem {
  readonly severity: 'error' | 'warning' | 'info';
  readonly code: string;
  readonly message: string;
  readonly entityId: string;
}

const kindOf = (a: Assembly | undefined): FixtureKind | null => {
  const k = (a?.params as { kind?: string } | undefined)?.kind;
  return a?.type === 'fixture' && k && k in FIXTURES ? (k as FixtureKind) : null;
};
const RECEPTACLES: ReadonlySet<FixtureKind> = new Set([
  'receptacle',
  'gfciReceptacle',
  'outdoorReceptacle',
]);

/** What a circuit sees of a thing wired into it: the receptacles on it (with their ratings), whether it protects what follows (GFCI), the load. */
interface Node {
  readonly receptacles: ReadonlyArray<{ readonly amps: 15 | 20 }>;
  readonly gfci: boolean;
  readonly va: number;
  /** A light (something a switch can control). */
  readonly light: boolean;
  /** The switches in it, if it is a box with switches. */
  readonly switches: ReadonlyArray<'switch' | 'switch3way' | 'switch4way' | 'dimmer'>;
}
const NOTHING: Node = { receptacles: [], gfci: false, va: 0, light: false, switches: [] };

/** Fixture kinds that are lights: what a switch is for. */
const LIGHTS: ReadonlySet<FixtureKind> = new Set([
  'ceilingLight',
  'vanityLight',
  'exteriorLight',
  'recessedLight',
  'pendantLight',
  'chandelier',
  'sconce',
  'floodLight',
  'trackLight',
  'underCabinetLight',
]);

/** The fixture kind a ceiling light is, for its load. */
const CEILING_AS: Readonly<Record<string, FixtureKind>> = {
  flush: 'ceilingLight',
  pendant: 'pendantLight',
  chandelier: 'chandelier',
  fan: 'ceilingFan',
  track: 'trackLight',
  semiFlush: 'ceilingLight',
  exhaust: 'ceilingFan',
  smoke: 'smokeAlarm',
  recessed: 'recessedLight',
  wafer: 'recessedLight',
};

/** A fixture (a receptacle or light placed as one) or a box with devices in it. */
function nodeOf(a: Assembly | undefined): Node {
  if (!a) return NOTHING;
  const k = kindOf(a);
  if (k) {
    const amps = RECEPTACLE_RATING[k];
    return {
      receptacles: amps ? [{ amps }] : [],
      gfci: Boolean(FIXTURES[k].gfci),
      va: FIXTURES[k].load?.va ?? 0,
      light: LIGHTS.has(k),
      switches: k === 'switch' || k === 'switch3way' || k === 'dimmer' ? [k] : [],
    };
  }
  if (a.type === 'ceilingFixture') {
    const r = CeilingFixtureParams.safeParse(a.params);
    const as = r.success ? CEILING_AS[r.data.kind] : undefined;
    // a smoke alarm is on its circuit all the time: no switch is wanted for it
    return {
      ...NOTHING,
      light: !r.success || r.data.kind !== 'smoke',
      va: as ? (FIXTURES[as].load?.va ?? 0) : 0,
    };
  }
  if (a.type === 'wallBox') {
    const r = WallBoxParams.safeParse(a.params);
    if (!r.success) return NOTHING;
    const receptacles = r.data.devices
      .filter((d) => d.kind === 'duplex' || d.kind === 'gfci')
      .map((d) => ({ amps: d.amps }));
    return {
      receptacles,
      gfci: r.data.devices.some((d) => d.kind === 'gfci'),
      // a receptacle counts 180 VA (NEC 220.14(I)); switches carry only what they switch
      va: receptacles.length * 180,
      light: false,
      switches: r.data.devices.flatMap((d) =>
        d.kind === 'switch' ||
        d.kind === 'switch3way' ||
        d.kind === 'switch4way' ||
        d.kind === 'dimmer'
          ? [d.kind]
          : [],
      ),
    };
  }
  return NOTHING;
}

export interface Circuit {
  readonly panelId: string;
  readonly runId: string;
  /** Every power cable on the circuit, the one that left the panel first. */
  readonly runs: readonly string[];
  readonly breaker: number;
  /** The breaker's own protection: plain, arc-fault or ground-fault. */
  readonly protection: 'standard' | 'afci' | 'gfci';
  readonly volts: number;
  /** Devices on it, nearest the panel first. */
  readonly devices: readonly string[];
  /** What feeds each device: the one it is wired from on the way back to the panel (`null` for the first, which the panel feeds). */
  readonly feeds: ReadonlyMap<string, string | null>;
  readonly va: number;
}

/**
 * The circuits: every power cable that leaves a panel starts one, and everything wired on from it (device to device, without going back through
 * a panel) is on it. The breaker is the one set on the cable that left the panel.
 */
export function circuitsOf(doc: ProjectDocument): Circuit[] {
  const runs = Object.values(doc.assemblies).filter(
    (a) => a.type === 'cableRun' && (a.params as { system?: string }).system === 'power',
  );
  const isPanel = (id: string | null | undefined): boolean => {
    const k = kindOf(id ? doc.assemblies[id] : undefined);
    return k === 'panel' || k === 'subpanel';
  };
  const edges = new Map<string, string[]>();
  const link = (a: string, b: string): void => {
    edges.set(a, [...(edges.get(a) ?? []), b]);
    edges.set(b, [...(edges.get(b) ?? []), a]);
  };
  for (const r of runs) {
    const { from, to } = r.params as { from?: string | null; to?: string | null };
    if (from && to && !isPanel(from) && !isPanel(to)) link(from, to);
  }
  const out: Circuit[] = [];
  for (const r of runs) {
    const p = r.params as {
      from?: string | null;
      to?: string | null;
      breakerAmps?: number;
      breaker?: 'standard' | 'afci' | 'gfci';
      volts?: number;
    };
    const panel = isPanel(p.from) ? p.from! : isPanel(p.to) ? p.to! : null;
    if (!panel) continue;
    const first = panel === p.from ? p.to : p.from;
    if (!first || isPanel(first)) continue;
    // breadth first from the first device, nearest the panel first
    const seen = new Set<string>([first]);
    const order = [first];
    const feeds = new Map<string, string | null>([[first, null]]);
    for (let i = 0; i < order.length; i++)
      for (const n of edges.get(order[i]!) ?? []) {
        if (!seen.has(n)) {
          seen.add(n);
          order.push(n);
          feeds.set(n, order[i]!);
        }
      }
    const va = order.reduce((s, id) => s + nodeOf(doc.assemblies[id]).va, 0);
    // the cables of the circuit: the one from the panel, and each that joins two things on it
    const on = new Set(order);
    const runIds = [
      r.id,
      ...runs
        .filter((q) => {
          if (q.id === r.id) return false;
          const e = q.params as { from?: string | null; to?: string | null };
          return Boolean(e.from && e.to && on.has(e.from) && on.has(e.to));
        })
        .map((q) => q.id),
    ];
    out.push({
      panelId: panel,
      runId: r.id,
      runs: runIds,
      breaker: p.breakerAmps ?? 0,
      protection: p.breaker ?? 'standard',
      volts: p.volts ?? 120,
      devices: order,
      feeds,
      va,
    });
  }
  return out;
}

const SQFT = 92_903.04;
const GENERAL: ReadonlySet<FixtureKind> = new Set([
  'receptacle',
  'gfciReceptacle',
  'outdoorReceptacle',
  'switch',
  'switch3way',
  'dimmer',
  'ceilingLight',
  'vanityLight',
  'ceilingFan',
  'exteriorLight',
  'smokeAlarm',
  'recessedLight',
  'pendantLight',
  'chandelier',
  'sconce',
  'floodLight',
  'trackLight',
  'underCabinetLight',
  'dataJack',
  'coaxJack',
  'thermostat',
]);

export interface ServiceLoad {
  /** Floor area of the house, sq ft. */
  readonly sqft: number;
  readonly generalVA: number;
  readonly applianceVA: number;
  readonly hvacVA: number;
  /** After the demand factors of the optional method (NEC 220.82). */
  readonly totalVA: number;
  readonly amps: number;
}

/**
 * The calculated load of a dwelling by the optional method (NEC 220.82): 3 VA a square foot, two 1,500 VA small-appliance circuits and a
 * 1,500 VA laundry circuit, plus the nameplate load of the fixed appliances; the first 10 kVA counts in full and the rest at 40 %; then the
 * larger of the cooling load and 65 % of the electric heating, in full. Returns `null` for a project with no floors or no electrical.
 */
export function serviceLoad(doc: ProjectDocument): ServiceLoad | null {
  let area = 0;
  for (const a of Object.values(doc.assemblies)) {
    if (a.type !== 'floor') continue;
    const ring = (a.params['outline'] as { outer?: Array<{ x: number; y: number }> } | undefined)
      ?.outer;
    if (!ring || ring.length < 3) continue;
    let sum = 0;
    ring.forEach((p, i) => {
      const n = ring[(i + 1) % ring.length]!;
      sum += p.x * n.y - n.x * p.y;
    });
    area += Math.abs(sum) / 2;
  }
  const loads = Object.values(doc.assemblies).flatMap((a) => {
    const k = kindOf(a);
    return k && FIXTURES[k].load ? [{ k, va: FIXTURES[k].load!.va }] : [];
  });
  if (area <= 0 || loads.length === 0) return null;
  const sqft = area / SQFT;
  const generalVA = sqft * 3 + 3000 + 1500;
  const applianceVA = loads
    .filter((l) => !GENERAL.has(l.k) && !['furnace', 'airHandler', 'condenser'].includes(l.k))
    .reduce((s, l) => s + l.va, 0);
  const cooling = loads.filter((l) => l.k === 'condenser').reduce((s, l) => s + l.va, 0);
  const heating =
    loads.filter((l) => l.k === 'airHandler' || l.k === 'furnace').reduce((s, l) => s + l.va, 0) *
    0.65;
  const hvacVA = Math.max(cooling, heating);
  const base = generalVA + applianceVA;
  const totalVA = Math.min(base, 10_000) + Math.max(0, base - 10_000) * 0.4 + hvacVA;
  return { sqft, generalVA, applianceVA, hvacVA, totalVA, amps: totalVA / 240 };
}

/**
 * Checks across the electrical, HVAC and gas systems that only the whole project can make: breakers against what is on them, ground-fault
 * protection in wet places, a smoke alarm, return air against supply air, and a thermostat.
 */
export function utilityProblems(doc: ProjectDocument): UtilityProblem[] {
  const out: UtilityProblem[] = [];
  const fixtures = Object.values(doc.assemblies).filter((a) => kindOf(a) !== null);
  if (fixtures.length === 0) return out;
  const kinds = new Set(fixtures.map((a) => kindOf(a)!));
  // a smoke alarm in a ceiling counts too
  if (
    Object.values(doc.assemblies).some(
      (a) => a.type === 'ceilingFixture' && (a.params as { kind?: string }).kind === 'smoke',
    )
  )
    kinds.add('smokeAlarm');
  const name = (id: string): string => doc.assemblies[id]?.name ?? 'A device';

  for (const c of circuitsOf(doc)) {
    // a continuous load may take 80 % of the breaker
    const limit = 0.8 * c.breaker * c.volts;
    if (c.breaker > 0 && c.va > limit)
      out.push({
        severity: 'warning',
        code: 'CIRCUIT_OVERLOAD',
        message: `The ${c.breaker} A circuit from ${name(c.panelId)} has about ${Math.round(c.va)} VA on it; keep it under ${Math.round(limit)} VA (80% of the breaker)`,
        entityId: c.runId,
      });
    // ground-fault protection: a wet receptacle needs a GFCI device at or before it on its circuit
    // a GFCI breaker protects everything on the circuit; otherwise a GFCI receptacle protects what follows it
    let protectedFrom = c.protection === 'gfci';
    for (const id of c.devices) {
      const a = doc.assemblies[id];
      if (nodeOf(a).gfci) protectedFrom = true;
      const k = kindOf(a);
      if (!k) continue;
      if (RECEPTACLES.has(k) && (a!.params as { wet?: boolean }).wet && !protectedFrom)
        out.push({
          severity: 'warning',
          code: 'GFCI_REQUIRED',
          message: `${name(id)} is in a wet place and has no ground-fault protection: use a GFCI receptacle at or before it on its circuit`,
          entityId: id,
        });
    }
  }
  out.push(
    ...ratingProblems(doc),
    ...protectionProblems(doc),
    ...switchProblems(doc),
    ...poeProblems(doc),
  );
  const load = serviceLoad(doc);
  const mainPanel = fixtures.find((a) => kindOf(a) === 'panel');
  if (load && mainPanel) {
    const size = 200;
    out.push({
      severity: load.amps > size ? 'warning' : 'info',
      code: load.amps > size ? 'SERVICE_OVERLOADED' : 'SERVICE_LOAD',
      message: `Calculated load for ${Math.round(load.sqft)} sq ft: ${(load.totalVA / 1000).toFixed(1)} kVA, ${Math.round(load.amps)} A of a ${size} A service${load.amps > size ? ': add a larger service or take loads off it' : ''}`,
      entityId: mainPanel.id,
    });
  }
  // spaces in the panel: a breaker takes one slot, a 240 V one two
  const spaces = new Map<string, number>();
  for (const c of circuitsOf(doc))
    spaces.set(
      c.panelId,
      (spaces.get(c.panelId) ?? 0) + (c.volts === 240 || c.breaker >= 30 ? 2 : 1),
    );
  for (const [panelId, used] of spaces) {
    const kind = kindOf(doc.assemblies[panelId]);
    const capacity = kind === 'subpanel' ? 24 : 40;
    if (used > capacity)
      out.push({
        severity: 'warning',
        code: 'PANEL_FULL',
        message: `${name(panelId)} has ${used} breaker spaces in use and only ${capacity}: add a subpanel`,
        entityId: panelId,
      });
    else
      out.push({
        severity: 'info',
        code: 'PANEL_SPACES',
        message: `${name(panelId)}: ${used} of ${capacity} breaker spaces used`,
        entityId: panelId,
      });
  }
  // a wet receptacle that is not on any circuit yet is reported by the "nothing joined" check

  if (kinds.has('panel') && !kinds.has('smokeAlarm')) {
    const panel = fixtures.find((a) => kindOf(a) === 'panel')!;
    out.push({
      severity: 'info',
      code: 'ELECTRICAL_NO_SMOKE_ALARM',
      message:
        'There are no smoke and CO alarms: the code wants one in every bedroom, outside each sleeping area and on every floor',
      entityId: panel.id,
    });
  }
  if ((kinds.has('furnace') || kinds.has('airHandler')) && !kinds.has('thermostat')) {
    const eq = fixtures.find((a) => ['furnace', 'airHandler'].includes(kindOf(a)!))!;
    out.push({
      severity: 'info',
      code: 'HVAC_NO_THERMOSTAT',
      message: 'The heating and cooling equipment has no thermostat',
      entityId: eq.id,
    });
  }
  // air in against air out
  let supply = 0;
  let ret = 0;
  for (const a of fixtures) {
    const k = kindOf(a)!;
    if (k === 'supplyRegister' || k === 'ceilingDiffuser')
      supply += FIXTURES[k].connections.find((c) => c.system === 'supply')?.cfm ?? 0;
    if (k === 'returnGrille')
      ret += FIXTURES[k].connections.find((c) => c.system === 'return')?.cfm ?? 0;
  }
  if (supply > 0 && ret < 0.8 * supply) {
    const g =
      fixtures.find((a) => kindOf(a) === 'returnGrille') ??
      fixtures.find((a) => ['supplyRegister', 'ceilingDiffuser'].includes(kindOf(a)!))!;
    out.push({
      severity: 'warning',
      code: 'HVAC_RETURN_LOW',
      message: `The registers supply about ${supply} CFM and the return grilles take ${ret}: add return air (at least 80% of the supply)`,
      entityId: g.id,
    });
  }
  return out;
}

/**
 * What the wire and the devices on a circuit must be: a receptacle rated below the breaker is an error (the breaker would let more through
 * than the receptacle may carry), a heavier one is only information (safe; the breaker protects the wire); cable that cannot carry the breaker
 * is an error on any run of the circuit, a heavier cable than needed is information. The first run is checked where it is drawn.
 */
export function ratingProblems(doc: ProjectDocument): UtilityProblem[] {
  const out: UtilityProblem[] = [];
  const name = (id: string): string => doc.assemblies[id]?.name ?? 'A device';
  for (const c of circuitsOf(doc)) {
    const b = c.breaker;
    if (b <= 0) continue;
    for (const id of c.devices)
      for (const r of nodeOf(doc.assemblies[id]).receptacles) {
        if (r.amps < b)
          out.push({
            severity: 'error',
            code: 'CIRCUIT_RECEPTACLE_UNDERRATED',
            message: `${name(id)} is a ${r.amps} A receptacle on a ${b} A circuit: the breaker allows more than the receptacle is rated for. Use a ${b} A receptacle, or put it on a ${r.amps} A circuit`,
            entityId: id,
          });
        else if (r.amps > b)
          out.push({
            severity: 'info',
            code: 'CIRCUIT_RECEPTACLE_OVERRATED',
            message: `${name(id)} is a ${r.amps} A receptacle on a ${b} A circuit. That is safe (the breaker protects the wire); a ${b} A receptacle would do`,
            entityId: id,
          });
      }
    for (const runId of c.runs) {
      // the cable from the panel is checked where it is drawn (CABLE_UNDERSIZED); here only its being heavier than needed
      const first = runId === c.runId;
      const cable = String(
        (doc.assemblies[runId]?.params as { cable?: string } | undefined)?.cable ?? '',
      );
      const f = cableFacts(cable);
      if (!f) continue;
      const need = gaugeFor(b);
      if (!first && f.amps < b)
        out.push({
          severity: 'error',
          code: 'CIRCUIT_CABLE_UNDERSIZED',
          message: `${name(runId)} is ${f.label}, good for ${f.amps} A, on a ${b} A circuit: use ${need ?? 'heavier'} AWG cable`,
          entityId: runId,
        });
      else if (f.amps >= b && need && GAUGE_ORDER.indexOf(f.gauge) > GAUGE_ORDER.indexOf(need))
        out.push({
          severity: 'info',
          code: 'CIRCUIT_CABLE_OVERSIZED',
          message: `${name(runId)} is ${f.label} on a ${b} A circuit: safe, but ${need} AWG is enough`,
          entityId: runId,
        });
    }
  }
  return out;
}

/**
 * Breaker protection (NEC 210.12): most circuits of a dwelling want arc-fault protection, and an arc-fault breaker is made for 15 and 20 A
 * circuits only. Information, not an error: the local code and the rooms decide. Receptacles in the catalog are tamper-resistant (NEC
 * 406.12), which every new dwelling needs, so there is nothing to check for them.
 */
export function protectionProblems(doc: ProjectDocument): UtilityProblem[] {
  const out: UtilityProblem[] = [];
  const name = (id: string): string => doc.assemblies[id]?.name ?? 'A device';
  for (const c of circuitsOf(doc)) {
    if (c.volts !== 120 || c.breaker <= 0) continue;
    if (c.protection === 'afci' && c.breaker > 20)
      out.push({
        severity: 'warning',
        code: 'AFCI_BREAKER_SIZE',
        message: `The ${c.breaker} A circuit from ${name(c.panelId)} is set to an arc-fault breaker, which is made for 15 and 20 A only`,
        entityId: c.runId,
      });
    if (c.protection === 'standard' && c.breaker <= 20) {
      const loads = c.devices.some((id) => {
        const n = nodeOf(doc.assemblies[id]);
        return n.receptacles.length > 0 || n.light;
      });
      if (loads)
        out.push({
          severity: 'info',
          code: 'AFCI_RECOMMENDED',
          message: `The ${c.breaker} A circuit from ${name(c.panelId)} has no arc-fault protection. Most dwelling circuits need it (NEC 210.12): set its breaker to arc-fault, unless it is a wet place that needs ground-fault instead`,
          entityId: c.runId,
        });
    }
  }
  return out;
}

/** What the PoE switches the catalog has can give (watts, ports) and what the access points draw (watts). Typical maker figures. */
const POE_SWITCH: Readonly<Record<string, { watts: number; ports: number }>> = {
  'network.unifi.usw-pro-48-poe': { watts: 600, ports: 48 },
  'network.unifi.usw-48-poe': { watts: 195, ports: 48 },
  'network.unifi.usw-24-poe': { watts: 95, ports: 24 },
};
const AP_WATTS: Readonly<Record<string, number>> = { ap: 13, apLite: 10.5 };

/**
 * Power over Ethernet: the access points hung in ceilings take their power from a PoE switch. Adds up what they draw against what the PoE
 * switches in the racks give, and the ports they need against the ports there are. An access point on a PoE injector instead is the
 * user's call, so a project with no PoE switch only gets information.
 */
export function poeProblems(doc: ProjectDocument): UtilityProblem[] {
  const aps = Object.values(doc.assemblies).filter(
    (a) => a.type === 'ceilingFixture' && (a.params as { kind?: string }).kind! in AP_WATTS,
  );
  if (aps.length === 0) return [];
  let watts = 0;
  let ports = 0;
  let switches = 0;
  for (const r of Object.values(doc.assemblies))
    if (r.type === 'rack')
      for (const m of (r.params as { items?: Array<{ item: string }> }).items ?? []) {
        const s = POE_SWITCH[m.item];
        if (!s) continue;
        watts += s.watts;
        ports += s.ports;
        switches++;
      }
  const draw = aps.reduce((s, a) => s + (AP_WATTS[(a.params as { kind: string }).kind] ?? 0), 0);
  const first = aps[0]!.id;
  if (switches === 0)
    return [
      {
        severity: 'info',
        code: 'POE_NO_SWITCH',
        message: `${aps.length} access point${aps.length > 1 ? 's' : ''} need power over Ethernet (about ${Math.round(draw)} W): put a PoE switch in a rack, or use an injector for each`,
        entityId: first,
      },
    ];
  const out: UtilityProblem[] = [];
  if (draw > watts)
    out.push({
      severity: 'warning',
      code: 'POE_BUDGET',
      message: `The access points draw about ${Math.round(draw)} W and the PoE switches give ${watts} W: add a bigger PoE switch`,
      entityId: first,
    });
  if (aps.length > ports)
    out.push({
      severity: 'warning',
      code: 'POE_PORTS',
      message: `${aps.length} access points and only ${ports} PoE switch ports: add a switch`,
      entityId: first,
    });
  return out;
}

/** The NM-B cable for a breaker size with this many conductors besides the ground (2: hot and neutral; 3: also a red traveller). */
export function nmCable(breaker: number, conductors: 2 | 3): string {
  const gauge = breaker >= 30 ? '10' : breaker >= 20 ? '12' : '14';
  return `electrical.wire.nm-b-${gauge}-${conductors}`;
}

/** The travelling switches (3-way and 4-way) a box has. */
export function travellersIn(a: Assembly | undefined): Array<'switch3way' | 'switch4way'> {
  return nodeOf(a).switches.filter(
    (s): s is 'switch3way' | 'switch4way' => s === 'switch3way' || s === 'switch4way',
  );
}

/**
 * A 3-way circuit is wired source, 3-way, any number of 4-ways, 3-way, light: the cable between neighbouring switches carries the two
 * travellers (3 conductors), the cable in from the source and out to the light has two. Checks a chain of switch boxes, in that order, and
 * says what is wrong with it, or `null`.
 */
export function travellerChainProblem(
  doc: ProjectDocument,
  chain: readonly string[],
): string | null {
  const kinds = chain.map((id) => travellersIn(doc.assemblies[id])[0]);
  if (kinds.some((k) => !k))
    return 'Every switch in the set must have a 3-way or 4-way switch in it.';
  if (chain.length < 2) return 'A 3-way circuit needs two 3-way switches.';
  if (kinds[0] !== 'switch3way' || kinds.at(-1) !== 'switch3way')
    return 'A 4-way switch goes between the two 3-way switches, never at an end.';
  if (kinds.filter((k) => k === 'switch3way').length !== 2)
    return 'There must be exactly two 3-way switches, with any 4-way switches between them.';
  return null;
}

/** What a switch controls and what controls a light, from how they are wired. */
export interface Control {
  /** Switch box id → the lights wired on from it (what it turns on and off). */
  readonly controls: ReadonlyMap<string, readonly string[]>;
  /** Light id → the switch boxes between it and the panel, the nearest first. */
  readonly switchedBy: ReadonlyMap<string, readonly string[]>;
}

/**
 * Which switch controls which light: a switch box on a circuit controls the lights wired on from it, away from the panel (a switch leg), and
 * a light is switched by each switch box between it and the panel. Two 3-way boxes in a row control the light after them together.
 */
export function controlsOf(doc: ProjectDocument): Control {
  const controls = new Map<string, string[]>();
  const switchedBy = new Map<string, string[]>();
  for (const c of circuitsOf(doc)) {
    for (const id of c.devices) {
      const node = nodeOf(doc.assemblies[id]);
      if (node.switches.length > 0) controls.set(id, controls.get(id) ?? []);
      // a switch loop: the light is fed first and the switch is wired from it, so the switch turns that light on and off
      const feeder = c.feeds.get(id) ?? null;
      if (node.switches.length > 0 && feeder && nodeOf(doc.assemblies[feeder]).light) {
        controls.set(id, [...(controls.get(id) ?? []), feeder]);
        switchedBy.set(feeder, [...(switchedBy.get(feeder) ?? []), id]);
      }
      if (!node.light) continue;
      const by: string[] = [];
      for (let up = c.feeds.get(id) ?? null; up; up = c.feeds.get(up) ?? null)
        if (nodeOf(doc.assemblies[up]).switches.length > 0) by.push(up);
      switchedBy.set(id, [...(switchedBy.get(id) ?? []), ...by]);
      for (const sw of by) controls.set(sw, [...(controls.get(sw) ?? []), id]);
    }
  }
  return { controls, switchedBy };
}

/**
 * Wiring checks for switches: a light with no switch is on whenever its circuit is, a switch with nothing wired on from it does nothing, a
 * 3-way switch needs a partner, and the cable between two 3-way switches needs a third conductor (14/3 or 12/3).
 */
export function switchProblems(doc: ProjectDocument): UtilityProblem[] {
  const out: UtilityProblem[] = [];
  const name = (id: string): string => doc.assemblies[id]?.name ?? 'A device';
  const { controls, switchedBy } = controlsOf(doc);
  for (const [light, by] of switchedBy)
    if (by.length === 0)
      out.push({
        severity: 'info',
        code: 'LIGHT_NO_SWITCH',
        message: `${name(light)} has no switch: it is on whenever its circuit is. Wire it from a switch`,
        entityId: light,
      });
    else {
      const threeWay = by.filter((sw) =>
        nodeOf(doc.assemblies[sw]).switches.includes('switch3way'),
      );
      const fourWay = by.filter((sw) => nodeOf(doc.assemblies[sw]).switches.includes('switch4way'));
      // by is nearest the light first: the travellers must run 3-way, 4-ways, 3-way with nothing else between
      const trav = by.filter((sw) => travellersIn(doc.assemblies[sw]).length > 0);
      if (trav.length >= 2) {
        const first = by.indexOf(trav[0]!);
        const last = by.indexOf(trav.at(-1)!);
        const between = by
          .slice(first, last + 1)
          .filter((sw) => travellersIn(doc.assemblies[sw]).length === 0);
        if (between.length > 0)
          out.push({
            severity: 'error',
            code: 'SWITCH_IN_TRAVELLERS',
            message: `${name(between[0]!)} is a plain switch wired between the 3-way switches of ${name(light)}: it breaks the travellers. Take it out of the run or wire it on its own`,
            entityId: between[0]!,
          });
        const ends = [trav[0]!, trav.at(-1)!];
        if (ends.some((sw) => !travellersIn(doc.assemblies[sw]).includes('switch3way')))
          out.push({
            severity: 'error',
            code: 'SWITCH_4WAY_AT_END',
            message: `${name(light)}: a 4-way switch is at the end of the run. The two ends are 3-way switches and the 4-ways go between them`,
            entityId: ends.find((sw) => !travellersIn(doc.assemblies[sw]).includes('switch3way'))!,
          });
        if (trav.filter((sw) => travellersIn(doc.assemblies[sw]).includes('switch3way')).length > 2)
          out.push({
            severity: 'error',
            code: 'SWITCH_TOO_MANY_3WAY',
            message: `${name(light)} has more than two 3-way switches: use 3-way at each end and 4-way switches for the rest`,
            entityId: light,
          });
      }
      if (fourWay.length > 0 && threeWay.length < 2)
        out.push({
          severity: 'warning',
          code: 'SWITCH_4WAY_NEEDS_3WAY',
          message: `${name(light)} has a 4-way switch (${name(fourWay[0]!)}) but ${threeWay.length === 0 ? 'no 3-way switches' : 'only one 3-way switch'}: a 4-way sits between two 3-way switches at the ends`,
          entityId: fourWay[0]!,
        });
      if (threeWay.length === 1 && fourWay.length === 0)
        out.push({
          severity: 'warning',
          code: 'SWITCH_3WAY_ALONE',
          message: `${name(light)} is switched by a 3-way switch (${name(threeWay[0]!)}) with no partner: add the other 3-way switch, or use an ordinary one`,
          entityId: threeWay[0]!,
        });
    }
  for (const [sw, lights] of controls)
    if (lights.length === 0)
      out.push({
        severity: 'info',
        code: 'SWITCH_NO_LOAD',
        message: `${name(sw)} does not control anything yet: wire a cable on from it to the light it turns on`,
        entityId: sw,
      });
  // several switches in one box: each wants a light of its own wired on from it
  for (const c of circuitsOf(doc))
    for (const sw of c.devices) {
      const k = nodeOf(doc.assemblies[sw]).switches.length;
      if (k < 2) continue;
      const legs = c.devices.filter((d) => c.feeds.get(d) === sw).length;
      if (legs > 0 && legs < k)
        out.push({
          severity: 'info',
          code: 'SWITCH_GANG_UNUSED',
          message: `${name(sw)} has ${k} switches but only ${legs} ${legs === 1 ? 'cable leaves' : 'cables leave'} it: a switch with no light of its own does nothing`,
          entityId: sw,
        });
    }
  // a switch loop (power to the light, a cable down to the switch) has no neutral at the switch unless the cable has three conductors:
  // modern code (NEC 404.2(C)) asks for one at every switch for smart switches and dimmers
  for (const c of circuitsOf(doc))
    for (const sw of c.devices) {
      const feeder = c.feeds.get(sw) ?? null;
      if (!feeder || nodeOf(doc.assemblies[sw]).switches.length === 0) continue;
      if (!nodeOf(doc.assemblies[feeder]).light) continue;
      for (const runId of c.runs) {
        const r = doc.assemblies[runId]?.params as
          { from?: string | null; to?: string | null; cable?: string } | undefined;
        if (!r || ![r.from, r.to].includes(sw) || ![r.from, r.to].includes(feeder)) continue;
        const f = cableFacts(String(r.cable ?? ''));
        if (f && !/\/3\b/.test(f.label))
          out.push({
            severity: 'warning',
            code: 'SWITCH_LOOP_NEEDS_NEUTRAL',
            message: `${name(sw)} is wired from the light on ${f.label}: a switch loop has no neutral at the switch. Use 3-conductor cable (${f.gauge}/3) so the switch box has one (NEC 404.2(C))`,
            entityId: runId,
          });
      }
    }
  // a cable between two 3-way switches carries the travellers: it needs three conductors
  for (const a of Object.values(doc.assemblies)) {
    if (a.type !== 'cableRun') continue;
    const p = a.params as {
      from?: string | null;
      to?: string | null;
      cable?: string;
      system?: string;
    };
    if (p.system !== 'power' || !p.from || !p.to) continue;
    const both = [p.from, p.to].every((id) => {
      const s = nodeOf(doc.assemblies[id]).switches;
      return s.includes('switch3way') || s.includes('switch4way');
    });
    const f = cableFacts(String(p.cable ?? ''));
    if (both && f && !/\/3\b/.test(f.label))
      out.push({
        severity: 'error',
        code: 'CABLE_3WAY_NEEDS_3',
        message: `${name(a.id)} joins two travelling switches (3-way or 4-way) and is ${f.label}: use a 3-conductor cable (${f.gauge}/3)`,
        entityId: a.id,
      });
  }
  return out;
}
