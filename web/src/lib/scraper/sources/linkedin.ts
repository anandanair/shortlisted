import { wordsDueToday } from "@/lib/plan/rotation";
import { termDirections } from "@/lib/plan/to-profile";
import { emptyResult, finishWord, storePage } from "@/lib/queue/find";
import { fetchLinkedInJobDetails, fetchLinkedInJobIds, linkedInJobUrl, pauseBetweenSearches } from "../linkedin";
import { openPage, type JobSource } from "./source";

/** LinkedIn shows 10 jobs a page: 0, 10 and 20. */
const LAST_START = 20;

/**
 * LinkedIn's pause, daily limit and order are the visit's. Run `find` inside withLinkedInPause,
 * which provides the guard.
 */
export const linkedIn: JobSource = {
  id: "linkedin",

  due: ({ plan, runs, dayStart }) => wordsDueToday(plan, runs, dayStart).due,

  /** Up to 3 pages per search word. */
  async find(ctx, words) {
    if (!ctx.linkedin) throw new Error("LinkedIn is only searched with its guard.");
    const { guard, lookbacks } = ctx.linkedin;
    const config = ctx.linkedinConfig;
    const result = emptyResult();
    const directions = termDirections(ctx.plan);
    for (const [i, word] of words.entries()) {
      // After a "slow down" the other words wait for the next visit.
      if (guard.stopped || guard.slowed) {
        result.unfinished.push(word);
        continue;
      }
      if (i > 0) await pauseBetweenSearches(guard, config);
      let failed = false;
      await fetchLinkedInJobIds(
        word,
        config.location,
        { ...config, jobPostingDate: lookbacks[word.toLowerCase()] ?? config.jobPostingDate },
        {
          guard,
          maxStart: LAST_START,
          onFailed: () => (failed = true),
          onPage: (jobs) =>
            storePage(
              ctx,
              "linkedin",
              jobs.flatMap((job) =>
                job.job_title
                  ? [
                      {
                        listingId: job.job_id,
                        title: job.job_title,
                        company: job.company ?? null,
                        location: job.location ?? null,
                        url: linkedInJobUrl(job.job_id),
                        postedAt: job.posted_at ?? null,
                        searchWord: word,
                        direction: directions.get(word.toLowerCase()) ?? null,
                      },
                    ]
                  : []
              ),
              result
            ),
        }
      );
      await finishWord(ctx, "linkedin", word, !failed && !guard.stopped, result);
    }
    return result;
  },

  async read(job, { linkedinConfig, guard }) {
    const card = {
      job_id: job.listing_id,
      job_title: job.title,
      company: job.company,
      location: job.location,
      posted_at: job.posted_at,
    };
    let stopped = false;
    const result = await openPage(async (onGone) => {
      const post = await fetchLinkedInJobDetails(job.listing_id, card, linkedinConfig, guard, onGone);
      stopped = !post && Boolean(guard?.stopped);
      return post;
    });
    return stopped ? { kind: "stopped" } : result;
  },
};
