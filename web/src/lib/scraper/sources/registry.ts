import { DEFINED_SITES, DEFINITIONS, type DefinedSiteId } from "./definitions";

/**
 * The job sites Shortlisted knows, and everything the app says about them. Every list of sites,
 * type and label comes from here. Client components use it too, so it must not import any code
 * that fetches.
 */

interface SiteInfo {
  /** Saved in plans, in `goal_<id>` and in `search_term_runs`. Never change one. */
  id: string;
  name: string;
  /** Other names for it, where a screen words it differently. */
  names?: Partial<Record<NamePlace, string>>;
  /** Why it is worth searching, shown next to it in the plan. */
  reason: string;
  /** Shown instead while it is switched off. */
  offReason?: string;
  /** What is searched for: the plan's search words, its tags or its companies, or nothing (only the newest jobs). */
  searchedBy: "words" | "tags" | "companies" | "nothing";
  /** Country codes it has jobs in. None means everywhere. Elsewhere the site is hidden. */
  countries: readonly string[];
  /** Only has remote jobs. */
  remoteOnly?: boolean;
  /** Only searched in the user's own place. The other sites list jobs from everywhere. */
  byPlace: boolean;
  /** What `job_queue.source` and `jobs.provider` say for its jobs. Never change one. */
  sources: readonly { id: string; name: string }[];
  /** A job's page, for jobs saved without a link. */
  jobPage?: string;
  /** What `job_id` has in front of the site's own id. */
  idPrefix?: string;
}

/** progress: a search's live progress, goals and the report. job: the job page. firstJobs: the first search. counts and stats: Analytics. */
type NamePlace = "progress" | "job" | "firstJobs" | "counts" | "stats";

const SEARCHED = [
  {
    id: "linkedin",
    name: "LinkedIn",
    reason: "The largest choice of jobs in most places",
    searchedBy: "words",
    countries: [],
    byPlace: true,
    sources: [{ id: "linkedin", name: "LinkedIn" }],
    jobPage: "https://www.linkedin.com/jobs/view/{id}",
  },
  {
    id: "careers_future",
    name: "MyCareersFuture",
    names: { stats: "CareersFuture" },
    reason: "Singapore's national job site",
    searchedBy: "words",
    countries: ["SG"],
    byPlace: true,
    sources: [{ id: "careers_future", name: "MyCareersFuture" }],
    jobPage: "https://www.mycareersfuture.gov.sg/job/{id}",
  },
] as const satisfies readonly SiteInfo[];

const COMPANY_PAGES = [
  {
    id: "ats",
    name: "Company career pages",
    names: { progress: "Company job boards", job: "Company site", firstJobs: "Company job board", counts: "Company sites" },
    reason: "Jobs straight from companies you follow",
    offReason: "Add companies you'd like to work for to use this",
    searchedBy: "companies",
    countries: [],
    byPlace: false,
    sources: [
      { id: "greenhouse", name: "Greenhouse" },
      { id: "lever", name: "Lever" },
      { id: "ashby", name: "Ashby" },
    ],
  },
] as const satisfies readonly SiteInfo[];

export type SiteId = (typeof SEARCHED)[number]["id"] | DefinedSiteId | (typeof COMPANY_PAGES)[number]["id"];
export type SiteSource = (typeof SEARCHED)[number]["sources"][number]["id"] | DefinedSiteId | (typeof COMPANY_PAGES)[number]["sources"][number]["id"];
export type Site = Omit<SiteInfo, "id" | "sources"> & { id: SiteId; sources: readonly { id: SiteSource; name: string }[] };

/** A site that is described as data. */
function described(id: DefinedSiteId): Site {
  const { name, reason, offReason, lists, job, idPrefix, covers } = DEFINITIONS[id];
  return {
    id,
    name,
    reason,
    offReason,
    searchedBy: lists.some((list) => list.maxTags) ? "tags" : "nothing",
    countries: covers.countries,
    remoteOnly: covers.remoteOnly,
    byPlace: false,
    sources: [{ id, name }],
    jobPage: job.url?.default,
    idPrefix,
  };
}

/** In the order the plan shows them. */
export const SITES: readonly Site[] = [...SEARCHED, ...DEFINED_SITES.map(described), ...COMPANY_PAGES];
export const SITE_IDS: readonly SiteId[] = SITES.map((site) => site.id);

/** One value per site. */
export const perSite = <T>(value: (site: Site) => T): Record<SiteId, T> =>
  Object.fromEntries(SITES.map((site) => [site.id, value(site)])) as Record<SiteId, T>;

/** The site a job came from. Undefined for jobs the user added, and for unknown values. */
export const siteOfSource = (source: string | null | undefined): Site | undefined =>
  SITES.find((site) => site.sources.some(({ id }) => id === source));

export const siteName = (site: Site, place?: NamePlace): string => (place && site.names?.[place]) || site.name;

/** It only offers lists of its newest jobs, without a search. */
export const isFeed = (site: Site): boolean => site.searchedBy === "tags" || site.searchedBy === "nothing";

/** A job's page, worked out from its id. */
export const jobPageOf = (site: Site, jobId: string): string | null =>
  site.jobPage?.replace("{id}", () => (site.idPrefix && jobId.startsWith(site.idPrefix) ? jobId.slice(site.idPrefix.length) : jobId)) ?? null;
