import { useApp, useAppState } from '../app/app-context';
import type { AppSnapshot } from '../app/app-controller';
import type { BottomTab, CenterTab, LeftTab, RightTab } from './layout';
import { ComponentsPanel } from '../panels/ComponentsPanel';
import type { ToolManager } from '../tools/tool-manager';
import { CutListPanel } from '../panels/CutListPanel';
import { MaterialListPanel } from '../panels/MaterialListPanel';
import { CatalogPanel } from '../panels/CatalogPanel';
import { HistoryPanel } from '../panels/HistoryPanel';
import { ProblemsPanel } from '../panels/ProblemsPanel';
import { LayersPanel } from '../panels/LayersPanel';
import { PhasesPanel } from '../panels/PhasesPanel';
import { OptionsPanel } from '../panels/OptionsPanel';
import { ViewsPanel } from '../panels/ViewsPanel';
import { SitePanel } from '../panels/SitePanel';
import { LevelsPanel } from '../panels/LevelsPanel';
import { ProjectTree } from '../panels/ProjectTree';
import { PropertiesPanel } from '../panels/PropertiesPanel';
import type { TabDef } from './TabStrip';

export const LEFT_TAB_DEFS: readonly TabDef<LeftTab>[] = [
  { id: 'project', label: 'Project' },
  { id: 'catalog', label: 'Catalog' },
  { id: 'layers', label: 'Layers' },
  { id: 'site', label: 'Site' },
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
  { id: 'sketch', label: 'Sketch' },
  { id: 'render', label: 'Render' },
];

const count = (o: object): number => Object.keys(o).length;

/** Every part in the project: placed by hand, and built by assemblies (the engine's count, so it matches what is drawn and bought). */
function PartCount() {
  const app = useApp();
  const { doc } = useAppState();
  void doc; // re-render when the project changes
  return <>{app.parts().parts.length}</>;
}

/** Placeholder contents: each real panel replaces one of these in its own task. */
export function LeftPanel({
  tab,
  app,
  tools,
}: {
  readonly tab: LeftTab;
  readonly app: AppSnapshot;
  readonly tools: ToolManager;
}) {
  switch (tab) {
    case 'project': {
      const d = app.doc;
      return (
        <div className="panel-body" data-testid="panel-project">
          <header className="project-head" data-testid="project-head">
            <h3>{d.name}</h3>
            <ul className="project-stats" aria-label="Project summary">
              <li>
                <strong>{count(d.assemblies)}</strong> assemblies
              </li>
              <li>
                <strong>
                  <PartCount />
                </strong>{' '}
                parts
              </li>
              <li className="project-phase" title="The phase new work is added to">
                {d.phases.find((p) => p.id === d.settings.currentPhaseId)?.name ??
                  d.phases[0]?.name}
              </li>
            </ul>
          </header>
          <ProjectTree />
          <PhasesPanel />
          <OptionsPanel />
          <LevelsPanel />
          <ComponentsPanel tools={tools} />
        </div>
      );
    }
    case 'catalog':
      return <CatalogPanel />;
    case 'layers':
      return <LayersPanel />;
    case 'site':
      return <SitePanel tools={tools} />;
    case 'views':
      return <ViewsPanel tools={tools} />;
  }
}

export function RightPanel(_props: { readonly tab: RightTab; readonly app: AppSnapshot }) {
  return <PropertiesPanel />;
}

export function BottomPanel({ tab }: { readonly tab: BottomTab; readonly app: AppSnapshot }) {
  switch (tab) {
    case 'materials':
      return <MaterialListPanel />;
    case 'cutlist':
      return <CutListPanel />;
    case 'problems':
      return <ProblemsPanel />;
    case 'history':
      return <HistoryPanel />;
  }
}
