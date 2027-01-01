import { JOB_SOURCES } from "@/lib/scraper/sources";
import type { ReadContext, ReadResult } from "@/lib/scraper/sources/source";
import { siteOf } from "./sites";
import type { ClaimedJob } from "./types";

/** Opens one job's page. */
export const readPost = (job: ClaimedJob, ctx: ReadContext): Promise<ReadResult> => JOB_SOURCES[siteOf(job.source)].read(job, ctx);
