import {
  barDiagram,
  cutListCsv,
  materialListCsv,
  materialListJson,
  sheetDiagram,
  type BuiltList,
  type Diagram,
} from '@homecad/bom';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { AppController } from '../app/app-controller';

const encode = (s: string): Uint8Array => new TextEncoder().encode(s);
// A byte-order mark makes Excel read the file as UTF-8.
const BOM = '﻿';

/** A file name made from the project's name: letters, digits, dashes. */
export function safeName(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'project';
}

const money = (n: number | undefined, currency: string): string =>
  n === undefined ? '' : new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);

/** Text the standard PDF fonts can draw: anything outside Latin-1 becomes `?`. */
export const pdfText = (s: string): string => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');

export async function exportMaterialList(
  app: Pick<AppController, 'exportFile'>,
  built: BuiltList,
  projectName: string,
  format: 'csv' | 'json' | 'pdf',
): Promise<boolean> {
  const base = `${safeName(projectName)}-material-list`;
  if (format === 'csv')
    return app.exportFile(encode(BOM + materialListCsv(built.list)), `${base}.csv`, 'text/csv');
  if (format === 'json')
    return app.exportFile(encode(materialListJson(built.list)), `${base}.json`, 'application/json');
  return app.exportFile(await materialListPdf(built), `${base}.pdf`, 'application/pdf');
}

export async function exportCutList(
  app: Pick<AppController, 'exportFile'>,
  built: BuiltList,
  _format: 'csv',
  projectName = built.list.projectName,
): Promise<boolean> {
  return app.exportFile(
    encode(BOM + cutListCsv(built.cuts, built.sheets)),
    `${safeName(projectName)}-cut-list.csv`,
    'text/csv',
  );
}

// ───────────────────────────── PDF ─────────────────────────────

const PAGE: [number, number] = [612, 792]; // US Letter, points
const MARGIN = 48;
const INK = rgb(0.11, 0.14, 0.19);
const MUTED = rgb(0.37, 0.42, 0.48);

/** Lays text and diagrams down the page, starting a new page when one fills up. */
class Writer {
  page!: PDFPage;
  y = 0;
  constructor(
    readonly doc: PDFDocument,
    readonly font: PDFFont,
    readonly bold: PDFFont,
  ) {
    this.newPage();
  }
  newPage(): void {
    this.page = this.doc.addPage(PAGE);
    this.y = PAGE[1] - MARGIN;
  }
  need(h: number): void {
    if (this.y - h < MARGIN) this.newPage();
  }
  text(s: string, x: number, size = 9, opts: { bold?: boolean; muted?: boolean } = {}): void {
    this.page.drawText(pdfText(s), {
      x,
      y: this.y,
      size,
      font: opts.bold ? this.bold : this.font,
      color: opts.muted ? MUTED : INK,
    });
  }
  line(s: string, size = 9, opts: { bold?: boolean; muted?: boolean } = {}): void {
    this.need(size + 4);
    this.text(s, MARGIN, size, opts);
    this.y -= size + 4;
  }
  gap(h: number): void {
    this.y -= h;
  }
  /** A diagram to scale, as wide as the page allows. */
  diagram(d: Diagram, maxHeight = 90): void {
    const width = PAGE[0] - 2 * MARGIN;
    const scale = Math.min(width / d.width, maxHeight / d.height);
    const w = d.width * scale;
    const h = d.height * scale;
    this.need(h + 8);
    const top = this.y;
    this.page.drawRectangle({
      x: MARGIN,
      y: top - h,
      width: w,
      height: h,
      borderColor: MUTED,
      borderWidth: 0.5,
      color: rgb(0.93, 0.94, 0.96),
    });
    for (const p of d.pieces) {
      const px = MARGIN + p.x * scale;
      const pw = p.width * scale;
      const ph = Math.max(p.height * scale, 1);
      this.page.drawRectangle({
        x: px,
        y: top - p.y * scale - ph,
        width: pw,
        height: ph,
        borderColor: INK,
        borderWidth: 0.5,
        color: rgb(0.78, 0.86, 0.98),
      });
      const label = pdfText(p.label);
      const size = 7;
      if (this.font.widthOfTextAtSize(label, size) < pw - 2 && ph > size + 1)
        this.page.drawText(label, {
          x: px + (pw - this.font.widthOfTextAtSize(label, size)) / 2,
          y: top - p.y * scale - ph / 2 - size / 3,
          size,
          font: this.font,
          color: INK,
        });
    }
    this.y = top - h - 8;
  }
}

/** The material list, the cut list and the diagrams, as a PDF any viewer opens. Fonts are the standard ones: nothing is embedded. */
export async function materialListPdf(built: BuiltList): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${built.list.projectName} material list`);
  doc.setProducer('HomeCAD');
  doc.setCreationDate(new Date(built.list.generatedAt));
  doc.setModificationDate(new Date(built.list.generatedAt));
  const w = new Writer(
    doc,
    await doc.embedFont(StandardFonts.Helvetica),
    await doc.embedFont(StandardFonts.HelveticaBold),
  );
  const { list } = built;

  w.line(list.projectName, 16, { bold: true });
  w.line(`Material list · ${built.list.generatedAt.slice(0, 10)}`, 9, { muted: true });
  w.gap(8);

  const cols = [MARGIN, MARGIN + 250, MARGIN + 310, MARGIN + 390, MARGIN + 460];
  const header = (): void => {
    w.need(16);
    ['Item', 'Buy', 'Each', 'Total'].forEach((h, i) => w.text(h, cols[i]!, 9, { bold: true }));
    w.gap(13);
  };
  header();
  for (const l of list.lines) {
    if (w.y - 13 < MARGIN) {
      w.newPage();
      header();
    }
    w.text(`${l.name} (${l.variantLabel})`.slice(0, 48), cols[0]!);
    w.text(`${l.quantity} ${l.purchaseUnit}`, cols[1]!);
    w.text(money(l.unitPrice, list.currency), cols[2]!);
    w.text(money(l.extPrice, list.currency), cols[3]!);
    w.gap(12);
  }
  w.gap(4);
  w.line(`Total ${money(list.total, list.currency)}`, 10, { bold: true });
  if (list.totalWithTax !== undefined)
    w.line(`With tax ${money(list.totalWithTax, list.currency)}`, 9);
  if (list.unpricedLines > 0)
    w.line(`${list.unpricedLines} lines have no price.`, 8, { muted: true });

  if (built.cuts.length > 0 || built.sheets.length > 0) {
    w.newPage();
    w.line('Cut list', 14, { bold: true });
    w.gap(6);
    for (const c of built.cuts) {
      w.line(`${c.name} · ${c.plan.stock.length} boards`, 10, { bold: true });
      c.plan.stock.forEach((s, i) => {
        w.line(
          `#${i + 1}  ${Math.round(s.length)} mm  ·  ${s.cuts.map((x) => `${x.label ?? x.id} ${Math.round(x.length)}`).join(', ')}`,
          8,
        );
        w.diagram(barDiagram(s), 22);
      });
      w.gap(4);
    }
    for (const c of built.sheets) {
      w.line(`${c.name} · ${c.plan.sheets.length} sheets`, 10, { bold: true });
      c.plan.sheets.forEach((s, i) => {
        w.line(
          `#${i + 1}  ${Math.round(s.width)} × ${Math.round(s.length)} mm  ·  ${Math.round(s.utilization * 100)}% used`,
          8,
        );
        w.diagram(sheetDiagram(s), 200);
      });
      w.gap(4);
    }
  }
  return doc.save();
}
