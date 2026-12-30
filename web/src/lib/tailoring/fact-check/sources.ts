import type { CustomSectionEntry, Experience, Project, Resume } from "@/types";
import { resolveResumeSectionConfig } from "@/lib/resume-sections";
import { cleanBulletList, containsTermWithBoundary, getExperienceDurationYears, parseFuzzyYear, serializeBaseResumeText } from "@/lib/tailoring/resume-text";

/**
 * The master resume as numbered lines, grouped by job, project and entry. The AI names the lines it
 * used, and every check looks only at the lines that part of the resume may use.
 */

export interface SourceLine {
  /** "job_1.b2" is the second bullet of the first job, "project_1.n1" a private note. */
  id: string;
  /** Only bullets can be put in a resume word for word. */
  kind: "bullet" | "note" | "about";
  text: string;
}

export interface MasterEntry {
  /** What the user knows it by: the company, project or entry title. */
  label: string;
  lines: SourceLine[];
  text: string;
  workYears: number;
  /** Its own bullets, as written on the master. */
  bullets: string[];
}

export type Written = { bullets?: string[]; description?: string | null };
export const bulletsOf = (e: Written) => cleanBulletList(e.bullets, e.description);

export const same = (a?: string | null, b?: string | null) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
const listed = (parts: (string | null | undefined)[], between = ", ") => parts.map((p) => p?.trim()).filter(Boolean).join(between);
const textOf = (lines: SourceLine[]) => [...new Set(lines.map((l) => l.text))].join("\n");

/** The master without what the user has hidden: that isn't shown, so it can't back anything up either. */
export function visibleMaster(master: Resume): Resume {
  const shown = <T extends { hidden?: boolean }>(items: T[] | null | undefined) => (items || []).filter((i) => i && !i.hidden);
  const { hiddenSections } = resolveResumeSectionConfig(master);
  return {
    ...master,
    experience: shown(master.experience),
    projects: shown(master.projects),
    education: shown(master.education),
    certifications: shown(master.certifications),
    custom_sections: (master.custom_sections || [])
      .filter((cs) => cs && !hiddenSections.has(cs.id))
      .map((cs) => (cs.entries ? { ...cs, entries: shown(cs.entries) } : cs)),
  };
}

/** Links and lists of tools that ended up between the bullets. True, but not a line for a resume. */
const NOT_A_BULLET = /^(?:https?:\/\/|technologies\s*:|tech stack\s*:)/i;

function entry(id: string, label: string, about: string, written: Written & { context_notes?: string | null }, workYears = 0): MasterEntry {
  const bullets = bulletsOf(written);
  const lines: SourceLine[] = [
    { id: `${id}.about`, kind: "about", text: about },
    ...bullets.map((text, i): SourceLine => ({ id: `${id}.b${i + 1}`, kind: NOT_A_BULLET.test(text) ? "note" : "bullet", text })),
    ...cleanBulletList(null, written.context_notes).map((text, i): SourceLine => ({ id: `${id}.n${i + 1}`, kind: "note", text })),
  ];
  return { label, lines, text: textOf(lines), workYears, bullets: lines.filter((l) => l.kind === "bullet").map((l) => l.text) };
}

const tools = (list?: string[] | null) => (list?.length ? `Tools: ${list.join(", ")}` : "");

/** The id each job gets in the writer's prompt, by its place among the visible jobs. */
export const jobRef = (index: number) => `job_${index + 1}`;

function jobEntry(e: Experience, index: number): MasterEntry {
  const about = listed([listed([e.job_title, e.company, e.location]), listed([e.start_date, e.end_date], " - "), tools(e.technologies)], ". ");
  return entry(jobRef(index), e.company || e.job_title, about, e, getExperienceDurationYears(e) ?? 0);
}
const projectEntry = (p: Project, index: number): MasterEntry =>
  entry(`project_${index + 1}`, p.name, listed([listed([p.name, p.role]), p.date, tools(p.technologies)], ". "), p);
const customEntry = (e: CustomSectionEntry, section: number, index: number): MasterEntry =>
  entry(`entry_${section + 1}_${index + 1}`, e.title, listed([listed([e.title, e.subtitle, e.location]), e.date], ". "), e);

/** Short names a project goes by: "Ward Operations Platform (Ward Ops)" and "HelpHub — Operations". */
export function shortNames(name: string): string[] {
  const inBrackets = [...name.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
  const start = name.split(/\s+[-–—|:]\s+|\s*[(:]/)[0];
  return [...new Set([start, ...inBrackets].map((n) => n.trim()).filter((n) => n.length >= 4))];
}

const names = (text: string, project: Project) => shortNames(project.name || "").some((n) => containsTermWithBoundary(text, n));

/**
 * The job a project was done at: the one the user picked, otherwise the only job that names the
 * project. Null when the user said "no job", or when it isn't clear.
 */
export function projectJob(experience: Experience[] | null | undefined, project: Project): Experience | null {
  const jobs = experience || [];
  const picked = project.done_at;
  if (picked === null) return null;
  const found = picked && jobs.find((e) => same(e.company, picked.company) && same(e.job_title, picked.job_title));
  if (found) return found;
  const naming = jobs.filter((e) => names([...bulletsOf(e), e.context_notes || ""].join("\n"), project));
  return naming.length === 1 ? naming[0] : null;
}

const NOT_WORK = /career break|sabbatical|gap year|parental leave|maternity leave|paternity leave/i;

export const isWork = (e: Experience) => !NOT_WORK.test(`${e.job_title} ${e.company}`);

/** Years at work, counting jobs held at the same time once. */
export function totalWorkYears(experience: Experience[]): number {
  const spans = experience
    .filter(isWork)
    .map((e) => [parseFuzzyYear(e.start_date), parseFuzzyYear(e.end_date || "Present")] as const)
    .filter((s): s is readonly [number, number] => s[0] !== null && s[1] !== null && s[1] >= s[0])
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let until = -Infinity;
  for (const [start, end] of spans) {
    total += Math.max(0, end - Math.max(start, until));
    until = Math.max(until, end);
  }
  return total;
}

/** What belongs to no single job: only the summary and free text may use it. */
function generalLines(master: Resume): SourceLine[] {
  const years = totalWorkYears(master.experience || []);
  const facts: [string, string][] = [
    ["me.title", listed([master.professional_title, master.header_note, master.location], ". ")],
    ["me.years", years >= 0.5 ? `Total time at work, from the job dates: ${years.toFixed(1)} years` : ""],
    ...sentencesOf(master.summary || "").map((text, i): [string, string] => [`me.summary${i + 1}`, text]),
    ["me.skills", master.skills?.length ? `Skills: ${master.skills.join(", ")}` : ""],
    ["me.languages", master.languages?.length ? `Languages: ${master.languages.join(", ")}` : ""],
    ...(master.education || []).map((e, i): [string, string] => [
      `me.education${i + 1}`,
      listed([listed([e.degree, e.field_of_study, e.institution]), listed([e.start_year, e.end_year], " - ")], ". "),
    ]),
    ...(master.certifications || []).map((c, i): [string, string] => [`me.certificate${i + 1}`, listed([c.name, c.issuer, c.year])]),
    ...(master.custom_sections || []).flatMap((cs, i): [string, string][] =>
      cs.layout === "tags" && cs.items?.length
        ? [[`section_${i + 1}.items`, `${cs.title}: ${cs.items.join(", ")}`]]
        : cs.layout === "text"
          ? sentencesOf(cs.content || "").map((text, j) => [`section_${i + 1}.t${j + 1}`, text])
          : []
    ),
  ];
  return facts.filter(([, text]) => text).map(([id, text]) => ({ id, kind: "about", text }));
}

export const sentencesOf = (text: string): string[] =>
  text
    .split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}\p{N}"'(])/u)
    .map((s) => s.trim())
    .filter(Boolean);

/** Everything on the visible master, ready to look up. Make it once per check. */
export interface MasterSources {
  master: Resume;
  jobs: MasterEntry[];
  projects: MasterEntry[];
  /** By section, then by entry. */
  custom: MasterEntry[][];
  whole: MasterEntry;
  /** The place of the job each project was done at, or -1. */
  projectJobs: number[];
}

export function readMaster(resume: Resume): MasterSources {
  const master = visibleMaster(resume);
  const jobs = master.experience.map(jobEntry);
  const projects = master.projects.map(projectEntry);
  const custom = (master.custom_sections || []).map((cs, i) => (cs.entries || []).map((e, j) => customEntry(e, i, j)));
  return {
    master,
    jobs,
    projects,
    custom,
    projectJobs: master.projects.map((p) => {
      const job = projectJob(master.experience, p);
      return job ? master.experience.indexOf(job) : -1;
    }),
    whole: {
      label: "",
      lines: [...generalLines(master), ...[...jobs, ...projects, ...custom.flat()].flatMap((e) => e.lines)],
      text: serializeBaseResumeText(master),
      workYears: totalWorkYears(master.experience),
      bullets: [],
    },
  };
}

/** Entries that look the same on the master (same company and title twice) count as one source. */
function merge(own: MasterEntry[], alsoLines: SourceLine[] = []): MasterEntry | null {
  if (own.length === 0) return null;
  const lines = [...own.flatMap((e) => e.lines), ...alsoLines];
  return {
    label: own[0].label,
    lines,
    text: textOf(lines),
    workYears: own.reduce((n, e) => n + e.workYears, 0),
    bullets: own.flatMap((e) => e.bullets),
  };
}

/** What the bullets of a job may use: the job itself and the projects done there. */
export function jobSource(from: MasterSources, job: Pick<Experience, "company" | "job_title">): MasterEntry | null {
  const places = from.master.experience.flatMap((e, i) => (same(e.company, job.company) && same(e.job_title, job.job_title) ? [i] : []));
  return merge(
    places.map((i) => from.jobs[i]),
    from.projects.flatMap((p, i) => (places.includes(from.projectJobs[i]) ? p.lines : []))
  );
}

/** What the bullets of a project may use: the project, job lines that name it, and where it was done. */
export function projectSource(from: MasterSources, name: string): MasterEntry | null {
  const places = from.master.projects.flatMap((p, i) => (same(p.name, name) ? [i] : []));
  const naming = from.jobs.flatMap((job) => job.lines.filter((l) => l.kind !== "about" && places.some((i) => names(l.text, from.master.projects[i]))));
  const doneAt = places.flatMap((i) => from.jobs[from.projectJobs[i]]?.lines.filter((l) => l.kind === "about") ?? []);
  return merge(places.map((i) => from.projects[i]), [...naming, ...doneAt]);
}

export function customSource(from: MasterSources, sectionId: string, title: string): MasterEntry | null {
  const sections = from.master.custom_sections || [];
  const section = sections.findIndex((cs) => cs.id === sectionId);
  return merge((sections[section]?.entries || []).flatMap((e, i) => (same(e.title, title) ? [from.custom[section][i]] : [])));
}
