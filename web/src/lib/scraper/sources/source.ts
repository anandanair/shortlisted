import type { TermRuns } from "@/lib/plan/rotation";
import type { SearchPlan } from "@/lib/plan/types";
import type { FindContext, FindResult } from "@/lib/queue/find";
import type { ClaimedJob } from "@/lib/queue/types";
import type { LinkedInRunGuard } from "../linkedin-transport";
import type { LinkedInConfig, ScrapedJob } from "../types";
import type { ListCheck } from "./health";
import type { SiteId } from "./registry";

/** One job site: what to look for today, how to find jobs and how to open one. */
export interface JobSource {
  id: SiteId;
  /** Search words, tags or companies to read in this visit. Empty when there is nothing to do. */
  due(ctx: DueContext): string[];
  /** Puts every job these show in the queue. */
  find(ctx: FindContext, due: string[]): Promise<FindResult>;
  /** Opens one job. */
  read(job: ClaimedJob, ctx: ReadContext): Promise<ReadResult>;
  /** One request that a working site answers with jobs. Only sites with a test are checked (health.ts). */
  test?(ctx: FindContext): Promise<ListCheck>;
}

export interface DueContext {
  plan: SearchPlan;
  /** When each search last ran on this site. */
  runs: TermRuns;
  /** Midnight in the user's time zone. */
  dayStart: number;
  /** The first search after setup: only a few search words. */
  quick: boolean;
}

export interface ReadContext {
  linkedinConfig: LinkedInConfig;
  guard?: LinkedInRunGuard;
}

export type ReadResult =
  | { kind: "read"; post: ScrapedJob }
  /** The job isn't there any more, or takes no more applications. */
  | { kind: "gone" }
  | { kind: "failed"; reason: string }
  /** LinkedIn wants us to stop. It isn't this job's fault. */
  | { kind: "stopped" };

/** The names that weren't searched yet today. */
export const notToday = (names: string[], { runs, dayStart }: Pick<DueContext, "runs" | "dayStart">): string[] =>
  names.filter((name) => (runs.get(name.trim().toLowerCase()) ?? 0) < dayStart);

/** Shorter texts say too little to judge. */
const MIN_TEXT = 80;

/** Opens a page with `open`, which calls `onGone` when the job isn't there any more. */
export async function openPage(open: (onGone: () => void) => Promise<ScrapedJob | null>): Promise<ReadResult> {
  let gone = false;
  const post = await open(() => void (gone = true));
  if (gone) return { kind: "gone" };
  if (!post) return { kind: "failed", reason: "The page couldn't be read" };
  if ((post.description ?? "").trim().length < MIN_TEXT) return { kind: "failed", reason: "The page has almost no text" };
  return { kind: "read", post };
}
