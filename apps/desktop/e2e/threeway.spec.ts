/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test } from '@playwright/test';
import { open, pickTool } from './helpers';

test('3-way and 4-way switches wired as a set: 3-conductor between them, 2-conductor to the light', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  const type = async (text: string) => {
    await page.getByTestId('command-line').fill(text);
    await page.keyboard.press('Enter');
  };
  await pickTool(page, 'build-wall');
  for (const pt of ['0,0', "16',0"]) await type(pt);
  await page.keyboard.press('Enter');
  await expect
    .poll(() => page.evaluate(() => (window as any).__homecad.parts().parts.length), {
      timeout: 15_000,
    })
    .toBeGreaterThan(40);
  const ids = await page.evaluate(() => {
    const app = (window as any).__homecad;
    const doc = app.store.getDoc();
    const wall = Object.values(doc.assemblies).find((a: any) => a.type === 'wall') as any;
    const id = (n: number) => String(900 + n).padStart(26, '0');
    const id0 = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
    const base = {
      typeVersion: 1,
      phaseCreatedId: doc.settings.currentPhaseId,
      relations: [],
      overrides: {},
    };
    const make = (a: any) => {
      const r = app.bus.dispatch({
        type: 'assembly.create',
        payload: { assembly: { ...base, ...a } },
      });
      if (!r.ok) throw new Error(r.error.message);
    };
    const sw = (n: number, offset: number, kind: string) =>
      make({
        id: id(n),
        type: 'wallBox',
        name: `Switch ${n}`,
        host: { kind: 'assembly', assemblyId: wall.id },
        placement: id0,
        params: {
          item: 'electrical.box.new-work-1gang',
          offset,
          height: 1220,
          devices: [{ kind, amps: 15 }],
        },
      });
    sw(1, 800, 'switch3way');
    sw(2, 1700, 'switch4way');
    sw(3, 2600, 'switch3way');
    make({
      id: id(5),
      type: 'fixture',
      name: 'Light',
      host: { kind: 'site' },
      placement: { ...id0, position: { x: 4000, y: 1000, z: 2438 } },
      params: { kind: 'ceilingLight' },
    });
    app.selection.select(
      [1, 2, 3, 5].map((n) => ({ kind: 'assembly', id: id(n) })),
      'replace',
    );
    return [1, 2, 3, 5].map(id);
  });
  await page.getByTestId('wire-travellers').click();
  const runs = () =>
    page.evaluate(() =>
      Object.values((window as any).__homecad.store.getDoc().assemblies)
        .filter((a: any) => a.type === 'cableRun')
        .map((a: any) => ({ from: a.params.from, to: a.params.to, cable: a.params.cable })),
    );
  await expect.poll(async () => (await runs()).length).toBe(3);
  const r = await runs();
  const between = (a: string, b: string) => r.find((x: any) => x.from === a && x.to === b)!;
  expect(between(ids[0]!, ids[1]!).cable).toBe('electrical.wire.nm-b-14-3');
  expect(between(ids[1]!, ids[2]!).cable).toBe('electrical.wire.nm-b-14-3');
  expect(between(ids[2]!, ids[3]!).cable).toBe('electrical.wire.nm-b-14-2');
  // a 4-way on its own at the front is refused, nothing more is wired
  await page.evaluate((ids) => {
    (window as any).__homecad.selection.select(
      [ids[1], ids[0], ids[2]].map((id) => ({ kind: 'assembly', id })),
      'replace',
    );
  }, ids);
  await page.getByTestId('wire-travellers').click();
  await page.waitForTimeout(300);
  expect((await runs()).length).toBe(3);
});
