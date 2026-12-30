import { NextResponse } from "next/server";
import { getJobById, getUserProfileByEmail } from "@/lib/supabase/queries";
import { loadScoringSettings } from "@/lib/scoring/score-one";
import { CheckUnavailableError, loadCheckers } from "@/lib/tailoring/fact-check/meaning";
import { polishItem, type PolishAction, type PolishTarget } from "@/lib/tailoring/polish";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import type { CurationPlan } from "@/types";

interface PolishBody {
  target?: PolishTarget;
  action?: PolishAction;
  customPrompt?: string;
  curationPlan?: CurationPlan | null;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ job_id: string }> },
) {
  try {
    const { job_id } = await params;
    if (!job_id) {
      return NextResponse.json({ error: "Job ID is required" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as PolishBody | null;
    const target = body?.target;
    if (!body?.action || !target || (target.targetType === "summary" ? typeof target.text !== "string" : !Array.isArray(target.bullets))) {
      return NextResponse.json({ error: "target and action are required" }, { status: 400 });
    }

    const [job, baseResume, { dbSettings }] = await Promise.all([
      getJobById(job_id),
      getUserProfileByEmail(),
      loadScoringSettings(createSupabaseStaticClient()),
    ]);

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    if (!baseResume) {
      return NextResponse.json(
        { error: "Master resume profile not found." },
        { status: 400 },
      );
    }

    const result = await polishItem(
      baseResume,
      target,
      { action: body.action, customPrompt: body.customPrompt },
      { job_title: job.job_title, company: job.company, description: job.description || "" },
      body.curationPlan,
      { checkers: loadCheckers(dbSettings ?? {}) },
    );
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    if (error instanceof CheckUnavailableError) {
      return NextResponse.json({ error: "The new text couldn't be checked, so nothing was changed. Try again in a few minutes." }, { status: 503 });
    }
    console.error("Error in tailor-assist:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to rewrite item" },
      { status: 500 },
    );
  }
}
