import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Job, Resume, TailoringPreferences } from "@/types";
import type { TailoredDraft } from "./check-draft";

/**
 * Resumes that are written but not checked. They sit in `customized_resumes` without a job pointing
 * at them, so no screen offers them. The id comes from the job, so there is never more than one.
 */

const hash = (text: string) => crypto.createHash("sha256").update(text).digest("hex");

export function draftId(jobId: string): string {
  const h = hash(`resume-draft:${jobId}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Changes when the resume would be written differently: another main resume, job post or set of options. */
export const draftKey = (resume: Resume, job: Pick<Job, "job_title" | "description">, preferences?: Partial<TailoringPreferences> | null) =>
  hash(JSON.stringify([resume, job.job_title, job.description, preferences ?? null]));

/** What a draft row keeps inside `curation_plan`, next to the plan itself. */
type StoredPlan = TailoredDraft["curation_plan"] & { draft?: { key: string; cites: TailoredDraft["cites"] } };

export async function loadDraft(supabase: SupabaseClient, jobId: string, key: string): Promise<TailoredDraft | null> {
  const { data, error } = await supabase.from("customized_resumes").select("*").eq("id", draftId(jobId)).maybeSingle();
  if (error) throw new Error(`Couldn't look for a draft: ${error.message}`);
  const { draft, ...plan } = (data?.curation_plan ?? {}) as StoredPlan;
  if (!data || draft?.key !== key) return null;
  const { id: _id, created_at: _created, last_updated: _updated, resume_link: _link, curation_plan: _plan, tailoring_preferences, theme_config: _theme, ...resume } = data;
  return { resume, curation_plan: plan, tailoring_preferences, cites: draft.cites };
}

export async function saveDraft(supabase: SupabaseClient, jobId: string, key: string, draft: TailoredDraft): Promise<void> {
  const plan: StoredPlan = { ...draft.curation_plan, draft: { key, cites: draft.cites } };
  const row = { id: draftId(jobId), ...draft.resume, curation_plan: plan, tailoring_preferences: draft.tailoring_preferences };
  const { error } = await supabase.from("customized_resumes").upsert(row, { onConflict: "id" });
  if (error) throw new Error(`Couldn't keep the draft: ${error.message}`);
}

/** A draft that stays behind does no harm, so this never fails the resume. */
export async function deleteDraft(supabase: SupabaseClient, jobId: string): Promise<void> {
  const { error } = await supabase.from("customized_resumes").delete().eq("id", draftId(jobId));
  if (error) console.warn(`[Tailoring] The draft for ${jobId} couldn't be deleted: ${error.message}`);
}

/** Which of these jobs have a draft that waits for its check. */
export async function jobsWithDraft(supabase: SupabaseClient, jobIds: string[]): Promise<Set<string>> {
  if (jobIds.length === 0) return new Set();
  const byId = new Map(jobIds.map((id) => [draftId(id), id]));
  const { data, error } = await supabase.from("customized_resumes").select("id").in("id", [...byId.keys()]);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).flatMap((r) => byId.get(r.id as string) ?? []));
}
