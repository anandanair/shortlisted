import type { SupabaseClient } from "@supabase/supabase-js";
import type { SearchPlan } from "@/lib/plan/types";
import { MAY_BREAK, scoreFromAnswers } from "@/lib/scoring/from-answers";
import { planLimits } from "@/lib/scoring/limits";
import type { Sorter } from "@/lib/sorter";
import type { ScoreBreakdown } from "@/types";
import { readAll } from "./store";
import { untouchedMaybes } from "./to-jobs";
import type { QueueRow } from "./types";

type Row = Pick<QueueRow, "id" | "listing_id" | "status" | "reason" | "sorter" | "answers" | "post">;

function check(error: { message: string } | null): void {
  if (error) throw new Error(`Couldn't correct a job's work setup: ${error.message}`);
}

/**
 * Before 2026-12-30 the sorter was asked whether a job breaks a deal-breaker such as "Mostly on-site",
 * and it took that for a wish: remote jobs broke it. Code compares the setup now, so results with that
 * reason are worked out again from the saved answers. No AI is asked. Results that were right keep
 * their reason, and corrected ones aren't found again.
 */
export async function recheckSetupLimits(supabase: SupabaseClient, plan: SearchPlan, planVersion: number): Promise<number> {
  const labels = new Set(planLimits(plan).filter((l) => l.kind === "setup").map((l) => l.label));
  if (labels.size === 0) return 0;
  const reasons = new Set([...labels].map((label) => MAY_BREAK + label));

  // The text is needed too: it holds the pay.
  const rows = await readAll<Row>(
    (from, to) =>
      supabase
        .from("job_queue")
        .select("id, listing_id, status, reason, sorter, answers, post")
        .in("status", ["maybe", "no"])
        .eq("plan_version", planVersion)
        .like("reason", `${MAY_BREAK}%`)
        .not("answers", "is", null)
        .not("post", "is", null)
        .order("id")
        .range(from, to),
    "list jobs with a work setup limit"
  );

  let corrected = 0;
  for (const row of rows) {
    if (!row.reason || !reasons.has(row.reason) || !row.answers || !row.post) continue;
    let score;
    try {
      score = scoreFromAnswers(plan, row.answers, row.post, { sorter: row.sorter as Sorter["id"], planVersion });
    } catch {
      continue; // an answer is missing
    }
    if (score.reason === row.reason) continue;

    // The app first: if the visit stops in between, the next one does this job again.
    if (score.verdict !== "no") {
      const { data, error } = await supabase.from("jobs").select("score_breakdown").eq("job_id", row.listing_id).maybeSingle();
      check(error);
      const saved = data?.score_breakdown as ScoreBreakdown | null | undefined;
      if (saved) {
        // Only the limit changes, so an explanation that was written stays.
        const limits = [
          ...(score.score_breakdown.limits ?? []).filter((l) => labels.has(l.limit)),
          ...(saved.limits ?? []).filter((l) => !labels.has(l.limit)),
        ];
        const state = score.verdict === "good" ? { job_state: "new", maybe_reason: null } : { maybe_reason: score.reason };
        const updated = await untouchedMaybes(supabase, { ...state, score_breakdown: { ...saved, limits } })
          .eq("job_id", row.listing_id)
          .is("maybe_since", null);
        check(updated.error);
      }
    }
    const { error } = await supabase
      .from("job_queue")
      .update({ status: score.verdict, score: score.total_score, reason: score.reason })
      .eq("id", row.id)
      .eq("status", row.status);
    check(error);
    corrected++;
  }
  return corrected;
}
