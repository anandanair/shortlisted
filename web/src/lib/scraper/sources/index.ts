import { careersFuture } from "./careers-future";
import { companyPages } from "./company-pages";
import { linkedIn } from "./linkedin";
import { DEFINED_SITES, DEFINITIONS, type DefinedSiteId } from "./definitions";
import { feedSource } from "./feed";
import type { SiteId } from "./registry";
import type { JobSource } from "./source";

export const JOB_SOURCES: Record<SiteId, JobSource> = {
  linkedin: linkedIn,
  careers_future: careersFuture,
  ...(Object.fromEntries(DEFINED_SITES.map((id) => [id, feedSource(id, DEFINITIONS[id])])) as Record<DefinedSiteId, JobSource>),
  ats: companyPages,
};
