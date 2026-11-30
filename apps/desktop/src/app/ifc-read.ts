import type { IfcElement } from './ifc-massing';

export interface IfcRead {
  readonly elements: IfcElement[];
  /** Other kinds of element in the file, by IFC name, that HomeCAD does not import. */
  readonly ignored: Record<string, number>;
}

/**
 * Reads the walls and slabs of an IFC file with web-ifc (WebAssembly, loaded only now). Positions come back in metres with the
 * model's own placement applied; web-ifc hands them over Y-up, so they are turned back to the Z-up of the file.
 */
export async function readIfc(
  bytes: Uint8Array,
  locateWasm?: (name: string) => string,
): Promise<IfcRead> {
  const ifc = await import('web-ifc');
  const api = new ifc.IfcAPI();
  await api.Init(locateWasm ? (name, prefix) => locateWasm(name) ?? prefix + name : undefined);
  const model = api.OpenModel(bytes);
  try {
    const wanted = new Map<number, 'wall' | 'slab'>([
      [ifc.IFCWALL, 'wall'],
      [ifc.IFCWALLSTANDARDCASE, 'wall'],
      [ifc.IFCSLAB, 'slab'],
    ]);
    const elements: IfcElement[] = [];
    const ignored: Record<string, number> = {};
    api.StreamAllMeshes(model, (mesh) => {
      const type = api.GetLineType(model, mesh.expressID);
      const kind = wanted.get(type);
      if (!kind) {
        const name = api.GetNameFromTypeCode(type);
        ignored[name] = (ignored[name] ?? 0) + 1;
        return;
      }
      const out: number[] = [];
      for (let i = 0; i < mesh.geometries.size(); i++) {
        const placed = mesh.geometries.get(i);
        const g = api.GetGeometry(model, placed.geometryExpressID);
        const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
        const m = placed.flatTransformation;
        for (let k = 0; k + 5 < v.length; k += 6) {
          const x = v[k]!;
          const y = v[k + 1]!;
          const z = v[k + 2]!;
          const wx = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
          const wy = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
          const wz = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
          out.push(wx, -wz, wy); // Y-up back to Z-up
        }
        g.delete();
      }
      let name = '';
      try {
        const line = api.GetLine(model, mesh.expressID) as { Name?: { value?: string } };
        name = line.Name?.value ?? '';
      } catch {
        // an element with no readable name keeps a generated one
      }
      elements.push({ kind, name, points: Float64Array.from(out) });
    });
    return { elements, ignored };
  } finally {
    api.CloseModel(model);
  }
}
