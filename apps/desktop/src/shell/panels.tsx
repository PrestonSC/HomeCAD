import type { AppSnapshot } from '../app/app-controller';
import type { BottomTab, CenterTab, LeftTab, RightTab } from './layout';
import type { TabDef } from './TabStrip';

export const LEFT_TAB_DEFS: readonly TabDef<LeftTab>[] = [
  { id: 'project', label: 'Project' },
  { id: 'catalog', label: 'Catalog' },
  { id: 'layers', label: 'Layers' },
  { id: 'views', label: 'Views' },
];
export const RIGHT_TAB_DEFS: readonly TabDef<RightTab>[] = [
  { id: 'properties', label: 'Properties' },
];
export const BOTTOM_TAB_DEFS: readonly TabDef<BottomTab>[] = [
  { id: 'materials', label: 'Material List' },
  { id: 'cutlist', label: 'Cut List' },
  { id: 'problems', label: 'Problems' },
  { id: 'history', label: 'History' },
];
export const CENTER_TAB_DEFS: readonly TabDef<CenterTab>[] = [
  { id: '3d', label: '3D' },
  { id: 'plan', label: 'Plan' },
];

const Soon = ({ what, task }: { readonly what: string; readonly task: string }) => (
  <div className="soon">
    <strong>{what}</strong>
    <span>Coming in {task}</span>
  </div>
);

const count = (o: object): number => Object.keys(o).length;

/** Placeholder contents: each real panel replaces one of these in its own task. */
export function LeftPanel({ tab, app }: { readonly tab: LeftTab; readonly app: AppSnapshot }) {
  switch (tab) {
    case 'project': {
      const d = app.doc;
      return (
        <div className="panel-body" data-testid="panel-project">
          <h3>{d.name}</h3>
          <dl className="facts">
            <dt>Structures</dt>
            <dd>{count(d.structures)}</dd>
            <dt>Assemblies</dt>
            <dd>{count(d.assemblies)}</dd>
            <dt>Parts</dt>
            <dd>{count(d.parts)}</dd>
            <dt>Phases</dt>
            <dd>{d.phases.map((p) => p.name).join(', ')}</dd>
          </dl>
          <Soon what="Project tree" task="P2-07" />
        </div>
      );
    }
    case 'catalog':
      return <Soon what="Catalog browser" task="P3-06" />;
    case 'layers':
      return <Soon what="Layers" task="P2-07" />;
    case 'views':
      return <Soon what="Saved views" task="P2-04" />;
  }
}

export function RightPanel({ app }: { readonly tab: RightTab; readonly app: AppSnapshot }) {
  return (
    <div className="panel-body" data-testid="panel-properties">
      <p className="muted">Nothing selected.</p>
      <p className="muted">{app.file ? `File: ${app.file.name}` : 'Not saved yet'}</p>
      <Soon what="Properties" task="P2-07" />
    </div>
  );
}

export function BottomPanel({ tab, app }: { readonly tab: BottomTab; readonly app: AppSnapshot }) {
  switch (tab) {
    case 'materials':
      return <Soon what="Material list" task="P4-05" />;
    case 'cutlist':
      return <Soon what="Cut list" task="P4-06" />;
    case 'problems':
      return <Soon what="Problems" task="P2-11" />;
    case 'history':
      return (
        <div className="panel-body" data-testid="panel-history">
          <p className="muted">
            {app.undoLabel ? `Next undo: ${app.undoLabel}` : 'Nothing to undo.'}
          </p>
          <p className="muted">
            {app.redoLabel ? `Next redo: ${app.redoLabel}` : 'Nothing to redo.'}
          </p>
          <Soon what="History list" task="P2-11" />
        </div>
      );
  }
}

export function Center({ tab }: { readonly tab: CenterTab }) {
  return (
    <div className="viewport-placeholder" data-testid="viewport-placeholder">
      <strong>{tab === '3d' ? '3D viewport' : 'Plan view'}</strong>
      <span>Coming in {tab === '3d' ? 'P2-04' : 'P2-09'}</span>
    </div>
  );
}
