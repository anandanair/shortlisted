import * as cheerio from "cheerio";

/**
 * What a LinkedIn job page says about the job we asked for.
 * - "closed": it takes no more applications.
 * - "other_job": LinkedIn shows another job, which it does when the one we asked for is gone.
 */
export type LinkedInJobState = "open" | "closed" | "other_job";

/** The job a final URL points at: ".../jobPosting/123" or ".../jobs/view/nurse-at-acme-123". */
function jobIdInUrl(url: string | null | undefined): string | null {
  if (!url || !URL.canParse(url)) return null;
  return /\/(?:jobPosting|jobs\/view)\/(?:[^/]*-)?(\d+)\/?$/.exec(new URL(url).pathname)?.[1] ?? null;
}

/** The page's own job id. Lists of similar jobs have ids too, so only the job's own places count. */
function jobIdInPage($: cheerio.CheerioAPI): string | null {
  const own = $("#decoratedJobPostingId").html() ?? $("[data-semaphore-content-urn*='jobPosting:']").first().attr("data-semaphore-content-urn");
  return own?.match(/\d{6,}/)?.[0] ?? null;
}

/**
 * Only LinkedIn's own banner closes a job. The description isn't searched, because an open job can
 * have the same words in its text.
 */
export function linkedInJobState(html: string, finalUrl: string | null | undefined, jobId: string): LinkedInJobState {
  const $ = cheerio.load(html);
  const shown = [jobIdInUrl(finalUrl), jobIdInPage($)];
  if (shown.some((id) => id !== null && id !== jobId)) return "other_job";
  const banner = $(".closed-job, [class*='closed-job__']").length > 0;
  return banner || /no longer accepting applications/i.test($("[class*='top-card-layout']").text()) ? "closed" : "open";
}
