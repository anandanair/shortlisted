import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import arbeitnowJson from "./definitions/arbeitnow.json";
import { parseDefinition, type SiteDefinition } from "./definition";
import { readList, USER_AGENT, type ListPage } from "./reader";

const sample = (name: string) => readFileSync(path.join(__dirname, "samples", name), "utf8");
const NOW = Date.parse("2026-12-31T00:00:00Z");
const arbeitnow = parseDefinition(arbeitnowJson);

let calls: { url: string; init: RequestInit }[] = [];
/** Answers every request with `answer`. Nothing here reaches a job site. */
function site(answer: (url: string, call: number) => Response | Promise<Response>) {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer(url, calls.length);
  });
}
const page = (items: unknown[]) => new Response(JSON.stringify({ data: items }));
const item = (more: object = {}) => ({ slug: "a", title: "Nurse", company_name: "Clinic", ...more });

async function read(definition: SiteDefinition = arbeitnow, isNew: (page: ListPage) => boolean = () => false) {
  const pages: ListPage[] = [];
  const result = await readList(definition, { list: definition.lists[0] }, async (p) => (pages.push(p), isNew(p)), NOW);
  return { result, pages, jobs: pages.flatMap((p) => p.jobs) };
}

beforeEach(() => {
  calls = [];
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("reads Arbeitnow's list", async () => {
  site(() => new Response(sample("arbeitnow.json")));
  const { result, pages, jobs } = await read();
  expect(result).toEqual({ ok: true });
  expect(pages[0].items).toBe(3);
  expect(jobs).toHaveLength(3);
  expect(jobs[0]).toEqual({
    job_id: "arbeitnow_pflegefachkraft-berlin-100001",
    company: "Beispiel Klinik",
    job_title: "Pflegefachkraft (m/w/d)",
    location: "Berlin",
    level: "Not specified",
    provider: "arbeitnow",
    description: expect.stringMatching(/^## Deine Aufgaben[^]*Patienten & planst Schichten\.[^]*- Abgeschlossene Ausbildung$/),
    posted_at: new Date(1798634410 * 1000).toISOString(),
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    workplace_type: null, // "not remote" doesn't say on-site
    application_url: "https://www.arbeitnow.com/jobs/companies/beispiel-klinik/pflegefachkraft-berlin-100001",
  });
  expect(jobs[1].workplace_type).toBe("remote");
  // Some texts come escaped, and jobs link to the site's address in their country. Neither is a problem.
  expect(jobs[1].description).toBe("You keep the London office running & tidy.\n\nFind more [jobs in London](https://www.arbeitnow.co.uk)");
  expect(pages[0].bad).toBe(0);
  expect(jobs[2].location).toBeNull();
  expect(calls[0].url).toBe("https://www.arbeitnow.com/api/job-board-api?page=1");
  expect(calls[0].init.headers).toMatchObject({ "User-Agent": USER_AGENT });
});

describe("pages", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => setImmediate(fn)) as unknown as typeof setTimeout);
  });

  it("go on while there is something new, up to the limit", async () => {
    site((_, call) => page([item({ slug: `job-${call}` })]));
    expect((await read(arbeitnow, () => true)).jobs).toHaveLength(3);
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
  });

  it("stop at one with nothing new", async () => {
    site(() => page([item()]));
    let first = true;
    await read(arbeitnow, () => first && !(first = false));
    expect(calls).toHaveLength(2);
  });

  it("keep what came before one that fails", async () => {
    site((_, call) => (call === 1 ? page([item()]) : new Response("", { status: 500 })));
    const { result, jobs } = await read(arbeitnow, () => true);
    expect(jobs).toHaveLength(1);
    expect(result).toMatchObject({ ok: false, failure: "no_answer" });
  });
});

it("leaves out bad and old items without stopping the others", async () => {
  const day = 86_400;
  const seconds = NOW / 1000;
  site(() =>
    page([
      null, "text", 5, [],
      item({ slug: "" }), item({ title: "  " }), item({ company_name: null }), item({ company_name: { name: "x" } }),
      item({ slug: "old", created_at: seconds - 31 * day }),
      item({ slug: "undated" }),
      item({ slug: "odd-date", created_at: "soon" }),
      item({ slug: "fresh", created_at: seconds - 29 * day }),
    ])
  );
  const { jobs, pages } = await read();
  expect(jobs.map((j) => [j.job_id, j.posted_at === null])).toEqual([["arbeitnow_undated", true], ["arbeitnow_odd-date", true], ["arbeitnow_fresh", false]]);
  expect(pages[0].items).toBe(12);
});

it("never makes up a value", async () => {
  site(() => page([item({ url: "javascript:alert(1)", remote: "maybe", description: "<p> </p>" })]));
  expect((await read()).jobs[0]).toMatchObject({ application_url: null, workplace_type: null, description: null, location: null, posted_at: null });
});

it("applies each rule", async () => {
  const definition = parseDefinition({
    ...arbeitnowJson,
    items: "",
    job: {
      id: { from: "ref.number" },
      title: { from: "name", after: ": " },
      company: { from: "name", before: ": " },
      location: { from: "place", default: "Anywhere" },
      url: { from: "link", default: "https://www.arbeitnow.com/{id}" },
      postedAt: { from: "day", as: "date" },
      description: { from: "text", default: "{title} at {company}" },
      workplace: { default: "remote" },
      salaryMin: { from: "min" },
      salaryMax: { from: "max" },
      salaryCurrency: { from: "currency", default: "EUR" },
      salaryPeriod: { default: "year" },
    },
  });
  site(() =>
    new Response(
      JSON.stringify([
        { ref: { number: 7 }, name: "Clinic $&: Nurse: Nights", min: 0, max: "52000", day: "Wed, 30 Dec 2026 12:05:00 +0000", text: "Use {id} here" },
        { ref: { number: 8 }, name: "Clinic: Cook", min: 0, day: "2026-12-30T08:00:00+01:00", place: "Bonn" },
        { ref: { number: 9 }, name: "No company here" },
      ])
    )
  );
  const { jobs } = await read(definition);
  expect(jobs).toHaveLength(2);
  expect(jobs[0]).toMatchObject({
    job_id: "arbeitnow_7", company: "Clinic $&", job_title: "Nurse: Nights", location: "Anywhere", application_url: "https://www.arbeitnow.com/7",
    posted_at: "2026-12-30T12:05:00.000Z", description: "Use {id} here", workplace_type: "remote",
    salary_min: 0, salary_max: 52000, salary_currency: "EUR", salary_period: "year",
  });
  expect(jobs[1]).toMatchObject({
    location: "Bonn", posted_at: "2026-12-30T08:00:00+01:00", description: "Cook at Clinic",
    salary_min: 0, salary_max: null, salary_currency: null, salary_period: null, // no amount, so no currency either
  });
});

describe("says why a list failed", () => {
  const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });
  const cases: [string, () => Response | Promise<Response>, string][] = [
    ["gone", () => new Response("", { status: 404 }), "not_found"],
    ["gone for good", () => new Response("", { status: 410 }), "not_found"],
    ["forbidden", () => new Response("", { status: 403 }), "refused"],
    ["slow down", () => new Response("", { status: 429 }), "refused"],
    ["broken server", () => new Response("", { status: 503 }), "no_answer"],
    ["no connection", () => Promise.reject(new TypeError("fetch failed")), "no_answer"],
    ["too slow", () => Promise.reject(new DOMException("The operation timed out", "TimeoutError")), "no_answer"],
    ["a web page", () => new Response("<html>Hello</html>"), "unexpected"],
    ["another shape", () => new Response('{"jobs":[]}'), "unexpected"],
    ["too large", () => new Response("{}", { headers: { "content-length": String(11 * 1024 * 1024) } }), "unexpected"],
    ["a redirect to another site", () => redirect("https://example.com/feed"), "unexpected"],
    ["a redirect to http", () => redirect("http://www.arbeitnow.com/feed"), "unexpected"],
    ["a redirect that never ends", () => redirect("/again"), "unexpected"],
  ];
  it.each(cases)("%s", async (_, answer, failure) => {
    site(answer);
    const { result, pages } = await read();
    expect(result).toMatchObject({ ok: false, failure });
    expect(pages).toEqual([]);
    expect(calls.every((c) => new URL(c.url).host === "www.arbeitnow.com")).toBe(true);
  });

  it("follows a redirect on the same host", async () => {
    site((_, call) => (call === 1 ? redirect("/new/feed?page=1") : page([item()])));
    expect((await read()).jobs).toHaveLength(1);
    expect(calls[1].url).toBe("https://www.arbeitnow.com/new/feed?page=1");
  });
});

it("passes on errors from storing a page", async () => {
  site(() => page([item()]));
  await expect(readList(arbeitnow, { list: arbeitnow.lists[0] }, async () => Promise.reject(new Error("database")), NOW)).rejects.toThrow("database");
});

describe("RSS", () => {
  // Not a site of the app: only here to test the format with a sample.
  const feed = parseDefinition({
    ...arbeitnowJson,
    items: undefined,
    id: "rss_sample",
    name: "RSS sample",
    format: "rss",
    lists: [{ name: "newest", url: "https://weworkremotely.com/remote-jobs.rss" }],
    idPrefix: "rss_",
    job: {
      id: { from: "guid", after: "/remote-jobs/" },
      title: { from: "title", after: ": " },
      company: { from: "title", before: ": " },
      location: { from: "region" },
      url: { from: "link" },
      postedAt: { from: "pubDate", as: "date" },
      description: { from: "description", as: "html" },
      workplace: { default: "remote" },
    },
  });

  it("gives the same kind of jobs as JSON", async () => {
    site(() => new Response(sample("we-work-remotely.rss")));
    const { result, pages, jobs } = await read(feed);
    expect(result).toEqual({ ok: true });
    expect(pages[0].items).toBe(3);
    expect(jobs.map((j) => [j.company, j.job_title])).toEqual([
      ["Example AB", "Customer Support Lead"],
      ["Sample Lending", "Mortgage Adviser: Evenings - Remote"],
    ]); // the third is years old
    expect(jobs[0]).toMatchObject({
      job_id: "rss_example-ab-customer-support-lead",
      provider: "rss_sample",
      location: "Anywhere in the World",
      posted_at: "2026-12-30T12:05:00.000Z",
      workplace_type: "remote",
      application_url: "https://weworkremotely.com/remote-jobs/example-ab-customer-support-lead?utm_source=rss&utm_medium=feed",
    });
    expect(jobs[0].description).toMatch(/\*\*Headquarters:\*\* Sweden[^]*You lead a team of six & answer hard questions\./);

    site(() => new Response(sample("arbeitnow.json")));
    expect(Object.keys(jobs[0])).toEqual(Object.keys((await read()).jobs[0]));
  });

  const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>All: jobs</title>${items}</channel></rss>`;

  it("reads CDATA and names with a prefix, and only the item's own elements", async () => {
    site(() =>
      new Response(rss(`<item><x><title>Wrong: Title</title></x><title><![CDATA[R&D Lab: Nurse]]></title><guid>u/remote-jobs/1</guid><dc:place>Bonn</dc:place>
        <description><![CDATA[<p>Care &amp; support</p>]]></description></item>`))
    );
    const { jobs } = await read(parseDefinition({ ...feed, job: { ...feed.job, location: { from: "dc:place" } } }));
    expect(jobs).toMatchObject([{ company: "R&D Lab", job_title: "Nurse", location: "Bonn", description: "Care & support", posted_at: null, application_url: null }]);
  });

  it("leaves out a title that can't be split", async () => {
    site(() => new Response(rss("<item><title>Nurse</title><guid>u/remote-jobs/1</guid></item><item><title>Clinic: Cook</title><guid>u/remote-jobs/2</guid></item>")));
    expect((await read(feed)).jobs.map((j) => j.job_title)).toEqual(["Cook"]);
  });

  it("an empty feed is fine, a web page isn't", async () => {
    site(() => new Response(rss("")));
    expect((await read(feed)).result).toEqual({ ok: true });
    site(() => new Response("<html><body>Sign in</body></html>"));
    expect((await read(feed)).result).toMatchObject({ ok: false, failure: "unexpected" });
  });
});
