import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { wallDefinition } from '../wall/generate';
import { wallBoxDefinition } from './generate';

const IN = 25.4;
const FT = 304.8;

const LAYERS = [
  { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
  { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
  { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
];

const make = (box: Record<string, unknown> | null) => {
  const p = project([wallDefinition as never, wallBoxDefinition as never]);
  const wall = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT + 1, layers: LAYERS });
  const id = box
    ? p.addAssembly('wallBox', box, { host: { kind: 'assembly', assemblyId: wall } })
    : null;
  const r = p.resolve();
  return { p, wall, id, r };
};

/** The shell of a box (its back and four walls) as one extent, in the wall's frame. */
const shell = (m: {
  id: string | null;
  r: {
    parts: Array<{
      id: string;
      bbox: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } };
    }>;
  };
}) => {
  const ps = m.r.parts.filter(
    (x) =>
      /#display\/(back|wall-(left|right|top|bottom))-/.test(x.id) && x.id.startsWith(`${m.id}#`),
  );
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const p of ps)
    for (const k of ['x', 'y', 'z'] as const) {
      min[k] = Math.min(min[k], p.bbox.min[k]);
      max[k] = Math.max(max[k], p.bbox.max[k]);
    }
  return { min, max };
};

describe('wall box', () => {
  const m = make({ offset: 24 * IN + 19.05 + 26.5, height: 16 * IN });
  const box = shell(m);
  it('is a box, flush with the finished drywall on the room side', () => {
    expect(box.max.y).toBeLessThan(1e6);
    expect(m.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    // the finished face: half of a 2x4 (44.45) + 1/2" drywall = 57.15; the box is 63.5 deep (2-1/2 in), its front on that face
    expect(box.max.y).toBeCloseTo(44.45 + 12.7, 0);
    expect(box.min.y).toBeCloseTo(44.45 + 12.7 - 63.5, 0);
    // 2-1/4 in wide along the wall, 3-3/4 in high, centred at 16 in
    expect(box.max.x - box.min.x).toBeCloseTo(57.15, 0);
    expect(box.max.z - box.min.z).toBeCloseTo(95.25, 0);
    expect((box.min.z + box.max.z) / 2).toBeCloseTo(16 * IN, 0);
  });
  it('on the outside it opens the other way', () => {
    const o = make({ offset: 24 * IN + 19.05 + 26.5, height: 16 * IN, side: 'exterior' });
    const b = { bbox: shell(o) };
    // the outside layers are 7/16 OSB (11.1 mm) on a 2x4
    expect(b.bbox.min.y).toBeCloseTo(-(44.45 + 11.11), 0);
    expect(b.bbox.max.y).toBeCloseTo(-(44.45 + 11.11) + 63.5, 0);
  });
  it('the drywall behind it is cut for it, and nothing else is', () => {
    const without = make(null);
    const sheets = (x: typeof m) =>
      x.r.parts.filter((p) => p.id.startsWith(`${x.wall}#layer:2/sheet/`));
    const hole = sheets(m).filter(
      (p) => (p.dims as { outline?: { holes?: unknown[] } }).outline?.holes?.length,
    );
    expect(hole).toHaveLength(1);
    expect(
      sheets(without).filter(
        (p) => (p.dims as { outline?: { holes?: unknown[] } }).outline?.holes?.length,
      ),
    ).toHaveLength(0);
    // the OSB on the other side is whole
    expect(
      m.r.parts.filter(
        (p) =>
          p.id.startsWith(`${m.wall}#layer:0/sheet/`) &&
          (p.dims as { outline?: { holes?: unknown[] } }).outline?.holes?.length,
      ),
    ).toHaveLength(0);
  });
  it('says so when it lands on a stud, and when it is past the end of the wall', () => {
    const onStud = make({ offset: 16 * IN * 3, height: 16 * IN });
    expect(onStud.r.diagnostics.map((d) => d.code)).toContain('BOX_ON_STUD');
    const off = make({ offset: 12 * FT + 5, height: 16 * IN });
    expect(off.r.diagnostics.map((d) => d.code)).toContain('BOX_OUTSIDE_WALL');
    expect(m.r.diagnostics.map((d) => d.code)).not.toContain('BOX_ON_STUD');
  });
  it('a 2-gang box is wider', () => {
    const two = make({
      item: 'electrical.box.new-work-2gang',
      offset: 30 * IN + 19.05 + 50,
      height: 48 * IN,
    });
    const b = { bbox: shell(two) };
    expect(b.bbox.max.x - b.bbox.min.x).toBeCloseTo(101.6, 0);
  });
});

describe('the box is drawn in detail', () => {
  const draw = (item: string, extra: Record<string, unknown> = {}) => {
    const m = make({ item, offset: 800, height: 16 * IN, ...extra });
    const parts = m.r.parts.filter((x) => x.id.startsWith(`${m.id}#display/`));
    return { m, parts, roles: parts.map((x) => x.id.slice(m.id!.length + 1)) };
  };
  it('has a back, four walls, posts for the devices and entries for the cable, in gray', () => {
    const { parts, roles } = draw('electrical.box.new-work-1gang');
    for (const r of ['back', 'wall-left', 'wall-right', 'wall-top', 'wall-bottom'])
      expect(roles.some((x) => x.startsWith(`display/${r}-`))).toBe(true);
    // two posts (top and bottom) with a screw hole each, for one device
    expect(
      roles.filter((x) => x.startsWith('display/post-') && !x.startsWith('display/post-hole')),
    ).toHaveLength(2);
    expect(roles.some((x) => x.startsWith('display/entry-back-'))).toBe(true);
    // the shell is gray, not blue and not white
    const shell = parts.find((x) => x.id.includes('display/back-'))!;
    const c = shell.color.toLowerCase();
    expect(c).toMatch(/^#[0-9a-f]{6}$/);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    expect(Math.abs(r! - g!)).toBeLessThan(12);
    expect(Math.abs(g! - b!)).toBeLessThan(18);
    expect(r!).toBeGreaterThan(90);
    expect(r!).toBeLessThan(200);
  });
  it.each([1, 2, 3, 4])('a %i-gang box has posts for each device: two a gang', (n) => {
    const { roles } = draw(`electrical.box.new-work-${n}gang`);
    expect(roles.filter((x) => /^display\/post-\d/.test(x))).toHaveLength(2 * n);
  });
  it('the shell is open at the front: the front is clear and the cavity is hollow', () => {
    const { m } = draw('electrical.box.new-work-2gang');
    const back = m.r.parts.find((x) => x.id.includes('#display/back-'))!;
    const top = m.r.parts.find((x) => x.id.includes('#display/wall-top-'))!;
    // the back plate is thin (2 mm) and the walls reach the front
    expect(back.bbox.max.y - back.bbox.min.y).toBeLessThan(3);
    expect(top.bbox.max.y).toBeCloseTo(44.45 + 12.7, 0);
  });
  it('a new-work box has its nail through the side that faces the stud; an old-work box has wings instead', () => {
    const right = draw('electrical.box.new-work-1gang', { studSide: 'right' });
    expect(right.roles.some((x) => x.startsWith('display/nail-'))).toBe(true);
    const nail = right.parts.find((x) => x.id.includes('display/nail-'))!;
    const box = shell(right.m);
    // the stud is on the right (+x) in the wall: the nail goes out of the box's right side
    expect(nail.bbox.max.x).toBeGreaterThan(box.max.x + 20);
    const left = draw('electrical.box.new-work-1gang', { studSide: 'left' });
    const lnail = left.parts.find((x) => x.id.includes('display/nail-'))!;
    const lbox = shell(left.m);
    expect(lnail.bbox.min.x).toBeLessThan(lbox.min.x - 20);
    expect(
      draw('electrical.box.new-work-1gang').roles.some((x) => x.startsWith('display/nail-')),
    ).toBe(false);
    const old = draw('electrical.box.old-work-1gang');
    expect(old.roles.some((x) => x.startsWith('display/wing-'))).toBe(true);
    expect(old.roles.some((x) => x.startsWith('display/nail-'))).toBe(false);
  });
  it('turned about for the outside, the nail is still on the stud side', () => {
    const o = draw('electrical.box.new-work-1gang', { side: 'exterior', studSide: 'right' });
    const nail = o.parts.find((x) => x.id.includes('display/nail-'))!;
    const box = shell(o.m);
    expect(nail.bbox.max.x).toBeGreaterThan(box.max.x + 20);
  });
});

describe('devices in the box', () => {
  const build = (
    item: string,
    devices: Array<{ kind: string; amps?: number }>,
    extra: Record<string, unknown> = {},
  ) => {
    const m = make({ item, offset: 800, height: 16 * IN, devices, ...extra });
    const mine = m.r.parts.filter((x) => x.id.startsWith(`${m.id}#`));
    const roles = mine.map((x) => x.id.slice(m.id!.length + 1));
    return { m, mine, roles, count: (re: RegExp) => roles.filter((r) => re.test(r)).length };
  };
  it('counts each device and the plate once, with the right catalog items', () => {
    const b = build('electrical.box.new-work-2gang', [
      { kind: 'duplex', amps: 15 },
      { kind: 'switch', amps: 15 },
    ]);
    const item = (role: string) => b.mine.find((x) => x.id.endsWith(`#${role}`))?.catalogItemId;
    expect(item('device/0')).toBe('electrical.outlet.duplex-15a');
    expect(item('device/1')).toBe('electrical.switch.single-pole');
    expect(item('plate')).toBe('electrical.cover-plate-2gang');
    const b20 = build('electrical.box.new-work-1gang', [{ kind: 'duplex', amps: 20 }]);
    expect(b20.mine.find((x) => x.id.endsWith('#device/0'))?.catalogItemId).toBe(
      'electrical.outlet.duplex-20a',
    );
    expect(b20.mine.find((x) => x.id.endsWith('#plate'))?.catalogItemId).toBe(
      'electrical.cover-plate',
    );
    // a blank takes no device
    const blank = build('electrical.box.new-work-2gang', [{ kind: 'duplex' }, { kind: 'blank' }]);
    expect(blank.count(/^device\//)).toBe(1);
  });
  it('an empty box has no devices and no plate', () => {
    const e = build('electrical.box.new-work-1gang', []);
    expect(e.count(/^(device|plate)/)).toBe(0);
    expect(e.roles.some((r) => r.startsWith('display/plate'))).toBe(false);
  });
  it('a duplex has two outlets with their slots and ground holes; a 20 A one has the T slot', () => {
    const d15 = build('electrical.box.new-work-1gang', [{ kind: 'duplex', amps: 15 }]);
    expect(d15.count(/^display\/slot-\d/)).toBe(4); // a hot and a neutral slot, two outlets
    expect(d15.count(/^display\/ground-\d/)).toBe(2);
    expect(d15.count(/^display\/slot-t-/)).toBe(0);
    const d20 = build('electrical.box.new-work-1gang', [{ kind: 'duplex', amps: 20 }]);
    expect(d20.count(/^display\/slot-t-/)).toBe(2);
  });
  it('a GFCI has TEST and RESET; a switch has a rocker or a toggle; a dimmer has its slide', () => {
    const g = build('electrical.box.new-work-1gang', [{ kind: 'gfci', amps: 20 }]);
    expect(g.count(/^display\/test-/)).toBe(1);
    expect(g.count(/^display\/reset-/)).toBe(1);
    const s = build('electrical.box.new-work-1gang', [{ kind: 'switch' }]);
    expect(s.count(/^display\/paddle-top-/)).toBe(1);
    const t = build('electrical.box.new-work-1gang', [{ kind: 'switch' }], {
      deviceStyle: 'standard',
    });
    expect(t.count(/^display\/lever-/)).toBe(1);
    expect(t.count(/^display\/paddle/)).toBe(0);
    const dm = build('electrical.box.new-work-1gang', [{ kind: 'dimmer' }]);
    expect(dm.count(/^display\/slide-\d/)).toBe(1);
  });
  it('the plate has an opening for each device and is the box colour', () => {
    const b = build(
      'electrical.box.new-work-3gang',
      [{ kind: 'duplex' }, { kind: 'blank' }, { kind: 'switch' }],
      { deviceColor: '#e8dcc0' },
    );
    const plate = b.mine.find((x) => x.id.includes('#display/plate'))!;
    expect((plate.dims as { outline: { holes?: unknown[] } }).outline.holes).toHaveLength(2);
    expect(plate.color.toLowerCase()).toBe('#e8dcc0');
    // 3-gang plate is wider than a 1-gang one
    const wide = plate.bbox.max.x - plate.bbox.min.x;
    const one = build('electrical.box.new-work-1gang', [{ kind: 'duplex' }]).mine.find((x) =>
      x.id.includes('#display/plate'),
    )!;
    expect(wide).toBeGreaterThan(one.bbox.max.x - one.bbox.min.x + 80);
  });
  it('warns when more devices are set than the box has gangs', () => {
    const b = build('electrical.box.new-work-1gang', [{ kind: 'duplex' }, { kind: 'duplex' }]);
    expect(b.m.r.diagnostics.map((d) => d.code)).toContain('BOX_TOO_MANY_DEVICES');
  });
});

describe('low-voltage boxes and jacks', () => {
  const build = (item: string, devices: Array<{ kind: string }>) => {
    const m = make({ item, offset: 800, height: 12 * IN, devices });
    const mine = m.r.parts.filter((x) => x.id.startsWith(`${m.id}#`));
    return { m, mine, roles: mine.map((x) => x.id.slice(m.id!.length + 1)) };
  };
  it('a low-voltage bracket is orange and has no back', () => {
    const lv = build('electrical.low-voltage.box-ring', []);
    expect(lv.roles.some((r) => r.startsWith('display/back-'))).toBe(false);
    for (const r of ['wall-left', 'wall-right', 'wall-top', 'wall-bottom'])
      expect(lv.roles.some((x) => x.startsWith(`display/${r}-`))).toBe(true);
    const wall = lv.mine.find((x) => x.id.includes('#display/wall-top-'))!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(wall.color.slice(i, i + 2), 16));
    // orange: red high, green middle, blue low
    expect(r!).toBeGreaterThan(200);
    expect(g!).toBeGreaterThan(80);
    expect(g!).toBeLessThan(170);
    expect(b!).toBeLessThan(80);
    // and a power box is not orange
    expect(
      build('electrical.box.new-work-1gang', []).roles.some((r) => r.startsWith('display/back-')),
    ).toBe(true);
  });
  it('is 2-gang wide in a 2-gang bracket', () => {
    const one = build('electrical.low-voltage.box-ring', []);
    const two = build('electrical.low-voltage.box-ring-2gang', []);
    const width = (b: typeof one) => {
      const ps = b.mine.filter((x) => /#display\/wall-(top|bottom)-/.test(x.id));
      return Math.max(...ps.map((p) => p.bbox.max.x)) - Math.min(...ps.map((p) => p.bbox.min.x));
    };
    expect(width(two)).toBeGreaterThan(width(one) + 40);
  });
  it('a data jack has its RJ45 port and a keystone; a dual jack has two; each is counted', () => {
    const one = build('electrical.low-voltage.box-ring', [{ kind: 'rj45' }]);
    expect(one.roles.filter((r) => /^display\/port-/.test(r))).toHaveLength(1);
    expect(one.roles.filter((r) => /^device\//.test(r))).toEqual(['device/0']);
    expect(one.mine.find((x) => x.id.endsWith('#device/0'))!.catalogItemId).toBe(
      'electrical.low-voltage.jack-cat6',
    );
    const two = build('electrical.low-voltage.box-ring', [{ kind: 'rj45x2' }]);
    expect(two.roles.filter((r) => /^display\/port-/.test(r))).toHaveLength(2);
    expect(two.roles.filter((r) => /^device\//.test(r)).sort()).toEqual(['device/0', 'device/0.1']);
    // the plate has one opening per insert
    const plate = two.mine.find((x) => x.id.includes('#display/plate'))!;
    expect((plate.dims as { outline: { holes?: unknown[] } }).outline.holes).toHaveLength(1);
  });
  it('a coax jack has its ring and no RJ45 port', () => {
    const c = build('electrical.low-voltage.box-ring', [{ kind: 'coax' }]);
    expect(c.roles.some((r) => r.startsWith('display/coax-ring-'))).toBe(true);
    expect(c.roles.some((r) => r.startsWith('display/port-'))).toBe(false);
    expect(c.mine.find((x) => x.id.endsWith('#device/0'))!.catalogItemId).toBe(
      'electrical.low-voltage.jack-coax-f',
    );
  });
});

describe('a weatherproof box', () => {
  it('has an in-use cover with a clear bubble, and an ordinary box does not', () => {
    const wet = make({ item: 'electrical.box.weatherproof-1gang', side: 'exterior', offset: 1000 });
    const roles = wet.r.parts.filter((x) => x.id.startsWith(`${wet.id}#`)).map((x) => x.id);
    expect(roles.some((r) => r.includes('#display/bubble-top-'))).toBe(true);
    const dry = make({ offset: 1000 });
    expect(
      dry.r.parts.some((x) => x.id.startsWith(`${dry.id}#`) && x.id.includes('#display/bubble-')),
    ).toBe(false);
  });
});

describe('device choices survive being read back', () => {
  it('every kind of device gives the same choice id after it is saved and read again', async () => {
    const { DEVICE_KINDS, decodeDevice, deviceIdAt, encodeDevice } =
      await import('../furnishing/devices');
    for (const kind of DEVICE_KINDS)
      for (const amps of [15, 20] as const) {
        const id = encodeDevice({ kind, amps });
        const spec = decodeDevice(id);
        // what the editor saves for a slot, and what it shows for it afterwards
        expect(deviceIdAt([{ kind: spec.kind, amps: spec.amps }], 0), `${kind}${amps}`).toBe(
          encodeDevice(spec),
        );
        expect(decodeDevice(deviceIdAt([{ kind: spec.kind, amps: spec.amps }], 0)).kind).toBe(kind);
      }
  });
  it('setting one gang leaves the others as they were, whatever they are', async () => {
    const { decodeDevice, deviceIdAt } = await import('../furnishing/devices');
    const saved = [
      { kind: 'rj45x2', amps: 15 },
      { kind: 'switch3way', amps: 15 },
      { kind: 'coax', amps: 15 },
      { kind: 'gfci', amps: 20 },
    ];
    const shown = saved.map((_, g) => deviceIdAt(saved, g));
    expect(shown).toEqual(['rj45x2', 'switch3way', 'coax', 'gfci20']);
    // the editor's setDevice: decode what is shown, replace one, save
    const next = shown.map((d) => decodeDevice(d));
    next[0] = decodeDevice('dimmer');
    expect(next.map((d) => d.kind)).toEqual(['dimmer', 'switch3way', 'coax', 'gfci']);
    expect(next[3]!.amps).toBe(20);
  });
});
