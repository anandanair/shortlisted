"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import { moveJob, type JobMove } from "@/lib/jobs/maybe";
import { updateRememberedJob } from "@/lib/jobs-list-memory";
import type { Job } from "@/types";

/** Jobs on their way to another list: a second click on the same job does nothing. */
const onTheirWay = new Map<string, { arrival: Promise<Job>; awaited: boolean }>();

/**
 * For "Not for me" and "Interested": a job that was just moved is saved and counted on its new list
 * first. Resolves to the job as it is then, or null when an earlier click already waits for it.
 */
export async function afterMove(job: Job): Promise<Job | null> {
  const going = onTheirWay.get(job.job_id);
  if (!going) return job;
  if (going.awaited) return null;
  going.awaited = true;
  return going.arrival;
}

/**
 * How long a job stays in place after the click, in ms. Without it, the next job slides under the
 * pointer and gets the second half of a double click.
 */
const DOUBLE_CLICK_MS = 500;

/** Moves a job between the list and Maybe, with Undo. `onMoved` also runs when it is undone. */
export function useMoveJob(onMoved: (job: Job) => void) {
  const { markJobMutated } = useRealtimeJobs();
  const [moving, setMoving] = useState(false);

  const save = useCallback(
    async (job: Job, to: JobMove, before?: Job, stay?: Promise<void>) => {
      markJobMutated(job.job_id);
      const moved = { ...job, ...(await moveJob(job.job_id, to, before)) };
      markJobMutated(job.job_id);
      await stay;
      updateRememberedJob(job.job_id, moved);
      onMoved(moved);
      return moved;
    },
    [markJobMutated, onMoved],
  );

  /** Says where the job went. Also for a job that moved because the user is interested in it. */
  const announce = useCallback(
    (before: Job, to: JobMove, text?: { title: string; description?: string; see?: () => void }) => {
      toast.success(text?.title ?? (to === "list" ? "Added to Matches" : "Moved to Maybe"), {
        description: text?.description,
        action: {
          label: "Undo",
          onClick: () => void save(before, to === "list" ? "maybe" : "list", before).catch(() => toast.error("Couldn't undo that. Check your connection and try again.")),
        },
        cancel: text?.see && { label: "See it", onClick: text.see },
        duration: 8000,
      });
    },
    [save],
  );

  const move = useCallback(
    async (job: Job, to: JobMove) => {
      if (onTheirWay.has(job.job_id)) return;
      let arrive!: (job: Job) => void;
      onTheirWay.set(job.job_id, { arrival: new Promise((resolve) => (arrive = resolve)), awaited: false });
      let now = job;
      setMoving(true);
      const stay = new Promise<void>((resolve) => setTimeout(resolve, DOUBLE_CLICK_MS));
      try {
        now = await save(job, to, undefined, stay);
        announce(job, to);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't move that job. Try again.");
        await stay;
      } finally {
        onTheirWay.delete(job.job_id);
        arrive(now);
        setMoving(false);
      }
    },
    [save, announce],
  );

  return { move, moving, announce };
}
