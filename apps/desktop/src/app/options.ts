import type { Command } from '@homecad/core';

/** New assemblies and parts made while working inside a design option belong to it. Other commands pass through untouched. */
export function inOption(
  commands: readonly Command[],
  optionId: string | null,
): readonly Command[] {
  if (!optionId) return commands;
  return commands.map((c) => {
    const p = c.payload as { assembly?: object; part?: object } | undefined;
    if (c.type === 'assembly.create' && p?.assembly)
      return { ...c, payload: { ...p, assembly: { ...p.assembly, optionId } } };
    if (c.type === 'part.create' && p?.part)
      return { ...c, payload: { ...p, part: { ...p.part, optionId } } };
    return c;
  });
}
