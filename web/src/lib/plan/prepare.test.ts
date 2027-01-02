import { describe, expect, it } from "vitest";
import { planChanges } from "./diff";
import { withNewSites, planSources, preparePlan } from "./prepare";
import { emptyPlan, type PlanSourceId, type SearchPlan } from "./types";

const at = (name: string, sources: SearchPlan["sources"] = []): SearchPlan => ({ ...emptyPlan(), locations: [{ name, geoId: "", workModes: [] }], sources });
/** A plan from before Arbeitnow and FreshRemoteRoles were in the app. */
const old = (name: string, ids: PlanSourceId[] = ["linkedin", "remote_ok", "ats"]) => at(name, ids.map((id) => ({ id, enabled: id === "linkedin", reason: "Saved before" })));
const switches = (sources: SearchPlan["sources"]) => Object.fromEntries(sources.map((s) => [s.id, s.enabled]));

describe("a plan made today", () => {
  it("has a site on where it has jobs", () => {
    expect(switches(preparePlan(at("Berlin")).sources)).toEqual({ linkedin: true, remote_ok: false, arbeitnow: true, fresh_remote_roles: false, ats: false });
    expect(switches(preparePlan(at("Singapore")).sources)).toEqual({ linkedin: true, careers_future: true, remote_ok: false, fresh_remote_roles: false, ats: false });
    expect(switches(preparePlan(at("Springfield")).sources)).toEqual({ linkedin: true, remote_ok: false, fresh_remote_roles: false, ats: false });
  });

  it("follows the place, also when setup started without one", () => {
    const blank = preparePlan(emptyPlan());
    const berlin = { ...blank, locations: at("Berlin").locations };
    expect(switches(planSources(berlin, { from: blank }))).toMatchObject({ arbeitnow: true });
    const singapore = { ...berlin, sources: planSources(berlin, { from: blank }), locations: at("Singapore").locations };
    const moved = switches(planSources(singapore, { from: berlin }));
    expect(moved).toMatchObject({ careers_future: true });
    expect(moved).not.toHaveProperty("arbeitnow");
  });
});

describe("a plan from before a site was in the app", () => {
  it("gets it switched off, also when something else is changed and saved", () => {
    const saved = preparePlan({ ...old("Berlin"), brief: "Ward work" });
    expect(switches(saved.sources)).toEqual({ linkedin: true, remote_ok: false, arbeitnow: false, fresh_remote_roles: false, ats: false });
    expect(switches(preparePlan(saved).sources).arbeitnow).toBe(false);
    expect(switches(planSources(old("Berlin"), { from: old("Berlin") })).arbeitnow).toBe(false);
  });

  it("keeps the user's switch", () => {
    const plan = preparePlan(old("Berlin"));
    plan.sources = plan.sources.map((s) => (s.id === "arbeitnow" ? { ...s, enabled: true } : s));
    expect(switches(preparePlan(plan).sources).arbeitnow).toBe(true);
  });

  it("shows it without changing anything else", () => {
    const plan = old("Berlin");
    const shown = withNewSites(plan);
    expect(shown.sources.map((s) => s.id)).toEqual(["linkedin", "remote_ok", "arbeitnow", "fresh_remote_roles", "ats"]);
    expect(shown.sources.filter((s) => s.id !== "arbeitnow" && s.id !== "fresh_remote_roles")).toEqual(plan.sources);
    expect(planChanges(plan, shown)).toEqual(planChanges(plan, plan));
    expect(plan.sources).toHaveLength(3);
  });

  it("doesn't show it outside its countries", () => {
    expect(withNewSites(old("Singapore", ["linkedin", "careers_future", "remote_ok", "fresh_remote_roles", "ats"]))).toEqual(old("Singapore", ["linkedin", "careers_future", "remote_ok", "fresh_remote_roles", "ats"]));
  });

  it("leaves a plan without any sites alone", () => expect(withNewSites(at("Berlin")).sources).toEqual([]));
});
