import { withoutOpenQuestion } from "@/lib/plan/interview/engine";
import { projectJob, visibleMaster } from "@/lib/tailoring/fact-check/sources";
import { getExperienceDurationYears } from "@/lib/tailoring/resume-text";
import type { Resume } from "@/types";
import { withoutContact } from "./contact";
import { keptText } from "./draft";
import { entryAt, entryBullets, entryName, isJob, joined, type Entry } from "./entry";
import type { InterviewRequest, ResumeInterview, Wanted } from "./types";

function aboutEntry(resume: Resume, entry: Entry): string {
  if (isJob(entry)) {
    return joined([joined([entry.job_title, entry.company, entry.location]), joined([entry.start_date, entry.end_date || "Present"], " - ")], ". ");
  }
  const job = projectJob(resume.experience, entry);
  return joined([joined([entry.name, entry.role]), entry.date, job && `Done at ${joined([job.company, job.job_title])}`], ". ");
}

/** What to send for the next step. Only this entry, what the user said, and the style of a few other bullets. */
export function buildRequest(resume: Resume, index: number, interview: ResumeInterview, wanted: Wanted): InterviewRequest | null {
  const { kind } = interview.entry;
  const entry = entryAt(resume, kind, index);
  if (!entry) return null;
  const clean = (text: string) => withoutContact(text, resume);
  const shown = visibleMaster(resume);
  const lines = interview.draft?.lines ?? [];
  return {
    wanted,
    entry: {
      kind,
      isNew: Boolean(interview.form),
      about: clean(aboutEntry(resume, entry)),
      bullets: entryBullets(entry).map(clean),
      technologies: (entry.technologies || []).map(clean),
      notes: clean(entry.context_notes || ""),
      workYears: isJob(entry) && entry.start_date ? (getExperienceDurationYears(entry) ?? 0) : 0,
    },
    goal: clean(interview.goal),
    material: clean(interview.material),
    turns: withoutOpenQuestion(interview.turns).map((t) => (t.answer ? { ...t, answer: { ...t.answer, text: clean(t.answer.text) } } : t)),
    style: [...shown.experience, ...shown.projects]
      .filter((e) => entryName(e) !== entryName(entry))
      .flatMap((e) => entryBullets(e).slice(0, 2))
      .slice(0, 6)
      .map(clean),
    previous: lines.flatMap((l) => [
      ...(l.text.trim() ? [{ text: clean(l.text), wanted: l.on }] : []),
      // What stays because the user didn't take the new line, or goes because they removed it.
      ...(l.on && l.text.trim() ? [] : l.old.map((text) => ({ text: clean(text), wanted: !l.on }))),
    ]),
    typed: lines.filter((l) => l.on && l.text !== l.written).map((l) => clean(keptText(l))),
    corrections: interview.corrections.map(clean),
  };
}
