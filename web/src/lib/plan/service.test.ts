import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";
import { createLocalFetch } from "@/lib/db/local/rest/localFetch";
import { getFullInitSql } from "@/lib/setup/schema";
import { planFromDraft } from "./draft";
import { isOpenWithoutPlan, safeNextPath } from "./plan-cookie";
import { approvePlan, getPlanView, preparePlanGate, restoreVersion, savePlanDraft } from "./service";
import { activatePlan, getPlanState } from "./store";
import { emptyPlan } from "./types";
import { sanitizePlan } from "./validate";

/** Reviewing, editing and undoing a plan on a real PGlite database. */
let db: PGlite;
let supabase: SupabaseClient;

const setResume = (title: string, phone = "1") =>
  db.exec(`DELETE FROM base_resume; INSERT INTO base_resume (resume_data) VALUES ('${JSON.stringify({
    name: "Ann", phone, location: "Singapore", skills: ["Triage"], experience: [{ job_title: title, company: "X", start_date: "2020", end_date: "Present" }],
  })}');`);

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  supabase = createClient("http://shortlisted.local", "local", {
    global: { fetch: createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    DELETE FROM search_plans; DELETE FROM plan_interviews; DELETE FROM app_settings;
    INSERT INTO app_settings (id, linkedin_search_queries, scraping_sources, linkedin_location)
    VALUES ('00000000-0000-0000-0000-000000000001', '["cook","chef"]', '["linkedin"]', 'Singapore');`);
  await setResume("Cook");
});

afterAll(async () => {
  await db.close();
});

const approveFirst = async () => {
  await preparePlanGate(supabase);
  return approvePlan(supabase, { plan: (await getPlanView(supabase)).plan, version: null });
};

it("says when a plan was only worked out from the settings", async () => {
  expect(await getPlanView(supabase)).toMatchObject({ status: "review", saved: false });
});

it("starts with the languages from the resume", async () => {
  await db.exec(`UPDATE base_resume SET resume_data = resume_data || '{"languages":["English (Native)","Malay (Basic)"]}'`);
  expect(await getPlanView(supabase)).toMatchObject({ plan: { languages: ["English"] }, resumeLanguages: ["English"] });
  const { plan } = await approveFirst();
  expect(plan.languages).toEqual(["English"]);
});

it("gives the resume's location, in review and once approved", async () => {
  await db.exec(`UPDATE base_resume SET resume_data = resume_data || '{"location":"Leeds, UK"}'`);
  expect(await getPlanView(supabase)).toMatchObject({ saved: false, resumeLocation: "Leeds, UK" });
  await preparePlanGate(supabase);
  expect(await getPlanView(supabase)).toMatchObject({ saved: true, resumeLocation: "Leeds, UK" });
  await approveFirst();
  expect(await getPlanView(supabase)).toMatchObject({ status: "active", resumeLocation: "Leeds, UK" });
  await db.exec(`UPDATE base_resume SET resume_data = resume_data || '{"location":null}'`);
  expect(await getPlanView(supabase)).toMatchObject({ resumeLocation: "" });
});

it("asks for a review once, keeps edits to it, then lets the app open", async () => {
  expect(await preparePlanGate(supabase)).toBe("review");
  const view = await getPlanView(supabase);
  expect(view).toMatchObject({ status: "review", saved: true, version: null, plan: { directions: [{ terms: ["cook", "chef"] }] } });
  await savePlanDraft(supabase, { ...view.plan, brief: "No fish" });
  expect(await preparePlanGate(supabase)).toBe("review");
  const { plan } = await getPlanView(supabase);
  expect(plan.brief).toBe("No fish");
  expect(await approvePlan(supabase, { plan, version: null })).toMatchObject({ version: 1 });
  expect(await preparePlanGate(supabase)).toBe("ready");
  expect((await getPlanView(supabase)).history).toMatchObject([{ version: 1, origin: "upgrade", active: true }]);
});

it("refuses a plan that can't search and a save over someone else's", async () => {
  await approveFirst();
  const { plan } = await getPlanView(supabase);
  await expect(approvePlan(supabase, { plan: { ...plan, directions: [] }, version: 1 })).rejects.toMatchObject({ status: 400 });
  await expect(approvePlan(supabase, { plan, version: null })).rejects.toMatchObject({ status: 409 });
  await expect(savePlanDraft(supabase, plan)).rejects.toMatchObject({ status: 409 });
  expect(await approvePlan(supabase, { plan: { ...plan, brief: "x" }, version: 1 })).toMatchObject({ version: 2 });
});

it("notices a new role in the resume but not a new phone number", async () => {
  await approveFirst();
  await setResume("Cook", "2");
  expect((await getPlanView(supabase)).resumeChanged).toBe(false);
  await setResume("Head Chef");
  expect((await getPlanView(supabase)).resumeChanged).toBe(true);
});

it("brings back an earlier version as a new one", async () => {
  await approveFirst();
  const { plan } = await getPlanView(supabase);
  await approvePlan(supabase, { plan: { ...plan, brief: "Second" }, version: 1 });
  expect(await restoreVersion(supabase, 1)).toMatchObject({ version: 3, plan: { brief: "" } });
  expect((await getPlanView(supabase)).history.map((h) => [h.version, h.origin])).toEqual([[3, "undo"], [2, "edit"], [1, "upgrade"]]);
  await expect(restoreVersion(supabase, 9)).rejects.toMatchObject({ status: 404 });
});

it("never treats an unreadable database as having no plan", async () => {
  const offline = createClient("http://shortlisted.local", "local", {
    global: { fetch: async () => { throw new Error("offline"); } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  expect(await preparePlanGate(offline)).toBe("unknown");
  expect((await getPlanView(offline)).status).toBe("error");
  await expect(approvePlan(offline, { plan: {}, version: null })).rejects.toMatchObject({ status: 503 });
});

it("only goes on to pages of this app", () => {
  expect(safeNextPath("/jobs/new?page=2")).toBe("/jobs/new?page=2");
  for (const bad of [null, "", "https://x.test", "//x.test", "/\\x.test", "/\tx", "/api/data/export"]) expect(safeNextPath(bad)).toBe("/");
  expect(isOpenWithoutPlan("/settings")).toBe(true);
  expect(isOpenWithoutPlan("/planner")).toBe(false);
  expect(isOpenWithoutPlan("/")).toBe(false);
});

describe("a job site that is new to the app", () => {
  const on = (sources: { id: string; enabled: boolean }[]) => Object.fromEntries(sources.map((s) => [s.id, s.enabled]));
  /** A plan saved by a version without Arbeitnow. */
  const berlin = sanitizePlan({
    directions: [{ id: "a", name: "Cook", terms: ["cook"] }],
    locations: [{ name: "Berlin" }],
    sources: [{ id: "linkedin", enabled: true, reason: "x" }, { id: "remote_ok", enabled: false, reason: "x" }, { id: "ats", enabled: false, reason: "x" }],
  });

  it("is listed for an existing plan, switched off, and stays off when something else is saved", async () => {
    await activatePlan(supabase, berlin, "setup");
    const view = await getPlanView(supabase);
    expect(on(view.plan.sources)).toEqual({ linkedin: true, remote_ok: false, arbeitnow: false, fresh_remote_roles: false, ats: false });
    const state = await getPlanState(supabase);
    expect(state.status === "active" && state.active).toMatchObject({ version: 1, plan: { sources: berlin.sources } }); // looking saved nothing

    const saved = await approvePlan(supabase, { plan: { ...berlin, brief: "Quiet kitchen" }, version: 1 });
    expect(on(saved.plan.sources).arbeitnow).toBe(false);
    expect(on((await getPlanView(supabase)).plan.sources).arbeitnow).toBe(false);
  });

  it("is on in a plan made for the first time", async () => {
    const { plan } = planFromDraft(null, {
      resume: null, turns: [], brief: "", current: emptyPlan(),
      basics: { place: { name: "Berlin", geoId: "" }, workModes: [], jobTypes: [], salaryFloor: null, workAuthorization: "", languages: [] },
    });
    expect(on(plan.sources).arbeitnow).toBe(true);
    const { plan: saved } = await approvePlan(supabase, { plan: { ...plan, directions: berlin.directions }, version: null });
    expect(on(saved.sources).arbeitnow).toBe(true);
  });

  it("isn't shown for Singapore", async () => {
    await approveFirst();
    expect(on((await getPlanView(supabase)).plan.sources)).not.toHaveProperty("arbeitnow");
  });
});
