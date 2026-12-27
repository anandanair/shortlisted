import { describe, expect, it } from "vitest";
import type { Resume } from "@/types";
import { checkFacts, type TailoredContent } from "./index";
import { totalWorkYears } from "./items";

const software = {
  name: "Jordan Lee",
  location: "Singapore",
  summary: "Systems analyst with a background in healthcare software.",
  skills: ["SQL", "React", "Docker", "REST/SOAP APIs", "Incident Management"],
  education: [{ degree: "BSc", field_of_study: "Computer Science", institution: "NUS", start_year: "2016", end_year: "2020" }],
  certifications: [{ name: "AWS Solutions Architect", issuer: "Amazon", year: "2023" }],
  languages: ["English"],
  experience: [
    {
      job_title: "Systems Analyst",
      company: "Acme",
      location: "Singapore",
      start_date: "Jan 2023",
      end_date: "Dec 2025",
      technologies: ["Next.js", "Postgres", "k8s"],
      bullets: [
        "Redesigned the caching layer using Redis.",
        "Cut API response time by 40% for three clinics.",
        "Handled 1,200 tickets and saved $1.2 million a year.",
      ],
      description: null,
      context_notes: "Led a rota of 6 people. Used Grafana for alerts.",
    },
    {
      job_title: "Support Engineer",
      company: "Beta",
      location: "Singapore",
      start_date: "Jan 2020",
      end_date: "Dec 2022",
      technologies: ["Dynatrace"],
      bullets: ["Resolved 85% of incidents within 2 hours."],
      description: null,
    },
  ],
  projects: [{ name: "Tracker", technologies: ["Firebase"], bullets: ["Built with Firebase for 50 users."], description: null }],
  custom_sections: [],
} as unknown as Resume;

const nurse = {
  summary: "Ward coordinator.",
  skills: ["Patient Triage", "Vital Signs Monitoring"],
  experience: [
    {
      job_title: "Ward Coordinator",
      company: "Central General",
      start_date: "2021",
      end_date: "2025",
      bullets: ["Kept electronic health records in Epic for a 35-bed ward.", "Trained new staff in patient triage."],
    },
  ],
} as unknown as Resume;

const banker = {
  summary: "Operations officer.",
  skills: ["KYC/AML", "Excel"],
  experience: [
    {
      job_title: "Operations Officer",
      company: "Harbour Bank",
      start_date: "2019",
      end_date: "2025",
      bullets: ["Reviewed 30-40 accounts a day under Basel III and know your customer rules.", "Recovered S$250k in fees."],
    },
  ],
} as unknown as Resume;

const empty: TailoredContent = { summary: "", skills: [], experience: [], projects: [], custom_sections: [] };

/** Checks one bullet written under the given job. */
function bullet(master: Resume, text: string, job = 0) {
  const result = checkFacts(master, { ...empty, experience: [{ ...master.experience[job], bullets: [text], description: text }] });
  return result.problems.map((p) => (p.foundIn ? `${p.value} (${p.foundIn})` : p.value));
}
const summary = (master: Resume, text: string) => checkFacts(master, { ...empty, summary: text }).problems.map((p) => p.value);

describe("facts that aren't on the master", () => {
  it.each([
    ["a made-up number", software, "Cut response time by 60%.", ["60%"]],
    ["a number from another job", software, "Resolved 85% of tickets.", ["85% (Beta)"]],
    ["a percentage that was a count", software, "Improved uptime by 6%.", ["6%"]],
    ["a count that was a percentage", software, "Supported 40 people.", ["40"]],
    ["an amount that grew", software, "Saved $2.1M a year.", ["$2.1M"]],
    ["a tool from another job", software, "Monitored services with Dynatrace.", ["Dynatrace (Beta)"]],
    ["a tool that is only in the skills list", software, "Shipped services in Docker.", ["Docker"]],
    ["an unknown tool in lower case", software, "Moved services to terraform.", ["terraform"]],
    ["an unknown name in mid-sentence", nurse, "Moved ward notes to Cerner.", ["Cerner"]],
    ["a certificate nobody has", nurse, "Worked as an ACLS provider.", ["ACLS"]],
    ["a standard that isn't there", banker, "Prepared IFRS reports.", ["IFRS"]],
  ])("finds %s", (_name, master, text, expected) => {
    expect(bullet(master, text)).toEqual(expected);
  });

  it("finds skills the master doesn't mention", () => {
    const skills = ["React", "Kubernetes", "PostgreSQL", "Terraform", "APIs", "Epic EHR"];
    expect(checkFacts(software, { ...empty, skills }).unknownSkills).toEqual(["Terraform", "Epic EHR"]);
  });

  it("checks the summary against the whole master", () => {
    expect(summary(software, "Analyst who cut response times by 40% and resolved 85% of incidents with Dynatrace.")).toEqual([]);
    expect(summary(software, "Analyst who cut costs by 70% with Tableau.")).toEqual(["70%", "Tableau"]);
  });
});

describe("true facts in other words", () => {
  it.each([
    ["other number formats", software, "Handled 1.2k tickets, saving $1.2M a year."],
    ["rounding", software, "Handled over 1,000 tickets and about 1,250 calls."],
    ["a number that was written as a word", software, "Sped up APIs for 3 clinics by 40 percent."],
    ["other spellings", software, "Ran Kubernetes and PostgreSQL behind a NextJS app."],
    ["facts merged from one job", software, "Cut API response time by 40% by redesigning the caching layer in Redis."],
    ["facts from private notes", software, "Led 6 people and set up Grafana alerts."],
    ["years worked out from the dates", software, "Spent 3 years improving clinic software."],
    ["an acronym for words on the master", nurse, "Kept EHR data for a 35-bed ward."],
    ["ordinary words", nurse, "Coordinated triage, reporting and staff training."],
    ["an everyday word with a capital", nurse, "Trained new staff with the Patient team."],
    ["Tier 2 for L2", { ...software, experience: [{ ...software.experience[0], bullets: ["Ran L2 support."] }] } as Resume, "Handled Tier-2 support."],
    ["Title Case Text", nurse, "Coordinated Daily Patient Care And Staff Training"],
    ["a label in front", nurse, "Training: Taught new staff. Patient triage came first."],
    ["ranges and local currency", banker, "Reviewed up to 40 accounts a day and recovered SGD 250,000."],
    ["shortened rules", banker, "Applied KYC and Basel III checks."],
  ])("accepts %s", (_name, master, text) => {
    expect(bullet(master, text)).toEqual([]);
  });

  it("accepts total years, education and certificates in the summary", () => {
    expect(summary(software, "Analyst with 5+ years of experience, an NUS degree and an AWS certificate from 2023.")).toEqual([]);
    expect(summary(software, "Analyst with 9+ years of experience.")).toEqual(["9+"]);
  });

  it("accepts the master itself", () => {
    for (const master of [software, nurse, banker]) {
      const result = checkFacts(master, master);
      expect(result.problems).toEqual([]);
      expect(result.unknownSkills).toEqual([]);
      expect(result.checked).toBeGreaterThan(0);
    }
  });
});

describe("what is compared with what", () => {
  it("skips jobs that aren't on the master", () => {
    const added = { ...software.experience[0], company: "Added by hand", bullets: ["Saved 99%."] };
    expect(checkFacts(software, { ...empty, experience: [added] })).toMatchObject({ problems: [], withoutSource: 1 });
  });

  it("says which bullet is wrong", () => {
    const job = { ...software.experience[0], bullets: ["Used Redis.", "Saved 99%."] };
    const [problem] = checkFacts(software, { ...empty, experience: [job] }).problems;
    expect(problem).toMatchObject({ itemId: "experience.0.bullets.1", where: "Acme", kind: "number", value: "99%" });
  });

  it("uses job bullets that name the project", () => {
    const master = {
      ...software,
      experience: [{ ...software.experience[0], bullets: ["Built Tracker with Kanban boards.", "Set up Jira."] }],
      projects: [{ name: "Clinic Platform (Tracker)", technologies: ["Firebase"], bullets: ["Built with Firebase."], description: null }],
    } as unknown as Resume;
    const project = { ...master.projects[0], bullets: ["Added Kanban boards on Firebase.", "Synced with Jira."] };
    const { problems } = checkFacts(master, { ...empty, projects: [project] });
    expect(problems.map((p) => p.value)).toEqual(["Jira"]);
  });

  it("names a hyphenated tool in full", () => {
    expect(bullet(software, "Wrote T-SQL patches.")).toEqual(["T-SQL"]);
  });

  it("doesn't count a career break as work", () => {
    const years = totalWorkYears([
      { job_title: "Nurse", company: "A", start_date: "Jan 2020", end_date: "Jan 2022" },
      { job_title: "Career Break", company: "", start_date: "Jan 2022", end_date: "Jan 2024" },
    ] as Resume["experience"]);
    expect(years).toBeCloseTo(2);
  });

  it("counts jobs held at the same time once", () => {
    const at = (start_date: string, end_date: string) => ({ start_date, end_date }) as Resume["experience"][number];
    expect(totalWorkYears([at("Jan 2020", "Jan 2022"), at("Jan 2021", "Jan 2023")])).toBeCloseTo(3);
  });
});
