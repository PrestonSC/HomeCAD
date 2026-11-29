/**
 * Deterministic JSON: object keys sorted, 2-space indent, trailing newline. Same document in, same bytes out,
 * so `project.json` diffs cleanly in git when a `.hcad` is unzipped. `undefined` properties are omitted;
 * non-finite numbers are a programmer error (the schema already rejects them).
 */
export function stableStringify(value: unknown, indent = 2): string {
  return `${render(value, indent, 0)}\n`;
}

function render(v: unknown, indent: number, depth: number): string {
  if (v === null) return 'null';
  switch (typeof v) {
    case 'string':
      return JSON.stringify(v);
    case 'boolean':
      return v ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(v)) throw new Error(`Cannot serialize non-finite number ${v}`);
      return JSON.stringify(v);
    case 'object': {
      const pad = ' '.repeat(indent * (depth + 1));
      const end = ' '.repeat(indent * depth);
      if (Array.isArray(v)) {
        if (v.length === 0) return '[]';
        return `[\n${v.map((x) => pad + render(x === undefined ? null : x, indent, depth + 1)).join(',\n')}\n${end}]`;
      }
      const entries = Object.entries(v as Record<string, unknown>)
        .filter(([, x]) => x !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      if (entries.length === 0) return '{}';
      return `{\n${entries.map(([k, x]) => `${pad}${JSON.stringify(k)}: ${render(x, indent, depth + 1)}`).join(',\n')}\n${end}}`;
    }
    default:
      throw new Error(`Cannot serialize ${typeof v}`);
  }
}
