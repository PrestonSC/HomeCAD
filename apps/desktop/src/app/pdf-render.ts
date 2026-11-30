/** A page of a PDF drawn to a PNG, for use as a picture underlay. */
export interface RenderedPage {
  readonly png: Uint8Array;
  readonly pageCount: number;
  /** The page's size on paper, in points (1/72 in). */
  readonly widthPt: number;
  readonly heightPt: number;
}

/**
 * Draws one page of a PDF (a plat, a site plan from the county) to a picture no more than `maxPx` across. pdf.js is big, so it
 * is loaded only when a PDF is imported. The result is an ordinary picture: the PDF itself is not kept in the project.
 */
export async function renderPdfPage(
  bytes: Uint8Array,
  page = 1,
  maxPx = 2400,
): Promise<RenderedPage> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  // pdf.js takes ownership of the buffer it is given
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  try {
    const p = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
    const base = p.getViewport({ scale: 1 });
    const scale = Math.min(4, maxPx / Math.max(base.width, base.height));
    const viewport = p.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot draw the page');
    ctx.fillStyle = '#ffffff'; // a PDF page is transparent until painted
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await p.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Could not make a picture of the page');
    return {
      png: new Uint8Array(await blob.arrayBuffer()),
      pageCount: doc.numPages,
      widthPt: base.width,
      heightPt: base.height,
    };
  } finally {
    void doc.destroy();
  }
}
