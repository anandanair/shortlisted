import type { SupabaseClient } from "@supabase/supabase-js";
import { isServerlessEnvironment } from "@/lib/system/local-scheduler";
import { jobsWithDraft } from "./drafts";
import { isBeingWritten, type ResumeStage } from "./stage";
import { NotCheckedError, resumesLeftToday, tailorJob } from "./tailor-job";

/** Time to undo "Interested" before the AI starts writing. */
export const UNDO_MS = 10_000;

// On globalThis so every route shares the same line.
const shared = globalThis as unknown as { shortlistedTailoring?: { stages: Map<string, ResumeStage>; last: Promise<void> } };

/** Where the resume of a job stands that was just marked as interested, or null when nothing is going on. */
export const resumeStage = (jobId: string): ResumeStage | null => shared.shortlistedTailoring?.stages.get(jobId) ?? null;

/** The same for several jobs, also after a restart: a written resume that waits for its check is in the database. */
export async function resumeStages(supabase: SupabaseClient, jobIds: string[]): Promise<Map<string, ResumeStage | null>> {
  const stages = new Map(jobIds.map((id) => [id, resumeStage(id)]));
  const drafts = await jobsWithDraft(supabase, jobIds.filter((id) => !isBeingWritten(stages.get(id) ?? null)));
  for (const id of drafts) stages.set(id, "unchecked");
  return stages;
}

/**
 * Tailors a resume for a job the user just marked as interested, one job at a time. What doesn't
 * happen here (daily limit reached, the AI failed, the app was closed) is done in a later visit.
 */
export function tailorSoon(supabase: SupabaseClient, jobId: string): void {
  if (isServerlessEnvironment()) return;
  const line = (shared.shortlistedTailoring ??= { stages: new Map(), last: Promise.resolve() });
  const now = line.stages.get(jobId);
  if (now === "soon" || now === "writing") return;
  line.stages.set(jobId, "soon");
  const timer = setTimeout(() => {
    line.last = line.last.then(async () => {
      try {
        // A resume that is already written only needs its check, whatever the limit.
        if ((await resumesLeftToday(supabase)).left <= 0 && (await jobsWithDraft(supabase, [jobId])).size === 0) {
          line.stages.set(jobId, "limit");
          return;
        }
        line.stages.set(jobId, "writing");
        await tailorJob(supabase, jobId, { onlyIfWaiting: true });
        line.stages.delete(jobId);
      } catch (err) {
        line.stages.set(jobId, err instanceof NotCheckedError ? "unchecked" : "failed");
        console.warn(`[Tailoring] ${jobId} waits for the next visit:`, (err as Error).message);
      }
    });
  }, UNDO_MS);
  timer.unref?.();
}
