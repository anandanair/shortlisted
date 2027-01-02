import { enabledDirections, type SearchPlan } from "@/lib/plan/types";
import { emptyResult, finishWord, storePage } from "@/lib/queue/find";
import { parseDefinition, type ListDefinition, type SiteDefinition } from "./definition";
import type { DefinedSiteId } from "./definitions";
import type { ListCheck } from "./health";
import { readJob, readList, type ListPage } from "./reader";
import { notToday, openPage, type JobSource } from "./source";

interface FeedList {
  list: ListDefinition;
  /** The plan's tag, and the site's word for it. */
  tag?: string;
  siteTag?: string;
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
    const asked = new Set<string>();
    // Turns between kinds of work, so the limit doesn't leave the last ones out.
    for (let i = 0; i < longest; i++) {
      for (const d of directions) {
        const tag = d.remoteTags[i];
        if (!tag || lists.has(tag) || left <= 0) continue;
        const siteTag = list.tags ? (Object.hasOwn(list.tags, tag) ? list.tags[tag] : null) : tag;
        if (!siteTag || asked.has(siteTag)) continue;
        asked.add(siteTag);
        lists.set(tag, { list, tag, siteTag, direction: d.id });
        left--;
      }
    }
  }
  return lists;
}

/** Reads a list, and counts what it gave. */
async function checkedList(
  definition: SiteDefinition,
  feed: Pick<FeedList, "list" | "siteTag">,
  onPage: (page: ListPage) => Promise<boolean>
): Promise<{ ok: boolean; check: ListCheck }> {
  const check: ListCheck = { failure: null, items: 0, jobs: 0, bad: 0 };
  const read = await readList(definition, { list: feed.list, tag: feed.siteTag }, (page) => {
    check.items += page.items;
    check.jobs += page.jobs.length;
    check.bad += page.bad;
    return onPage(page);
  });
  if (!read.ok) check.failure = read.failure;
  return { ok: read.ok, check };
}

/** A job site that is described as data (definitions/). Its lists hold the text of every job, or its `page` gives it. */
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
        const { check, ok } = await checkedList(definition, feed, ({ jobs }) =>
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
              // Without its text, the job is opened by its id when its turn comes.
              post: definition.page && !job.description ? null : job,
            })),
            result
          )
        );
        result.checks.push(check);
        await finishWord(ctx, id, name, ok, result);
      }
      return result;
    },

    read: async (job) =>
      definition.page
        ? openPage((onGone) => readJob(definition, job.listing_id, onGone))
        : { kind: "failed", reason: `${definition.name} sent no text` }, // the text comes with the list, so there is no page to open

    /** The first page of its first list that isn't about one tag. */
    async test() {
      const list = definition.lists.find((l) => !l.maxTags) ?? definition.lists[0];
      return (await checkedList(definition, { list: { ...list, maxPages: 1 } }, async () => false)).check;
    },
  };
}
