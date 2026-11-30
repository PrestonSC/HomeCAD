import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { DrawItem, Drawing2D } from './model';
import { DASH, HATCHES } from './styles';
import type { SheetPage } from './sheet';

/** PDF points per millimetre. */
export const PT_PER_MM = 72 / 25.4;

const colour = (css: string): ReturnType<typeof rgb> => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(css);
  if (!m) return rgb(0, 0, 0);
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return rgb(
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  );
};

/** Helvetica covers Latin-1 only; anything else would make the writer throw. */
const latin1 = (s: string): string =>
  [...s].map((c) => (c.charCodeAt(0) <= 0xff ? c : '?')).join('');

/**
 * Vector PDF, one page per sheet, page size and every coordinate in true paper millimetres (a 100 mm line is 283.46 points),
 * so it prints at scale at 100 %. Hatches print as their flat tint.
 */
export async function renderPdf(
  pages: readonly SheetPage[],
  title = 'HomeCAD drawings',
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator('HomeCAD');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const pg of pages) {
    const page = pdf.addPage([pg.width * PT_PER_MM, pg.height * PT_PER_MM]);
    drawOn(page, pg.drawing, font);
  }
  return pdf.save();
}

function drawOn(
  page: ReturnType<PDFDocument['addPage']>,
  d: Drawing2D,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
): void {
  for (const layer of d.layers) {
    const items = [...layer.items].sort(
      (a, b) => (a.t === 'poly' ? a.zOrder : 1e9) - (b.t === 'poly' ? b.zOrder : 1e9),
    );
    for (const it of items) item(page, it, font);
  }
}

function item(
  page: ReturnType<PDFDocument['addPage']>,
  it: DrawItem,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
): void {
  if (it.t === 'text') {
    const size = it.size * PT_PER_MM;
    const text = latin1(it.text);
    const w = font.widthOfTextAtSize(text, size);
    const shift = it.anchor === 'middle' ? -w / 2 : it.anchor === 'end' ? -w : 0;
    const ox = Math.cos(it.rotation) * shift;
    const oy = Math.sin(it.rotation) * shift;
    page.drawText(text, {
      x: it.at.x * PT_PER_MM + ox,
      y: it.at.y * PT_PER_MM + oy,
      size,
      font,
      rotate: degrees((it.rotation * 180) / Math.PI),
      color: colour(it.color ?? '#000000'),
    });
    return;
  }
  if (it.pts.length < 2) return;
  // pdf-lib's SVG paths run y-down from an origin: with the origin at (0, 0), negating y puts the point where it belongs
  const path =
    it.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x * PT_PER_MM} ${-p.y * PT_PER_MM}`).join('') +
    (it.closed ? 'Z' : '');
  const hatch = it.hatch ? HATCHES[it.hatch] : undefined;
  const fill = it.closed
    ? hatch
      ? hatch.tint
      : it.fill && it.fill.color !== 'none'
        ? it.fill.color
        : undefined
    : undefined;
  const dash = it.stroke ? DASH[it.stroke.cls] : undefined;
  page.drawSvgPath(path, {
    x: 0,
    y: 0,
    ...(fill ? { color: colour(fill) } : {}),
    ...(it.stroke
      ? {
          borderColor: rgb(0, 0, 0),
          borderWidth: (it.stroke.weight ?? 0.25) * PT_PER_MM,
          ...(dash ? { borderDashArray: dash.split(' ').map((v) => Number(v) * PT_PER_MM) } : {}),
        }
      : {}),
  });
}

/** A page with a 100 mm line, ticks every 10 mm and the same in inches, for checking a print with a ruler. */
export function rulerPage(): SheetPage {
  const w = 210;
  const h = 297;
  const items: DrawItem[] = [];
  const line = (a: [number, number], b: [number, number], weight = 0.25): void => {
    items.push({
      t: 'poly',
      pts: [
        { x: a[0], y: a[1] },
        { x: b[0], y: b[1] },
      ],
      closed: false,
      stroke: { cls: 'visible', weight },
      zOrder: 0,
    });
  };
  line([20, 250], [120, 250], 0.35);
  for (let i = 0; i <= 10; i++) line([20 + i * 10, 250], [20 + i * 10, i % 5 === 0 ? 242 : 246]);
  items.push({
    t: 'text',
    at: { x: 20, y: 235 },
    text: 'This line is 100 mm long (ticks every 10 mm).',
    size: 3.5,
    rotation: 0,
    anchor: 'start',
  });
  line([20, 200], [20 + 4 * 25.4, 200], 0.35);
  for (let i = 0; i <= 4; i++) line([20 + i * 25.4, 200], [20 + i * 25.4, 194]);
  items.push({
    t: 'text',
    at: { x: 20, y: 185 },
    text: 'This line is 4 inches long. Print at 100 % (no "fit to page").',
    size: 3.5,
    rotation: 0,
    anchor: 'start',
  });
  return {
    width: w,
    height: h,
    drawing: { bounds: { x0: 0, y0: 0, x1: w, y1: h }, layers: [{ id: 'ruler', items }] },
  };
}
