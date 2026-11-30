import {
  layoutSheet,
  renderDxf,
  renderPdf,
  renderSvg,
  drawView,
  lineWeight,
  type Drawing2D,
  type SheetPage,
} from '@homecad/drawings';
import { useMemo, useState } from 'react';
import { useApp, useAppState } from '../app/app-context';
import { safeName } from '../panels/bom-export';
import { Dialog } from './Dialog';

const encode = (s: string): Uint8Array => new TextEncoder().encode(s);

/** A view or a sheet, drawn. The drawing is made when the dialog opens from the project as it is then. */
export function DrawingDialog({
  target,
  onClose,
}: {
  readonly target: { readonly kind: 'view' | 'sheet'; readonly id: string };
  readonly onClose: () => void;
}) {
  const app = useApp();
  const { doc } = useAppState();
  const [error, setError] = useState<string | null>(null);

  const made = useMemo(() => {
    try {
      const { parts } = app.parts();
      const lookup = (id: string) => app.catalog().get(id);
      const terrain = app.terrain();
      const ctx = { groundAt: (x: number, y: number) => terrain.elevationAt(x, y) };
      if (target.kind === 'sheet') {
        const sheet = doc.sheets[target.id];
        if (!sheet) return null;
        const page = layoutSheet(doc, parts, lookup, sheet, ctx);
        return {
          name: sheet.name,
          svg: renderSvg(page.drawing, { scale: 1, hatches: false }),
          page,
          drawing: page.drawing,
        };
      }
      const view = doc.views[target.id];
      if (!view) return null;
      const d = drawView(doc, parts, lookup, view, ctx);
      if (!d) return null;
      const scale = view.scale ?? 1 / 48;
      const page: SheetPage = {
        width: (d.bounds.x1 - d.bounds.x0) * scale + 20,
        height: (d.bounds.y1 - d.bounds.y0) * scale + 20,
        drawing: shifted(d, scale),
      };
      return {
        name: view.name,
        svg: renderSvg(d, { scale, margin: 500, hatches: false }),
        page,
        drawing: d,
      };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [app, doc, target]);

  if (!made) {
    return (
      <Dialog title="Drawing" onClose={onClose} testId="dialog-drawing">
        <p className="muted">That view is not available.</p>
      </Dialog>
    );
  }
  if ('error' in made) {
    return (
      <Dialog title="Drawing" onClose={onClose} testId="dialog-drawing">
        <p role="alert" className="error">
          Could not draw this: {made.error}
        </p>
      </Dialog>
    );
  }

  const base = `${safeName(doc.name)}-${safeName(made.name)}`;
  const run = async (what: () => Promise<boolean>): Promise<void> => {
    try {
      await what();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog title={made.name} onClose={onClose} testId="dialog-drawing">
      <div
        className="drawing-preview"
        data-testid="drawing-preview"
        dangerouslySetInnerHTML={{ __html: made.svg }}
      />
      <div className="dialog-actions">
        <button
          type="button"
          data-testid="drawing-pdf"
          onClick={() =>
            void run(async () =>
              app.exportFile(
                await renderPdf([made.page], doc.name),
                `${base}.pdf`,
                'application/pdf',
              ),
            )
          }
        >
          PDF
        </button>
        <button
          type="button"
          data-testid="drawing-dxf"
          onClick={() =>
            void run(() =>
              app.exportFile(encode(renderDxf(made.drawing)), `${base}.dxf`, 'application/dxf'),
            )
          }
        >
          DXF
        </button>
        <button
          type="button"
          data-testid="drawing-svg"
          onClick={() =>
            void run(() => app.exportFile(encode(made.svg), `${base}.svg`, 'image/svg+xml'))
          }
        >
          SVG
        </button>
        <button type="button" onClick={onClose} data-testid="drawing-close">
          Close
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Dialog>
  );
}

/** A view's drawing moved into paper millimetres at its scale, with a 10 mm border, for the PDF of one view. */
function shifted(d: Drawing2D, s: number): Drawing2D {
  const { x0, y0 } = d.bounds;
  const m = (p: { x: number; y: number }) => ({ x: (p.x - x0) * s + 10, y: (p.y - y0) * s + 10 });
  return {
    bounds: { x0: 0, y0: 0, x1: (d.bounds.x1 - x0) * s + 20, y1: (d.bounds.y1 - y0) * s + 20 },
    layers: d.layers.map((l) => ({
      id: l.id,
      items: l.items.map((i) =>
        i.t === 'text'
          ? { ...i, at: m(i.at), size: i.size * s }
          : {
              ...i,
              pts: i.pts.map(m),
              ...(i.stroke
                ? { stroke: { cls: i.stroke.cls, weight: lineWeight(i.stroke.cls, s) } }
                : {}),
            },
      ),
    })),
  };
}
