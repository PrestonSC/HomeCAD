import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useApp, useAppState } from '../app/app-context';
import { usePlatform } from '../platform/context';
import { installNativeMenu, type NativeMenuHandle } from '../platform/native-menu';
import { ACTIONS, isEnabled, runAction, type ActionContext, type ActionDeps } from './actions';
import { IS_MAC } from './env';
import {
  DEFAULT_LAYOUT,
  LIMITS,
  fitLayout,
  resizePanel,
  setCenterTab,
  setPanelTab,
  togglePanel,
} from './layout';
import { MenuBar } from './MenuBar';
import { buildMenuModel } from './menu-model';
import {
  BOTTOM_TAB_DEFS,
  BottomPanel,
  CENTER_TAB_DEFS,
  LEFT_TAB_DEFS,
  LeftPanel,
  RIGHT_TAB_DEFS,
  RightPanel,
} from './panels';
import { ProjectName } from './ProjectName';
import { formatShortcut, isTypingTarget } from './shortcuts';
import { builderEntries, projectEntries, searchEntries, type SearchEntry } from './search-model';
import { resolverForProject } from '@homecad/catalog';
import { Splitter } from './Splitter';
import { TabStrip } from './TabStrip';
import { useElementSize } from './use-element-size';
import { NewProjectDialog } from '../dialogs/NewProjectDialog';
import { TourDialog } from '../dialogs/TourDialog';
import { StartCard } from './StartCard';
import { HelpDialog, type ExampleEntry, type ShortcutRow } from '../dialogs/HelpDialog';
import { UpdateDialog } from '../dialogs/UpdateDialog';
import { checkForUpdate, parseUpdateSettings, UPDATE_SETTINGS_FILE } from '../app/update-check';
import { APP_VERSION } from '../app/project-session';
import { SearchDialog } from '../dialogs/SearchDialog';
import { RecentDialog } from '../dialogs/RecentDialog';
import { RecoveryDialog } from '../dialogs/RecoveryDialog';
import { useDiagnostics } from '../panels/use-diagnostics';
import { PlanPanel } from '../panels/PlanPanel';
import { SketchPanel } from '../panels/SketchPanel';
import { RenderPanel } from '../panels/RenderPanel';
import { ToolBar } from '../tools/ToolBar';
import { ToolManager } from '../tools/tool-manager';
import { useScenePartsSync, useSiteSync } from '../viewport/use-scene-parts';
import { ContextMenuHost } from './ContextMenuHost';
import { ViewportBridge, ViewportPanel } from '../viewport/ViewportPanel';
import { useKeymap } from './use-keymap';
import { useLayout } from './use-layout';

const DRAWER_TABS_HEIGHT = 32;
const SPLITTER = 6;

/** The application window: menus, panels you can resize and collapse, tabs, and the status bar. */
export function Shell() {
  const platform = usePlatform();
  const controller = useApp();
  const app = useAppState();
  const { layout, update, ready } = useLayout(platform);
  const { keymap, warnings } = useKeymap(platform);

  const [workspaceRef, size] = useElementSize();
  const bridge = useMemo(() => new ViewportBridge(controller), [controller]);
  const tools = useMemo(() => new ToolManager(controller, bridge.partsById), [controller, bridge]);
  useEffect(() => {
    bridge.setTools(tools);
    tools.groundPoint = (z) => bridge.groundPoint(z);
    return () => {
      tools.groundPoint = null;
      bridge.dispose();
    };
  }, [bridge, tools]);
  const commandLine = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    // a digit typed in the viewport starts the command line
    bridge.onTyped = (key) => {
      const el = commandLine.current;
      if (!el) return;
      el.focus();
      el.value += key;
    };
    bridge.onFocusEntry = () => {
      const el = commandLine.current;
      if (!el) return false;
      el.focus();
      el.select();
      return true;
    };
    return () => {
      bridge.onTyped = null;
      bridge.onFocusEntry = null;
    };
  }, [bridge]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('testhooks'))
      Object.assign(window, { __homecadView: bridge, __homecadTools: tools });
  }, [bridge, tools]);
  useScenePartsSync(app.doc, bridge);
  useSiteSync(app.doc, bridge);
  const problems = useDiagnostics();
  const bottomTabs = useMemo(
    () =>
      BOTTOM_TAB_DEFS.map((t) =>
        t.id === 'problems' && problems.length > 0
          ? { ...t, label: `Problems (${problems.length})` }
          : t,
      ),
    [problems.length],
  );
  const [dialog, setDialog] = useState<
    | 'new'
    | 'recent'
    | 'search'
    | 'updates'
    | 'help'
    | 'help:examples'
    | 'help:shortcuts'
    | 'tour'
    | 'recovery'
    | null
  >(null);
  const [recoveryDismissed, setRecoveryDismissed] = useState(false);
  useEffect(() => controller.guardWindowClose(), [controller]);
  useEffect(
    () =>
      controller.onProjectLoaded((doc) =>
        bridge.frameNewProject(
          Object.keys(doc.assemblies).length + Object.keys(doc.parts).length > 0,
        ),
      ),
    [controller, bridge],
  );
  // a project double-clicked in the file manager: open it at start, and again whenever the OS hands us another
  useEffect(() => {
    let cancelled = false;
    void platform.launchFile?.().then((f) => {
      if (f && !cancelled) void controller.openLaunched(f);
    });
    const off = platform.onOpenFile?.((f) => void controller.openLaunched(f));
    return () => {
      cancelled = true;
      off?.();
    };
  }, [platform, controller]);
  const [renameRequest, setRenameRequest] = useState(0);

  // update checking: only when asked for, or when the person has chosen to check at start
  const [checkOnStart, setCheckOnStart] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void platform
      .readAppFile(UPDATE_SETTINGS_FILE)
      .then((b) => (b ? new TextDecoder().decode(b) : null))
      .catch(() => null)
      .then(async (text) => {
        const on = parseUpdateSettings(text).checkOnStart;
        if (cancelled) return;
        setCheckOnStart(on);
        if (!on) return;
        const r = await checkForUpdate(APP_VERSION);
        if (!cancelled && r.kind === 'available')
          controller.notify('info', `HomeCAD ${r.version} is available: Help → Check for Updates`);
      });
    return () => {
      cancelled = true;
    };
  }, [platform, controller]);
  const chooseCheckOnStart = (on: boolean): void => {
    setCheckOnStart(on);
    void platform
      .writeAppFile(
        UPDATE_SETTINGS_FILE,
        new TextEncoder().encode(JSON.stringify({ checkOnStart: on })),
      )
      .catch(() => undefined);
  };

  const ctx: ActionContext = useMemo(() => ({ app, layout }), [app, layout]);
  const menuModel = useMemo(() => buildMenuModel(ctx, keymap, IS_MAC), [ctx, keymap]);

  const deps: ActionDeps = useMemo(
    () => ({
      app: controller,
      layout: { update },
      viewport: bridge,
      tools,
      showDialog: setDialog,
      focusProjectName: () => setRenameRequest((n) => n + 1),
    }),
    [controller, update, bridge, tools],
  );
  const depsRef = useRef(deps);
  const ctxRef = useRef(ctx);
  useEffect(() => {
    depsRef.current = deps;
    ctxRef.current = ctx;
  });
  // A shortcut may reach us twice on the desktop: through the native menu's accelerator and as a key event. Either may be the only
  // one (the native accelerators do not always fire while the page has focus), so both are handled, and an action asked for twice
  // within a few milliseconds runs once.
  const lastRun = useRef<{ id: string; at: number; from: 'key' | 'menu' }>({
    id: '',
    at: 0,
    from: 'key',
  });
  const runFrom = useCallback((id: string, from: 'key' | 'menu') => {
    const now = performance.now();
    const last = lastRun.current;
    // only the two routes are told apart: the same route asking again (a key pressed twice) is a real second request
    if (last.id === id && last.from !== from && now - last.at < 80) return;
    lastRun.current = { id, at: now, from };
    void runAction(id, depsRef.current);
  }, []);
  const run = useCallback((id: string) => runFrom(id, 'menu'), [runFrom]);

  // ── help ──
  const [examples, setExamples] = useState<readonly ExampleEntry[] | 'loading' | 'unavailable'>(
    'loading',
  );
  useEffect(() => {
    if (dialog === null || !dialog.startsWith('help') || Array.isArray(examples)) return;
    let cancelled = false;
    void fetch(`${import.meta.env.BASE_URL}examples/index.json`)
      .then((r) =>
        r.ok ? (r.json() as Promise<ExampleEntry[]>) : Promise.reject(new Error('no list')),
      )
      .then((list) => !cancelled && setExamples(list))
      .catch(() => !cancelled && setExamples('unavailable'));
    return () => {
      cancelled = true;
    };
  }, [dialog, examples]);
  const shortcutRows = useMemo<ShortcutRow[]>(() => {
    const rows: ShortcutRow[] = [];
    for (const a of ACTIONS) {
      const first = keymap.byAction.get(a.id)?.[0];
      if (first)
        rows.push({ title: a.title(ctx), keys: formatShortcut(first, IS_MAC), menu: a.menu });
    }
    return rows;
  }, [ctx, keymap]);
  const openExample = (file: string): void => {
    setDialog(null);
    void fetch(`${import.meta.env.BASE_URL}examples/${file}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
      .then((b) => controller.openExample(file, new Uint8Array(b)))
      .catch((e: unknown) =>
        controller.notify(
          'error',
          `Could not open the example: ${e instanceof Error ? e.message : String(e)}`,
        ),
      );
  };

  // ── search palette ──
  const resolver = useMemo(() => resolverForProject(app.doc), [app.doc]);
  const searchEntriesAll = useMemo(() => {
    const commands: SearchEntry[] = ACTIONS.filter((a) => a.id !== 'edit.search').map((a) => {
      const first = keymap.byAction.get(a.id)?.[0];
      return {
        key: `action:${a.id}`,
        group: 'Commands' as const,
        title: a.title(ctx),
        detail: first ? formatShortcut(first, IS_MAC) : a.menu,
        target: { type: 'action' as const, id: a.id },
        disabled: !isEnabled(a, ctx),
      };
    });
    return [...commands, ...builderEntries(), ...projectEntries(app.doc)];
  }, [ctx, keymap, app.doc]);
  const searchFor = useCallback(
    (q: string) => searchEntries(searchEntriesAll, q),
    [searchEntriesAll],
  );
  const catalogFor = useCallback(
    (q: string): SearchEntry[] =>
      resolver.search(q, {}, 8).map((i) => ({
        key: `catalog:${i.id}`,
        group: 'Catalog' as const,
        title: i.name,
        detail: 'place this',
        target: { type: 'catalog' as const, id: i.id },
      })),
    [resolver],
  );
  const chooseResult = (e: SearchEntry): void => {
    setDialog(null);
    const t = e.target;
    if (t.type === 'action') run(t.id);
    else if (t.type === 'tool') tools.activate(t.id);
    else if (t.type === 'select') controller.selection.select([t.item], 'replace');
    else {
      controller.setActiveCatalogItem(t.id);
      update((s) => setPanelTab(s, 'left', 'catalog'));
      tools.activate('place');
    }
  };

  // ── native menu (Tauri) ──
  const nativeMenu = useRef<Promise<NativeMenuHandle | null> | null>(null);
  const [nativeActive, setNativeActive] = useState(false);
  useEffect(() => {
    if (platform.kind !== 'tauri') return;
    const next = nativeMenu.current
      ? nativeMenu.current.then(async (h) => {
          if (!h) return null;
          try {
            await h.update(menuModel);
            return h;
          } catch {
            return null;
          }
        })
      : installNativeMenu(menuModel, run, IS_MAC);
    nativeMenu.current = next;
    void next.then((h) => setNativeActive(h !== null));
  }, [platform.kind, menuModel, run]);

  // ── keyboard shortcuts ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing) return;
      // while a piece is being placed, R turns it (wherever the focus is), before it can start the Rotate tool
      if (
        (e.key === 'r' || e.key === 'R') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isTypingTarget(e.target as Element | null) &&
        tools.getState().toolId === 'place' &&
        tools.key(e.key)
      ) {
        e.preventDefault();
        return;
      }
      const hit = keymap.bindingFor(e, IS_MAC);
      if (!hit) return;
      // text that is selected on the page (help, a list) is copied as text
      if (hit.action === 'edit.copy' && (window.getSelection()?.toString() ?? '') !== '') return;
      const typing = isTypingTarget(e.target as Element | null);
      // While typing, plain keys belong to the text field, and undo/redo to its own text history.
      if (
        typing &&
        (!(e.ctrlKey || e.metaKey) ||
          hit.action === 'edit.undo' ||
          hit.action === 'edit.redo' ||
          hit.action === 'edit.copy' ||
          hit.action === 'edit.paste' ||
          hit.action === 'edit.duplicate')
      )
        return;
      e.preventDefault();
      const def = ACTIONS.find((a) => a.id === hit.action);
      if (def && !isEnabled(def, ctxRef.current)) return;
      runFrom(hit.action, 'key');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keymap, runFrom, tools]);

  // ── copy and paste of objects, when they arrive as clipboard events (the desktop menu's Copy and Paste) ──
  useEffect(() => {
    const onClip = (e: ClipboardEvent): void => {
      if (e.defaultPrevented || isTypingTarget(e.target as Element | null)) return;
      if (e.type === 'copy' && (window.getSelection()?.toString() ?? '') !== '') return;
      e.preventDefault();
      runFrom(e.type === 'copy' ? 'edit.copy' : 'edit.paste', 'menu');
    };
    document.addEventListener('copy', onClip);
    document.addEventListener('paste', onClip);
    return () => {
      document.removeEventListener('copy', onClip);
      document.removeEventListener('paste', onClip);
    };
  }, [runFrom]);

  // ── warn before closing the tab with unsaved work (the desktop app asks in its own dialog, P2-08) ──
  useEffect(() => {
    if (platform.kind !== 'browser' || !app.dirty) return;
    const warn = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [platform.kind, app.dirty]);

  // ── information messages fade away; errors stay until dismissed ──
  const noticeId = app.notice?.id;
  const noticeKind = app.notice?.kind;
  useEffect(() => {
    if (noticeId === undefined || noticeKind !== 'info') return;
    const t = setTimeout(() => controller.dismissNotice(), 6000);
    return () => clearTimeout(t);
  }, [noticeId, noticeKind, controller]);

  if (!ready) return <div className="shell shell-loading" aria-busy="true" />;

  // the two vertical handles and the drawer's tab bar take space too
  const fit = fitLayout(layout, {
    width: size.width - 2 * SPLITTER,
    height: size.height - DRAWER_TABS_HEIGHT - SPLITTER,
  });
  const style = {
    '--left': `${fit.left}px`,
    '--right': `${fit.right}px`,
    '--bottom': `${fit.bottom}px`,
  } as CSSProperties;
  const reset = (panel: 'left' | 'right' | 'bottom') => () =>
    update((s) => resizePanel(s, panel, LIMITS[panel].default));

  return (
    <div className="shell" data-testid="shell">
      <ContextMenuHost zoomTo={bridge.zoomToItems} move={() => tools.activate('move')} />
      <header className="topbar">
        {!nativeActive && <MenuBar menus={menuModel} onRun={run} />}
        <ProjectName
          name={app.doc.name}
          dirty={app.dirty}
          editRequest={renameRequest}
          onRename={(n) => controller.rename(n)}
        />
        <span className="undo-redo" role="group" aria-label="Undo and redo">
          <button
            type="button"
            className="icon-btn"
            data-testid="undo-button"
            disabled={!app.canUndo}
            title={app.undoLabel ? `Undo ${app.undoLabel}` : 'Undo'}
            aria-label={app.undoLabel ? `Undo ${app.undoLabel}` : 'Undo'}
            onClick={() => controller.undo()}
          >
            ↶
          </button>
          <button
            type="button"
            className="icon-btn"
            data-testid="redo-button"
            disabled={!app.canRedo}
            title={app.redoLabel ? `Redo ${app.redoLabel}` : 'Redo'}
            aria-label={app.redoLabel ? `Redo ${app.redoLabel}` : 'Redo'}
            onClick={() => controller.redo()}
          >
            ↷
          </button>
        </span>
        <span className="spacer" />
        <span className="runtime" data-testid="runtime">
          {platform.kind === 'tauri' ? 'desktop (Tauri)' : 'web'}
        </span>
      </header>

      <ToolBar tools={tools} commandLine={commandLine} />

      <div className="workspace" ref={workspaceRef} style={style}>
        <div className="main-row">
          <aside
            className="panel panel-left"
            aria-label="Left sidebar"
            data-collapsed={layout.left.collapsed}
            data-testid="panel-left"
          >
            <TabStrip
              label="Left sidebar"
              idPrefix="left"
              tabs={LEFT_TAB_DEFS}
              value={layout.left.tab}
              onSelect={(t) => update((s) => setPanelTab(s, 'left', t))}
            />
            <div
              role="tabpanel"
              id="left-panel"
              aria-labelledby={`left-tab-${layout.left.tab}`}
              className="panel-content"
            >
              <LeftPanel tab={layout.left.tab} app={app} tools={tools} />
            </div>
          </aside>
          <Splitter
            orientation="vertical"
            label="Resize left sidebar"
            testId="splitter-left"
            size={layout.left.size}
            min={LIMITS.left.min}
            max={LIMITS.left.max}
            grow={1}
            collapsed={layout.left.collapsed}
            onResize={(n) => update((s) => resizePanel(s, 'left', n))}
            onToggle={() => update((s) => togglePanel(s, 'left'))}
            onReset={reset('left')}
          />

          <main className="center" aria-label="Workspace">
            <TabStrip
              label="Views"
              idPrefix="center"
              tabs={CENTER_TAB_DEFS}
              value={layout.centerTab}
              onSelect={(t) => update((s) => setCenterTab(s, t))}
            />
            <div
              role="tabpanel"
              id="center-panel"
              aria-labelledby={`center-tab-${layout.centerTab}`}
              className="center-content"
            >
              {layout.centerTab === '3d' ? (
                <>
                  <ViewportPanel bridge={bridge} />
                  {Object.keys(app.doc.assemblies).length + Object.keys(app.doc.parts).length ===
                  0 ? (
                    <StartCard
                      onWalls={() => tools.activate('build-wall')}
                      onDeck={() => tools.activate('build-deck')}
                      onCatalog={() => update((s) => setPanelTab(s, 'left', 'catalog'))}
                      onExamples={() => setDialog('help:examples')}
                      onHelp={() => setDialog('help')}
                      onTemplate={openExample}
                      onTour={() => setDialog('tour')}
                    />
                  ) : null}
                </>
              ) : layout.centerTab === 'render' ? (
                <RenderPanel bridge={bridge} />
              ) : layout.centerTab === 'sketch' ? (
                <SketchPanel bridge={bridge} tools={tools} />
              ) : (
                <PlanPanel bridge={bridge} />
              )}
            </div>
          </main>

          <Splitter
            orientation="vertical"
            label="Resize properties panel"
            testId="splitter-right"
            size={layout.right.size}
            min={LIMITS.right.min}
            max={LIMITS.right.max}
            grow={-1}
            collapsed={layout.right.collapsed}
            onResize={(n) => update((s) => resizePanel(s, 'right', n))}
            onToggle={() => update((s) => togglePanel(s, 'right'))}
            onReset={reset('right')}
          />
          <aside
            className="panel panel-right"
            aria-label="Properties"
            data-collapsed={layout.right.collapsed}
            data-testid="panel-right"
          >
            <TabStrip
              label="Properties"
              idPrefix="right"
              tabs={RIGHT_TAB_DEFS}
              value={layout.right.tab}
              onSelect={(t) => update((s) => setPanelTab(s, 'right', t))}
            />
            <div
              role="tabpanel"
              id="right-panel"
              aria-labelledby={`right-tab-${layout.right.tab}`}
              className="panel-content"
            >
              <RightPanel tab={layout.right.tab} app={app} />
            </div>
          </aside>
        </div>

        <section
          className="drawer"
          aria-label="Bottom drawer"
          data-collapsed={layout.bottom.collapsed}
          data-testid="drawer"
        >
          {!layout.bottom.collapsed && (
            <Splitter
              orientation="horizontal"
              label="Resize bottom drawer"
              testId="splitter-bottom"
              size={layout.bottom.size}
              min={LIMITS.bottom.min}
              max={LIMITS.bottom.max}
              grow={-1}
              collapsed={false}
              onResize={(n) => update((s) => resizePanel(s, 'bottom', n))}
              onToggle={() => update((s) => togglePanel(s, 'bottom'))}
              onReset={reset('bottom')}
            />
          )}
          <div className="drawer-bar">
            <TabStrip
              label="Bottom drawer"
              idPrefix="bottom"
              tabs={bottomTabs}
              value={layout.bottom.tab}
              open={!layout.bottom.collapsed}
              onSelect={(t) =>
                update((s) =>
                  s.bottom.tab === t && !s.bottom.collapsed
                    ? togglePanel(s, 'bottom', true)
                    : setPanelTab(s, 'bottom', t),
                )
              }
            />
            <button
              className="icon-btn"
              aria-label={layout.bottom.collapsed ? 'Show bottom drawer' : 'Hide bottom drawer'}
              aria-expanded={!layout.bottom.collapsed}
              onClick={() => update((s) => togglePanel(s, 'bottom'))}
            >
              {layout.bottom.collapsed ? '▴' : '▾'}
            </button>
          </div>
          {!layout.bottom.collapsed && (
            <div
              role="tabpanel"
              id="bottom-panel"
              aria-labelledby={`bottom-tab-${layout.bottom.tab}`}
              className="drawer-content"
            >
              <BottomPanel tab={layout.bottom.tab} app={app} />
            </div>
          )}
        </section>
      </div>

      <footer className="statusbar">
        {app.notice ? (
          <span
            key={app.notice.id}
            role={app.notice.kind === 'error' ? 'alert' : 'status'}
            data-testid="message"
            className={`notice notice-${app.notice.kind}`}
          >
            {app.notice.text}
            <button
              className="icon-btn"
              aria-label="Dismiss message"
              onClick={() => controller.dismissNotice()}
            >
              ×
            </button>
          </span>
        ) : (
          <span className="muted" role="status" />
        )}
        <span className="spacer" />
        {warnings.length > 0 && (
          <span
            className="warn"
            data-testid="keybinding-warnings"
            title={warnings.map((w) => w.message).join('\n')}
          >
            ⚠ {warnings.length} keybindings.json problem{warnings.length === 1 ? '' : 's'}
          </span>
        )}
        <span data-testid="file-name">{app.file ? app.file.name : 'Not saved yet'}</span>
      </footer>
      {dialog === 'tour' ? <TourDialog onClose={() => setDialog(null)} /> : null}
      {dialog === 'new' ? (
        <NewProjectDialog
          onClose={() => setDialog(null)}
          onCreate={(options) => {
            setDialog(null);
            void controller.newProject(options);
          }}
        />
      ) : null}
      {dialog === 'help' || dialog === 'help:examples' || dialog === 'help:shortcuts' ? (
        <HelpDialog
          initialTopic={
            dialog === 'help:examples'
              ? 'examples'
              : dialog === 'help:shortcuts'
                ? 'shortcuts'
                : undefined
          }
          examples={examples}
          shortcuts={shortcutRows}
          onTryTool={(id) => tools.activate(id)}
          onOpenExample={openExample}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'updates' ? (
        <UpdateDialog
          checkOnStart={checkOnStart}
          onCheckOnStart={chooseCheckOnStart}
          onOpen={(url) =>
            void platform
              .openExternal(url)
              .catch((e: unknown) =>
                controller.notify('error', e instanceof Error ? e.message : String(e)),
              )
          }
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'search' ? (
        <SearchDialog
          entries={searchFor}
          moreFor={catalogFor}
          onClose={() => setDialog(null)}
          onChoose={chooseResult}
        />
      ) : null}
      {dialog === 'recent' ? (
        <RecentDialog
          recents={app.recents}
          onClose={() => setDialog(null)}
          onOpen={(ref) => {
            setDialog(null);
            void controller.openRecent(ref);
          }}
        />
      ) : null}
      {(dialog === null && !recoveryDismissed && app.recoverable.length > 0) ||
      (dialog === 'recovery' && app.recoverable.length > 0) ? (
        <RecoveryDialog
          entries={app.recoverable}
          onClose={() => {
            setRecoveryDismissed(true);
            setDialog(null);
          }}
          onRecover={(id) => void controller.recover(id)}
          onDiscard={(id) => void controller.discardRecovery(id)}
        />
      ) : null}
    </div>
  );
}

export { DEFAULT_LAYOUT };
