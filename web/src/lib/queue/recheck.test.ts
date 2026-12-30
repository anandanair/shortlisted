import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { sanitizePlan } from "@/lib/plan/validate";
import { postQuestions, type SorterAnswers } from "@/lib/sorter";
import { recheckSetupLimits } from "./recheck";
import { openTestDb } from "./test-db";

const LIMIT = 'Mostly on-site, "little" remote work';
const REASON = `May break: ${LIMIT}`;
const plan = sanitizePlan({
  directions: [{ id: "ward", name: "Ward nurse", terms: ["nurse"] }],
  locations: [{ name: "Leeds, United Kingdom", workModes: ["remote", "hybrid"] }],
  dealbreakers: [LIMIT, "Night shifts"],
  salaryFloor: { amount: 3000, currency: "GBP", period: "month" },
});

let db: PGlite;
let supabase: SupabaseClient;
beforeAll(async () => void ({ db, supabase } = await openTestDb()), 60_000);
beforeEach(() => db.exec("DELETE FROM jobs; DELETE FROM job_queue"));
afterAll(() => db.close());

/** What a visit stored while the sorter was still asked about the limit. */
async function stored(id: string, { setup = "remote", fit = 1, status = "maybe", version = 1, night = "fine", post = {} as object | null, job = "" } = {}) {
  const answers: SorterAnswers = Object.fromEntries(
    Object.entries(postQuestions(plan)).map(([key, q]) => [key, q.kind === "scale" ? { kind: "scale", value: fit } : { kind: "choice", choice: "D1", odds: {} }])
  );
  const pick = (choice: string) => ({ kind: "choice" as const, choice, odds: {} });
  Object.assign(answers, { setup: pick(setup), limit_L1: pick("breaks"), limit_L2: pick(night) });
  await db.query(
    "INSERT INTO job_queue (source, listing_id, title, status, score, reason, sorter, plan_version, answers, post) VALUES ('linkedin', $1, 'Nurse', $2, 1, $3, 'google', $4, $5, $6)",
    [id, status, REASON, version, JSON.stringify(answers), post && JSON.stringify(post)]
  );
  if (status === "no") return;
  const breakdown = { scored_by: "sorter", explained_at: "2026-12-28T00:00:00Z", key_strengths: ["Kind"], matched_skills: [], skill_gaps: [], limits: [{ limit: LIMIT, status: "broken", quote: null }, { limit: "Other", status: "unclear", quote: null }] };
  await db.query("INSERT INTO jobs (job_id, job_title, provider, job_state, maybe_reason, score_breakdown) VALUES ($1, 'Nurse', 'linkedin', 'maybe', $2, $3)", [id, REASON, JSON.stringify(breakdown)]);
  if (job) await db.exec(`UPDATE jobs SET ${job} WHERE job_id = '${id}'`);
}
const results = async () =>
  Object.fromEntries(
    (
      await db.query<{ id: string; status: string; reason: string | null; job_state: string | null; maybe_reason: string | null }>(
        "SELECT q.listing_id id, q.status, q.reason, j.job_state, j.maybe_reason FROM job_queue q LEFT JOIN jobs j ON j.job_id = q.listing_id"
      )
    ).rows.map(({ id, ...r }) => [id, Object.values(r)])
  );

it("corrects jobs that only broke the limit by mistake, once, and keeps their explanation", async () => {
  await stored("remote");
  await stored("on-site", { setup: "onsite" });
  await stored("nights", { night: "breaks" });
  await stored("low-pay", { post: { salary_max: 2000, salary_currency: "GBP", salary_period: "month" } });
  await stored("no-fit", { status: "no", fit: 0 });
  await stored("text-gone", { post: null });
  await stored("old-plan", { version: 0 });

  expect(await recheckSetupLimits(supabase, plan, 1)).toBe(4);
  const untouched = ["maybe", REASON, "maybe", REASON];
  const after = await results();
  expect(after).toMatchObject({
    remote: ["good", null, "new", null],
    "on-site": untouched,
    nights: ["maybe", "May break: Night shifts", "maybe", "May break: Night shifts"],
    "low-pay": ["maybe", "Pays less than you want", "maybe", "Pays less than you want"],
    "text-gone": untouched,
    "old-plan": untouched,
  });
  expect(after["no-fit"][0]).toBe("no");
  expect(after["no-fit"][1]).not.toBe(REASON);
  const { rows } = await db.query<{ b: object }>("SELECT score_breakdown b FROM jobs WHERE job_id = 'remote'");
  expect(rows[0].b).toMatchObject({ explained_at: "2026-12-28T00:00:00Z", key_strengths: ["Kind"], limits: [{ limit: "Other", status: "unclear", quote: null }] });

  expect(await recheckSetupLimits(supabase, plan, 1)).toBe(0);
  expect(await results()).toEqual(after);
});

it("leaves jobs alone that the user moved, passed on or applied to", async () => {
  await stored("moved-here", { job: "maybe_since = now()" });
  await stored("passed", { job: "is_interested = false" });
  await stored("applied", { job: "status = 'applied'" });
  await stored("on-list", { job: "job_state = 'new', moved_to_list_at = now()" });
  await recheckSetupLimits(supabase, plan, 1);
  const { rows } = await db.query<{ job_id: string; job_state: string; maybe_reason: string }>("SELECT job_id, job_state, maybe_reason FROM jobs ORDER BY job_id");
  expect(rows.map((r) => [r.job_id, r.job_state, r.maybe_reason])).toEqual([
    ["applied", "maybe", REASON],
    ["moved-here", "maybe", REASON],
    ["on-list", "new", REASON],
    ["passed", "maybe", REASON],
  ]);
});
