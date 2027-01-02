import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { definitionProblems, type SiteDefinition } from "./definition";
import { DEFINED_SITES, DEFINITIONS } from "./definitions";
import { feedSource } from "./feed";
import { readList } from "./reader";
import type { ReadContext } from "./source";
import type { ClaimedJob } from "@/lib/queue/types";
import type { ScrapedJob } from "../types";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const NOW = Date.parse("2026-12-31T00:00:00Z");
const file = (name: string) => readFileSync(path.join(__dirname, name), "utf8");

async function read(definition: SiteDefinition, body: string): Promise<ScrapedJob[]> {
  vi.stubGlobal("fetch", async () => new Response(body));
  const jobs: ScrapedJob[] = [];
  const result = await readList(definition, { list: definition.lists[0] }, async (page) => (jobs.push(...page.jobs), false), NOW);
  expect(result).toEqual({ ok: true });
  return jobs;
}

it.each(DEFINED_SITES)("%s has a good description, under its own id", (id) => {
  expect(definitionProblems(DEFINITIONS[id])).toEqual([]);
  expect(DEFINITIONS[id].id).toBe(id);
});

it("lists every description in the folder", () => {
  const files = readdirSync(path.join(__dirname, "definitions")).filter((name) => name.endsWith(".json"));
  expect(files.sort()).toEqual(DEFINED_SITES.map((id) => `${id}.json`).sort());
});

it("refuses a description under another site's name", () => {
  expect(() => feedSource("remote_ok", { ...DEFINITIONS.remote_ok, id: "other" })).toThrow('"other" is listed as "remote_ok"');
});

// The expected jobs were saved from the hand-written code this description replaced.
it("RemoteOK gives exactly the jobs it gave before it was a description", async () => {
  expect(await read(DEFINITIONS.remote_ok, file("samples/remote-ok.json"))).toEqual(JSON.parse(file("samples/remote-ok.expected.json")));
});

it("RemoteOK: a job without a date stays on the list, without a date", async () => {
  const jobs = await read(DEFINITIONS.remote_ok, JSON.stringify([{ legal: "notice" }, { id: 1, position: "Nurse", company: "Acme" }]));
  expect(jobs).toMatchObject([{ job_id: "remoteok_1", posted_at: null }]);
});

it("FreshRemoteRoles gives its jobs with their text, place, link and pay", async () => {
  const jobs = await read(DEFINITIONS.fresh_remote_roles, file("samples/fresh-remote-roles.json"));
  expect(jobs).toHaveLength(5); // the one without a company is left out
  expect(jobs[0]).toEqual({
    job_id: "freshremoteroles_made-up-1001",
    company: "Example Studio",
    job_title: "Product Designer",
    location: "United States, Canada",
    level: "Not specified",
    provider: "fresh_remote_roles",
    description: "You design screens & flows.\n\n- Three years of product work\n- Clear writing",
    posted_at: "2026-12-30T09:00:00Z",
    salary_min: 90000,
    salary_max: 120000,
    salary_currency: "USD",
    salary_period: "year",
    workplace_type: "remote",
    application_url: "https://freshremoteroles.com/jobs/example-studio-product-designer-made-up-1001",
  });
  expect(jobs[1]).toMatchObject({ location: null, salary_min: null, salary_max: null, salary_currency: null, salary_period: null });
  // Pay by the hour would look like a month's pay.
  expect(jobs[2]).toMatchObject({ job_title: "Support Agent", salary_min: null, salary_max: null, salary_currency: null, salary_period: null });
  expect(jobs[3]).toMatchObject({ job_title: "Accountant", salary_min: 4000, salary_max: null, salary_currency: "EUR", salary_period: "month" });
  // A label alone gives no amount.
  expect(jobs[4]).toMatchObject({ job_title: "Copywriter", salary_min: null, salary_max: null, salary_currency: null, salary_period: null });
});

describe("FreshRemoteRoles: one job by its id", () => {
  const sample = JSON.parse(file("samples/fresh-remote-roles.json")).jobs[0];
  const posting = { ...sample, description: "You design screens and flows for a small team. ".repeat(3) };
  const urls: string[] = [];
  function open(answer: () => Response, listingId = "freshremoteroles_made-up-1001") {
    urls.length = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string) => (urls.push(url), answer()));
    return feedSource("fresh_remote_roles", DEFINITIONS.fresh_remote_roles).read({ listing_id: listingId } as ClaimedJob, {} as ReadContext);
  }
  const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });

  it.each([["the job itself", posting], ["the job inside \"job\"", { job: posting }]])("reads %s, with its text and pay", async (_, body) => {
    expect(await open(json(body))).toMatchObject({
      kind: "read",
      post: { job_id: "freshremoteroles_made-up-1001", job_title: "Product Designer", description: posting.description.trim(), salary_min: 90000, workplace_type: "remote", application_url: sample.url },
    });
    expect(urls).toEqual(["https://freshremoteroles.com/api/v1/jobs/made-up-1001?include=description"]);
  });

  it("keeps an odd id inside the address", async () => {
    await open(json({}), "freshremoteroles_a/../b?c=$&");
    expect(urls).toEqual(["https://freshremoteroles.com/api/v1/jobs/a%2F..%2Fb%3Fc%3D%24%26?include=description"]);
  });

  it("knows when the job is gone", async () => expect(await open(json({}, 404))).toEqual({ kind: "gone" }));

  it.each([
    ["another job", json({ ...posting, id: "made-up-9" })],
    ["a job without its text", json({ ...posting, description: null })],
    ["a refusal", json({}, 429)],
    ["something that isn't JSON", () => new Response("<html>")],
    ["nothing", json(null)],
  ])("fails on %s", async (_, answer) => expect(await open(answer)).toMatchObject({ kind: "failed" }));
});
