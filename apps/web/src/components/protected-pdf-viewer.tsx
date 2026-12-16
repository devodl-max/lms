"use client";
import * as React from "react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, ShieldCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage>; destroy: () => Promise<void> };
type PdfPage = { getViewport: (o: { scale: number }) => { width: number; height: number }; render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void>; cancel: () => void } };

/**
 * View-only PDF reader for Electronic Learning Material. Pages are drawn on a canvas from bytes streamed by
 * /api/content/media/<id>; there is no download, print or "open in new tab" control, right-click and the
 * print shortcut are blocked, and every page carries the learner's name as a watermark.
 * (Screenshots cannot be prevented by any website; the watermark makes leaks traceable.)
 */
export function ProtectedPdfViewer({ src, watermark, className }: { src: string; watermark: string; className?: string }) {
  const [doc, setDoc] = React.useState<PdfDoc | null>(null);
  const [page, setPage] = React.useState(1);
  const [scale, setScale] = React.useState(1.2);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(true);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    let cancelled = false;
    let loaded: PdfDoc | null = null;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
        const res = await fetch(src, { credentials: "same-origin" });
        if (!res.ok) throw new Error(res.status === 404 ? "This material is not available to you." : `Could not load the material (${res.status}).`);
        const data = new Uint8Array(await res.arrayBuffer());
        loaded = (await pdfjs.getDocument({ data, isEvalSupported: false }).promise) as unknown as PdfDoc;
        if (!cancelled) { setDoc(loaded); setPage(1); }
      } catch (e) {
        if (!cancelled) setError((e as Error).message || "Could not open the material.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; void loaded?.destroy(); };
  }, [src]);

  React.useEffect(() => {
    if (!doc || !canvasRef.current) return;
    let task: { cancel: () => void } | null = null;
    let cancelled = false;
    (async () => {
      const p = await doc.getPage(page);
      if (cancelled || !canvasRef.current) return;
      const width = wrapRef.current?.clientWidth ?? 800;
      const base = p.getViewport({ scale: 1 });
      // scale 1.2 (the default) fits the page to the panel width; zoom moves around that.
      const fit = ((width - 16) / base.width) * (scale / 1.2);
      const vp = p.getViewport({ scale: Math.max(0.4, Math.min(fit, 4)) * (window.devicePixelRatio || 1) });
      const canvas = canvasRef.current;
      canvas.width = vp.width;
      canvas.height = vp.height;
      canvas.style.width = `${vp.width / (window.devicePixelRatio || 1)}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const r = p.render({ canvasContext: ctx, viewport: vp });
      task = r;
      await r.promise.catch(() => {});
      if (cancelled) return;
      // Watermark: learner name + email + date, repeated diagonally.
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = "#6E2A20";
      ctx.font = `${Math.round(18 * (window.devicePixelRatio || 1))}px sans-serif`;
      ctx.translate(vp.width / 2, vp.height / 2);
      ctx.rotate(-Math.PI / 6);
      const step = 160 * (window.devicePixelRatio || 1);
      for (let y = -vp.height; y < vp.height; y += step) for (let x = -vp.width; x < vp.width; x += step * 2.6) ctx.fillText(watermark, x, y);
      ctx.restore();
    })();
    return () => { cancelled = true; task?.cancel(); };
  }, [doc, page, scale, watermark]);

  // Block the print shortcut and save shortcut while the viewer is on screen.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["p", "s"].includes(e.key.toLowerCase())) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={className} onContextMenu={(e) => e.preventDefault()} data-testid="protected-viewer">
      <style>{"@media print { [data-testid=protected-viewer] { display: none !important; } }"}</style>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <Button size="icon" variant="outline" aria-label="Previous page" disabled={!doc || page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft /></Button>
        <span className="tabular-nums" aria-live="polite">{doc ? `Page ${page} of ${doc.numPages}` : "—"}</span>
        <Button size="icon" variant="outline" aria-label="Next page" disabled={!doc || page >= doc.numPages} onClick={() => setPage((p) => p + 1)}><ChevronRight /></Button>
        <Button size="icon" variant="outline" aria-label="Zoom out" disabled={!doc} onClick={() => setScale((s) => Math.max(0.6, s - 0.2))}><ZoomOut /></Button>
        <Button size="icon" variant="outline" aria-label="Zoom in" disabled={!doc} onClick={() => setScale((s) => Math.min(3, s + 0.2))}><ZoomIn /></Button>
        <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" /> View only · downloads disabled</span>
      </div>
      <div ref={wrapRef} className="max-h-[75vh] select-none overflow-auto rounded-xl border bg-muted/40 p-2">
        {busy ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div> : null}
        {error ? <div className="py-12 text-center text-sm text-destructive" role="alert">{error}</div> : null}
        <canvas ref={canvasRef} className={doc ? "mx-auto block bg-white shadow" : "hidden"} aria-label="Material page" />
      </div>
    </div>
  );
}

/** "Read" button that opens the protected viewer in place (the PDF is fetched only when opened). */
export function ReadInPortal({ src, watermark, label = "Read" }: { src: string; watermark: string; label?: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="w-full">
      <Button size="sm" variant={open ? "secondary" : "outline"} onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? "Close" : label}</Button>
      {open ? <ProtectedPdfViewer src={src} watermark={watermark} className="mt-3" /> : null}
    </div>
  );
}
