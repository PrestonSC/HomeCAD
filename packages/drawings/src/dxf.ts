import type { Drawing2D } from './model';

const num = (n: number): string => (Math.round(n * 1e4) / 1e4).toString();
const layerName = (id: string): string => id.replace(/[^A-Za-z0-9_$-]/g, '_').toUpperCase() || '0';

/**
 * ASCII DXF (AutoCAD R12, readable by nearly every CAD program). Units are the drawing's own (millimetres); a drawing in
 * model space is written 1:1, a sheet page in paper millimetres likewise. Each drawing layer becomes a DXF layer.
 * Fills and hatches are not written: DXF carries outlines and text.
 */
export function renderDxf(d: Drawing2D): string {
  const out: string[] = [];
  const pair = (code: number, value: string | number): void => {
    out.push(String(code), typeof value === 'number' ? num(value) : value);
  };
  const layers = [...new Set(d.layers.map((l) => layerName(l.id)))];
  pair(0, 'SECTION');
  pair(2, 'HEADER');
  pair(9, '$ACADVER');
  pair(1, 'AC1009');
  pair(9, '$EXTMIN');
  pair(10, d.bounds.x0);
  pair(20, d.bounds.y0);
  pair(9, '$EXTMAX');
  pair(10, d.bounds.x1);
  pair(20, d.bounds.y1);
  pair(0, 'ENDSEC');
  pair(0, 'SECTION');
  pair(2, 'TABLES');
  pair(0, 'TABLE');
  pair(2, 'LAYER');
  pair(70, layers.length);
  for (const l of layers) {
    pair(0, 'LAYER');
    pair(2, l);
    pair(70, 0);
    pair(62, 7);
    pair(6, 'CONTINUOUS');
  }
  pair(0, 'ENDTAB');
  pair(0, 'ENDSEC');
  pair(0, 'SECTION');
  pair(2, 'ENTITIES');
  for (const layer of d.layers) {
    const name = layerName(layer.id);
    for (const it of layer.items) {
      if (it.t === 'text') {
        pair(0, 'TEXT');
        pair(8, name);
        pair(10, it.at.x);
        pair(20, it.at.y);
        pair(30, 0);
        pair(40, it.size);
        pair(1, it.text);
        pair(50, (it.rotation * 180) / Math.PI);
        const h = it.anchor === 'start' ? 0 : it.anchor === 'middle' ? 1 : 2;
        pair(72, h);
        if (h !== 0) {
          pair(11, it.at.x);
          pair(21, it.at.y);
          pair(31, 0);
        }
        continue;
      }
      if (it.pts.length < 2) continue;
      pair(0, 'POLYLINE');
      pair(8, name);
      pair(66, 1);
      pair(70, it.closed ? 1 : 0);
      for (const p of it.pts) {
        pair(0, 'VERTEX');
        pair(8, name);
        pair(10, p.x);
        pair(20, p.y);
        pair(30, 0);
      }
      pair(0, 'SEQEND');
      pair(8, name);
    }
  }
  pair(0, 'ENDSEC');
  pair(0, 'EOF');
  return out.join('\n') + '\n';
}
