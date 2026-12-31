import { wordsDueToday } from "@/lib/plan/rotation";
import { termDirections } from "@/lib/plan/to-profile";
import { emptyResult, finishWord, storePage } from "@/lib/queue/find";
import { QUICK_WORDS } from "@/lib/queue/pace";
import { careersFutureJobUrl, fetchCareersFutureJobDetails, getCompanyName, searchCareersFuture } from "../careers-future";
import { openPage, type JobSource } from "./source";

const PAGES = 2;
const PAUSE_MS = 2_500;

export const careersFuture: JobSource = {
  id: "careers_future",

  due({ plan, runs, dayStart, quick }) {
    const { due } = wordsDueToday(plan, runs, dayStart);
    return quick ? due.slice(0, QUICK_WORDS) : due;
  },

  /** The newest 200 jobs per search word at most. */
  async find(ctx, words) {
    const result = emptyResult();
    const directions = termDirections(ctx.plan);
    for (const [i, word] of words.entries()) {
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      const ok = await searchCareersFuture(
        word,
        ctx.careersFutureConfig,
        (items) =>
          storePage(
            ctx,
            "careers_future",
            items.flatMap((item) => {
              const id = item.uuid?.trim();
              const title = item.title?.trim();
              if (!id || !title) return [];
              const day = item.metadata?.newPostingDate;
              return [
                {
                  listingId: id,
                  title,
                  company: getCompanyName(item),
                  location: "Singapore",
                  url: careersFutureJobUrl(id),
                  postedAt: day && !Number.isNaN(Date.parse(day)) ? new Date(day).toISOString() : null,
                  searchWord: word,
                  direction: directions.get(word.toLowerCase()) ?? null,
                },
              ];
            }),
            result
          ),
        PAGES
      );
      await finishWord(ctx, "careers_future", word, ok, result);
    }
    return result;
  },

  read: (job) => openPage((onGone) => fetchCareersFutureJobDetails(job.listing_id, undefined, onGone)),
};
