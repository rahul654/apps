/**
 * pdf.js for the Resume page. Only components/Resume imports this, with a dynamic import, so pdf.js
 * is its own chunk and never loads on the other pages.
 *
 * The "legacy" build: same API, but polyfilled. The modern build of pdf.js 6 calls APIs only the
 * newest browsers have (e.g. Map.prototype.getOrInsertComputed), which would break the page for
 * visitors on older phones. The worker, fonts, CMaps, ICC profiles and WebAssembly decoders are
 * self-hosted (worker via `?url`, the rest copied to ./pdfjs/ by vite.config.ts).
 */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export class PdfOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfOpenError';
  }
}

export interface PdfDocument {
  numPages: number;
  /** Draws page `index` (0-based) `cssWidth` CSS pixels wide, at `dpr` device pixels per CSS pixel. */
  renderPage(index: number, cssWidth: number, dpr: number): Promise<HTMLCanvasElement>;
  destroy(): void;
}

function assetUrl(dir: string): string {
  return new URL(`./pdfjs/${dir}/`, document.baseURI).href;
}

/** Largest canvas side and area browsers draw reliably (iOS Safari caps canvases at ~16.7 M pixels). */
const MAX_SIDE = 8192;
const MAX_AREA = 16_000_000;

export async function openPdf(bytes: Uint8Array): Promise<PdfDocument> {
  const task = pdfjs.getDocument({
    // pdf.js transfers (detaches) the buffer it's given; the caller keeps its copy for Download.
    data: bytes.slice(),
    cMapUrl: assetUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('standard_fonts'),
    iccUrl: assetUrl('iccs'),
    wasmUrl: assetUrl('wasm'),
    enableXfa: false,
  });
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
  } catch (e) {
    const name = (e as { name?: string } | null)?.name;
    if (name === 'PasswordException') throw new PdfOpenError('The resume is password-protected, so it can’t be shown here.');
    throw new PdfOpenError('The resume file couldn’t be opened.');
  }

  const tasks = new Set<RenderTask>();
  return {
    numPages: doc.numPages,
    async renderPage(index, cssWidth, dpr) {
      const page = await doc.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      let scale = (cssWidth / base.width) * dpr;
      const w = base.width * scale;
      const h = base.height * scale;
      const shrink = Math.min(1, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h)));
      scale *= shrink;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${(cssWidth * base.height) / base.width}px`;
      const render = page.render({ canvas, viewport });
      tasks.add(render);
      try {
        await render.promise;
      } finally {
        tasks.delete(render);
      }
      return canvas;
    },
    destroy() {
      for (const t of tasks) t.cancel();
      tasks.clear();
      void task.destroy();
    },
  };
}
