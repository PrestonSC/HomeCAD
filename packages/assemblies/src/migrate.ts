import type { Assembly } from '@homecad/core';
import type { AssemblyDefinition } from './types';

/** The params at the generator's current version: each migration turns version `n` into `n + 1`. */
export function migrateParams(
  def: Pick<AssemblyDefinition, 'version' | 'migrations' | 'type'>,
  assembly: Pick<Assembly, 'params' | 'typeVersion'>,
): Record<string, unknown> {
  if (assembly.typeVersion > def.version)
    throw new Error(
      `This ${def.type} was made by a newer version of HomeCAD (v${assembly.typeVersion}; this one knows v${def.version})`,
    );
  let params = assembly.params;
  for (let v = assembly.typeVersion; v < def.version; v++) {
    const step = def.migrations.find((m) => m.from === v);
    if (!step) throw new Error(`No migration for ${def.type} from v${v} to v${v + 1}`);
    params = step.migrate(params);
  }
  return params;
}
