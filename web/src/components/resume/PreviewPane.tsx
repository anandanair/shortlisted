"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import type { Resume, ResumeThemeConfig } from "@/types";
import { getPageDimensionsPx } from "@/lib/resume-preview";
import { fitThemeToOnePage } from "@/lib/resume-fit";
import ResumePreviewCanvas from "./ResumePreviewCanvas";

interface PreviewPaneProps {
  resume: Resume;
  theme: ResumeThemeConfig;
  onThemeChange: (theme: ResumeThemeConfig) => void;
  onPdfReady?: (data: Uint8Array | null) => void;
  /** Page count the resume should stay within (warns above it). */
  targetPages?: number;
  /** Extra controls shown at the right of the toolbar (e.g. Live / Final PDF switch). */
  toolbarExtra?: ReactNode;
  /** Short note under the toolbar row (e.g. "Showing unsaved edits"). */
  note?: ReactNode;
  /** Replace the live preview body; receives the fitted scale. */
  renderBody?: (scale: number) => ReactNode;
  className?: string;
}

/** How many pages the real PDF has with this design. */
async function countPdfPages(resume: Resume, theme: ResumeThemeConfig): Promise<number> {
  const res = await fetch("/api/generate-resume", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resumeData: resume, styleConfig: theme }),
  });
  const pages = Number(res.headers.get("X-Page-Count"));
  if (!res.ok || !pages) throw new Error(`Failed to make the PDF (HTTP ${res.status})`);
  return pages;
}

/**
 * Live resume preview used by Resume Studio and the tailored resume editor:
 * fits the paper to the panel width, adds zoom, page count and "Fit to 1 page".
 */
export default function PreviewPane({
  resume,
  theme,
  onThemeChange,
  onPdfReady,
  targetPages,
  toolbarExtra,
  note,
  renderBody,
  className = "",
}: PreviewPaneProps) {
  const [zoom, setZoom] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [isSyncing, setIsSyncing] = useState(false);
  const [unprintable, setUnprintable] = useState("");
  const [isFitting, setIsFitting] = useState(false);
  const latestRef = useRef({ resume, theme });
  const viewportRef = useRef<HTMLDivElement>(null);
  const scale = Number((fitScale * zoom).toFixed(3));

  const pageSize = theme.layout?.pageSize || "letter";
  const pageWidthPx = getPageDimensionsPx(pageSize).width;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const style = getComputedStyle(el);
      const inner = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (inner > 0) setFitScale(Math.min(1.4, Math.max(0.4, inner / pageWidthPx)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageWidthPx]);

  const tooLong = targetPages !== undefined && pageCount > targetPages;

  useEffect(() => {
    latestRef.current = { resume, theme };
  }, [resume, theme]);

  const fitOnePage = async () => {
    setIsFitting(true);
    try {
      const fitted = await fitThemeToOnePage(theme, (next) => countPdfPages(resume, next));
      // An edit made meanwhile must not be overwritten, and the page count may be different now.
      if (latestRef.current.resume !== resume || latestRef.current.theme !== theme) {
        toast.info("The resume changed meanwhile. Press Fit to 1 page again.");
      } else if (fitted) {
        onThemeChange(fitted);
        toast.success("Fitted to one page", { description: "Text, margins and spacing are smaller." });
      } else {
        toast.error("Couldn't fit it on one page", {
          description: "The design is unchanged. Shorten or hide something, then try again.",
        });
      }
    } catch (err) {
      console.error("Fit to 1 page failed:", err);
      toast.error("Couldn't make the PDF. Try again.");
    } finally {
      setIsFitting(false);
    }
  };

  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-card/80 px-3 py-2 backdrop-blur-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={`size-2 shrink-0 rounded-full ${isSyncing ? "bg-warning animate-pulse" : "bg-success"}`}
            aria-hidden
          />
          <span className="text-xs font-semibold text-foreground-secondary">
            {isSyncing ? "Updating…" : "Preview"}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
              tooLong
                ? "bg-warning-soft text-warning-soft-foreground"
                : "bg-surface-raised text-muted-foreground"
            }`}
            title={tooLong ? `Aim for ${targetPages} page${targetPages === 1 ? "" : "s"} or fewer` : undefined}
          >
            {tooLong && <AlertTriangle className="size-3" />}
            {pageCount} {pageCount === 1 ? "page" : "pages"}
            {tooLong && <span className="hidden sm:inline">· aim for {targetPages}</span>}
          </span>
          {pageCount > 1 && !renderBody && (
            <button
              type="button"
              onClick={fitOnePage}
              disabled={isFitting}
              className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card px-2 py-0.5 text-[11px] font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
              title="Tighten margins, spacing and font size to help fit on one page"
            >
              <Minimize2 className="size-3" />
              Fit to 1 page
            </button>
          )}
          {note}
        </div>

        <div className="flex items-center gap-2">
          {toolbarExtra}
          <div className="flex items-center gap-1 rounded-full border border-border/70 bg-card p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))}
              disabled={zoom <= 0.6}
              className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-40 cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="min-w-10 px-1 text-[11px] font-semibold tabular-nums text-foreground-secondary hover:text-foreground cursor-pointer"
              title="Fit to panel"
            >
              {zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(1))))}
              disabled={zoom >= 1.6}
              className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-40 cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {unprintable && (
        <p
          role="status"
          className="shrink-0 flex items-center gap-1.5 border-b border-warning-border bg-warning-soft px-3 py-1.5 text-xs text-warning-soft-foreground"
        >
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            The PDF can&apos;t show: {Array.from(unprintable).join(" ")}
          </span>
        </p>
      )}

      <div ref={viewportRef} className="flex-1 min-h-0 overflow-auto custom-scrollbar p-4 sm:p-6">
        <div className="mx-auto w-fit">
          {renderBody ? (
            renderBody(scale)
          ) : (
            <ResumePreviewCanvas
              resume={resume}
              theme={theme}
              scale={scale}
              onPageCountChange={setPageCount}
              onSyncingChange={setIsSyncing}
              onUnprintableChange={setUnprintable}
              onPdfReady={onPdfReady}
            />
          )}
        </div>
      </div>
    </div>
  );
}
