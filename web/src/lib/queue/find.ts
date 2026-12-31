import type { SupabaseClient } from "@supabase/supabase-js";
import { markTermsRun } from "@/lib/plan/term-runs";
import type { SearchPlan } from "@/lib/plan/types";
import type { LinkedInRunGuard } from "@/lib/scraper/linkedin-transport";
import type { ListCheck } from "@/lib/scraper/sources/health";
import { findDuplicateJobId, getExistingJobsCache } from "@/lib/scraper/supabase-utils";
import type { CareersFutureConfig, LinkedInConfig } from "@/lib/scraper/types";
import { certainNo } from "./certain-no";
import { addListings } from "./store";
import type { Listing, QueueSource } from "./types";

/**
 * What the searches of all sites share (scraper/sources/): every job a site shows goes in the
 * queue. Nothing is judged here except the certain no's. Each page is stored as soon as it arrives,
 * so a stopped search keeps what it found, and its search word comes up again.
 */

/** Listings per database call. */
const CHUNK = 200;

export interface FindContext {
  supabase: SupabaseClient;
  plan: SearchPlan;
  linkedinConfig: LinkedInConfig;
  careersFutureConfig: CareersFutureConfig;
  /** Only for LinkedIn, inside withLinkedInPause. `lookbacks`: how far back each search word goes. */
  linkedin?: { guard: LinkedInRunGuard; lookbacks: Record<string, string> };
}

export interface FindResult {
  /** Listings the site showed, repeats between searches included. */
  shown: number;
  added: number;
  inQueue: number;
  repeats: number;
  alreadySaved: number;
  certainNo: number;
  /** Search words, tags or companies that were read to the end. */
  finished: string[];
  /** The ones that weren't. They come up again. */
  unfinished: string[];
  /** What each list answered, on sites that are checked (sources/health.ts). */
  checks: ListCheck[];
}

export const emptyResult = (): FindResult => ({
  shown: 0,
  added: 0,
  inQueue: 0,
  repeats: 0,
  alreadySaved: 0,
  certainNo: 0,
  finished: [],
  unfinished: [],
  checks: [],
});

/** Stores one page. Says whether anything on it was new. */
export async function storePage({ supabase, plan }: Pick<FindContext, "supabase" | "plan">, source: QueueSource, page: Listing[], result: FindResult): Promise<boolean> {
  const saved = await getExistingJobsCache(supabase);
  const wanted = new Map<string, Listing>();
  result.shown += page.length;
  for (const listing of page) {
    if (findDuplicateJobId(listing.listingId, listing.company, listing.title, saved)) result.alreadySaved++;
    else if (certainNo(plan, listing)) result.certainNo++;
    else wanted.set(listing.listingId, listing);
  }

  const listings = [...wanted.values()];
  let added = 0;
  for (let i = 0; i < listings.length; i += CHUNK) {
    const stored = await addListings(supabase, source, listings.slice(i, i + CHUNK));
    added += stored.added.length;
    result.inQueue += stored.seen.length;
    result.repeats += stored.repeats.length;
  }
  result.added += added;
  return added > 0;
}

/** A search counts as run only when it was read to the end. */
export async function finishWord(ctx: Pick<FindContext, "supabase">, source: QueueSource | "ats", word: string, ok: boolean, result: FindResult): Promise<void> {
  (ok ? result.finished : result.unfinished).push(word);
  if (ok) await markTermsRun(ctx.supabase, source, [word]);
}
