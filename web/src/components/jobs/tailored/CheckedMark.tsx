"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { AppDialog, AppDialogBody, AppDialogHeader } from "@/components/ui/app-dialog";
import { cn } from "@/lib/utils";
import type { FactCheckResult, KeptLine } from "@/types";

/** Shows that every AI-written line of this job's resume was checked. Resumes from before that have no mark. */
export default function CheckedMark({ jobId, resumeId, className }: { jobId: string; resumeId: string; className?: string }) {
  const [found, setFound] = useState<{ resumeId: string; check: FactCheckResult | null } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let left = false;
    fetch(`/api/jobs/${encodeURIComponent(jobId)}/resume-status`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => !left && setFound({ resumeId, check: data?.resume?.fact_check ?? null }))
      .catch(() => {});
    return () => {
      left = true;
    };
  }, [jobId, resumeId]);

  const check = found?.resumeId === resumeId ? found.check : null;
  if (!check) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("inline-flex items-center gap-1 rounded-full font-semibold text-success hover:underline focus-visible:outline-2 focus-visible:outline-ring cursor-pointer", className)}
      >
        <ShieldCheck className="size-3.5" aria-hidden /> Checked
      </button>
      <AppDialog open={open} onOpenChange={setOpen} size="md">
        <AppDialogHeader title="Checked against your main resume" icon={<ShieldCheck className="size-5" />} tone="success" />
        <AppDialogBody>
          {check.kept.length === 0 ? (
            <p className="text-sm text-foreground-secondary">Every line is backed by your main resume.</p>
          ) : (
            <KeptLines kept={check.kept} />
          )}
        </AppDialogBody>
      </AppDialog>
    </>
  );
}

/** Lines where the AI's version wasn't used, and what is there instead. */
export function KeptLines({ kept }: { kept: KeptLine[] }) {
  return (
    <ul className="space-y-4">
      {kept.map((line, i) => (
        <li key={i} className="space-y-1 text-sm leading-relaxed">
          <p className="text-xs font-semibold text-muted-foreground">
            {line.where} · {line.original ? "Your own words kept" : "Left out"}
          </p>
          {line.original && <p className="text-foreground">{line.original}</p>}
          <p className="text-muted-foreground line-through">{line.text}</p>
          <p className="text-xs font-medium text-warning">{line.reason}</p>
        </li>
      ))}
    </ul>
  );
}
