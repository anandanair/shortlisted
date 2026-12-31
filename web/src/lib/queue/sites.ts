import type { PlanSourceId } from "@/lib/plan/types";
import { perSite, siteOfSource } from "@/lib/scraper/sources/registry";
import type { QueueSource } from "./types";

/** The queue's sources behind each job site of the plan. Company pages can be on any of three. */
export const SITE_SOURCES: Record<PlanSourceId, QueueSource[]> = perSite((site) => site.sources.map(({ id }) => id));

export const siteOf = (source: QueueSource): PlanSourceId => siteOfSource(source)?.id ?? "ats";
