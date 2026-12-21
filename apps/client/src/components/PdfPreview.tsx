/// <reference types="vite/client" />
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Button } from './ui/button';

export function PdfPreview({ url, title, filename }: { url: string; title: string; filename?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let destroy: (() => Promise<void>) | undefined;
    setPdf(undefined);
    setPage(1);
    setLoading(true);
    setError(false);
    async function open() {
      try {
        const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
        if (!active) return;
        GlobalWorkerOptions.workerSrc = workerUrl;
        const task = getDocument({ url, enableXfa: false, useWasm: false, maxImageSize: 16000000 });
        destroy = () => task.destroy();
        const document = await task.promise;
        if (active) setPdf(document);
      } catch {
        if (active) { setError(true); setLoading(false); }
      }
    }
    void open();
    return () => { active = false; void destroy?.().catch(() => undefined); };
  }, [url]);

  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let renderTask: RenderTask | undefined;
    setLoading(true);
    setError(false);
    async function renderPage() {
      try {
        const pdfPage = await pdf!.getPage(page);
        if (!active || !canvas.current) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const scale = Math.min(2, 1800 / base.width, 2400 / base.height);
        const viewport = pdfPage.getViewport({ scale });
        const target = canvas.current;
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        renderTask = pdfPage.render({ canvas: target, viewport });
        await renderTask.promise;
        if (active) setLoading(false);
      } catch {
        if (active) { setError(true); setLoading(false); }
      }
    }
    void renderPage();
    return () => { active = false; renderTask?.cancel(); };
  }, [pdf, page]);

  return <div className="mt-4 overflow-hidden rounded-lg border" aria-label={title}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 p-3 text-sm">
      {pdf && <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Önceki</Button>
        <span>Sayfa {page} / {pdf.numPages}</span>
        <Button type="button" size="sm" variant="outline" disabled={page === pdf.numPages} onClick={() => setPage(page + 1)}>Sonraki</Button>
      </div>}
      <a href={url} download={filename ?? 'belge.pdf'} className="text-teal underline">PDF'yi indir</a>
    </div>
    {loading && <p role="status" className="p-4 text-sm">PDF önizlemesi hazırlanıyor…</p>}
    {error && <p role="alert" className="p-4 text-sm text-danger">PDF önizlemesi oluşturulamadı. Dosyayı indirerek açabilirsiniz.</p>}
    <div className="max-h-[36rem] overflow-auto bg-slate-100 p-3" hidden={loading || error}>
      <canvas ref={canvas} role="img" aria-label={`${title}, sayfa ${page}`} className="mx-auto h-auto max-w-full bg-white"/>
    </div>
  </div>;
}
