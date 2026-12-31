import { wordsDueToday } from "@/lib/plan/rotation";
import { termDirections } from "@/lib/plan/to-profile";
import { emptyResult, finishWord, storePage } from "@/lib/queue/find";
import { QUICK_WORDS } from "@/lib/queue/pace";
import { careersFutureJobUrl, fetchCareersFutureJobDetails, getCompanyName, searchCareersFuture, type CFSearchResultItem } from "../careers-future";
import { holdsHtml, type ListCheck } from "./health";
import { openPage, type JobSource } from "./source";

const PAGES = 2;
const PAUSE_MS = 2_500;

const COMMON_WORD = "manager";

function count(check: ListCheck, items: CFSearchResultItem[]): void {
  check.items += items.length;
  for (const item of items) {
    const [title, company] = [item?.title?.trim(), item && getCompanyName(item)];
    if (item?.uuid?.trim() && title) check.jobs++;
    if (!item?.uuid?.trim() || !title || !company || holdsHtml(title) || holdsHtml(company)) check.bad++;
  }
}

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
      const check: ListCheck = { failure: null, items: 0, jobs: 0, bad: 0 };
      const read = await searchCareersFuture(
        word,
        ctx.careersFutureConfig,
        (items) => {
          count(check, items);
          return storePage(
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
          );
        },
        { maxPages: PAGES }
      );
      if (!read.ok) check.failure = read.failure;
      result.checks.push(check);
      await finishWord(ctx, "careers_future", word, read.ok, result);
    }
    return result;
  },

  read: (job) => openPage((onGone) => fetchCareersFutureJobDetails(job.listing_id, undefined, onGone)),

  /** The first page of a word that always finds something. */
  async test(ctx) {
    const check: ListCheck = { failure: null, items: 0, jobs: 0, bad: 0 };
    const config = { ...ctx.careersFutureConfig, categories: [], employmentTypes: [] };
    const read = await searchCareersFuture(COMMON_WORD, config, async (items) => (count(check, items), false), { maxPages: 1, suggestions: false });
    return read.ok ? check : { ...check, failure: read.failure };
  },
};
