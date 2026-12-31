import { emptyResult, finishWord, storePage } from "@/lib/queue/find";
import type { ClaimedJob, QueueSource } from "@/lib/queue/types";
import {
  fetchAshbyJobDetails,
  fetchGreenhouseJobDetails,
  fetchLeverJobDetails,
  listCompanyJobs,
  type SingleAtsJobDetails,
} from "../ats-boards";
import type { ScrapedJob } from "../types";
import { notToday, openPage, type JobSource } from "./source";

const PAGES: Partial<Record<QueueSource, typeof fetchGreenhouseJobDetails>> = {
  greenhouse: fetchGreenhouseJobDetails,
  lever: fetchLeverJobDetails,
  ashby: fetchAshbyJobDetails,
};

/** "gh_stripe_123" is job 123 of company page "stripe". */
export function companyPageId(listingId: string): { slug: string; id: string } | null {
  const [, slug, id] = /^[a-z]+_(.+)_([^_]+)$/.exec(listingId) ?? [];
  return slug && id ? { slug, id } : null;
}

const toPost = (details: SingleAtsJobDetails, job: ClaimedJob): ScrapedJob => ({
  job_id: job.listing_id,
  company: details.company,
  job_title: details.title,
  location: details.location,
  level: "Not specified",
  provider: details.provider,
  description: details.description,
  posted_at: job.posted_at,
  workplace_type: details.workplace_type,
  application_url: details.application_url,
});

export const companyPages: JobSource = {
  id: "ats",

  due: (ctx) => notToday(ctx.plan.companies, ctx),

  /** Every job on these companies' pages, without the text. */
  async find(ctx, companies) {
    const result = emptyResult();
    for (const company of companies) {
      const page = await listCompanyJobs(company);
      if (page) {
        await storePage(
          ctx,
          page.site,
          page.jobs.map((job) => ({
            listingId: job.job_id,
            title: job.title,
            company: job.company,
            location: job.location,
            url: job.url,
            postedAt: job.posted_at,
            searchWord: null,
            direction: null,
          })),
          result
        );
      }
      await finishWord(ctx, "ats", company, page !== null, result);
    }
    return result;
  },

  read: (job) =>
    openPage(async (onGone) => {
      const at = companyPageId(job.listing_id);
      const details = at ? await PAGES[job.source]?.(at.slug, at.id, onGone) : null;
      return details ? toPost(details, job) : null;
    }),
};
