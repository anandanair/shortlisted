import { describe, expect, it } from "vitest";
import type { Project, Resume } from "@/types";
import { checkFacts, listClaims, listItems, originalOf, projectJob, readMaster, type TailoredContent } from "./index";

const job = (company: string, job_title: string, bullets: string[], more: object = {}) => ({
  company, job_title, location: null, start_date: "Jan 2020", end_date: "Jan 2024", technologies: [], bullets, description: null, ...more,
});
const project = (name: string, bullets: string[], more: object = {}) => ({ name, technologies: [], bullets, description: null, ...more });

const master = {
  summary: "Nurse who likes order.",
  skills: ["Triage"],
  experience: [
    job("Central General", "Ward Nurse", ["Helped start the Falls Watch project.", "Gave medicines on a 30-bed ward."], { context_notes: "Trained 4 students." }),
    job("Hill Clinic", "Clinic Nurse", ["Ran the vaccine clinic."]),
  ],
  projects: [
    project("Falls Watch", ["Cut falls by 25% with Epic alerts.", "Wrote the ward leaflet."]),
    project("Night Rota (Rota Tool)", ["Planned shifts for 40 nurses in Allocate."]),
  ],
  custom_sections: [],
} as unknown as Resume;

const empty: TailoredContent = { summary: "", skills: [], experience: [], projects: [], custom_sections: [] };
const under = (index: number, ...bullets: string[]): TailoredContent => ({ ...empty, experience: [{ ...master.experience[index], bullets, description: null }] });
const flagged = (resume: Resume, tailored: TailoredContent) => checkFacts(resume, tailored).problems.map((p) => p.value);
const withProject = (index: number, more: Partial<Project>): Resume => ({ ...master, projects: master.projects.map((p, i) => (i === index ? { ...p, ...more } : p)) });

describe("the job a project was done at", () => {
  const at = (resume: Resume, index: number) => projectJob(resume.experience, resume.projects[index])?.company ?? null;

  it("is the one job that names it", () => {
    expect([at(master, 0), at(master, 1)]).toEqual(["Central General", null]);
  });

  it("isn't guessed when two jobs name it", () => {
    const both = { ...master, experience: [master.experience[0], { ...master.experience[1], bullets: ["Brought Falls Watch to the clinic."] }] };
    expect(at(both, 0)).toBeNull();
  });

  it("is what the user picked, also when that is no job", () => {
    expect(at(withProject(1, { done_at: { company: "Hill Clinic", job_title: "Clinic Nurse" } }), 1)).toBe("Hill Clinic");
    expect(at(withProject(0, { done_at: { company: "Hill Clinic", job_title: "Clinic Nurse" } }), 0)).toBe("Hill Clinic");
    expect(at(withProject(0, { done_at: null }), 0)).toBeNull();
  });

  it("lets the job use the project's facts, and no other job", () => {
    const line = "Cut falls by 25% using Epic.";
    expect(flagged(master, under(0, line))).toEqual([]);
    expect(flagged(master, under(1, line))).toEqual(["25%", "Epic"]);
    expect(flagged(withProject(0, { done_at: null }), under(0, line))).toEqual(["25%", "Epic"]);
  });

  it("doesn't let hidden entries back anything up", () => {
    expect(flagged(withProject(0, { hidden: true }), under(0, "Cut falls by 25% using Epic."))).toEqual(["25%", "Epic"]);
  });

  it("says which project a name belongs to, the one in the text first", () => {
    const [problem] = checkFacts(withProject(0, { bullets: ["Used Allocate."] }), under(1, "Set up the Rota Tool in Allocate.")).problems.filter((p) => p.value === "Allocate");
    expect(problem.foundIn).toBe("Night Rota (Rota Tool)");
  });
});

describe("the lines behind a claim", () => {
  const ids = (text: string, from?: string[], index = 0) => {
    const [claim] = listClaims(master, under(index, text), from ? { [text.toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim()]: from } : {});
    return claim?.sources.map((s) => s.id);
  };

  it("are the ones the AI named, with where it was", () => {
    expect(ids("Supported a falls programme.", ["job_1.b1"])).toEqual(expect.arrayContaining(["job_1.about", "job_1.b1"]));
  });

  it("never come from another job, whatever the AI says", () => {
    expect(ids("Gave medicines to patients.", ["job_2.b1", "nonsense"])!.some((id) => id.startsWith("job_2"))).toBe(false);
  });

  it("include the line with a number the AI didn't name", () => {
    expect(ids("Coached 4 learners while giving medicines.", ["job_1.b2"])).toContain("job_1.n1");
  });

  it("aren't needed for text taken over as it is", () => {
    expect(ids("Gave medicines on a 30-bed ward")).toBeUndefined();
  });

  it("are looked up for each sentence of a summary", () => {
    const claims = listClaims(master, { ...empty, summary: "Nurse with 4 years of experience. Ran a vaccine clinic." }, {});
    expect(claims.map((c) => c.text)).toEqual(["Nurse with 4 years of experience.", "Ran a vaccine clinic."]);
    expect(claims[0].sources.map((s) => s.id)).toContain("me.years");
    expect(claims[1].sources.map((s) => s.id)).toContain("job_2.b1");
  });

  it("leave entries alone that the user added", () => {
    expect(listClaims(master, { ...empty, experience: [job("New Place", "Nurse", ["Saved the day."])] as Resume["experience"] }, {})).toEqual([]);
  });

  it("give the original bullet back", () => {
    const original = (text: string, cites = {}) => originalOf(listItems(readMaster(master), under(0, text))[0], cites);
    expect(original("Led medicines on a 30-bed ward.")).toBe("Gave medicines on a 30-bed ward.");
    expect(original("Something else.", { "something else": ["project_1.b2"] })).toBe("Wrote the ward leaflet.");
    expect(original("Something else.")).toBeNull();
  });
});
