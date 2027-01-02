import { readFileSync } from "node:fs";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserHttpClient } from "@/lib/impit-client";
import type { TermRuns } from "@/lib/plan/rotation";
import { loadTermRuns } from "@/lib/plan/term-runs";
import { sanitizePlan } from "@/lib/plan/validate";
import { withLinkedInPause } from "@/lib/scraper/linkedin-pause";
import { setLinkedInClientForTests } from "@/lib/scraper/linkedin-transport";
import { JOB_SOURCES } from "@/lib/scraper/sources";
import { DEFAULT_CAREERS_FUTURE_CONFIG, DEFAULT_LINKEDIN_CONFIG, getExistingJobsCache } from "@/lib/scraper/supabase-utils";
import { certainNo } from "./certain-no";
import { openTestDb } from "./test-db";

let db: PGlite;
let supabase: SupabaseClient;

const plan = sanitizePlan({
  directions: [
    { id: "ward", name: "Ward nurse", terms: ["ward nurse", "staff nurse"], remoteTags: ["medical", "health"] },
    { id: "clinic", name: "Clinic", priority: "fine", terms: ["clinic nurse"], remoteTags: ["clinic"] },
  ],
  locations: [{ name: "Singapore", workModes: ["onsite"] }],
  jobTypes: ["full_time"],
  blockedCompanies: ["Acme Pte Ltd"],
  avoidSkills: ["Java"],
  companies: ["bigco", "nobody"],
});

const context = () => ({ supabase, plan, linkedinConfig: DEFAULT_LINKEDIN_CONFIG, careersFutureConfig: DEFAULT_CAREERS_FUTURE_CONFIG });

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);

beforeEach(async () => {
  for (const method of ["log", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation(() => {});
  // Pauses between requests take no time here.
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => setImmediate(fn)) as unknown as typeof setTimeout);
  await db.exec("DELETE FROM job_queue; DELETE FROM jobs; DELETE FROM search_term_runs; DELETE FROM scraper_cooldowns;");
  await getExistingJobsCache(supabase, 1000, true);
});
afterEach(() => {
  setLinkedInClientForTests(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => db.close());

const rows = async () =>
  (await db.query<{ listing_id: string; source: string; search_words: string[]; direction: string | null; has_text: boolean }>(
    "SELECT listing_id, source, search_words, direction, post IS NOT NULL AS has_text FROM job_queue ORDER BY listing_id"
  )).rows;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("certain no's", () => {
  const no = (title: string, company: string | null = "City Hospital") => certainNo(plan, { title, company });

  it("are only what the user ruled out", () => {
    expect(no("Nurse", "ACME Healthcare")).toBe("blocked_company");
    expect(no("Java Developer")).toBe("avoided_skill");
    expect(no("Nursing Internship")).toBe("internship");
  });

  it("never include a title that is only unclear", () => {
    for (const title of ["Registered Nurse", "VP, Clinical Systems", "Director of Nursing", "JavaScript Developer", "International Nurse Lead", "Trainee Nurse"]) {
      expect(no(title), title).toBeNull();
    }
    expect(no("Nurse", "Acmeda")).toBeNull();
    expect(no("Nurse", null)).toBeNull();
  });

  it("follow the plan's search words and job types", () => {
    const changed = { ...plan, jobTypes: [], directions: [{ ...plan.directions[0], terms: ["Java nurse"] }] };
    expect(certainNo(changed, { title: "Java Nursing Intern", company: null })).toBeNull();
  });

  it("keep short skill names apart", () => {
    const avoiding = (skill: string, title: string) => certainNo({ ...plan, avoidSkills: [skill] }, { title, company: null });
    for (const title of ["C++ Developer", "C# Developer"]) expect(avoiding("C", title), title).toBeNull();
    for (const title of ["C Developer", "C/C++ Developer"]) expect(avoiding("C", title), title).toBe("avoided_skill");
    expect(avoiding("C++", "C++ Developer")).toBe("avoided_skill");
    expect(avoiding("C#", "C# Developer")).toBe("avoided_skill");
    expect(avoiding("R", "Réceptionniste")).toBeNull();
    expect(avoiding("R", "R&D Manager")).toBeNull();
    expect(avoiding("R", "R Developer")).toBe("avoided_skill");
    expect(avoiding("C", "C&C++ Developer")).toBe("avoided_skill");
    expect(avoiding("Java", "Java-based Developer")).toBe("avoided_skill");
  });

  it("find a blocked company by its whole name", () => {
    const blocking = (name: string, company: string) => certainNo({ ...plan, blockedCompanies: [name] }, { title: "Nurse", company });
    for (const [name, company] of [["Nestlé", "Nestlé Suisse S.A."], ["Acme", "Acme-Health"], ["Acme", "ACME, Inc."], ["腾讯", "腾讯科技有限公司"]]) {
      expect(blocking(name, company), company).toBe("blocked_company");
    }
    expect(blocking("Caf", "Café Central")).toBeNull();
  });
});

describe("LinkedIn", () => {
  const card = (id: string) => `<li><div data-entity-urn="urn:li:jobPosting:${id}">
    <h3 class="base-search-card__title">Nurse ${id}</h3><h4 class="base-search-card__subtitle">City Hospital</h4>
    <span class="job-search-card__location">Singapore</span><time datetime="2026-12-25">x</time></div></li>`;
  const page = (from: number, count = 10) => Array.from({ length: count }, (_, i) => card(String(from + i))).join("");

  /** Answers searches by word and start; a number is an HTTP status. */
  function linkedIn(answer: (word: string, start: number) => string | number): string[] {
    const calls: string[] = [];
    setLinkedInClientForTests({
      fetch: async (url: string) => {
        const u = new URL(url);
        const word = u.searchParams.get("keywords") ?? "";
        const start = Number(u.searchParams.get("start"));
        calls.push(`${word} ${start}`);
        const a = answer(word, start);
        const status = typeof a === "number" ? a : 200;
        const body = typeof a === "string" ? a : "";
        return { status, url, headers: new Headers(), text: async () => body, json: async () => JSON.parse(body) };
      },
    } as unknown as BrowserHttpClient);
    return calls;
  }
  const find = (words: string[]) =>
    withLinkedInPause(supabase, undefined, (guard) =>
      JOB_SOURCES.linkedin.find({ ...context(), linkedin: { guard, lookbacks: {} } }, words)
    );

  it("reads up to 3 pages a word, and stops at a page with nothing new", async () => {
    const calls = linkedIn((word, start) => page(word === "ward nurse" ? 1000 + start : 1000));
    const { value } = await find(["ward nurse", "staff nurse"]);
    expect(calls).toEqual(["ward nurse 0", "ward nurse 10", "ward nurse 20", "staff nurse 0"]);
    expect(value).toMatchObject({ shown: 40, added: 30, inQueue: 10, finished: ["ward nurse", "staff nurse"], unfinished: [] });
    const [first] = await rows();
    expect(first).toMatchObject({ listing_id: "1000", search_words: ["ward nurse", "staff nurse"], direction: "ward", has_text: false });
    expect([...(await loadTermRuns(supabase, "linkedin"))!.keys()].sort()).toEqual(["staff nurse", "ward nurse"]);
  });

  it("keeps what it found when LinkedIn blocks it, and pauses the next search", async () => {
    const calls = linkedIn((_, start) => (start === 0 ? page(1000) : 999));
    const { value, blocked } = await find(["ward nurse", "staff nurse"]);
    expect(blocked).toMatchObject({ reason: "blocked", pausedBefore: false });
    expect(value).toMatchObject({ added: 10, finished: [], unfinished: ["ward nurse", "staff nurse"] });
    expect(await rows()).toHaveLength(10);
    expect((await loadTermRuns(supabase, "linkedin"))!.size).toBe(0);

    calls.length = 0;
    expect((await find(["ward nurse"])).blocked?.pausedBefore).toBe(true);
    expect(calls).toEqual([]);
  });

  it("counts a block, and a clean search after the pause resets it", async () => {
    linkedIn(() => 999);
    expect((await find(["ward nurse"])).blocked).toMatchObject({ reason: "blocked", pausedBefore: false });
    const strikes = async () => (await db.query<{ strikes: number }>("SELECT strikes FROM scraper_cooldowns")).rows[0].strikes;
    expect(await strikes()).toBe(1);
    await db.exec("UPDATE scraper_cooldowns SET cooldown_until = now() - interval '1 minute'");
    linkedIn(() => page(1000));
    expect((await find(["ward nurse"])).blocked).toBeNull();
    expect(await strikes()).toBe(0);
  });

  it("brings a word up again when its search failed", async () => {
    linkedIn((word) => (word === "ward nurse" ? 500 : page(2000)));
    const { value } = await find(["ward nurse", "staff nurse"]);
    expect(value).toMatchObject({ finished: ["staff nurse"], unfinished: ["ward nurse"] });
  });

  it("leaves out saved jobs and certain no's", async () => {
    await db.exec("INSERT INTO jobs (job_id, company, job_title) VALUES ('1000', 'City Hospital', 'Nurse 1000')");
    await getExistingJobsCache(supabase, 1000, true);
    linkedIn((_, start) => (start === 0 ? card("1000") + card("1001").replace("City Hospital", "Acme") + card("1002") : ""));
    const { value } = await find(["ward nurse"]);
    expect(value).toMatchObject({ alreadySaved: 1, certainNo: 1, added: 1 });
    expect((await rows()).map((r) => r.listing_id)).toEqual(["1002"]);
  });
});

describe("MyCareersFuture", () => {
  /** Endless pages of 100 jobs. */
  function careersFuture(jobId: (word: string, page: number, i: number) => string, failAt?: number): string[] {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.includes("suggestions")) return json({ skills: [] });
      const n = Number(new URL(url).searchParams.get("page"));
      const word = JSON.parse(String(init.body)).search;
      calls.push(`${word} ${n}`);
      if (n === failAt) return json({}, 500);
      return json({
        total: 5000,
        results: Array.from({ length: 100 }, (_, i) => {
          const id = jobId(word, n, i);
          return { uuid: id, title: `Nurse ${id}`, postedCompany: { name: "City Hospital" }, metadata: { newPostingDate: "2026-12-25" } };
        }),
        _links: { next: { href: `https://api.mycareersfuture.gov.sg/v2/search?limit=100&page=${n + 1}` } },
      });
    });
    return calls;
  }
  const find = (words: string[]) => JOB_SOURCES.careers_future.find(context(), words);

  it("reads the newest 200 at most, and one page when nothing is new", async () => {
    const calls = careersFuture((_, page, i) => `cf-${page}-${i}`);
    expect(await find(["ward nurse", "clinic nurse"])).toMatchObject({ added: 200, inQueue: 100, finished: ["ward nurse", "clinic nurse"] });
    expect(calls).toEqual(["ward nurse 0", "ward nurse 1", "clinic nurse 0"]);
  });

  it("keeps the first page when the second fails", async () => {
    careersFuture((_, page, i) => `cf-${page}-${i}`, 1);
    expect(await find(["ward nurse"])).toMatchObject({ added: 100, finished: [], unfinished: ["ward nurse"] });
    expect((await loadTermRuns(supabase, "careers_future"))!.size).toBe(0);
  });
});

it("RemoteOK: reads the newest jobs and the plan's tags, with their text", async () => {
  const lists: Record<string, unknown[]> = {
    "": [{ legal: "notice" }, { id: 1, position: "Registered Nurse", company: "A", description: "<p>Ward work</p>", date: new Date().toISOString() }],
    medical: [{ id: 1, position: "Registered Nurse", company: "A" }, { id: 2, position: "Old job", company: "B", date: "2026-01-01T00:00:00Z" }],
    health: [{ id: 3, position: "Care Lead", company: "C" }],
  };
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const tag = new URL(url).searchParams.get("tag") ?? "";
    calls.push(tag);
    return lists[tag] ? json(lists[tag]) : json({}, 429);
  });
  const result = await JOB_SOURCES.remote_ok.find(context(), JOB_SOURCES.remote_ok.due({ plan, runs: new Map(), dayStart: 1, quick: false }));
  expect(calls).toEqual(["", "medical", "clinic", "health"]);
  expect(result).toMatchObject({ added: 2, inQueue: 1, finished: ["newest", "medical", "health"], unfinished: ["clinic"] });
  expect(await rows()).toMatchObject([
    { listing_id: "remoteok_1", search_words: ["medical"], direction: "ward", has_text: true },
    { listing_id: "remoteok_3", search_words: ["health"], direction: "ward", has_text: true },
  ]);
});

it("FreshRemoteRoles: asks for the newest jobs and the plan's fields it knows, each once", async () => {
  const calls: (string | null)[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const field = new URL(url).searchParams.get("direction");
    calls.push(field);
    // As the real site: no texts together with a field of work.
    if (field && new URL(url).searchParams.has("include")) return json({ error: "Descriptions are available for the full catalog only." }, 400);
    return json({ jobs: field === "engineering" ? [{ id: "e1", title: "Web Developer", company: "A" }] : field ? [] : [{ id: "n1", title: "Cook", company: "B", description: "Cook lunch" }] });
  });
  const fields = (...tags: string[][]) => ({ ...plan, directions: tags.map((remoteTags, i) => ({ ...plan.directions[0], id: `d${i}`, remoteTags })) });
  const site = JOB_SOURCES.fresh_remote_roles;
  const due = (from: typeof plan, runs: TermRuns = new Map()) => site.due({ plan: from, runs, dayStart: 1_000, quick: false });
  expect(due(plan)).toEqual(["newest", "medical"]); // health is the same field, and it has none for clinic

  const web = fields(["react", "ux"], ["frontend", "constructor"]);
  expect(due(web)).toEqual(["newest", "react", "ux"]);
  expect(due(web, new Map([["newest", 2_000], ["react", 2_000]]))).toEqual(["ux"]);
  expect(await site.find({ ...context(), plan: web }, due(web))).toMatchObject({
    added: 2,
    finished: ["newest", "react", "ux"],
    unfinished: [],
    checks: [{ failure: null }, { failure: null }, { failure: null }],
  });
  expect(calls).toEqual([null, "engineering", "design"]);
  expect(await rows()).toMatchObject([
    { listing_id: "freshremoteroles_e1", source: "fresh_remote_roles", search_words: ["react"], direction: "d0", has_text: false },
    { listing_id: "freshremoteroles_n1", search_words: [], direction: null, has_text: true },
  ]);
});

it("Arbeitnow: queues the newest jobs with their text, up to a page without anything new", async () => {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url);
    return new Response(readFileSync(path.join(__dirname, "../scraper/sources/samples/arbeitnow.json")));
  });
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-31T00:00:00Z"));
  const site = JOB_SOURCES.arbeitnow;
  const due = (runs: TermRuns) => site.due({ plan, runs, dayStart: 1_000, quick: false });
  expect(due(new Map())).toEqual(["newest"]);
  expect(due(new Map([["newest", 2_000]]))).toEqual([]);
  expect(await site.find(context(), ["newest"])).toMatchObject({ shown: 6, added: 3, inQueue: 3, finished: ["newest"], unfinished: [] });
  expect(urls).toHaveLength(2);
  expect(await rows()).toMatchObject([
    { listing_id: "arbeitnow_buchhalter-100003", source: "arbeitnow", search_words: [], direction: null, has_text: true },
    { listing_id: "arbeitnow_office-manager-london-100002" },
    { listing_id: "arbeitnow_pflegefachkraft-berlin-100001" },
  ]);
  expect((await loadTermRuns(supabase, "arbeitnow"))?.has("newest")).toBe(true);
});

it("company pages: queues every job without its text", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url.includes("lever") && url.includes("bigco")
      ? json(Array.from({ length: 450 }, (_, i) => ({ id: `x${i}`, text: `Office Cook ${i}`, categories: { location: "Leeds" }, description: "<p>Long</p>" })))
      : json({}, 404)
  );
  expect(await JOB_SOURCES.ats.find(context(), plan.companies)).toMatchObject({ added: 450, finished: ["bigco"], unfinished: ["nobody"] });
  const stored = await rows();
  expect(stored).toHaveLength(450);
  expect(stored[0]).toMatchObject({ listing_id: "lever_bigco_x0", source: "lever", search_words: [], has_text: false });
});
