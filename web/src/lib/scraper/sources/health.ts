import type { TermRuns } from "@/lib/plan/rotation";
import type { ScrapedJob } from "../types";
import type { ListFailure } from "./reader";

/**
 * Whether a job site stopped working, from what it answered. One odd answer is never enough: the
 * visit (queue/visit.ts) asks once more, and tells the user only when that goes wrong too.
 */

/** What a list gave, or one search on a site that is searched by word. */
export interface ListCheck {
  /** Null when it could be read. */
  failure: ListFailure | null;
  /** Everything it showed. */
  items: number;
  /** The ones that became jobs. */
  jobs: number;
  /** The ones that miss a title or company, still hold HTML, or link to another site. */
  bad: number;
}

/** no_jobs: it always had some until now. bad_jobs: most of them can't be used. The rest is why it couldn't be read. */
export type BrokenKind = ListFailure | "no_jobs" | "bad_jobs";
export interface BrokenSite<Id extends string = string> {
  site: Id;
  kind: BrokenKind;
}
const KINDS: BrokenKind[] = ["refused", "not_found", "no_answer", "unexpected", "no_jobs", "bad_jobs"];

const DAY_MS = 86_400_000;
/** A site that gave jobs in this time and gives none now is suspicious. */
export const GAVE_JOBS_MS = 14 * DAY_MS;
/** Refusing or not answering is normal now and then. After this long it isn't. */
const SILENT_MS = 3 * DAY_MS;

/** Tags, also escaped ones. A stray "&amp;" is common on healthy sites, so it doesn't count. */
const HTML = /<\/?[a-z][a-z0-9]*(\s[^<>]*)?\/?>|&lt;\/?[a-z]/i;

export const holdsHtml = (text: string | null | undefined): boolean => HTML.test(text ?? "");

/** A job that shows the site changed. `hosts` are the site's own ones. */
export function isBadJob(job: Pick<ScrapedJob, "job_title" | "company" | "description" | "application_url"> | null, hosts: string[]): boolean {
  if (!job?.job_title || !job.company) return true;
  if ([job.job_title, job.company, job.description].some(holdsHtml)) return true;
  if (!job.application_url) return false;
  const host = new URL(job.application_url).hostname;
  return !hosts.map((own) => own.replace(/^www\./, "")).some((own) => host === own || host.endsWith(`.${own}`));
}

/** Why these answers are suspicious, or null. A site that refuses or doesn't answer isn't: see `silence`. */
export function suspicion(checks: ListCheck[], gaveJobsLately: boolean): BrokenKind | null {
  const failed = checks.find(({ failure }) => failure === "unexpected" || failure === "not_found");
  if (failed) return failed.failure;
  const read = checks.filter(({ failure }) => failure === null);
  if (read.length === 0) return null;
  const sum = (key: "items" | "jobs" | "bad") => read.reduce((n, check) => n + check[key], 0);
  if (sum("bad") > sum("items") / 2) return "bad_jobs";
  // Where some lists couldn't be read, the jobs may be in those.
  return sum("jobs") === 0 && read.length === checks.length && gaveJobsLately ? "no_jobs" : null;
}

/** Why nothing could be read, when the site refused or didn't answer every time. A list that gave its first pages wasn't silent. */
export const silence = (checks: ListCheck[]): BrokenKind | null =>
  checks.length > 0 && checks.every(({ failure, items }) => items === 0 && (failure === "refused" || failure === "no_answer")) ? checks[0].failure : null;

// ---- What is remembered between visits, next to when each search ran (search_term_runs) ----

/** The `source` these notes have there, apart from the site's own searches. */
export const notesOf = (site: string): string => `health:${site}`;
/** The one test request of a day. */
export const TESTED = "tested";
/** The first time it didn't answer since it last worked. */
export const SILENT = "silent";
export const brokenNote = (kind: BrokenKind): string => `broken:${kind}`;

/** Why the site was found broken today. It is left alone until tomorrow. */
export const brokenToday = (notes: TermRuns, dayStart: number): BrokenKind | null => KINDS.find((kind) => (notes.get(brokenNote(kind)) ?? 0) >= dayStart) ?? null;

export const testedToday = (notes: TermRuns, dayStart: number): boolean => (notes.get(TESTED) ?? 0) >= dayStart;

/** first: it only just stopped answering. broken: that was days ago, and nothing worked since. */
export function silentFor(notes: TermRuns, searches: TermRuns, now: number): "first" | "waiting" | "broken" {
  const since = notes.get(SILENT) ?? 0;
  if (since === 0 || since <= Math.max(0, ...searches.values())) return "first";
  return now - since >= SILENT_MS ? "broken" : "waiting";
}
