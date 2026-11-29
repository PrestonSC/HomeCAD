import type { ProjectDocument } from '@homecad/core';
import type { FileWarning } from '@homecad/file-format';
import { useCallback, useEffect, useState } from 'react';
import { decodeProject, encodeProject, newProject, nowIso } from './app/project-session';
import { projectFileName, type FileRef, type RecentFile } from './platform';
import { usePlatform } from './platform/context';

interface Open {
  readonly doc: ProjectDocument;
  readonly ref: FileRef | null;
  readonly bytes: number;
  readonly warnings: readonly FileWarning[];
}

/**
 * TEMPORARY file panel (P2-02). It exists to prove that one piece of UI code can open, save and list recent files on both
 * the Tauri and the browser adapter. P2-03 (shell layout) and P2-08 (file workflows, autosave, recovery) replace it.
 */
export function App() {
  const platform = usePlatform();
  const [current, setCurrent] = useState<Open | null>(null);
  const [recents, setRecents] = useState<RecentFile[]>([]);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refreshRecents = useCallback(
    async () => setRecents(await platform.getRecents()),
    [platform],
  );
  useEffect(() => {
    void refreshRecents();
  }, [refreshRecents]);

  const fail = (e: unknown): void =>
    setMessage({ kind: 'error', text: e instanceof Error ? e.message : String(e) });

  const show = async (ref: FileRef, bytes: Uint8Array): Promise<void> => {
    const r = decodeProject(bytes);
    if (!r.ok) return setMessage({ kind: 'error', text: r.message });
    setCurrent({ doc: r.value.doc, ref, bytes: bytes.length, warnings: r.value.warnings });
    setMessage({ kind: 'ok', text: `Opened ${ref.name}` });
    await platform.addRecent({ ref, openedAt: nowIso(), projectName: r.value.doc.name });
    await refreshRecents();
  };

  const onNew = (): void => {
    setCurrent({ doc: newProject(), ref: null, bytes: 0, warnings: [] });
    setMessage(null);
  };

  const onOpen = async (): Promise<void> => {
    try {
      const opened = await platform.openProject();
      if (opened) await show(opened.ref, opened.bytes);
    } catch (e) {
      fail(e);
    }
  };

  const onRecent = async (ref: FileRef): Promise<void> => {
    try {
      const opened = await platform.openRecent(ref);
      await show(opened.ref, opened.bytes);
    } catch (e) {
      fail(e);
    }
  };

  const save = async (asNew: boolean): Promise<void> => {
    if (!current) return;
    try {
      const enc = encodeProject(current.doc);
      if (!enc.ok) return setMessage({ kind: 'error', text: enc.message });
      const ref =
        !asNew && current.ref
          ? await platform.saveProject(enc.bytes, current.ref)
          : await platform.saveProjectAs(enc.bytes, projectFileName(current.doc.name));
      if (!ref) return; // cancelled
      setCurrent({ ...current, ref, bytes: enc.bytes.length });
      setMessage({
        kind: 'ok',
        text: platform.canSaveInPlace || asNew ? `Saved ${ref.name}` : `Downloaded ${ref.name}`,
      });
      await platform.addRecent({ ref, openedAt: nowIso(), projectName: current.doc.name });
      await refreshRecents();
    } catch (e) {
      fail(e);
    }
  };

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24, maxWidth: 720 }}>
      <h1>HomeCAD</h1>
      <p data-testid="runtime">Runtime: {platform.kind === 'tauri' ? 'desktop (Tauri)' : 'web'}</p>

      <div role="toolbar" aria-label="File" style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
        <button onClick={onNew}>New project</button>
        <button onClick={() => void onOpen()}>Open…</button>
        <button onClick={() => void save(false)} disabled={!current}>
          Save
        </button>
        <button onClick={() => void save(true)} disabled={!current}>
          Save as…
        </button>
      </div>

      {message && (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          data-testid="message"
          style={{ color: message.kind === 'error' ? '#b91c1c' : '#166534' }}
        >
          {message.text}
        </p>
      )}

      {current && (
        <section aria-label="Current project" data-testid="project">
          <h2 data-testid="project-name">{current.doc.name}</h2>
          <p>
            {current.ref ? `File: ${current.ref.name}` : 'Not saved yet'}
            {current.bytes > 0 && ` · ${(current.bytes / 1024).toFixed(1)} KB`}
          </p>
          <p data-testid="warnings">{current.warnings.length} warnings</p>
        </section>
      )}

      <section aria-label="Recent files">
        <h3>Recent</h3>
        {recents.length === 0 ? (
          <p data-testid="no-recents">No recent files</p>
        ) : (
          <ul data-testid="recents">
            {recents.map((r) => (
              <li key={r.ref.id}>
                <button onClick={() => void onRecent(r.ref)}>{r.projectName ?? r.ref.name}</button>{' '}
                <small>{r.ref.name}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
