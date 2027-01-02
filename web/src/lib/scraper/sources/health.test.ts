import { describe, expect, it } from "vitest";
import { brokenNote, brokenToday, holdsHtml, isBadJob, silence, silentFor, SILENT, suspicion, type ListCheck } from "./health";
import { JOB_SOURCES } from "./index";

const list = (more: Partial<ListCheck> = {}): ListCheck => ({ failure: null, items: 20, jobs: 20, bad: 0, ...more });
const empty = list({ items: 0, jobs: 0 });

describe("suspicious", () => {
  it("an answer in another shape, or an address that is gone", () => {
    expect(suspicion([list(), list({ failure: "unexpected" })], true)).toBe("unexpected");
    expect(suspicion([list({ failure: "not_found" })], false)).toBe("not_found");
  });

  it("no jobs, though it gave some lately", () => {
    expect(suspicion([empty, empty], true)).toBe("no_jobs");
    expect(suspicion([empty, empty], false)).toBeNull();
    expect(suspicion([empty, list()], true)).toBeNull();
    expect(suspicion([empty, list({ failure: "refused" })], true)).toBeNull();
    expect(suspicion([list({ items: 50, jobs: 0 })], true)).toBe("no_jobs"); // all of them old
  });

  it("most items can't be used", () => {
    expect(suspicion([list({ bad: 11 })], false)).toBe("bad_jobs");
    expect(suspicion([list({ bad: 10 })], false)).toBeNull();
  });

  it("refusing or not answering isn't", () => {
    for (const failure of ["refused", "no_answer"] as const) expect(suspicion([list({ failure, items: 0, jobs: 0 })], true)).toBeNull();
    expect(suspicion([], true)).toBeNull();
  });
});

it("a site is silent when no list could be read", () => {
  const none = { items: 0, jobs: 0 };
  expect(silence([list({ failure: "refused", ...none }), list({ failure: "no_answer", ...none })])).toBe("refused");
  expect(silence([list({ failure: "refused" })])).toBeNull(); // its first page came, only a later one didn't
  expect(silence([list({ failure: "refused" }), list()])).toBeNull();
  expect(silence([list({ failure: "unexpected" })])).toBeNull();
  expect(silence([])).toBeNull();
});

it("silence counts from the first failure after it last worked", () => {
  const day = 86_400_000;
  const now = 100 * day;
  const since = (at: number) => new Map([[SILENT, at]]);
  expect(silentFor(new Map(), new Map([["newest", now - 9 * day]]), now)).toBe("first"); // the computer was off
  expect(silentFor(since(now - 2 * day), new Map(), now)).toBe("waiting");
  expect(silentFor(since(now - 3 * day), new Map([["newest", now - 4 * day]]), now)).toBe("broken");
  expect(silentFor(since(now - 3 * day), new Map([["newest", now - day]]), now)).toBe("first");
});

it("is broken for one day", () => {
  const notes = new Map([[brokenNote("no_jobs"), 5_000]]);
  expect(brokenToday(notes, 4_000)).toBe("no_jobs");
  expect(brokenToday(notes, 6_000)).toBeNull();
});

it("knows a job that shows the site changed", () => {
  const job = { job_title: "Nurse", company: "Clinic", description: "Ward work", application_url: "https://remoteOK.com/remote-jobs/1" };
  const bad = (more: object) => isBadJob({ ...job, ...more }, ["www.remoteok.com", "www.remoteok.co.uk"]);
  expect(bad({})).toBe(false);
  expect(bad({ application_url: null, description: null })).toBe(false);
  expect(bad({ application_url: "https://jobs.remoteok.com/1" })).toBe(false);
  expect(bad({ application_url: "https://remoteok.co.uk/1" })).toBe(false);
  expect(bad({ application_url: "https://notremoteok.com/1" })).toBe(true);
  expect(bad({ title: "", job_title: "" })).toBe(true);
  expect(bad({ company: "<b>Clinic</b>" })).toBe(true);
  expect(isBadJob(null, ["remoteok.com"])).toBe(true);
});

it("finds leftover HTML, not ordinary text", () => {
  for (const text of ["<p>Hi</p>", 'a <a href="x">b</a>', "&lt;div&gt;Hi", "x<br/>y"]) expect(holdsHtml(text), text).toBe(true);
  for (const text of ["R&amp;D", "pay < 5 and > 3", "<https://example.com>", "**Bold**", null]) expect(holdsHtml(text), String(text)).toBe(false);
});

it("checks the sites the plan names, and leaves LinkedIn and company pages alone", () => {
  const checked = Object.values(JOB_SOURCES).filter((source) => source.test).map((source) => source.id);
  expect(checked.sort()).toEqual(["arbeitnow", "careers_future", "fresh_remote_roles", "remote_ok"]);
});
