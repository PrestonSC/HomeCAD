import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import { validateDocument } from '@homecad/core';
import { readHcad, writeHcad } from '@homecad/file-format';
import { describe, expect, it } from 'vitest';
import { buildExample, EXAMPLES } from './example-projects';

const here = (p: string) => fileURLToPath(new URL(`../../public/examples/${p}`, import.meta.url));
const resolver = new CatalogResolver({ seed: bundledCatalogs() });

describe.each(EXAMPLES.map((e) => [e.id, e] as const))('example: %s', (id) => {
  const doc = buildExample(id);
  it('is valid, resolves without errors, and makes something', () => {
    expect(
      validateDocument(doc, (x) => resolver.get(x)).filter((d) => d.severity === 'error'),
    ).toEqual([]);
    const r = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver, {
      site: { elevationAt: () => 0 },
    });
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(r.parts.length).toBeGreaterThan(20);
  });
  it('is written to public/examples when asked, and the committed file opens', () => {
    const w = writeHcad(doc, {
      appVersion: '0.1.0',
      now: '2026-11-30T12:00:00Z',
      resolver,
      assets: {},
    });
    if (!w.ok) throw new Error(w.error.message);
    if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1') writeFileSync(here(`${id}.hcad`), w.value);
    expect(existsSync(here(`${id}.hcad`))).toBe(true);
    const back = readHcad(new Uint8Array(readFileSync(here(`${id}.hcad`))));
    if (!back.ok) throw new Error(back.error.message);
    expect(back.value.doc.name).toBe(doc.name);
  });
});

describe('the example list', () => {
  it('is written as an index for the Help window', () => {
    const index = [
      ...EXAMPLES.map((e) => ({
        id: e.id,
        title: e.title,
        description: e.description,
        file: `${e.id}.hcad`,
      })),
      {
        id: 'stress-test',
        title: 'Everything at once: the stress-test project',
        description:
          'A big hillside lot with a house, deck, pool, walls, fence, about 140 trees, an old garage that is demolished, design options, drawing sheets and underlays. Use it to see everything working together, and to try the app with a lot of parts.',
        file: 'stress-test.hcad',
      },
    ];
    if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1') {
      writeFileSync(here('index.json'), `${JSON.stringify(index, null, 2)}\n`);
      writeFileSync(
        here('stress-test.hcad'),
        readFileSync(
          fileURLToPath(new URL('../../../../examples/stress-test.hcad', import.meta.url)),
        ),
      );
    }
    expect(JSON.parse(readFileSync(here('index.json'), 'utf8'))).toHaveLength(EXAMPLES.length + 1);
  });
});

describe('the deck example has every connector and fastener on its material list', () => {
  it('lists anchors, bases, caps, ties, clips, plugs, bolts and stair hardware', async () => {
    const { buildMaterialList, ALL_NEW_WORK } = await import('@homecad/bom');
    const doc = buildExample('deck-stairs-railing');
    const r = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
    const list = buildMaterialList(doc, r.parts, resolver, ALL_NEW_WORK, {
      now: '2026-11-30T00:00:00Z',
    }).list;
    const have = new Set(list.lines.map((l) => l.catalogItemId));
    for (const id of [
      'hardware.postbase.6x6', // on every footing,
      'fastener.anchor.foundation-bolt-1_2x10', // with an anchor cast into the concrete,
      'fastener.nut.hex-1_2',
      'fastener.washer.flat-1_2',
      'hardware.postcap.6x6-2ply', // a cap under the beam,
      'hardware.joist-tie.2ply', // a tie where each joist sits on a beam,
      'fastener.nail.hanger-10d', // nails for all of those,
      'fastener.clip.hidden-deck', // hidden clips in the grooves,
      'fastener.clip.hidden-deck-start', // start clips at the edges,
      'fastener.plug.composite', // plugs in the screwed border and fascia,
      'fastener.screw.composite-2_5in',
      'fastener.bolt.hex-1_2x6', // guard posts through-bolted,
      'hardware.stringer-connector-lsc', // stair stringers tied to the rim,
      'fastener.screw.sd-9x1_5',
      'fastener.screw.concrete-3_25in', // the kicker anchored to the pad,
      'hardware.joist-tape',
      'fastener.screw.structural-3in',
    ])
      expect(have.has(id), id).toBe(true);
    // one anchor and base per post, and two bolts through each post for each member it is against
    const qty = (id: string) => list.lines.find((l) => l.catalogItemId === id)!.netQuantity;
    expect(qty('fastener.anchor.foundation-bolt-1_2x10')).toBe(qty('hardware.postbase.6x6'));
    expect(qty('fastener.bolt.hex-1_2x6') % 2).toBe(0);
  });
});

describe('the plumbing example is complete and sound', () => {
  it('has every fixture joined to every pipe it needs, no pipe errors, and a full material list', async () => {
    const { buildMaterialList, ALL_NEW_WORK } = await import('@homecad/bom');
    const { plumbingProblems } = await import('../app/plumbing');
    const doc = buildExample('bathroom-kitchen-plumbing');
    const runs = Object.values(doc.assemblies).filter((a) => a.type === 'pipeRun');
    expect(runs.length).toBeGreaterThanOrEqual(14);
    expect(plumbingProblems(doc).map((p) => p.message)).toEqual([]);
    const r = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
    expect(
      r.diagnostics
        .filter((d) => d.severity === 'error' || /^PIPE_/.test(d.code))
        .map((d) => d.code),
    ).toEqual([]);
    const list = buildMaterialList(doc, r.parts, resolver, ALL_NEW_WORK, {
      now: '2026-11-30T00:00:00Z',
    }).list;
    const have = new Set(list.lines.map((l) => l.catalogItemId));
    for (const id of [
      'plumbing.fixture.toilet',
      'plumbing.fixture.lavatory',
      'plumbing.fixture.tub',
      'plumbing.fixture.kitchen-sink',
      'plumbing.fixture.water-heater',
      'plumbing.flange.closet-3in',
      'plumbing.wax-ring',
      'plumbing.trap.p-trap-1_5in',
      'plumbing.trap.p-trap-2in',
      'plumbing.valve.stop-quarter-turn',
      'plumbing.pipe.abs-3in',
      'plumbing.pipe.pex-1_2in-blue',
      'plumbing.pipe.pex-1_2in-red',
      'plumbing.fitting.pex-clamp-1_2in',
      'plumbing.hanger.strap-2in',
      'plumbing.cement.abs',
    ])
      expect(have.has(id), id).toBe(true);
  });
});

describe('the electrical, HVAC and gas example is complete and sound', () => {
  it('has every device connected, no errors, and the hardware on its material list', async () => {
    const { buildMaterialList, ALL_NEW_WORK } = await import('@homecad/bom');
    const { plumbingProblems } = await import('../app/plumbing');
    const { utilityProblems } = await import('../app/utilities');
    const doc = buildExample('electrical-hvac-gas');
    expect(plumbingProblems(doc).map((p) => p.message)).toEqual([]);
    expect(
      utilityProblems(doc)
        .filter((p) => p.severity === 'warning')
        .map((p) => p.message),
    ).toEqual([]);
    const r = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
    expect(
      r.diagnostics
        .filter((d) => d.severity === 'error' || d.severity === 'warning')
        .map((d) => `${d.code}: ${d.message}`),
    ).toEqual([]);
    const list = buildMaterialList(doc, r.parts, resolver, ALL_NEW_WORK, {
      now: '2026-11-30T00:00:00Z',
    }).list;
    const have = new Set(list.lines.map((l) => l.catalogItemId));
    for (const id of [
      'electrical.panel.main-200a',
      'electrical.breaker.20a',
      'electrical.breaker.afci-20a',
      'electrical.wire.se-4-0',
      'electrical.meter.socket-200a',
      'electrical.outlet.duplex-20a',
      'electrical.outlet.gfci-20a',
      'electrical.switch.single-pole',
      'electrical.detector.smoke-co',
      'electrical.wire.nm-b-12-2',
      'electrical.wire.nm-b-14-2',
      'electrical.wire.nm-b-6-3',
      'electrical.staple.nm-pack',
      'electrical.box.new-work-1gang',
      'electrical.connector.wire-nut-pack',
      'electrical.wire.thermostat-18-5',
      'electrical.low-voltage.jack-cat6',
      'hvac.furnace.gas-80k',
      'hvac.duct.flex-6in',
      'hvac.duct.metal-6in',
      'hvac.fitting.collar-6in',
      'hvac.tape.foil',
      'hvac.mastic',
      'hvac.strap.hanger',
      'hvac.flue.b-vent-4in',
      'plumbing.pipe.gas-black-1_2in',
      'plumbing.valve.gas-ball-1_2in',
      'plumbing.gas.flex-connector-1_2in',
      'plumbing.gas.thread-sealant',
      'appliance.range-gas',
    ])
      expect(have.has(id), id).toBe(true);
  });
});

describe('the furnished example', () => {
  it('has the furniture and appliances on its material list, counted', async () => {
    const { buildMaterialList, ALL_NEW_WORK } = await import('@homecad/bom');
    const doc = buildExample('furnished-home');
    const r = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
    const list = buildMaterialList(doc, r.parts, resolver, ALL_NEW_WORK, {
      now: '2026-11-30T00:00:00Z',
    }).list;
    const qty = (id: string) => list.lines.find((l) => l.catalogItemId === id)?.netQuantity ?? 0;
    expect(qty('furniture.bed-queen')).toBe(1);
    expect(qty('furniture.nightstand')).toBe(2);
    expect(qty('furniture.dining-chair')).toBe(8);
    expect(qty('appliance.tv-65')).toBe(1);
    expect(qty('appliance.fridge-french-36')).toBe(1);
  });
});

describe('the flooring example has every layer on its material list', () => {
  it('counts boards, nails, paper, adhesive-free click vinyl, carpet, pad, tack strip and the whole tile system', async () => {
    const { buildMaterialList, ALL_NEW_WORK } = await import('@homecad/bom');
    const doc = buildExample('flooring-and-tile');
    const r = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
    expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.code)).toEqual([]);
    const list = buildMaterialList(doc, r.parts, resolver, ALL_NEW_WORK, {
      now: '2026-11-30T00:00:00Z',
    }).list;
    const have = new Set(list.lines.map((l) => l.catalogItemId));
    for (const id of [
      'flooring.hardwood.oak-red-3_25',
      'fastener.nail.flooring-cleat-2in',
      'flooring.underlayment.rosin-paper',
      'flooring.lvp.spc-9x60',
      'flooring.carpet.plush',
      'flooring.carpet.pad-8lb',
      'flooring.tack-strip',
      'tile.porcelain.12x24',
      'sheet.cementboard.1_2',
      'fastener.screw.cement-board-1_25in',
      'tile.mesh-tape',
      'tile.membrane.uncoupling',
      'masonry.thinset.mortar',
      'tile.grout.sanded',
      'tile.spacer.1_8',
      'tile.caulk.silicone',
      'tile.sealer',
    ])
      expect(have.has(id), id).toBe(true);
  });
});
