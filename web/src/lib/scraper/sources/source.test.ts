import { expect, it } from "vitest";
import { emptyPlan } from "@/lib/plan/types";
import type { ScrapedJob } from "../types";
import { JOB_SOURCES } from "./index";
import { SITE_IDS } from "./registry";
import { openPage } from "./source";

const post = (description: string): ScrapedJob => ({ job_id: "1", company: "City Hospital", job_title: "Nurse", location: null, level: "Not specified", provider: "x", description });

it("every site has its module", () => {
  for (const id of SITE_IDS) expect(JOB_SOURCES[id].id).toBe(id);
});

it("only looks for what wasn't searched today", () => {
  const plan = { ...emptyPlan(), companies: ["Stripe", "bigco", "acme"] };
  const runs = new Map([["stripe", 2_000], ["bigco", 500]]);
  const ctx = { plan, runs, dayStart: 1_000, quick: false };
  expect(JOB_SOURCES.ats.due(ctx)).toEqual(["bigco", "acme"]);
  expect(JOB_SOURCES.remote_ok.due({ ...ctx, runs: new Map([["newest", 2_000]]) })).toEqual([]);
});

it("searches only a few words in the first search", () => {
  const terms = Array.from({ length: 8 }, (_, i) => `word ${i}`);
  const plan = { ...emptyPlan(), directions: [{ id: "a", name: "A", priority: "main" as const, enabled: true, reason: "", terms, remoteTags: [] }] };
  const due = (quick: boolean) => JOB_SOURCES.careers_future.due({ plan, runs: new Map(), dayStart: 1_000, quick }).length;
  expect(due(true)).toBeLessThan(due(false));
});

it("says how opening a page went", async () => {
  const long = "x".repeat(100);
  expect(await openPage(async () => post(long))).toMatchObject({ kind: "read" });
  expect(await openPage(async () => post("Short"))).toEqual({ kind: "failed", reason: "The page has almost no text" });
  expect(await openPage(async () => null)).toEqual({ kind: "failed", reason: "The page couldn't be read" });
  expect(await openPage(async (onGone) => (onGone(), null))).toEqual({ kind: "gone" });
});
