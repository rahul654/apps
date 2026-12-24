import { useEffect, useRef, useState } from 'react';
import type { PdfDocument } from '../../lib/pdf';
import ResumeSkeleton from './ResumeSkeleton';

/** Widest the pages are drawn, in CSS pixels. */
export const MAX_PAGE_WIDTH = 900;
const RESIZE_DELAY_MS = 200;

interface Props {
  data: Uint8Array;
  onError: (message: string) => void;
}

function pageWidth(host: HTMLElement): number {
  // jsdom has no layout (clientWidth 0), so fall back to the window width there.
  const available = host.clientWidth || window.innerWidth;
  return Math.max(1, Math.floor(Math.min(available, MAX_PAGE_WIDTH)));
}

/**
 * Draws every page of the PDF as a canvas, as wide as the column (at most MAX_PAGE_WIDTH), sharp on
 * HiDPI screens. pdf.js is loaded here, on first use. A width change redraws the pages (debounced);
 * each new canvas replaces its old one only when it's ready, so nothing flashes.
 */
export default function ResumeViewer({ data, onError }: Props) {
  const pagesRef = useRef<HTMLDivElement>(null);
  const onErrorRef = useRef(onError);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    const host = pagesRef.current;
    if (!host) return;
    let cancelled = false;
    let doc: PdfDocument | null = null;
    let generation = 0;
    let drawnWidth = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const fail = (e: unknown) => {
      if (cancelled) return;
      onErrorRef.current(e instanceof Error && e.name === 'PdfOpenError' ? e.message : 'The resume couldn’t be shown.');
    };

    const draw = async () => {
      if (!doc || cancelled) return;
      const width = pageWidth(host);
      if (width === drawnWidth) return;
      drawnWidth = width;
      const gen = ++generation;
      const dpr = window.devicePixelRatio || 1;
      for (let i = 0; i < doc.numPages; i++) {
        let canvas: HTMLCanvasElement;
        try {
          canvas = await doc.renderPage(i, width, dpr);
        } catch (e) {
          if (gen === generation) fail(e);
          return;
        }
        if (cancelled || gen !== generation) return;
        canvas.className = 'resume-page';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Resume page ${i + 1} of ${doc.numPages}`);
        const old = host.children[i];
        if (old) host.replaceChild(canvas, old);
        else host.appendChild(canvas);
        if (i === 0) setDrawn(true);
      }
      while (host.children.length > doc.numPages) host.lastElementChild?.remove();
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void draw(), RESIZE_DELAY_MS);
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    if (observer) observer.observe(host);
    else window.addEventListener('resize', schedule);

    import('../../lib/pdf')
      .then(({ openPdf }) => openPdf(data))
      .then((opened) => {
        if (cancelled) {
          opened.destroy();
          return;
        }
        doc = opened;
        void draw();
      }, fail);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener('resize', schedule);
      doc?.destroy();
      host.replaceChildren();
    };
  }, [data]);

  return (
    <div className="resume-viewer">
      {!drawn && <ResumeSkeleton />}
      {/* The sweep waits (CSS, while empty) for the first page to arrive. */}
      <div className="resume-pages mo-reveal" ref={pagesRef} />
    </div>
  );
}
