import { cleanBulletList } from "@/lib/tailoring/resume-text";
import type { Experience, Project, Resume } from "@/types";
import type { EntryIdentity, EntryKind } from "./types";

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
