import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PROVIDER_OPTIONS } from "@/components/jobs/useJobFilters";
import { jobFormUrl } from "@/lib/apply/job-link";
import { SOURCE_REASONS } from "@/lib/plan/from-settings";
import { SOURCE_NAMES } from "@/lib/plan/labels";
import { planSources } from "@/lib/plan/prepare";
import { emptyPlan, PLAN_SOURCES } from "@/lib/plan/types";
import { SITE_SOURCES, siteOf } from "@/lib/queue/sites";
import type { QueueSource } from "@/lib/queue/types";
import { FIRST_RUN_SITE_LABELS } from "@/lib/setup/firstRunProgress";
import { searchPerformance } from "@/lib/sightings/performance";
import { siteName, siteOfSource, SITES } from "./registry";

describe("every site", () => {
  it.each(SITES.map((site) => [site.id, site] as const))("%s has its name, texts and sources", (id, site) => {
    expect(id).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(site.name.trim()).not.toBe("");
    expect(site.reason.trim()).not.toBe("");
    expect(site.sources.length).toBeGreaterThan(0);
    for (const source of site.sources) {
      expect(source.name.trim()).not.toBe("");
      expect(siteOf(source.id)).toBe(id);
      expect(PROVIDER_OPTIONS).toContainEqual({ value: source.id, label: source.name });
    }
    if (site.jobPage) expect(site.jobPage).toMatch(/^https:\/\/.*\{id\}/);
    expect(SOURCE_NAMES[id]).toBe(site.name);
    expect(SOURCE_REASONS[id]).toBe(site.reason);
    expect(FIRST_RUN_SITE_LABELS[id]).toBeTruthy();
    expect(SITE_SOURCES[id]).toEqual(site.sources.map((source) => source.id));
  });

  it("has its own id and sources", () => {
    const sources = SITES.flatMap((site) => site.sources.map((source) => source.id));
    expect(new Set(PLAN_SOURCES).size).toBe(SITES.length);
    expect(new Set(sources).size).toBe(sources.length);
  });
});

it("imports only descriptions, because client components use it", () => {
  const imports = (file: string) =>
    [...readFileSync(path.join(__dirname, file), "utf8").matchAll(/^(?!import type).*(?:\bfrom |\bimport\(|\brequire\()"([^"]+)"/gm)].map((m) => m[1]);
  expect(imports("registry.ts")).toEqual(["./definitions"]);
  expect(imports("definitions/index.ts").every((name) => name.endsWith(".json"))).toBe(true);
});

it("keeps the values saved in the database", () => {
  expect(SITE_SOURCES).toMatchObject({
    linkedin: ["linkedin"],
    careers_future: ["careers_future"],
    remote_ok: ["remote_ok"],
    ats: ["greenhouse", "lever", "ashby"],
  });
});

it("keeps the names each screen uses", () => {
  const today = ["linkedin", "careers_future", "remote_ok", "ats"] as const;
  const names = (place?: Parameters<typeof siteName>[1]) => today.map((id) => siteName(SITES.find((site) => site.id === id)!, place));
  expect(names()).toEqual(["LinkedIn", "MyCareersFuture", "RemoteOK", "Company career pages"]);
  expect(names("progress")).toEqual(["LinkedIn", "MyCareersFuture", "RemoteOK", "Company job boards"]);
  expect(names("job")).toEqual(["LinkedIn", "MyCareersFuture", "RemoteOK", "Company site"]);
  expect(names("firstJobs")).toEqual(["LinkedIn", "MyCareersFuture", "RemoteOK", "Company job board"]);
  expect(names("counts")).toEqual(["LinkedIn", "MyCareersFuture", "RemoteOK", "Company sites"]);

  const sources: string[] = ["linkedin", "careers_future", "greenhouse", "lever", "ashby", "remote_ok"];
  const rows = [...sources, "old_site"].map((source) => ({ source, search_words: [], status: "waiting" }));
  expect(searchPerformance(rows, 30).searches.map((s) => s.sourceLabel)).toEqual([
    "LinkedIn", "CareersFuture", "Greenhouse", "Lever", "Ashby", "RemoteOK", "old_site",
  ]);
  expect(PROVIDER_OPTIONS.map((o) => o.value).filter((value) => sources.includes(value))).toEqual(sources);
});

it("says why a site is off", () => {
  const reasons = Object.fromEntries(planSources(emptyPlan()).map((s) => [s.id, s.reason]));
  expect(reasons).toMatchObject({
    linkedin: "The largest choice of jobs in most places",
    remote_ok: "Only has remote jobs, mostly in tech and online work",
    ats: "Add companies you'd like to work for to use this",
  });
});

it("knows where a job came from", () => {
  expect(siteOfSource("lever")?.id).toBe("ats");
  expect(siteOfSource("imported")).toBeUndefined();
  expect(siteOfSource(null)).toBeUndefined();
  expect(siteOf("unknown" as QueueSource)).toBe("ats");
});

it("links to a job saved without a link", () => {
  const link = (provider: string | undefined, application_url?: string) => jobFormUrl({ job_id: "a$&1", provider, application_url } as Parameters<typeof jobFormUrl>[0]);
  expect(link("careers_future")).toBe("https://www.mycareersfuture.gov.sg/job/a$&1");
  expect(link("remote_ok")).toBe("https://remoteok.com/remote-jobs/a$&1");
  expect(jobFormUrl({ job_id: "remoteok_1003", provider: "remote_ok" } as Parameters<typeof jobFormUrl>[0])).toBe("https://remoteok.com/remote-jobs/1003");
  expect(link(undefined)).toBe("https://www.linkedin.com/jobs/view/a$&1");
  expect(link("lever")).toBe("https://www.linkedin.com/jobs/view/a$&1");
  expect(link("lever", "https://jobs.lever.co/x")).toBe("https://jobs.lever.co/x");
});
