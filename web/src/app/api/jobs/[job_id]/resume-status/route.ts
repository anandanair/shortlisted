import { NextResponse } from "next/server";
import { resolveDbProfile } from "@/lib/demo/profile";
import { resumeStages } from "@/lib/tailoring/soon";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import type { CurationPlan } from "@/types";

export const dynamic = "force-dynamic";

/** How the resume of a job marked as interested is coming along, and the resume once it is there. */
export async function GET(_req: Request, { params }: { params: Promise<{ job_id: string }> }) {
  const { job_id } = await params;
  if ((await resolveDbProfile()) === "demo") return NextResponse.json({ stage: null, resume: null });
  // Before the database: a resume finished in between is then found by the next question, not missed.
  const supabase = createSupabaseStaticClient();
  const stages = await resumeStages(supabase, [job_id]).catch(() => null);
  if (!stages) return NextResponse.json({ error: "Couldn't check the resume." }, { status: 500 });
  const { data, error } = await supabase
    .from("jobs")
    .select("customized_resume_id, resume_score, resume_score_stage, dream_score, total_score, score_breakdown, customized_resumes(curation_plan)")
    .eq("job_id", job_id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Couldn't check the resume." }, { status: 500 });
  const { customized_resumes, ...job } = (data ?? {}) as Record<string, unknown>;
  const id = job.customized_resume_id;
  const fact_check = (customized_resumes as { curation_plan?: CurationPlan | null } | null)?.curation_plan?.fact_check;
  return NextResponse.json({ stage: stages.get(job_id) ?? null, resume: id ? { ...job, resume_link: `/api/customized_resumes/${id}/pdf`, fact_check: fact_check?.checked_at ? fact_check : null } : null });
}
