import { jobPageOf, siteOfSource } from "@/lib/scraper/sources/registry";
import type { Job } from "@/types";

/** Where to apply for a job: its own form when we know it, else its page on the site it was found on. */
export function jobFormUrl(job: Pick<Job, "job_id" | "provider" | "application_url">): string {
  if (job.application_url?.startsWith("http")) return job.application_url;
  const site = siteOfSource(job.provider);
  return (site && jobPageOf(site, job.job_id)) || `https://www.linkedin.com/jobs/view/${job.job_id}`;
}
