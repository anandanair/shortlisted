import { cleanBulletList } from "@/lib/tailoring/resume-text";
import type { Experience, Project, Resume } from "@/types";
import type { EntryIdentity, EntryKind, NewEntryForm, ResumeInterview } from "./types";

export type Entry = Experience | Project;

const listOf = (resume: Resume, kind: EntryKind): Entry[] => (kind === "experience" ? resume.experience : resume.projects) || [];
export const joined = (parts: (string | null | undefined)[], between = ", ") => parts.map((p) => p?.trim()).filter(Boolean).join(between);

export const entryAt = (resume: Resume, kind: EntryKind, index: number): Entry | undefined => listOf(resume, kind)[index];

export const isJob = (entry: Entry): entry is Experience => "job_title" in entry || "company" in entry;

/** What the user knows the entry by, or "" when it has no name yet. */
export const entryName = (entry: Entry): string => (isJob(entry) ? joined([entry.job_title, entry.company], " · ") : (entry.name || "").trim());

export const entryBullets = (entry: Entry): string[] => cleanBulletList(entry.bullets, entry.description);

/** The part of the entry an interview can change, as one text to compare. */
export function entryContent(entry: Entry): string {
  const parts = [entryBullets(entry), (entry.technologies || []).map((t) => t.trim()).filter(Boolean), (entry.context_notes || "").trim()];
  return parts.some((p) => p.length > 0) ? JSON.stringify(parts) : "";
}

export function identify(entry: Entry, kind: EntryKind): EntryIdentity {
  const parts = isJob(entry) ? [entry.job_title, entry.company, entry.start_date] : [entry.name, entry.date];
  return { kind, key: parts.map((p) => (p || "").trim().toLowerCase()).join("|"), content: entryContent(entry) };
}

/**
 * The place of the entry an interview is about, or -1 when it isn't clear. A renamed entry is
 * still found by what it says.
 */
export function findEntry(resume: Resume, wanted: EntryIdentity): number {
  const all = listOf(resume, wanted.kind).map((e) => identify(e, wanted.kind));
  const places = (fits: (e: EntryIdentity) => boolean) => all.flatMap((e, i) => (fits(e) ? [i] : []));
  const sameKey = places((e) => e.key === wanted.key);
  if (sameKey.length === 1) return sameKey[0];
  const sameContent = places((e) => wanted.content !== "" && e.content === wanted.content && (sameKey.length === 0 || e.key === wanted.key));
  return sameContent.length === 1 ? sameContent[0] : -1;
}

export const EMPTY_FORM: NewEntryForm = { job_title: "", company: "", start_date: "", end_date: "", name: "", date: "" };

/** The new entry as the form has it, with nothing written yet. */
export function entryFromForm(kind: EntryKind, form: NewEntryForm): Entry {
  const empty = { technologies: [], bullets: [], description: "", context_notes: "" };
  if (kind === "experience") {
    return {
      job_title: form.job_title.trim(),
      company: form.company.trim(),
      location: "",
      start_date: form.start_date.trim(),
      end_date: form.end_date.trim(),
      ...empty,
    };
  }
  return { name: form.name.trim(), role: "", url: "", date: form.date.trim(), ...empty, ...(form.done_at !== undefined ? { done_at: form.done_at } : {}) };
}

/**
 * The entry an interview is about: the resume it is on, and its place there (-1 when it isn't
 * clear). A new entry is only on this copy, at the end, until its draft is accepted.
 */
export function placeOf(resume: Resume, { entry, form }: Pick<ResumeInterview, "entry" | "form">): { resume: Resume; index: number } {
  if (!form) return { resume, index: findEntry(resume, entry) };
  const index = listOf(resume, entry.kind).length;
  const added = entryFromForm(entry.kind, form);
  return {
    resume: isJob(added) ? { ...resume, experience: [...(resume.experience || []), added] } : { ...resume, projects: [...(resume.projects || []), added] },
    index,
  };
}
