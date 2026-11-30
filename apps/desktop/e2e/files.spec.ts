import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { chooseMenu, open, rename } from './helpers';

// Native file pickers cannot be scripted, so these run the browser adapter's <input>/download fallback (`?nofsa`).
// The File System Access path and the Tauri adapter are covered by unit tests with fakes and by the in-app self-test.

test('rename → save as → new → open, through the menus', async ({ page }) => {
  await open(page, '/?nofsa');
  await rename(page, 'Lake house');
  await expect(page.getByTestId('project-name')).toContainText('Lake house');
  await expect(page.getByLabel('unsaved changes')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    chooseMenu(page, 'File', 'Save As…'),
  ]);
  expect(download.suggestedFilename()).toBe('Lake house.hcad');
  const bytes = readFileSync(await download.path());
  expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK'); // a zip
  await expect(page.getByTestId('message')).toContainText('Downloaded Lake house.hcad');
  await expect(page.getByLabel('unsaved changes')).toHaveCount(0);
  await expect(page).toHaveTitle('Lake house — HomeCAD');
  await expect(page.getByTestId('file-name')).toHaveText('Lake house.hcad');

  // a clean project is replaced without a prompt
  await chooseMenu(page, 'File', 'New Project');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('project-name')).toHaveText('Untitled project');
  await expect(page.getByTestId('file-name')).toHaveText('Not saved yet');

  const dir = mkdtempSync(join(tmpdir(), 'hcad-e2e-'));
  const file = join(dir, 'lake.hcad');
  writeFileSync(file, bytes);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    chooseMenu(page, 'File', 'Open…'),
  ]);
  await chooser.setFiles(file);
  await expect(page.getByTestId('message')).toContainText('Opened lake.hcad');
  await expect(page.getByTestId('project-name')).toHaveText('Lake house');
  await expect(page.getByTestId('file-name')).toHaveText('lake.hcad');
});

test('opening something that is not a project explains why and keeps the current one', async ({
  page,
}) => {
  await open(page, '/?nofsa');
  await rename(page, 'Keep me');
  page.once('dialog', (d) => void d.accept()); // "discard unsaved changes?"
  const dir = mkdtempSync(join(tmpdir(), 'hcad-e2e-'));
  const file = join(dir, 'notes.hcad');
  writeFileSync(file, 'this is just text');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    chooseMenu(page, 'File', 'Open…'),
  ]);
  await chooser.setFiles(file);
  await expect(page.getByRole('alert')).toContainText('not a HomeCAD project');
  await expect(page.getByTestId('project-name')).toContainText('Keep me');
});

test('unsaved changes are never discarded without asking', async ({ page }) => {
  await open(page, '/?nofsa');
  await rename(page, 'Precious');
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.dismiss(); // decline
  });
  await chooseMenu(page, 'File', 'New Project');
  await page.getByRole('button', { name: 'Create' }).click();
  expect(asked).toContain('"Precious" has unsaved changes');
  await expect(page.getByTestId('project-name')).toContainText('Precious');

  page.once('dialog', (d) => void d.accept());
  await chooseMenu(page, 'File', 'New Project');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('project-name')).toHaveText('Untitled project');
});

test('Save on a project with no file name asks where; later saves download another copy in the fallback', async ({
  page,
}) => {
  await open(page, '/?nofsa');
  const [first] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Control+S'),
  ]);
  expect(first.suggestedFilename()).toBe('Untitled project.hcad');
  const [second] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Control+S'),
  ]);
  expect(second.suggestedFilename()).toBe('Untitled project.hcad');
});

interface Hook {
  store: { getDoc(): { phases: Array<{ kind: string; id: string }> } };
  bus: { dispatch(c: unknown): { ok: boolean; error?: { message: string } } };
  selection: { select(items: unknown[], mode: string): void };
}

test('export the model as GLB and a selection as STL', async ({ page }) => {
  await open(page, '/?testhooks&nofsa');
  await rename(page, 'Shed');
  await page.evaluate(() => {
    const app = (window as unknown as { __homecad: Hook }).__homecad;
    const phase = app.store
      .getDoc()
      .phases.find((p: { kind: string; id: string }) => p.kind === 'new')!.id;
    for (const n of [1, 2]) {
      const r = app.bus.dispatch({
        type: 'part.create',
        payload: {
          part: {
            id: String(n).padStart(26, '0'),
            phaseCreatedId: phase,
            catalogItemId: 'lumber.spf.2x4',
            transform: {
              position: { x: n * 300, y: 0, z: 0 },
              rotation: { x: 0, y: 0, z: 0, w: 1 },
            },
            dims: { kind: 'linear', length: 2000 },
            ops: [],
          },
        },
      });
      if (!r.ok) throw new Error(r.error?.message);
    }
  });
  const [glb] = await Promise.all([
    page.waitForEvent('download'),
    chooseMenu(page, 'File', 'Export 3D model'),
  ]);
  expect(glb.suggestedFilename()).toBe('Shed.glb');
  const g = readFileSync(await glb.path());
  expect(g.subarray(0, 4).toString('latin1')).toBe('glTF');
  expect(g.readUInt32LE(8)).toBe(g.length);

  // nothing selected: everything; one part selected: just that part (12 triangles)
  const [all] = await Promise.all([
    page.waitForEvent('download'),
    chooseMenu(page, 'File', 'Export selection'),
  ]);
  expect(all.suggestedFilename()).toBe('Shed.stl');
  expect(readFileSync(await all.path()).readUInt32LE(80)).toBe(24);
  await page.evaluate(() =>
    (window as unknown as { __homecad: Hook }).__homecad.selection.select(
      [{ kind: 'part', id: '00000000000000000000000001' }],
      'replace',
    ),
  );
  const [one] = await Promise.all([
    page.waitForEvent('download'),
    chooseMenu(page, 'File', 'Export selection'),
  ]);
  expect(readFileSync(await one.path()).readUInt32LE(80)).toBe(12);
});
