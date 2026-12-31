/**
 * The job sites Shortlisted knows, and everything the app says about them. Every list of sites,
 * type and label comes from here. Client components use it too, so it must not import anything.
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
  /** What is searched for: the plan's search words, its tags or its companies. */
  searchedBy: "words" | "tags" | "companies";
  /** Only searched in the user's own place. The other sites list jobs from everywhere. */
  byPlace: boolean;
  /** What `job_queue.source` and `jobs.provider` say for its jobs. Never change one. */
  sources: readonly { id: string; name: string }[];
  /** A job's page, for jobs saved without a link. */
  jobPage?: string;
}

/** progress: a search's live progress, goals and the report. job: the job page. firstJobs: the first search. counts and stats: Analytics. */
type NamePlace = "progress" | "job" | "firstJobs" | "counts" | "stats";

/** In the order the plan shows them. */
const LIST = [
  {
    id: "linkedin",
    name: "LinkedIn",
    reason: "The largest choice of jobs in most places",
    searchedBy: "words",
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
    byPlace: true,
    sources: [{ id: "careers_future", name: "MyCareersFuture" }],
    jobPage: "https://www.mycareersfuture.gov.sg/job/{id}",
  },
  {
    id: "remote_ok",
    name: "RemoteOK",
    reason: "Remote jobs from around the world",
    offReason: "Only has remote jobs, mostly in tech and online work",
    searchedBy: "tags",
    byPlace: false,
    sources: [{ id: "remote_ok", name: "RemoteOK" }],
    jobPage: "https://remoteok.com/remote-jobs/{id}",
  },
  {
    id: "ats",
    name: "Company career pages",
    names: { progress: "Company job boards", job: "Company site", firstJobs: "Company job board", counts: "Company sites" },
    reason: "Jobs straight from companies you follow",
    offReason: "Add companies you'd like to work for to use this",
    searchedBy: "companies",
    byPlace: false,
    sources: [
      { id: "greenhouse", name: "Greenhouse" },
      { id: "lever", name: "Lever" },
      { id: "ashby", name: "Ashby" },
    ],
  },
] as const satisfies readonly SiteInfo[];

export type SiteId = (typeof LIST)[number]["id"];
export type SiteSource = (typeof LIST)[number]["sources"][number]["id"];
export type Site = Omit<SiteInfo, "id" | "sources"> & { id: SiteId; sources: readonly { id: SiteSource; name: string }[] };

export const SITES: readonly Site[] = LIST;
export const SITE_IDS: readonly SiteId[] = SITES.map((site) => site.id);

/** One value per site. */
export const perSite = <T>(value: (site: Site) => T): Record<SiteId, T> =>
  Object.fromEntries(SITES.map((site) => [site.id, value(site)])) as Record<SiteId, T>;

/** The site a job came from. Undefined for jobs the user added, and for unknown values. */
export const siteOfSource = (source: string | null | undefined): Site | undefined =>
  SITES.find((site) => site.sources.some(({ id }) => id === source));

export const siteName = (site: Site, place?: NamePlace): string => (place && site.names?.[place]) || site.name;
