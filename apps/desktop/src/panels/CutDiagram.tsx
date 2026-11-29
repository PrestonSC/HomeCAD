import { barDiagram, sheetDiagram, type Diagram } from '@homecad/bom';
import type { StockPiece, PlannedSheet } from '@homecad/bom';

const PX_WIDTH = 640;

/** One stock piece or sheet drawn to scale. The same geometry feeds the PDF, so what you see is what is printed. */
export function CutDiagram({
  diagram,
  title,
  testId,
}: {
  readonly diagram: Diagram;
  readonly title: string;
  readonly testId?: string;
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
          {fits(p.width, p.height, p.label.length) && (
            <text
              x={(p.x + p.width / 2) * scale}
              y={(p.y + p.height / 2) * scale}
              textAnchor="middle"
              dominantBaseline="middle"
              className="cd-label"
            >
              {p.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export const BarDiagram = ({
  stock,
  title,
  testId,
}: {
  stock: StockPiece;
  title: string;
  testId?: string;
}) => <CutDiagram diagram={barDiagram(stock)} title={title} {...(testId ? { testId } : {})} />;
export const SheetDiagram = ({
  sheet,
  title,
  testId,
}: {
  sheet: PlannedSheet;
  title: string;
  testId?: string;
}) => <CutDiagram diagram={sheetDiagram(sheet)} title={title} {...(testId ? { testId } : {})} />;
