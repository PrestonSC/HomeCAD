import type { AssemblyDefinition } from './types';

export class AssemblyRegistry {
  private readonly defs = new Map<string, AssemblyDefinition>();

  register<P>(definition: AssemblyDefinition<P>): this {
    if (this.defs.has(definition.type))
      throw new Error(`An assembly type '${definition.type}' is already registered`);
    this.defs.set(definition.type, definition as AssemblyDefinition);
    return this;
  }

  get(type: string): AssemblyDefinition | undefined {
    return this.defs.get(type);
  }

  has(type: string): boolean {
    return this.defs.has(type);
  }

  types(): string[] {
    return [...this.defs.keys()].sort();
  }
}
