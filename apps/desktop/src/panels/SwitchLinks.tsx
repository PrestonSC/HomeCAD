import type { Assembly, ProjectDocument } from '@homecad/core';
import { controlsOf } from '../app/utilities';

/** For a switch box: the lights it turns on. For a light: the switch that controls it. Read from how they are wired. */
export function SwitchLinks({
  assembly,
  doc,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
}) {
  const { controls, switchedBy } = controlsOf(doc);
  const name = (id: string): string => doc.assemblies[id]?.name ?? 'something';
  const lights = controls.get(assembly.id);
  const by = switchedBy.get(assembly.id);
  if (lights === undefined && by === undefined) return null;
  return (
    <p className="muted" data-testid="switch-links">
      {lights !== undefined
        ? lights.length === 0
          ? 'This switch does not control a light yet: select it and the light, then wire them together.'
          : `Controls: ${lights.map(name).join(', ')}.`
        : by !== undefined && by.length === 0
          ? 'No switch: this light is on whenever its circuit is.'
          : `Switched by: ${(by ?? []).map(name).join(', ')}.`}
    </p>
  );
}
