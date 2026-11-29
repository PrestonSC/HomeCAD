import { describe, expect, it } from 'vitest';
import { newProject } from './project-session';
import { clearRecovery, listRecoveries, loadRecovery, writeRecovery } from './recovery';
import { fakePlatform } from './test-platform';

describe('recovery copies', () => {
  it('writes, lists and reloads a recovery copy', async () => {
    const f = fakePlatform();
    const doc = newProject('Lake house');
    await writeRecovery(
      f.platform,
      doc,
      { id: '/a/b.hcad', name: 'b.hcad', path: '/a/b.hcad' },
      '2026-11-29T10:00:00Z',
    );
    const list = await listRecoveries(f.platform);
    expect(list).toEqual([
      {
        projectId: doc.id,
        projectName: 'Lake house',
        file: { id: '/a/b.hcad', name: 'b.hcad', path: '/a/b.hcad' },
        savedAt: '2026-11-29T10:00:00Z',
      },
    ]);
    const r = await loadRecovery(f.platform, doc.id);
    expect(r.ok && r.doc.name).toBe('Lake house');
  });
  it('writing again replaces the copy', async () => {
    const f = fakePlatform();
    const doc = newProject('One');
    await writeRecovery(f.platform, doc, null, '2026-11-29T10:00:00Z');
    await writeRecovery(f.platform, { ...doc, name: 'Two' }, null, '2026-11-29T10:05:00Z');
    const list = await listRecoveries(f.platform);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ projectName: 'Two', savedAt: '2026-11-29T10:05:00Z' });
  });
  it('lists the newest first', async () => {
    const f = fakePlatform();
    await writeRecovery(f.platform, newProject('Old'), null, '2026-11-28T10:00:00Z');
    await writeRecovery(f.platform, newProject('New'), null, '2026-11-29T10:00:00Z');
    expect((await listRecoveries(f.platform)).map((e) => e.projectName)).toEqual(['New', 'Old']);
  });
  it('clearing removes both files', async () => {
    const f = fakePlatform();
    const doc = newProject();
    await writeRecovery(f.platform, doc, null, '2026-11-29T10:00:00Z');
    await clearRecovery(f.platform, doc.id);
    expect(await listRecoveries(f.platform)).toEqual([]);
    expect(f.appFiles.size).toBe(0);
  });
  it('skips damaged or half-written entries', async () => {
    const f = fakePlatform();
    const good = newProject('Good');
    await writeRecovery(f.platform, good, null, '2026-11-29T10:00:00Z');
    f.appFiles.set('recovery-junk.json', new TextEncoder().encode('{not json'));
    f.appFiles.set(
      'recovery-nodata.json',
      new TextEncoder().encode(
        JSON.stringify({ projectId: 'nodata', projectName: 'x', savedAt: 'y' }),
      ),
    );
    f.appFiles.set(
      'recovery-wrong.json',
      new TextEncoder().encode(JSON.stringify({ projectId: 5 })),
    );
    expect((await listRecoveries(f.platform)).map((e) => e.projectName)).toEqual(['Good']);
  });
  it('reports a missing or corrupt copy instead of throwing', async () => {
    const f = fakePlatform();
    expect(await loadRecovery(f.platform, 'nope')).toMatchObject({ ok: false });
    f.appFiles.set('recovery-bad.hcad', new Uint8Array([1, 2, 3]));
    expect(await loadRecovery(f.platform, 'bad')).toMatchObject({ ok: false });
  });
});
