import { enabledDirections, type SearchPlan } from "@/lib/plan/types";
import { emptyResult, finishWord, storePage } from "@/lib/queue/find";
import { fetchRemoteOkList } from "../remote-feeds";
import { notToday, type JobSource } from "./source";

/** Lists read besides the newest jobs. */
const TAGS = 8;
/** The list of the newest jobs of all kinds. */
const NEWEST = "newest";

/** The lists to read, with the kind of work each belongs to. */
export function remoteOkLists(plan: SearchPlan): Map<string, string | null> {
  // Turns between kinds of work, so the limit doesn't leave the last ones out.
  const lists = new Map<string, string | null>([[NEWEST, null]]);
  const directions = enabledDirections(plan);
  const longest = Math.max(0, ...directions.map((d) => d.remoteTags.length));
  for (let i = 0; i < longest; i++) {
    for (const d of directions) {
      const tag = d.remoteTags[i];
      if (tag && !lists.has(tag) && lists.size <= TAGS) lists.set(tag, d.id);
    }
  }
  return lists;
}

export const remoteOk: JobSource = {
  id: "remote_ok",

  due: (ctx) => notToday([...remoteOkLists(ctx.plan).keys()], ctx),

  /** Jobs from these lists. RemoteOK sends the text along. */
  async find(ctx, names) {
    const result = emptyResult();
    const lists = remoteOkLists(ctx.plan);
    for (const name of names) {
      const jobs = await fetchRemoteOkList(name === NEWEST ? null : name);
      if (jobs) {
        await storePage(
          ctx,
          "remote_ok",
          jobs.map((job) => ({
            listingId: job.job_id,
            title: job.job_title!,
            company: job.company,
            location: job.location,
            url: job.application_url ?? null,
            postedAt: job.posted_at ?? null,
            searchWord: name === NEWEST ? null : name,
            direction: lists.get(name) ?? null,
            post: job,
          })),
          result
        );
      }
      await finishWord(ctx, "remote_ok", name, jobs !== null, result);
    }
    return result;
  },

  /** The text comes with the list, so there is no page to open. */
  read: async () => ({ kind: "failed", reason: "RemoteOK sent no text" }),
};
