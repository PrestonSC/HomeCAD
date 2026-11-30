import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';
import { vp } from './scene-helpers';

const ID = (n: number): string => String(n).padStart(26, '0');
const IN = 25.4;
const FT = 304.8;

interface Hook {
  store: {
    getDoc(): {
      phases: Array<{ id: string; kind: string; order: number }>;
      parts: Record<string, { phaseDemolishedId?: string | null }>;
      optionSets: Record<string, { id: string; optionIds: string[] }>;
      assemblies: Record<string, unknown>;
    };
  };
  bus: {
    dispatch(c: unknown): { ok: boolean; error?: { message: string; code?: string } };
    undo(): void;
  };
  selection: { select(items: unknown[], mode: string): void };
}

/** Existing and new parts, with the project working in "Phase 2". */
async function seed(page: Page): Promise<void> {
  await page.getByTestId('phase-add').click();
  await page.evaluate(() => {
    const app = (window as unknown as { __homecad: Hook }).__homecad;
    const phases = [...app.store.getDoc().phases].sort((a, b) => a.order - b.order);
    const [existing, phase1, phase2] = phases;
    const run = (c: unknown): void => {
      const r = app.bus.dispatch(c);
      if (!r.ok) throw new Error(r.error?.message);
    };
    run({ type: 'settings.update', payload: { patch: { currentPhaseId: phase2!.id } } });
    const part = (n: number, made: string, x: number): void =>
      run({
        type: 'part.create',
        payload: {
          part: {
            id: String(n).padStart(26, '0'),
            phaseCreatedId: made,
            catalogItemId: 'lumber.spf.2x4',
            transform: { position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            dims: { kind: 'linear', length: 1000 },
            ops: [],
          },
        },
      });
    part(1, existing!.id, 0); // stays
    part(2, existing!.id, 300); // will be demolished
    part(3, phase2!.id, 600); // new now
    part(4, phase1!.id, 900); // new earlier
  });
}

const counts = async (page: Page) => {
  const d = (k: string) => vp(page).getAttribute(`data-${k}`).then(Number);
  return {
    normal: await d('phase-normal'),
    highlight: await d('phase-highlight'),
    ghost: await d('phase-ghost'),
    demolished: await d('phase-demolished'),
    hidden: await d('phase-hidden'),
  };
};

test.describe('phases', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, '/?testhooks');
  });

  test('demolish the selection (undoable), then the phase filters show it as the table says', async ({
    page,
  }) => {
    await seed(page);
    await expect(page.getByTestId('phase-row')).toHaveCount(3);
    await page.evaluate(
      (id) =>
        (window as unknown as { __homecad: Hook }).__homecad.selection.select(
          [{ kind: 'part', id }],
          'replace',
        ),
      ID(2),
    );
    await page.getByTestId('demolish').click();
    expect(
      await page.evaluate(
        (id) =>
          (window as unknown as { __homecad: Hook }).__homecad.store.getDoc().parts[id]
            ?.phaseDemolishedId,
        ID(2),
      ),
    ).toBeTruthy();

    const pick = async (f: string) => {
      await page.getByTestId('phase-filter').selectOption(f);
      await expect(page.getByTestId('phase-filter')).toHaveValue(f);
    };
    await pick('complete');
    await expect
      .poll(() => counts(page))
      .toEqual({ normal: 3, highlight: 0, ghost: 0, demolished: 0, hidden: 1 });
    await pick('existingDemo');
    await expect
      .poll(() => counts(page))
      .toEqual({ normal: 0, highlight: 0, ghost: 2, demolished: 1, hidden: 1 });
    await pick('newOnly');
    await expect
      .poll(() => counts(page))
      .toEqual({ normal: 1, highlight: 0, ghost: 1, demolished: 0, hidden: 2 });
    await pick('allPhases');
    await expect
      .poll(() => counts(page))
      .toEqual({ normal: 1, highlight: 1, ghost: 1, demolished: 1, hidden: 0 });

    // undo brings the demolished part back
    await page.evaluate(() => (window as unknown as { __homecad: Hook }).__homecad.bus.undo());
    await pick('complete');
    await expect
      .poll(() => counts(page))
      .toEqual({ normal: 4, highlight: 0, ghost: 0, demolished: 0, hidden: 0 });
  });

  test('existing construction is locked while working in a new phase, until asked', async ({
    page,
  }) => {
    await seed(page);
    const move = () =>
      page.evaluate((id) => {
        const app = (window as unknown as { __homecad: Hook }).__homecad;
        const r = app.bus.dispatch({
          type: 'part.place',
          payload: {
            id,
            transform: { position: { x: 5, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          },
        });
        return r.ok ? 'ok' : (r.error?.code ?? 'error');
      }, ID(1));
    expect(await move()).toBe('LOCKED');
    await page.getByTestId('edit-existing').check();
    expect(await move()).toBe('ok');
  });
});

test('design options: switch what shows, compare two decks with the change in cost, accept one', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.getByText('Design options', { exact: true }).click();
  await page.getByTestId('option-add-set').click();
  await expect(page.getByTestId('option-set')).toHaveCount(1);
  await page.evaluate(
    ({ IN, FT }) => {
      const app = (window as unknown as { __homecad: Hook }).__homecad;
      const doc = app.store.getDoc();
      const set = Object.values(doc.optionSets)[0]!;
      const phase = doc.phases.find((p) => p.kind === 'new')!.id;
      const deck = (id: string, optionId: string, w: number, decking: string): void => {
        const r = app.bus.dispatch({
          type: 'assembly.create',
          payload: {
            assembly: {
              id,
              type: 'deck',
              name: 'Deck',
              typeVersion: 1,
              phaseCreatedId: phase,
              optionId,
              host: { kind: 'site' },
              placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              params: {
                outline: {
                  outer: [
                    { x: 0, y: 0 },
                    { x: w, y: 0 },
                    { x: w, y: 12 * FT },
                    { x: 0, y: 12 * FT },
                  ],
                },
                height: 36 * IN,
                decking: { item: decking },
              },
              relations: [],
              overrides: {},
            },
          },
        });
        if (!r.ok) throw new Error(r.error?.message);
      };
      deck('01JE5HC0DEDECK0000000000A1', set.optionIds[0]!, 16 * FT, 'decking.pt.5_4x6');
      deck('01JE5HC0DEDECK0000000000B1', set.optionIds[1]!, 20 * FT, 'decking.cedar.5_4x6');
    },
    { IN, FT },
  );
  await expect
    .poll(async () => Number(await vp(page).getAttribute('data-parts')), { timeout: 20_000 })
    .toBeGreaterThan(50);
  const first = Number(await vp(page).getAttribute('data-parts'));

  // switching shows the other deck: a different number of parts
  await page.getByTestId('option-switch').selectOption({ index: 1 });
  await expect
    .poll(async () => Number(await vp(page).getAttribute('data-parts')), { timeout: 20_000 })
    .not.toBe(first);

  await page.getByTestId('option-compare').click();
  const dialog = page.getByTestId('dialog-compare');
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByTestId('compare-a').locator('svg')).toBeVisible();
  await expect(dialog.getByTestId('compare-b').locator('svg')).toBeVisible();
  await expect(dialog.getByTestId('compare-delta')).toContainText(/[+−]\$/);
  await expect(dialog.getByTestId('compare-table')).toContainText(/decking/i);
  await page.getByTestId('compare-close').click();

  // accept: the other deck goes, the set is gone
  page.on('dialog', (d) => void d.accept());
  await page.getByTestId('option-accept').click();
  await expect(page.getByTestId('option-set')).toHaveCount(0);
  const assemblies = await page.evaluate(
    () =>
      Object.keys((window as unknown as { __homecad: Hook }).__homecad.store.getDoc().assemblies)
        .length,
  );
  expect(assemblies).toBe(1);
});
