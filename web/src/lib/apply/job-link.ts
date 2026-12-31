import { siteOfSource } from "@/lib/scraper/sources/registry";
import type { Job } from "@/types";

/** Where to apply for a job: its own form when we know it, else its page on the site it was found on. */
export function jobFormUrl(job: Pick<Job, "job_id" | "provider" | "application_url">): string {
  if (job.application_url?.startsWith("http")) return job.application_url;
  const page = siteOfSource(job.provider)?.jobPage ?? "https://www.linkedin.com/jobs/view/{id}";
  return page.replace("{id}", () => job.job_id);
}
