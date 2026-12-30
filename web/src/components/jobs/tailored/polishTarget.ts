import type { InlineAiAssistRequest } from "@/components/resume/ResumeFormFields";
import { bulletsOf } from "@/lib/tailoring/fact-check/sources";
import type { PolishTarget } from "@/lib/tailoring/polish";
import type { Resume } from "@/types";

/** The piece an AI button belongs to, with what it says now. Null when it isn't there any more. */
export function polishTarget(resume: Resume, { targetType, index = -1, customSectionId }: InlineAiAssistRequest): PolishTarget | null {
  if (targetType === "summary") return { targetType, text: resume.summary || "" };
  if (targetType === "experience") {
    const job = resume.experience?.[index];
    return job ? { targetType, company: job.company || "", jobTitle: job.job_title || "", bullets: bulletsOf(job) } : null;
  }
  if (targetType === "project") {
    const project = resume.projects?.[index];
    return project ? { targetType, name: project.name || "", bullets: bulletsOf(project) } : null;
  }
  const entry = resume.custom_sections?.find((cs) => cs.id === customSectionId)?.entries?.[index];
  return entry && customSectionId ? { targetType, sectionId: customSectionId, title: entry.title || "", bullets: bulletsOf(entry) } : null;
}
