"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ExternalLink, Globe, Loader2, RotateCw, X } from "lucide-react";
import { jobSitesBridge, type JobSiteState } from "@/lib/desktop/job-sites";

const iconButton =
  "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40";
const browserButton =
  "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised hover:text-foreground";

/**
 * Desktop app only: the bar around a job site that is open inside the window. The site is a
 * browser view of its own that the app lays over the empty part below the bar
 * (desktop/src/jobSites.ts), so nothing drawn there would be seen. A native dialog, because it
 * keeps the page behind it as it was, out of reach of the keyboard, and gives focus back.
 */
export function JobSiteHost() {
  const [site, setSite] = useState<JobSiteState | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const open = site !== null;

  useEffect(() => {
    const jobSites = jobSitesBridge();
    if (!jobSites) return;
    let heard = false;
    const stop = jobSites.onState((state) => {
      heard = true;
      setSite(state);
    });
    // A site can already be open when the page is loaded again.
    jobSites.getState().then(
      (state) => {
        if (!heard) setSite(state);
      },
      () => {},
    );
    return stop;
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    const slot = slotRef.current;
    if (!open || !dialog || !slot) return;
    dialog.showModal();
    const report = () => {
      const { x, y, width, height } = slot.getBoundingClientRect();
      jobSitesBridge()?.setBounds({ x, y, width, height });
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(slot);
    // The pages behind have shortcuts of their own on the window. Escape is stopped here too:
    // pressed a few times, Chromium closes a dialog even when its cancel event is refused.
    const keepKeys = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", keepKeys, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", keepKeys, true);
      dialog.close();
    };
  }, [open]);

  if (!site) return null;
  const jobSites = jobSitesBridge();

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Job site: ${site.host}`}
      // Escape must not throw away a half-filled form.
      onCancel={(event) => event.preventDefault()}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col bg-background p-0 text-foreground"
    >
      <div className="flex h-14 shrink-0 items-center gap-1 border-b border-border/70 px-3">
        <button type="button" onClick={() => jobSites?.back()} disabled={!site.canGoBack} className={iconButton} aria-label="Back" title="Back">
          <ArrowLeft className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={() => jobSites?.reload()} className={iconButton} aria-label="Reload" title="Reload">
          <RotateCw className="size-4" aria-hidden />
        </button>
        <p className="mx-2 flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold" title={site.url}>
          {site.loading ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label="Loading" />
          ) : (
            <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <span className="truncate">{site.host}</span>
          {!site.secure && <span className="shrink-0 text-xs font-medium text-warning">Not secure</span>}
        </p>
        <button
          type="button"
          onClick={() => jobSites?.openInBrowser()}
          className={browserButton}
          title="Jobs on this site will open in your browser from now on"
        >
          Open in my browser <ExternalLink className="size-3.5" aria-hidden />
        </button>
        <button type="button" onClick={() => jobSites?.close()} className={`${browserButton} ml-1`}>
          <X className="size-3.5" aria-hidden /> Close
        </button>
      </div>
      <div ref={slotRef} className="flex min-h-0 flex-1 items-center justify-center">
        {site.failed && (
          <div role="alert" className="max-w-sm space-y-3 px-6 text-center">
            <h2 className="text-lg font-bold">This page couldn&apos;t be opened</h2>
            <p className="text-sm text-muted-foreground">
              Check your internet connection and reload, or try it in your browser.
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => jobSites?.reload()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <RotateCw className="size-3.5" aria-hidden /> Reload
              </button>
              <button type="button" onClick={() => jobSites?.openInBrowser()} className={browserButton}>
                Open in my browser <ExternalLink className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
