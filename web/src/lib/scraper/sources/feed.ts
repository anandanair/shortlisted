import { enabledDirections, type SearchPlan } from "@/lib/plan/types";
import { emptyResult, finishWord, storePage } from "@/lib/queue/find";
import { parseDefinition, type ListDefinition, type SiteDefinition } from "./definition";
import { readList } from "./reader";
import type { DefinedSiteId } from "./definitions";
import { notToday, type JobSource } from "./source";

interface FeedList {
  list: ListDefinition;
  tag?: string;
  /** The kind of work a tag belongs to. */
  direction: string | null;
}

/** The lists to read for a plan: the site's own ones by name, then one per tag. */
function listsFor(definition: SiteDefinition, plan: SearchPlan): Map<string, FeedList> {
  const lists = new Map<string, FeedList>();
  for (const list of definition.lists) if (!list.maxTags) lists.set(list.name, { list, direction: null });
  const directions = enabledDirections(plan);
  const longest = Math.max(0, ...directions.map((d) => d.remoteTags.length));
  for (const list of definition.lists) {
    let left = list.maxTags ?? 0;
    // Turns between kinds of work, so the limit doesn't leave the last ones out.
    for (let i = 0; i < longest; i++) {
      for (const d of directions) {
        const tag = d.remoteTags[i];
        if (!tag || lists.has(tag) || left <= 0) continue;
        lists.set(tag, { list, tag, direction: d.id });
        left--;
      }
    }
  }
  return lists;
}

/** A job site that is described as data (definitions/). Its lists hold the text of every job. */
export function feedSource(id: DefinedSiteId, raw: unknown): JobSource {
  const definition = parseDefinition(raw);
  if (definition.id !== id) throw new Error(`The description of "${definition.id}" is listed as "${id}".`);
  return {
    id,

    due: (ctx) => notToday([...listsFor(definition, ctx.plan).keys()], ctx),

    async find(ctx, names) {
      const result = emptyResult();
      const lists = listsFor(definition, ctx.plan);
      for (const name of names) {
        const feed = lists.get(name);
        if (!feed) continue;
        const read = await readList(definition, feed, ({ jobs }) =>
          storePage(
            ctx,
            id,
            jobs.map((job) => ({
              listingId: job.job_id,
              title: job.job_title!,
              company: job.company,
              location: job.location,
              url: job.application_url ?? null,
              postedAt: job.posted_at ?? null,
              searchWord: feed.tag ?? null,
              direction: feed.direction,
              post: job,
            })),
            result
          )
        );
        await finishWord(ctx, id, name, read.ok, result);
      }
      return result;
    },

    /** The text comes with the list, so there is no page to open. */
    read: async () => ({ kind: "failed", reason: `${definition.name} sent no text` }),
  };
}
