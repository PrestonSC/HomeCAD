import type { Command, ProjectDocument } from '@homecad/core';

/** Commands that change the shape or place of something that already stands, and the field that names it. */
const EDITS: Readonly<Record<string, 'part' | 'assembly'>> = {
  'part.place': 'part',
  'part.update': 'part',
  'part.delete': 'part',
  'assembly.place': 'assembly',
  'assembly.update': 'assembly',
  'assembly.updateParams': 'assembly',
  'assembly.setOverride': 'assembly',
  'assembly.setRelations': 'assembly',
  'assembly.delete': 'assembly',
};

/**
 * Remodelling rule (remodel-phasing-and-options.md §1): when the phase being worked in is not Existing, the construction that
 * is already there cannot be edited unless the person says so. Returns the message that refuses `command`, or `null`.
 * Demolishing, restoring and everything about options are always allowed.
 */
export function existingLock(
  command: Command,
  doc: ProjectDocument,
  editExisting: boolean,
): string | null {
  if (editExisting) return null;
  const kind = EDITS[command.type];
  if (!kind) return null;
  const current = doc.phases.find((p) => p.id === doc.settings.currentPhaseId);
  if (!current || current.kind === 'existing') return null;
  const id = (command.payload as { id?: string } | undefined)?.id;
  if (!id) return null;
  const entity = kind === 'part' ? doc.parts[id] : doc.assemblies[id];
  if (!entity) return null;
  const made = doc.phases.find((p) => p.id === entity.phaseCreatedId);
  if (made?.kind !== 'existing') return null;
  const name =
    kind === 'assembly' ? (doc.assemblies[id]?.name ?? doc.assemblies[id]?.type) : 'this part';
  return `${name ?? 'This'} is existing construction. Tick “Edit existing” in the Phases panel to change it, or demolish it.`;
}
