import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurationPlan, Resume } from "@/types";

const { callLLM } = vi.hoisted(() => ({ callLLM: vi.fn() }));
vi.mock("@/lib/llm/gateway", async (original) => ({ ...(await original<object>()), callLLM }));

import { customizeResumeWithLLM } from "@/lib/llm";
import {
  auditTailoredResumeGrounding,
  dropWrongItems,
  validateAndHealResume,
} from "@/lib/resume-tailor-guardrails";

const job = (company: string, job_title: string, start: string, end: string, bullets: string[]) => ({
  company, job_title, location: null, start_date: start, end_date: end, technologies: [], bullets, description: null,
});

const master = {
  name: "Jordan Lee",
  summary: "Analyst seeking a fully remote role.",
  skills: ["SQL", "Excel"],
  education: [],
  experience: [
    job("Acme", "Systems Analyst", "Jan 2023", "Jan 2026", [
      "Cut response time by 40% with Redis caching.",
      "Wrote SQL reports for finance.",
      "Trained 12 new staff.",
      "Kept the shared inbox tidy.",
      "Planned team lunches.",
    ]),
    job("Beta", "Support Engineer", "Jan 2020", "Jan 2023", ["Resolved 85% of tickets in Dynatrace.", "Answered phones."]),
  ],
  projects: [],
  certifications: [],
  languages: [],
  links: {},
} as unknown as Resume;

const plan: CurationPlan = {
  strategy_summary: "Systems Analyst who speeds up slow services.",
  verified_primary_identity: "Systems Analyst",
  role_fit_type: "adjacent_pivot",
  tenure_vs_stack_boundary: [],
  verified_bridge_keywords: [],
  target_role_pain_points: [],
  selected_project_names: [],
  selected_skills: ["SQL"],
  missing_skills_acknowledged: ["Kubernetes"],
  experience_guidance: [
    { company: "Acme", job_title: "Systems Analyst", target_bullets: 2, key_achievements_to_highlight: ["staff training", "SQL reports"], points_to_condense_or_omit: [] },
  ],
};
const target = { job_title: "Data Engineer", company: "Hiring Co", description: "Data work." };

const written = (over: { summary?: string; skills?: string[]; acme?: object; beta?: object } = {}) => ({
  summary: over.summary ?? "Systems Analyst who cut response times by 40%.",
  skills: over.skills ?? ["SQL"],
  experience: [
    { ref: "job_1", company: "Acme", job_title: "Systems Analyst", bullets: ["Cut response time by 40%."], ...over.acme },
    { ref: "job_2", company: "Beta", job_title: "Support Engineer", bullets: ["Resolved 85% of tickets."], ...over.beta },
  ],
});
const heal = (raw: object) => validateAndHealResume(master, raw, plan);
const bulletsOf = (r: { experience: Resume["experience"] }) => r.experience.map((e) => e.bullets);

describe("putting the AI's bullets under the right job", () => {
  it("keeps them there when a title was reworded and the order changed", () => {
    const raw = written({ acme: { job_title: "Senior Data Analyst" } });
    raw.experience.reverse();
    expect(bulletsOf(heal(raw))).toEqual([["Cut response time by 40%."], ["Resolved 85% of tickets."]]);
  });

  it("goes by the company when the ids are mixed up", () => {
    expect(bulletsOf(heal(written({ acme: { ref: "job_2" }, beta: { ref: "job_1" } })))).toEqual([
      ["Cut response time by 40%."],
      ["Resolved 85% of tickets."],
    ]);
  });

  it("never gives a job the bullets of another, and restores only as many as planned", () => {
    const raw = written();
    raw.experience = [raw.experience[1]];
    expect(bulletsOf(heal(raw))).toEqual([
      ["Wrote SQL reports for finance.", "Trained 12 new staff."],
      ["Resolved 85% of tickets."],
    ]);
  });

  it("restores only a few bullets of a pinned project the AI left out", () => {
    const bullets = ["Drew icons.", "Wrote SQL checks.", "Picked colours.", "Tuned SQL queries.", "Sent invites.", "Made tea."];
    const pinned = { ...master, projects: [{ name: "Tool", pinned: true, technologies: [], bullets, description: bullets.join("\n") }] } as unknown as Resume;
    const [project] = validateAndHealResume(pinned, written(), plan).projects;
    expect(project.bullets).toEqual(["Drew icons.", "Wrote SQL checks.", "Tuned SQL queries."]);
    expect(project.description).toBe(project.bullets!.join("\n"));
  });

  it("removes skills the master doesn't mention", () => {
    expect(heal(written({ skills: ["SQL", "Tableau", "Excel"] })).skills).toEqual(["SQL", "Excel"]);
  });
});

describe("taking out what is wrong", () => {
  const drop = (raw: object) => {
    const resume = heal(raw);
    const audit = auditTailoredResumeGrounding(master, resume, plan, target);
    const result = dropWrongItems(master, resume, plan, audit, target);
    expect(auditTailoredResumeGrounding(master, result.resume, plan, target).violations).toEqual([]);
    return result;
  };

  it("drops only the wrong bullets and says why", () => {
    const { resume, dropped } = drop(
      written({ acme: { bullets: ["Resolved 85% of tickets.", "Trained 12 new staff.", "Ran Kubernetes."] } }),
    );
    expect(resume.experience[0]).toMatchObject({ bullets: ["Trained 12 new staff."], description: "Trained 12 new staff." });
    expect(dropped).toEqual([
      { where: "Acme", text: "Resolved 85% of tickets.", reason: "85% isn't under Acme on your main resume, but under Beta" },
      { where: "Acme", text: "Ran Kubernetes.", reason: "Kubernetes isn't on your main resume" },
    ]);
  });

  it("puts the closest original back when a job would be empty", () => {
    const { resume, dropped } = drop(written({ acme: { bullets: ["Trained 30 new staff."] } }));
    expect(resume.experience[0].bullets).toEqual(["Trained 12 new staff."]);
    expect(dropped).toHaveLength(1);
  });

  it("keeps the good sentences of a summary and never uses the master's", () => {
    const { resume, dropped } = drop(
      written({ summary: "Data Engineer with a passion for speed. Cut response times by 40%. Saved 99% of costs." }),
    );
    expect(resume.summary).toBe("Systems Analyst with a passion for speed. Cut response times by 40%.");
    expect(dropped).toEqual([]);
  });

  it("starts with a real job title when the first sentence can't stay", () => {
    const { resume } = drop(written({ summary: "Saved 99% of costs. Cut response times by 40%." }));
    expect(resume.summary).toBe("Systems Analyst with 6+ years of experience. Cut response times by 40%.");
  });

  it("uses the planned summary when no sentence is left", () => {
    expect(drop(written({ summary: "Data Engineer who saved 99% of costs." })).resume.summary).toBe(plan.strategy_summary);
  });
});

describe("tailoring with a fixer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    callLLM.mockReset();
  });

  /** The planner, the writer, and then the fixer answer in this order. */
  async function tailor(raw: object, fixer?: object | Error) {
    callLLM.mockResolvedValueOnce(JSON.stringify(plan)).mockResolvedValueOnce(JSON.stringify(raw));
    if (fixer instanceof Error) callLLM.mockRejectedValueOnce(fixer);
    else if (fixer) callLLM.mockResolvedValueOnce(JSON.stringify(fixer));
    const result = customizeResumeWithLLM(master, target);
    await vi.runAllTimersAsync();
    return result;
  }
  const wrong = written({ acme: { bullets: ["Cut response time by 60%.", "Trained 12 new staff."] } });
  const id = "experience.0.bullets.0";

  it("makes no extra call when all is well", async () => {
    const result = await tailor(written());
    expect(callLLM).toHaveBeenCalledTimes(2);
    expect(result.curation_plan.fact_check).toBeUndefined();
  });

  it("sends only the wrong bullet with its own job, and keeps a good fix", async () => {
    const result = await tailor(wrong, { items: [{ id, text: "Cut response time by 40%." }, { id: "summary", text: "Not asked for this one." }] });
    expect(callLLM).toHaveBeenCalledTimes(3);
    const { prompt } = callLLM.mock.calls[2][0];
    expect(prompt).toContain("Cut response time by 60%.");
    expect(prompt).toContain("Redis caching");
    expect(prompt).not.toContain("Dynatrace");
    expect(result.experience[0].bullets).toEqual(["Cut response time by 40%.", "Trained 12 new staff."]);
    expect(result.summary).toBe(written().summary);
    expect(result.curation_plan.fact_check).toBeUndefined();
  });

  it.each([
    ["the fix is wrong too", { items: [{ id, text: "Cut response time by 70%." }] }],
    ["the AI gives up", { items: [{ id, text: null }] }],
    ["the AI answers something else", { nothing: true }],
    ["the call fails", new Error("offline")],
  ])("drops the bullet when %s", async (_name, fixer) => {
    const result = await tailor(wrong, fixer);
    expect(callLLM).toHaveBeenCalledTimes(3);
    expect(result.experience[0].bullets).toEqual(["Trained 12 new staff."]);
    expect(result.curation_plan.fact_check?.dropped).toHaveLength(1);
  });

  it("asks for a new summary instead of using the master's", async () => {
    const result = await tailor(written({ summary: "Data Engineer who cut response times by 40%." }), {
      items: [{ id: "summary", text: "Systems Analyst who cut response times by 40% for finance." }],
    });
    expect(result.summary).toBe("Systems Analyst who cut response times by 40% for finance.");
  });
});
