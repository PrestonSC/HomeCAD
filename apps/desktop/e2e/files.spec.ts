import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// Native file pickers cannot be scripted, so these run the browser adapter's <input>/download fallback (`?nofsa`).
// The File System Access path and the Tauri adapter are covered by unit tests with fakes and by the in-app self-test.

test('new → save as → open → recents, through the real UI', async ({ page }) => {
  await page.goto('/?nofsa');
  await expect(page.getByTestId('no-recents')).toBeVisible();
  await page
    .getByRole('button', { name: 'Save as…' })
    .isDisabled()
    .then((d) => expect(d).toBe(true));

  await page.getByRole('button', { name: 'New project' }).click();
  await expect(page.getByTestId('project-name')).toHaveText('Untitled project');

  // Save as → a download of a valid zip called "<name>.hcad"
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save as…' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Untitled project.hcad');
  const downloaded = await download.path();
  const bytes = readFileSync(downloaded);
  expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK'); // zip magic
  expect(bytes.length).toBeGreaterThan(500);
  await expect(page.getByTestId('message')).toHaveText('Saved Untitled project.hcad');

  // Open it back through the file chooser
  const dir = mkdtempSync(join(tmpdir(), 'hcad-e2e-'));
  const file = join(dir, 'deck.hcad');
  writeFileSync(file, bytes);
  await page.getByRole('button', { name: 'New project' }).click(); // forget the current project first
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open…' }).click(),
  ]);
  await chooser.setFiles(file);
  await expect(page.getByTestId('message')).toHaveText('Opened deck.hcad');
  await expect(page.getByTestId('project-name')).toHaveText('Untitled project');
  await expect(page.getByTestId('warnings')).toHaveText('0 warnings');

  // The fallback cannot reopen files later (no file handle), so it does not pretend to remember them.
  // Recents with real handles need the File System Access API: covered by browser.test.ts and the Tauri self-test.
  await expect(page.getByTestId('no-recents')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('no-recents')).toBeVisible();
});

test('opening something that is not a project explains why', async ({ page }) => {
  await page.goto('/?nofsa');
  const dir = mkdtempSync(join(tmpdir(), 'hcad-e2e-'));
  const file = join(dir, 'notes.hcad');
  writeFileSync(file, 'this is just text');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open…' }).click(),
  ]);
  await chooser.setFiles(file);
  await expect(page.getByRole('alert')).toContainText('not a HomeCAD project');
  await expect(page.getByTestId('project')).toHaveCount(0);
  await expect(page.getByTestId('no-recents')).toBeVisible(); // a failed open is not remembered
});

test('save on a project that was opened downloads another copy (no in-place save without the File System Access API)', async ({
  page,
}) => {
  await page.goto('/?nofsa');
  await page.getByRole('button', { name: 'New project' }).click();
  const [first] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save as…' }).click(),
  ]);
  expect(first.suggestedFilename()).toBe('Untitled project.hcad');
  const [second] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  expect(second.suggestedFilename()).toBe('Untitled project.hcad');
  await expect(page.getByTestId('message')).toHaveText('Downloaded Untitled project.hcad');
});
