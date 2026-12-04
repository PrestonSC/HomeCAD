import { readHcad } from '@homecad/file-format';
import { AppController } from '../app/app-controller';
import { encodeProject, newProject } from '../app/project-session';
import { DEFAULT_SHORTCUTS } from '../shell/actions';
import { DEFAULT_LAYOUT } from '../shell/layout';
import { buildMenuModel, PLATFORM_CLIPBOARD_ACTIONS } from '../shell/menu-model';
import { buildKeymap, nativeAccelerator } from '../shell/shortcuts';
import { installNativeMenu } from './native-menu';
import { createTauriAdapter, type TauriDeps } from './tauri';
import type { PlatformAdapter } from './types';

export interface SelfTestStep {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
  readonly ms: number;
}
export interface SelfTestReport {
  readonly passed: boolean;
  readonly steps: readonly SelfTestStep[];
  readonly appDataDir: string;
}

const same = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);
const text = (s: string): Uint8Array => new TextEncoder().encode(s);

/**
 * Runs the platform layer against the REAL Tauri plugins, scopes and Rust command, inside the real app.
 * Native dialogs cannot be scripted, so this covers everything behind them: reads, atomic saves with `.bak`, app files,
 * recents, large binary payloads, scope enforcement, and a real `.hcad` round trip. Triggered by `HOMECAD_SELFTEST=1`.
 */
export async function runPlatformSelfTest(
  deps: TauriDeps,
  adapter: PlatformAdapter = createTauriAdapter(deps),
): Promise<SelfTestReport> {
  const steps: SelfTestStep[] = [];
  const appDir = await deps.appDataDir();
  const step = async (name: string, fn: () => Promise<string | void>): Promise<void> => {
    const t = performance.now();
    try {
      const detail = (await fn()) ?? '';
      steps.push({ name, ok: true, detail, ms: Math.round(performance.now() - t) });
    } catch (e) {
      steps.push({
        name,
        ok: false,
        detail: e instanceof Error ? e.message : String(e),
        ms: Math.round(performance.now() - t),
      });
    }
  };
  const expect = (cond: boolean, msg: string): void => {
    if (!cond) throw new Error(msg);
  };
  const rejectsWith = async (p: Promise<unknown>, code: string): Promise<void> => {
    try {
      await p;
    } catch (e) {
      const got = (e as { code?: string }).code;
      expect(got === code, `expected ${code}, got ${got ?? String(e)}`);
      return;
    }
    throw new Error(`expected a ${code} rejection, but it succeeded`);
  };

  await step('app files: write, read, list, remove', async () => {
    await adapter.writeAppFile('selftest-a.json', text('{"a":1}'));
    await adapter.writeAppFile('selftest-b.json', text('{"b":2}'));
    expect(
      same((await adapter.readAppFile('selftest-a.json'))!, text('{"a":1}')),
      'content differs',
    );
    expect(
      (await adapter.listAppFiles('selftest-')).join() === 'selftest-a.json,selftest-b.json',
      'listing differs',
    );
    await adapter.removeAppFile('selftest-a.json');
    await adapter.removeAppFile('selftest-b.json');
    await adapter.removeAppFile('selftest-b.json'); // already gone: fine
    expect(
      (await adapter.readAppFile('selftest-a.json')) === null,
      'file still readable after remove',
    );
    expect(
      (await adapter.listAppFiles('selftest-')).length === 0,
      'listing not empty after remove',
    );
  });

  await step('a missing app file reads as null, not an error', async () => {
    expect((await adapter.readAppFile('selftest-does-not-exist.json')) === null, 'expected null');
  });

  await step('unsafe app file names are rejected before touching the disk', async () => {
    await rejectsWith(adapter.writeAppFile('../escape.json', text('x')), 'INVALID_NAME');
  });

  const projectPath = await deps.join(appDir, 'selftest-project.hcad');
  const ref = { id: projectPath, name: 'selftest-project.hcad', path: projectPath };

  await step(
    'atomic save: first save, then overwrite keeps a .bak of the previous version',
    async () => {
      await adapter.saveProject(text('version one'), ref);
      await adapter.saveProject(text('version two'), ref);
      expect(
        same((await adapter.openRecent(ref)).bytes, text('version two')),
        'current file is not version two',
      );
      expect(
        same(await deps.readFile(`${projectPath}.bak`), text('version one')),
        '.bak is not version one',
      );
      const names = await deps.readDir(appDir);
      expect(
        !names.some((n) => n.endsWith('.tmp')),
        `a temp file was left behind: ${names.join(', ')}`,
      );
    },
  );

  await step('large binary payload (20 MB) round-trips intact and fast enough', async () => {
    const big = new Uint8Array(20 * 1024 * 1024);
    for (let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 8)) & 255;
    const t = performance.now();
    await adapter.writeAppFile('selftest-big.bin', big);
    const back = (await adapter.readAppFile('selftest-big.bin'))!;
    const ms = performance.now() - t;
    expect(same(back, big), 'payload differs after round trip');
    await adapter.removeAppFile('selftest-big.bin');
    return `${(40 / (ms / 1000)).toFixed(0)} MB/s write+read (${Math.round(ms)} ms)`;
  });

  await step('a real .hcad file saves and opens (file-format + catalog + adapter)', async () => {
    const project = newProject('Self-test project');
    const first = encodeProject(project);
    if (!first.ok) throw new Error(first.message);
    const hcad = await deps.join(appDir, 'selftest-real.hcad');
    const hcadRef = { id: hcad, name: 'selftest-real.hcad', path: hcad };
    await adapter.saveProject(first.bytes, hcadRef);
    await adapter.saveProject(first.bytes, hcadRef);
    const opened = readHcad((await adapter.openRecent(hcadRef)).bytes);
    expect(opened.ok, 'saved file does not open');
    if (opened.ok) {
      expect(opened.value.doc.name === 'Self-test project', 'project name changed');
      expect(
        opened.value.warnings.length === 0,
        `unexpected warnings: ${JSON.stringify(opened.value.warnings)}`,
      );
    }
    expect(readHcad(await deps.readFile(`${hcad}.bak`)).ok, '.bak is not a valid project');
    await deps.remove(hcad);
    await deps.remove(`${hcad}.bak`);
  });

  await step('recents persist in app data', async () => {
    await adapter.clearRecents();
    await adapter.addRecent({ ref, openedAt: '2026-11-29T12:00:00Z', projectName: 'Self-test' });
    expect(
      (await adapter.getRecents()).map((r) => r.ref.id).join() === projectPath,
      'recent not stored',
    );
    await adapter.removeRecent(projectPath);
    expect((await adapter.getRecents()).length === 0, 'recent not removed');
    await adapter.clearRecents();
  });

  await step('the scope holds: writing outside the app data folder is refused', async () => {
    const parent = appDir.replace(/[\\/][^\\/]+[\\/]?$/, '');
    const outside = await deps.join(parent, 'homecad-selftest-outside.hcad');
    await rejectsWith(
      adapter.saveProject(text('x'), { id: outside, name: 'outside.hcad', path: outside }),
      'PERMISSION_DENIED',
    );
    await rejectsWith(
      adapter.openRecent({ id: outside, name: 'outside.hcad', path: outside }),
      'PERMISSION_DENIED',
    );
  });

  await step('the scope holds: path traversal is refused', async () => {
    const sneaky = `${appDir}/../homecad-selftest-escape.hcad`;
    await rejectsWith(
      adapter.saveProject(text('x'), { id: sneaky, name: 'escape.hcad', path: sneaky }),
      'PERMISSION_DENIED',
    );
  });

  await step('the window title can be set (capability granted)', async () => {
    await adapter.setWindowTitle('● HomeCAD self-test');
    await adapter.setWindowTitle('HomeCAD');
  });

  await step('the native application menu installs, updates and keeps its shortcuts', async () => {
    const snapshot = new AppController(adapter).getSnapshot();
    const keymap = buildKeymap(DEFAULT_SHORTCUTS);
    const model = buildMenuModel({ app: snapshot, layout: DEFAULT_LAYOUT }, keymap, false);
    const actions = model.flatMap((m) => m.entries).filter((e) => e.type === 'action');
    expect(actions.length >= 12, `expected at least 12 menu actions, got ${actions.length}`);
    expect(
      actions.every(
        (e) =>
          e.type === 'action' &&
          // bare keys (1, F, O) stay with the page on purpose: a native accelerator would swallow them while typing
          (e.accelerator !== undefined) ===
            (!PLATFORM_CLIPBOARD_ACTIONS.has(e.id) &&
              nativeAccelerator(DEFAULT_SHORTCUTS[e.id]![0] ?? '') !== null),
      ),
      'a bound action has no native accelerator, or a plain-key shortcut has one',
    );
    const handle = await installNativeMenu(model, () => undefined, false);
    expect(handle !== null, 'the platform refused to install the menu');
    // a state change (undo becomes available) must rebuild it without error
    const withUndo = buildMenuModel(
      { app: { ...snapshot, canUndo: true, undoLabel: 'Rename project' }, layout: DEFAULT_LAYOUT },
      keymap,
      false,
    );
    await handle!.update(withUndo);
    await handle!.update(withUndo); // unchanged: a no-op
    return `${actions.length} actions, ${model.length} menus`;
  });

  await step('web workers run jobs, and manifold-3d (WebAssembly) loads in one', async () => {
    const { createGeometryPool } = await import('../workers/geometry-pool');
    const pool = createGeometryPool(1);
    try {
      const echoed = await pool.run((api) => api.echo('hello'), { timeoutMs: 20_000 });
      expect(echoed === 'hello', 'the worker did not answer');
      const report = await pool.run((api) => api.manifoldSelfTest(), { timeoutMs: 30_000 });
      expect(report.ok, `manifold-3d failed: ${report.detail}`);
      return `manifold-3d loaded in ${report.loadMs} ms`;
    } finally {
      pool.dispose();
    }
  });

  // tidy up what the earlier steps created
  for (const f of [projectPath, `${projectPath}.bak`]) await deps.remove(f).catch(() => undefined);

  return { passed: steps.every((s) => s.ok), steps, appDataDir: appDir };
}
