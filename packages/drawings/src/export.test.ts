import { PDFArray, PDFDocument, PDFName, decodePDFRawStream, type PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { renderDxf } from './dxf';
import { makeDrawing } from './model';
import { PT_PER_MM, renderPdf, rulerPage } from './pdf';
import { SHEET_SIZES, scaleLabel } from './sheet';

describe('renderDxf', () => {
  const d = makeDrawing([
    {
      id: 'cut',
      items: [
        {
          t: 'poly',
          pts: [
            { x: 0, y: 0 },
            { x: 100.5, y: 0 },
            { x: 100.5, y: 50 },
          ],
          closed: true,
          stroke: { cls: 'cut' },
          zOrder: 0,
        },
        {
          t: 'text',
          at: { x: 10, y: 20 },
          text: '12\'-3"',
          size: 2.5,
          rotation: Math.PI / 2,
          anchor: 'middle',
        },
      ],
    },
    { id: 'dims & notes', items: [] },
  ]);
  const text = renderDxf(d);
  const lines = text.trim().split('\n');
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i]!, lines[i + 1]!]);

  it('is a well-formed DXF: sections close and it ends with EOF', () => {
    expect(pairs.filter(([c, v]) => c === '0' && v === 'SECTION')).toHaveLength(3);
    expect(pairs.filter(([c, v]) => c === '0' && v === 'ENDSEC')).toHaveLength(3);
    expect(pairs.at(-1)).toEqual(['0', 'EOF']);
  });
  it('writes the polyline with its vertices and the closed flag', () => {
    expect(pairs.filter(([c, v]) => c === '0' && v === 'VERTEX')).toHaveLength(3);
    expect(pairs.filter(([c, v]) => c === '0' && v === 'SEQEND')).toHaveLength(1);
    const i = pairs.findIndex(([c, v]) => c === '0' && v === 'POLYLINE');
    expect(pairs.slice(i, i + 6)).toContainEqual(['70', '1']);
    expect(pairs).toContainEqual(['10', '100.5']);
  });
  it('writes text with its rotation and alignment, and safe layer names', () => {
    expect(pairs).toContainEqual(['1', '12\'-3"']);
    expect(pairs).toContainEqual(['50', '90']);
    expect(pairs).toContainEqual(['72', '1']);
    expect(pairs).toContainEqual(['2', 'DIMS___NOTES']);
  });
});

describe('renderPdf', () => {
  it('makes pages of the right size', async () => {
    const bytes = await renderPdf([rulerPage()]);
    const pdf = await PDFDocument.load(bytes);
    const { width, height } = pdf.getPage(0).getSize();
    expect(width).toBeCloseTo(210 * PT_PER_MM, 2);
    expect(height).toBeCloseTo(297 * PT_PER_MM, 2);
  });

  it('the ruler line measures 100 mm: 283.46 points, to the hundredth', async () => {
    const pdf = await PDFDocument.load(await renderPdf([rulerPage()]));
    const page = pdf.getPage(0);
    const contents = pdf.context.lookup(page.node.get(PDFName.of('Contents')));
    const streams = (
      contents instanceof PDFArray
        ? contents.asArray().map((r) => pdf.context.lookup(r))
        : [contents]
    ) as PDFRawStream[];
    const content = streams
      .map((st) => Buffer.from(decodePDFRawStream(st).decode()).toString('latin1'))
      .join('\n');
    // the line is drawn from (20, 250) mm to (120, 250) mm: find its two x values in the path
    const nums = [...content.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) ([ml])\b/g)].map(
      (m) => ({
        x: Number(m[1]),
        y: Number(m[2]),
      }),
    );
    const onLine = nums.filter((p) => Math.abs(Math.abs(p.y) - 250 * PT_PER_MM) < 0.01);
    const xs = onLine.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(100 * PT_PER_MM, 1);
    expect(100 * PT_PER_MM).toBeCloseTo(283.46, 2);
  });

  it('survives text that the font cannot encode', async () => {
    const d = makeDrawing([
      {
        id: 'a',
        items: [
          { t: 'text', at: { x: 1, y: 1 }, text: 'Ø 5 → 6', size: 3, rotation: 0, anchor: 'start' },
        ],
      },
    ]);
    const bytes = await renderPdf([{ width: 50, height: 50, drawing: d }]);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});

describe('sheet sizes and scales', () => {
  it('knows the standard sizes', () => {
    expect(SHEET_SIZES['arch-d']).toEqual({ w: 914.4, h: 609.6 });
    expect(SHEET_SIZES.a1.w).toBe(841);
  });
  it('names scales', () => {
    expect(scaleLabel(1 / 48)).toBe('1/4" = 1\'-0"');
    expect(scaleLabel(1 / 100)).toBe('1:100');
    expect(scaleLabel(1 / 37)).toBe('1:37');
  });
});
