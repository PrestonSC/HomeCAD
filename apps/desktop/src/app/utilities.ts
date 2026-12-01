import { FIXTURES, type FixtureKind } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';

export interface UtilityProblem {
  readonly severity: 'warning' | 'info';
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

export interface Circuit {
  readonly panelId: string;
  readonly runId: string;
  readonly breaker: number;
  readonly volts: number;
  /** Devices on it, nearest the panel first. */
  readonly devices: readonly string[];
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
      volts?: number;
    };
    const panel = isPanel(p.from) ? p.from! : isPanel(p.to) ? p.to! : null;
    if (!panel) continue;
    const first = panel === p.from ? p.to : p.from;
    if (!first || isPanel(first)) continue;
    // breadth first from the first device, nearest the panel first
    const seen = new Set<string>([first]);
    const order = [first];
    for (let i = 0; i < order.length; i++)
      for (const n of edges.get(order[i]!) ?? [])
        if (!seen.has(n)) {
          seen.add(n);
          order.push(n);
        }
    const va = order.reduce((s, id) => {
      const k = kindOf(doc.assemblies[id]);
      return s + (k ? (FIXTURES[k].load?.va ?? 0) : 0);
    }, 0);
    out.push({
      panelId: panel,
      runId: r.id,
      breaker: p.breakerAmps ?? 0,
      volts: p.volts ?? 120,
      devices: order,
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
    let protectedFrom = false;
    for (const id of c.devices) {
      const a = doc.assemblies[id];
      const k = kindOf(a);
      if (!k) continue;
      if (FIXTURES[k].gfci) protectedFrom = true;
      if (RECEPTACLES.has(k) && (a!.params as { wet?: boolean }).wet && !protectedFrom)
        out.push({
          severity: 'warning',
          code: 'GFCI_REQUIRED',
          message: `${name(id)} is in a wet place and has no ground-fault protection: use a GFCI receptacle at or before it on its circuit`,
          entityId: id,
        });
    }
  }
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
