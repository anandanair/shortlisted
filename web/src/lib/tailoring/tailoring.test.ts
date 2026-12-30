import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { openTestDb } from "@/lib/queue/test-db";
import type { Job } from "@/types";
import { resumeStage, resumeStages, tailorSoon, UNDO_MS } from "./soon";
import { listWaitingForResume, NotCheckedError, resumesLeftToday, tailorJob } from "./tailor-job";

let db: PGlite;
let supabase: SupabaseClient;
const write = vi.hoisted(() => vi.fn<() => Promise<object>>());
const meaning = vi.hoisted(() => vi.fn<(claims: unknown[]) => Promise<object[]>>());
const score = vi.hoisted(() => vi.fn<() => Promise<number>>());
vi.mock("@/utils/supabase/server", () => ({ createSupabaseServerClient: async () => supabase, createSupabaseStaticClient: () => supabase, isSupabaseConfigured: () => true }));
vi.mock("@/lib/llm", async (original) => ({ ...(await original<object>()), draftResumeWithLLM: write }));
vi.mock("./fact-check/meaning", async (original) => ({ ...(await original<object>()), loadCheckers: () => [{ id: "google", check: meaning }] }));
vi.mock("@/lib/scoring/score-one", async (original) => ({ ...(await original<object>()), loadScoringSettings: async () => ({}), scoreTailoredResume: score }));

const plan = { strategy_summary: "", missing_skills_acknowledged: [] };
const draft = () => ({
  resume: { name: "Mira Holt", email: "m@example.com", summary: "Nurse who cares for people.", skills: [], experience: [], projects: [], education: [] },
  curation_plan: plan,
  tailoring_preferences: {},
  cites: {},
});
const job = async (id = "1") => (await db.query<Job>("SELECT * FROM jobs WHERE job_id = $1", [id])).rows[0];
const resumes = async () => (await db.query("SELECT 1 FROM customized_resumes")).rows.length;

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
  await db.query("INSERT INTO base_resume (resume_data) VALUES ($1)", [JSON.stringify({ name: "Mira Holt", experience: [{ company: "Ward", job_title: "Nurse", bullets: ["Cared for people on the ward."] }] })]);
  await db.exec("UPDATE app_settings SET jobs_to_customize_per_run = 1");
}, 60_000);
beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  write.mockReset().mockResolvedValue(draft());
  meaning.mockReset().mockImplementation(async (claims) => claims.map(() => ({ sure: 1, ok: true })));
  score.mockReset().mockResolvedValue(90);
  await db.exec(`DELETE FROM jobs; DELETE FROM customized_resumes;
    INSERT INTO jobs (job_id, job_title, company, description, resume_score, dream_score, total_score, is_interested, score_breakdown) VALUES
    ('1', 'Nurse', 'A', 'Care', 60, 70, 65, true, '{"scored_by":"sorter"}'), ('2', 'Nurse', 'B', 'Care', 90, 90, 90, NULL, '{}'), ('3', 'Nurse', 'C', 'Care', 90, 90, 90, false, '{}')`);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(() => db.close());

describe("tailoring a job", () => {
  it("links the resume and works out the score again, from the resume only", async () => {
    await tailorJob(supabase, "1");
    expect(await job()).toMatchObject({ customized_resume_id: expect.any(String), resume_score: 90, dream_score: 70, total_score: 80, resume_score_stage: "custom" });
  });

  it("asked for by hand, marks the job as interested", async () => {
    await tailorJob(supabase, "2");
    expect(await job("2")).toMatchObject({ customized_resume_id: expect.any(String), is_interested: true });
  });

  it("keeps the old score when the sorter isn't available", async () => {
    score.mockRejectedValue(new Error("down"));
    await tailorJob(supabase, "1");
    expect(await job()).toMatchObject({ customized_resume_id: expect.any(String), resume_score: 60, total_score: 65 });
  });

  it("puts a new version in the same place when asked again", async () => {
    await tailorJob(supabase, "1");
    const first = (await job()).customized_resume_id;
    await tailorJob(supabase, "1", { regenerate: true });
    expect((await job()).customized_resume_id).toBe(first);
    expect(await resumes()).toBe(1);
  });

  it("saves nothing when the user changed their mind while it was written", async () => {
    write.mockImplementation(async () => {
      await db.exec("UPDATE jobs SET is_interested = NULL WHERE job_id = '1'");
      return draft();
    });
    expect(await tailorJob(supabase, "1", { onlyIfWaiting: true })).toBeNull();
    expect(await resumes()).toBe(0);
  });

  it("lists only jobs the user marked as interested", async () => {
    expect((await listWaitingForResume(supabase, 10)).map((j) => j.job_id)).toEqual(["1"]);
    await tailorJob(supabase, "1");
    expect(await listWaitingForResume(supabase, 10)).toEqual([]);
  });
});

describe("when nothing can check the resume", () => {
  const row = async () => (await db.query<{ id: string; summary: string }>("SELECT id, summary FROM customized_resumes")).rows;
  beforeEach(() => void meaning.mockRejectedValue(new Error("busy")));

  it("keeps the text without giving it to the job, and only checks it the next time", async () => {
    await expect(tailorJob(supabase, "1")).rejects.toThrow(NotCheckedError);
    await expect(tailorJob(supabase, "1")).rejects.toThrow(NotCheckedError);
    expect((await job()).customized_resume_id).toBeNull();
    expect(await row()).toHaveLength(1);
    expect((await resumeStages(supabase, ["1", "2"])).get("1")).toBe("unchecked");
    expect((await listWaitingForResume(supabase, 10)).map((j) => j.job_id)).toEqual(["1"]);

    meaning.mockImplementation(async (claims) => claims.map(() => ({ sure: 1, ok: true })));
    const done = await tailorJob(supabase, "1");
    expect(write).toHaveBeenCalledTimes(1);
    expect(done!.resume.curation_plan).toMatchObject({ fact_check: { checked_by: "google" } });
    expect(done!.resume.curation_plan).not.toHaveProperty("draft");
    expect((await row()).map((r) => r.id)).toEqual([done!.resumeId]);
    expect((await resumeStages(supabase, ["1"])).get("1")).toBeNull();
  });

  it("writes again when the main resume or the options changed", async () => {
    await expect(tailorJob(supabase, "1")).rejects.toThrow(NotCheckedError);
    await expect(tailorJob(supabase, "1", { preferences: { custom_guidance: "Short" } })).rejects.toThrow(NotCheckedError);
    expect(write).toHaveBeenCalledTimes(2);
    expect(await row()).toHaveLength(1);
  });

  it("keeps the current resume when a new one can't be checked", async () => {
    meaning.mockImplementationOnce(async (claims) => claims.map(() => ({ sure: 1, ok: true })));
    const { resumeId } = (await tailorJob(supabase, "1"))!;
    write.mockResolvedValue({ ...draft(), resume: { ...draft().resume, summary: "Nurse with another text." } });
    await expect(tailorJob(supabase, "1", { regenerate: true })).rejects.toThrow(NotCheckedError);
    expect((await job()).customized_resume_id).toBe(resumeId);
    expect((await row()).find((r) => r.id === resumeId)!.summary).toBe("Nurse who cares for people.");
  });
});

describe("after marking a job as interested", () => {
  /** Lets the timer run out, then waits for the work behind it. */
  const later = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    vi.useRealTimers();
    await (globalThis as unknown as { shortlistedTailoring: { last: Promise<void> } }).shortlistedTailoring.last;
  };
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout"] }));

  it("writes the resume once, after the time to undo", async () => {
    tailorSoon(supabase, "1");
    tailorSoon(supabase, "1");
    await vi.advanceTimersByTimeAsync(UNDO_MS - 1);
    expect(write).not.toHaveBeenCalled();
    expect(resumeStage("1")).toBe("soon");
    write.mockImplementation(async () => {
      expect(resumeStage("1")).toBe("writing");
      return draft();
    });
    await later(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect((await job()).customized_resume_id).toBeTruthy();
    expect(resumeStage("1")).toBeNull();
  });

  it("says when it didn't work, and can be asked again", async () => {
    write.mockRejectedValueOnce(new Error("busy"));
    tailorSoon(supabase, "1");
    await later(UNDO_MS);
    expect(resumeStage("1")).toBe("failed");
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    tailorSoon(supabase, "1");
    await later(UNDO_MS);
    expect((await job()).customized_resume_id).toBeTruthy();
  });

  it("does nothing after an undo", async () => {
    tailorSoon(supabase, "1");
    await db.exec("UPDATE jobs SET is_interested = NULL WHERE job_id = '1'");
    await later(UNDO_MS);
    expect(write).not.toHaveBeenCalled();
  });

  it("keeps to the daily limit", async () => {
    const { left } = await resumesLeftToday(supabase);
    expect(left).toBeGreaterThan(0);
    await db.exec(`INSERT INTO customized_resumes (name, email) SELECT 'x', 'x@example.com' FROM generate_series(1, ${left})`);
    expect((await resumesLeftToday(supabase)).left).toBe(0);
    tailorSoon(supabase, "1");
    await later(UNDO_MS);
    expect(write).not.toHaveBeenCalled();
    expect(resumeStage("1")).toBe("limit");
  });
});
