import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { computeBom } from '../workers/bom-compute';
import { AppController } from '../app/app-controller';
import { appIds, newProject } from '../app/project-session';
import { fakePlatform } from '../app/test-platform';
import {
  exportCutList,
  exportMaterialList,
  materialListPdf,
  pdfText,
  safeName,
} from './bom-export';
import { ALL_NEW_WORK } from '@homecad/bom';

function projectWithBoards() {
  const doc = newProject('Back Deck');
  const store = new AppController(fakePlatform().platform, {
    bomRunner: async (r) => computeBom(r),
  });
  const phase = store.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
  for (const [item, dims] of [
    ['lumber.spf.2x4', { kind: 'linear', length: 1500 }],
    ['lumber.spf.2x4', { kind: 'linear', length: 560 }],
    [
      'sheet.plywood.cdx.3_4',
      {
        kind: 'sheet',
        outline: {
          outer: [
            { x: 0, y: 0 },
            { x: 1219, y: 0 },
            { x: 1219, y: 610 },
            { x: 0, y: 610 },
          ],
        },
      },
    ],
  ] as const)
    store.bus.dispatch({
      type: 'part.create',
      payload: {
        part: {
          id: appIds(),
          phaseCreatedId: phase,
          catalogItemId: item,
          transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          dims: dims as never,
          ops: [],
        },
      },
    });
  void doc;
  return computeBom({
    doc: store.store.getDoc(),
    scope: ALL_NEW_WORK,
    options: { now: '2026-11-29T12:00:00Z' },
  });
}

describe('exports', () => {
  it('makes safe file names and PDF text', () => {
    expect(safeName('Back Deck / 2026!')).toBe('Back-Deck-2026');
    expect(safeName('///')).toBe('project');
    expect(pdfText('2×4 → ≈')).toBe('2×4 ? ?');
  });

  it('writes a PDF with the list and its diagrams', async () => {
    const built = projectWithBoards();
    const bytes = await materialListPdf(built);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2); // the list, then the cut list
  });

  it('hands CSV, JSON and PDF files to the platform', async () => {
    const built = projectWithBoards();
    const p = fakePlatform();
    const app = new AppController(p.platform);
    await exportMaterialList(app, built, 'Back Deck', 'csv');
    await exportMaterialList(app, built, 'Back Deck', 'json');
    await exportMaterialList(app, built, 'Back Deck', 'pdf');
    await exportCutList(app, built, 'csv', 'Back Deck');
    expect([...p.exported.keys()]).toEqual([
      'Back-Deck-material-list.csv',
      'Back-Deck-material-list.json',
      'Back-Deck-material-list.pdf',
      'Back-Deck-cut-list.csv',
    ]);
    const csv = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
      p.exported.get('Back-Deck-material-list.csv'),
    );
    expect(csv.startsWith('﻿Item,Variant')).toBe(true);
    expect(
      JSON.parse(new TextDecoder().decode(p.exported.get('Back-Deck-material-list.json'))).lines
        .length,
    ).toBeGreaterThan(0);
  });
});
