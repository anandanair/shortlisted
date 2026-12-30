import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurationPlan, Resume } from "@/types";
import type { Claim } from "./fact-check";
import { CheckUnavailableError, type MeaningChecker } from "./fact-check/meaning";

const { callLLM } = vi.hoisted(() => ({ callLLM: vi.fn() }));
vi.mock("@/lib/llm/gateway", async (original) => ({ ...(await original<object>()), callLLM }));

import { customizeResumeWithLLM } from "@/lib/llm";
import {
  auditTailoredResumeGrounding,
  restoreOriginals,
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

describe("using the original instead of what is wrong", () => {
  const restore = (raw: object) => {
    const resume = heal(raw);
    const audit = auditTailoredResumeGrounding(master, resume, plan, target);
    const result = restoreOriginals(master, resume, plan, audit, target);
    expect(auditTailoredResumeGrounding(master, result.resume, plan, target).violations).toEqual([]);
    return result;
  };

  it("replaces only the wrong bullets, and leaves out what has no original", () => {
    const { resume, kept } = restore(
      written({ acme: { bullets: ["Cut response time by 60% with caching.", "Trained 12 new staff.", "Ran Kubernetes."] } }),
    );
    const bullets = ["Cut response time by 40% with Redis caching.", "Trained 12 new staff."];
    expect(resume.experience[0]).toMatchObject({ bullets, description: bullets.join("\n") });
    expect(kept).toEqual([
      { where: "Acme", text: "Cut response time by 60% with caching.", original: bullets[0], reason: "60% isn't under Acme on your main resume" },
      { where: "Acme", text: "Ran Kubernetes.", original: null, reason: "Kubernetes isn't on your main resume" },
    ]);
  });

  it("doesn't tell the same thing twice", () => {
    const { resume, kept } = restore(written({ acme: { bullets: ["Trained 30 new staff.", "Trained new staff, 12 in all."] } }));
    expect(resume.experience[0].bullets).toEqual(["Trained new staff, 12 in all."]);
    expect(kept).toEqual([expect.objectContaining({ original: null })]);
  });

  it("puts the closest original back when a job would be empty", () => {
    const { resume, kept } = restore(written({ acme: { bullets: ["Ran Kubernetes for finance."] } }));
    expect(resume.experience[0].bullets).toEqual(["Wrote SQL reports for finance."]);
    expect(kept).toEqual([expect.objectContaining({ original: "Wrote SQL reports for finance." })]);
  });

  it("keeps the good sentences of a summary and never uses the master's", () => {
    const { resume, kept } = restore(
      written({ summary: "Data Engineer with a passion for speed. Cut response times by 40%. Saved 99% of costs." }),
    );
    expect(resume.summary).toBe("Systems Analyst with 6+ years of experience. Cut response times by 40%.");
    expect(kept.map((k) => k.text)).toEqual(["Data Engineer with a passion for speed.", "Saved 99% of costs."]);
  });

  it("falls back to the real title and skills when no sentence is left", () => {
    expect(restore(written({ summary: "Data Engineer who saved 99% of costs." })).resume.summary).toBe(
      "Systems Analyst with 6+ years of experience. Skilled in SQL.",
    );
  });
});

describe("checking a written resume", () => {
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

  /** A checker that turns down lines with one of these words, and remembers what it was asked. */
  function checker(turnsDown: RegExp = /(?!)/) {
    const asked: Claim[][] = [];
    const check: MeaningChecker["check"] = async (claims) => {
      asked.push(claims);
      return claims.map((c) => (turnsDown.test(c.text) ? { sure: 0.1, ok: false, added: "a bigger role" } : { sure: 0.9, ok: true }));
    };
    return { asked, id: "google" as const, check };
  }

  /** The planner, the writer, and then the fixer answer in this order. */
  async function tailor(raw: object, fixer?: object | Error, checkers: MeaningChecker[] = [checker()]) {
    callLLM.mockResolvedValueOnce(JSON.stringify(plan)).mockResolvedValueOnce(JSON.stringify(raw));
    if (fixer instanceof Error) callLLM.mockRejectedValueOnce(fixer);
    else if (fixer) callLLM.mockResolvedValueOnce(JSON.stringify(fixer));
    const result = customizeResumeWithLLM(master, target, null, { checkers });
    // The test looks at the outcome itself. Without this, a failure during the timers counts as unhandled.
    result.catch(() => {});
    await vi.runAllTimersAsync();
    return result;
  }
  const wrong = written({ acme: { bullets: ["Cut response time by 60%.", "Trained 12 new staff."] } });
  const id = "experience.0.bullets.0";
  const kept = (r: Awaited<ReturnType<typeof tailor>>) => r.curation_plan.fact_check?.kept;

  it("makes no extra call when all is well", async () => {
    const result = await tailor(written());
    expect(callLLM).toHaveBeenCalledTimes(2);
    expect(result.curation_plan.fact_check).toMatchObject({ checked_by: "google", kept: [] });
  });

  it("asks only about lines that aren't word for word on the master, next to their own job", async () => {
    const google = checker();
    const cited = { text: "Reported to finance from the database.", from: ["job_1.b2"] };
    await tailor(written({ acme: { bullets: ["Trained 12 new staff.", cited] } }), undefined, [google]);
    const [claims] = google.asked;
    expect(claims.map((c) => c.text)).toEqual([written().summary, cited.text, "Resolved 85% of tickets."]);
    expect(claims[1].sources.map((s) => s.id)).toContain("job_1.b2");
    expect(claims[1].sources.every((s) => s.id.startsWith("job_1."))).toBe(true);
  });

  it("sends only the wrong bullet with its own job, and keeps a good fix", async () => {
    const google = checker();
    const result = await tailor(wrong, { items: [{ id, text: "Cut response time by 40%." }, { id: "summary", text: "Not asked for this one." }] }, [google]);
    expect(callLLM).toHaveBeenCalledTimes(3);
    const { prompt } = callLLM.mock.calls[2][0];
    expect(prompt).toContain("Cut response time by 60%.");
    expect(prompt).toContain("Redis caching");
    expect(prompt).not.toContain("Dynatrace");
    expect(result.experience[0].bullets).toEqual(["Cut response time by 40%.", "Trained 12 new staff."]);
    expect(result.summary).toBe(written().summary);
    expect(kept(result)).toEqual([]);
    expect(google.asked[1].map((c) => c.text)).toEqual(["Cut response time by 40%."]);
  });

  it.each([
    ["the fix is wrong too", { items: [{ id, text: "Cut response time by 70%." }] }],
    ["the AI gives up", { items: [{ id, text: null }] }],
    ["the AI answers something else", { nothing: true }],
    ["the call fails", new Error("offline")],
  ])("uses the original when %s", async (_name, fixer) => {
    const result = await tailor(wrong, fixer);
    expect(callLLM).toHaveBeenCalledTimes(3);
    expect(result.experience[0].bullets).toEqual(["Cut response time by 40% with Redis caching.", "Trained 12 new staff."]);
    expect(kept(result)).toHaveLength(1);
  });

  it("finds a bigger role than the source says, and uses the original after one try", async () => {
    const led = written({ acme: { bullets: ["Led the training department of 12 new staff."] } });
    const result = await tailor(led, { items: [{ id, text: "Led training for 12 new staff." }] }, [checker(/\bled\b/i)]);
    expect(callLLM.mock.calls[2][0].prompt).toContain("a bigger role");
    expect(result.experience[0].bullets).toEqual(["Trained 12 new staff."]);
    expect(kept(result)).toEqual([{ where: "Acme", text: "Led training for 12 new staff.", original: "Trained 12 new staff.", reason: "Says more than your main resume" }]);
  });

  it("takes only the wrong sentence out of a summary", async () => {
    const summary = "Systems Analyst who trains staff. Led a department. Cut response time by 40%.";
    const result = await tailor(written({ summary }), { items: [] }, [checker(/department/)]);
    expect(result.summary).toBe("Systems Analyst who trains staff. Cut response time by 40%.");
  });

  it("leaves out a skill that says more than the master", async () => {
    const result = await tailor(written({ skills: ["SQL", "SQL Reports", "Finance Staff"] }), undefined, [checker(/Finance Staff/)]);
    expect(callLLM).toHaveBeenCalledTimes(2);
    expect(result.skills).toEqual(["SQL", "SQL Reports"]);
    expect(kept(result)).toEqual([expect.objectContaining({ where: "Skills", text: "Finance Staff", original: null })]);
  });

  it("asks for a new summary instead of using the master's", async () => {
    const result = await tailor(written({ summary: "Data Engineer who cut response times by 40%." }), {
      items: [{ id: "summary", text: "Systems Analyst who cut response times by 40% for finance." }],
    });
    expect(result.summary).toBe("Systems Analyst who cut response times by 40% for finance.");
  });

  const broken: MeaningChecker = { id: "google", check: () => Promise.reject(new Error("busy")) };

  it("goes to the next checker when the first doesn't work", async () => {
    expect((await tailor(written(), undefined, [broken, { ...checker(), id: "main" }])).curation_plan.fact_check?.checked_by).toBe("main");
  });

  it("gives no resume when nothing can check it", async () => {
    await expect(tailor(written(), undefined, [broken])).rejects.toThrow(CheckUnavailableError);
  });

  it("uses the originals when only the second check doesn't work", async () => {
    let first = true;
    const once: MeaningChecker = { id: "google", check: (claims) => (first ? ((first = false), checker().check(claims)) : Promise.reject(new Error("busy"))) };
    const result = await tailor(wrong, { items: [{ id, text: "Cut response time by 40%." }] }, [once]);
    expect(result.experience[0].bullets?.[0]).toBe("Cut response time by 40% with Redis caching.");
  });
});
