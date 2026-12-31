import { UPSTREAM_URL } from "@/lib/brand";
import type { BrokenKind } from "./health";

/** What the app says about a job site that stopped working. No fetching here: the report shows it. */

const PROBLEMS: Record<BrokenKind, string> = {
  refused: "It refuses our requests",
  not_found: "The address of its list is gone",
  no_answer: "It doesn't answer",
  unexpected: "It answers in another form than before",
  no_jobs: "It gives no jobs any more",
  bad_jobs: "Most of its jobs can't be read properly",
};

export const isBrokenKind = (kind: unknown): kind is BrokenKind => typeof kind === "string" && Object.hasOwn(PROBLEMS, kind);

export const brokenSiteText = (label: string, today: boolean): string =>
  today ? `${label} isn't working right now. We try again every day.` : `${label} wasn't working on this day.`;

/** A pre-filled GitHub issue. Issues are public, so it holds nothing about the user, the plan or a job. */
export function brokenSiteIssueUrl({ label, kind, day, version }: { label: string; kind: BrokenKind; day: string; version: string }): string {
  const body = [`Job site: ${label}`, `Problem: ${PROBLEMS[kind]} (${kind})`, `Date: ${day}`, `Shortlisted: ${version}`].join("\n");
  return `${UPSTREAM_URL}/issues/new?${new URLSearchParams({ title: `Job site not working: ${label}`, body })}`;
}
