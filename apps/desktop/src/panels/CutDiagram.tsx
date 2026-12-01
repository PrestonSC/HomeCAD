import { barDiagram, sheetDiagram, type Diagram } from '@homecad/bom';
import type { StockPiece, PlannedSheet } from '@homecad/bom';

const PX_WIDTH = 640;

/** One stock piece or sheet drawn to scale. The same geometry feeds the PDF, so what you see is what is printed. */
export function CutDiagram({
  diagram,
  title,
  testId,
  format,
  sheet,
}: {
  readonly diagram: Diagram;
  readonly title: string;
  readonly testId?: string;
  /** Writes a length in the project's units; shown inside each piece that is big enough to hold it. */
  readonly format?: (mm: number) => string;
  /** A sheet: pieces are written width × height, not by their long side. */
  readonly sheet?: boolean;
}) {
  const scale = PX_WIDTH / diagram.width;
  const w = diagram.width * scale;
  const h = Math.max(diagram.height * scale, 28);
  const fits = (rw: number, rh: number, chars: number): boolean =>
    rw * scale > chars * 6 && rh * scale > 14;
  return (
    <svg
      className="cut-diagram"
      role="img"
      aria-label={title}
      data-testid={testId}
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      style={{ maxWidth: PX_WIDTH }}
    >
      <rect x={0} y={0} width={w} height={h} className="cd-stock" />
      {diagram.waste.map((r, i) => (
        <rect
          key={i}
          x={r.x * scale}
          y={0}
          width={r.width * scale}
          height={h}
          className="cd-waste"
        />
      ))}
      {diagram.pieces.map((p) => (
        <g key={p.id} data-piece={p.label}>
          <rect
            x={p.x * scale}
            y={p.y * scale}
            width={p.width * scale}
            height={Math.max(p.height * scale, 28)}
            className="cd-piece"
          />
          {(() => {
            const text = !format
              ? p.label
              : sheet
                ? `${format(p.width)} × ${format(p.height)}`
                : format(Math.max(p.width, p.height));
            const ok = fits(p.width, p.height, text.length);
            return (
              ok && (
                <text
                  x={(p.x + p.width / 2) * scale}
                  y={(p.y + Math.max(p.height * scale, 28) / scale / 2) * scale}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="cd-label"
                >
                  {text}
                </text>
              )
            );
          })()}
        </g>
      ))}
    </svg>
  );
}

export const BarDiagram = ({
  stock,
  title,
  testId,
  format,
}: {
  stock: StockPiece;
  title: string;
  testId?: string;
  format?: (mm: number) => string;
}) => (
  <CutDiagram
    diagram={barDiagram(stock)}
    title={title}
    {...(testId ? { testId } : {})}
    {...(format ? { format } : {})}
  />
);
export const SheetDiagram = ({
  sheet,
  title,
  testId,
  format,
}: {
  sheet: PlannedSheet;
  title: string;
  testId?: string;
  format?: (mm: number) => string;
}) => (
  <CutDiagram
    diagram={sheetDiagram(sheet)}
    title={title}
    sheet
    {...(testId ? { testId } : {})}
    {...(format ? { format } : {})}
  />
);
