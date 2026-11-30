import { type DrawItem, type Drawing2D, type Vec2 } from './model';
import { DASH, HATCHES, lineWeight } from './styles';

export interface SvgOptions {
  /** Drawing scale as a fraction: 1/48 for 1/4" = 1'. Decides line weights and text size on paper. */
  readonly scale: number;
  /** Pixels (CSS) per millimetre of paper. Default 96 / 25.4 (a screen at 100%). */
  readonly pxPerPaperMm?: number;
  /** Margin around the drawing in model millimetres. */
  readonly margin?: number;
  /** Draw hatches as patterns (true) or flat tints (false: smaller files). */
  readonly hatches?: boolean;
}

const f = (n: number): string => {
  const r = Math.round(n * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString();
};

/** Renders a drawing as SVG text. The output depends only on the input (stable key order, 2 decimals), so tests can compare it. */
export function renderSvg(d: Drawing2D, o: SvgOptions): string {
  const px = o.pxPerPaperMm ?? 96 / 25.4;
  const m = o.margin ?? 0;
  const { x0, y0, x1, y1 } = d.bounds;
  const w = x1 - x0 + 2 * m;
  const h = y1 - y0 + 2 * m;
  // model mm → paper mm → px:  paper = model * scale; one SVG user unit is one model mm
  const pxPerModel = px * o.scale;
  const X = (p: Vec2): number => p.x - x0 + m;
  const Y = (p: Vec2): number => y1 + m - p.y;
  const stroke = ({
    cls,
    weight,
  }: NonNullable<Extract<DrawItem, { t: 'poly' }>['stroke']>): string => {
    const wmm = (weight ?? lineWeight(cls, o.scale)) / o.scale; // paper mm → model mm
    const dash = DASH[cls];
    const dashed = dash
      ? ` stroke-dasharray="${dash
          .split(' ')
          .map((v) => f(Number(v) / o.scale))
          .join(' ')}"`
      : '';
    return ` stroke="#000" stroke-width="${f(wmm)}" stroke-linejoin="round"${dashed}`;
  };

  const used = new Set<string>();
  const body: string[] = [];
  for (const layer of d.layers) {
    const items = [...layer.items].sort((a, b) => zOf(a) - zOf(b));
    body.push(`<g id="${layer.id}">`);
    for (const it of items) {
      if (it.t === 'text') {
        const size = it.size;
        const rot = it.rotation
          ? ` transform="rotate(${f((-it.rotation * 180) / Math.PI)} ${f(X(it.at))} ${f(Y(it.at))})"`
          : '';
        body.push(
          `<text x="${f(X(it.at))}" y="${f(Y(it.at))}" font-size="${f(size)}" text-anchor="${it.anchor}" font-family="sans-serif"${it.color ? ` fill="${it.color}"` : ''}${rot}>${esc(it.text)}</text>`,
        );
        continue;
      }
      const dAttr =
        it.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${f(X(p))} ${f(Y(p))}`).join('') +
        (it.closed ? 'Z' : '');
      let fill = ' fill="none"';
      if (it.hatch && it.closed) {
        const hd = HATCHES[it.hatch];
        if (hd && o.hatches !== false && hd.spacing > 0) {
          used.add(it.hatch);
          fill = ` fill="url(#h-${it.hatch})"`;
        } else if (hd) fill = ` fill="${hd.tint}"`;
      } else if (it.fill && it.fill.color !== 'none') fill = ` fill="${it.fill.color}"`;
      const ref = it.ref ? ` data-ref="${esc(it.ref)}"` : '';
      body.push(
        `<path d="${dAttr}"${fill}${it.stroke ? stroke(it.stroke) : ' stroke="none"'}${ref}/>`,
      );
    }
    body.push('</g>');
  }

  const defs = [...used]
    .sort()
    .map((id) => {
      const hd = HATCHES[id]!;
      const s = hd.spacing / o.scale; // paper mm → model mm
      return `<pattern id="h-${id}" width="${f(s)}" height="${f(s)}" patternUnits="userSpaceOnUse" patternTransform="rotate(${hd.angle})"><rect width="${f(s)}" height="${f(s)}" fill="${hd.tint}"/><path d="M0 0V${f(s)}" stroke="#000" stroke-width="${f(0.08 / o.scale)}"/>${hd.cross !== undefined ? `<path d="M0 0H${f(s)}" stroke="#000" stroke-width="${f(0.08 / o.scale)}"/>` : ''}</pattern>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${f(h)}" width="${f(w * pxPerModel)}" height="${f(h * pxPerModel)}">${defs ? `<defs>${defs}</defs>` : ''}${body.join('')}</svg>`;
}

const zOf = (i: DrawItem): number => (i.t === 'poly' ? i.zOrder : 1e9);
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
