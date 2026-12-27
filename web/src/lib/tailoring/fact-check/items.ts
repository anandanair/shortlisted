import type { CustomSectionEntry, Experience, Project, Resume } from "@/types";
import { cleanBulletList, containsTermWithBoundary, getExperienceDurationYears, parseFuzzyYear, serializeBaseResumeText } from "@/lib/tailoring/resume-text";

/** The checkable pieces of a tailored resume, each with the part of the master it must come from. */

export type TailoredContent = Pick<Resume, "summary" | "skills" | "experience" | "projects" | "custom_sections">;

export interface MasterEntry {
  /** What the user knows it by: the company, project or entry title. */
  label: string;
  text: string;
  workYears: number;
  /** Its own bullets, as written on the master. */
  bullets: string[];
}

export interface FactItem {
  /** e.g. "experience.0.bullets.2" */
  id: string;
  text: string;
  /** Where it is, in the user's words, e.g. "Acme". */
  where: string;
  /** The only text it may take facts from. Null when the entry isn't on the master (added by hand). */
  source: MasterEntry | null;
}

const same = (a?: string | null, b?: string | null) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
/** One text without repeated lines: the description is often the same bullets again. */
const join = (parts: (string | null | undefined)[]) =>
  [...new Set(parts.flatMap((p) => (p || "").split("\n")).map((l) => l.trim()).filter(Boolean))].join("\n");

type Written = { bullets?: string[]; description?: string | null };
export const bulletsOf = (e: Written) => cleanBulletList(e.bullets, e.description);

const experienceEntry = (e: Experience): MasterEntry => ({
  label: e.company || e.job_title,
  text: join([e.job_title, e.company, e.location, e.start_date, e.end_date, (e.technologies || []).join(" | "), ...(e.bullets || []), e.description, e.context_notes]),
  workYears: getExperienceDurationYears(e) ?? 0,
  bullets: bulletsOf(e),
});

const projectEntry = (p: Project): MasterEntry => ({
  label: p.name,
  text: join([p.name, p.role, p.date, (p.technologies || []).join(" | "), ...(p.bullets || []), p.description, p.context_notes]),
  workYears: 0,
  bullets: bulletsOf(p),
});

const customEntry = (e: CustomSectionEntry): MasterEntry => ({
  label: e.title,
  text: join([e.title, e.subtitle, e.location, e.date, ...(e.bullets || []), e.description, e.context_notes]),
  workYears: 0,
  bullets: bulletsOf(e),
});

/** Short names a project goes by: "GPC Operations Platform (GPC Ops)" and "Click4IT — Operations". */
function shortNames(name: string): string[] {
  const inBrackets = [...name.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
  const start = name.split(/\s+[-–—|:]\s+|\s*[(:]/)[0];
  return [...new Set([start, ...inBrackets].map((n) => n.trim()).filter((n) => n.length >= 4))];
}

/** Lines elsewhere on the master that name the project, such as a job bullet about building it. */
function linesAbout(master: Resume, project: Project): string[] {
  const names = shortNames(project.name || "");
  return (master.experience || [])
    .flatMap((e) => [...bulletsOf(e), ...(e.context_notes || "").split("\n")])
    .filter((line) => names.some((n) => containsTermWithBoundary(line, n)));
}

/** Entries that look the same on the master (same company and title twice) count as one source. */
function merge(entries: MasterEntry[]): MasterEntry | null {
  if (entries.length === 0) return null;
  return {
    label: entries[0].label,
    text: join(entries.map((e) => e.text)),
    workYears: entries.reduce((n, e) => n + e.workYears, 0),
    bullets: entries.flatMap((e) => e.bullets),
  };
}

const NOT_WORK =
  /career break|sabbatical|gap year|parental leave|maternity leave|paternity leave/i;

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

export function wholeMaster(master: Resume): MasterEntry {
  return { label: "", text: serializeBaseResumeText(master), workYears: totalWorkYears(master.experience || []), bullets: [] };
}

/** Every job, project and entry on the master, to say where a misplaced fact belongs. */
export function masterEntries(master: Resume): MasterEntry[] {
  return [
    ...(master.experience || []).map(experienceEntry),
    ...(master.projects || []).map(projectEntry),
    ...(master.custom_sections || []).flatMap((cs) => (cs.entries || []).map(customEntry)),
  ];
}

export function listItems(master: Resume, tailored: TailoredContent): FactItem[] {
  const whole = wholeMaster(master);
  const items: FactItem[] = [];
  const addBullets = (path: string, where: string, entry: Written, source: MasterEntry | null) =>
    bulletsOf(entry).forEach((text, i) => items.push({ id: `${path}.bullets.${i}`, text, where, source }));

  if (tailored.summary?.trim()) items.push({ id: "summary", text: tailored.summary, where: "Summary", source: whole });

  (tailored.experience || []).forEach((exp, i) => {
    const from = (master.experience || []).filter((e) => same(e.company, exp.company) && same(e.job_title, exp.job_title));
    addBullets(`experience.${i}`, exp.company || exp.job_title, exp, merge(from.map(experienceEntry)));
  });
  (tailored.projects || []).forEach((proj, i) => {
    const from = (master.projects || []).filter((p) => same(p.name, proj.name));
    addBullets(`projects.${i}`, proj.name, proj, merge(from.map((p) => ({ ...projectEntry(p), text: join([projectEntry(p).text, ...linesAbout(master, p)]) }))));
  });
  (tailored.custom_sections || []).forEach((cs, i) => {
    const base = (master.custom_sections || []).find((b) => b.id === cs.id);
    if (cs.layout === "text" && cs.content?.trim()) {
      items.push({ id: `custom_sections.${i}.content`, text: cs.content, where: cs.title, source: base ? whole : null });
    }
    if (cs.layout !== "entries") return;
    (cs.entries || []).forEach((entry, j) => {
      const from = (base?.entries || []).filter((e) => same(e.title, entry.title));
      addBullets(`custom_sections.${i}.entries.${j}`, entry.title, entry, merge(from.map(customEntry)));
    });
  });
  return items;
}

/**
 * Puts new text in some pieces and takes out those set to null. Everything else stays as it was.
 * Bullets are counted before anything is taken out, so ids from one check can be used together.
 */
export function changeItems<T extends TailoredContent>(tailored: T, changes: Map<string, string | null>): T {
  if (changes.size === 0) return tailored;
  const written = <E extends Written>(path: string, entry: E): E => {
    const before = bulletsOf(entry);
    if (!before.some((_, i) => changes.has(`${path}.bullets.${i}`))) return entry;
    const bullets = before
      .map((b, i) => (changes.has(`${path}.bullets.${i}`) ? changes.get(`${path}.bullets.${i}`) : b))
      .filter((b): b is string => Boolean(b?.trim()));
    return { ...entry, bullets, description: bullets.join("\n") };
  };
  return {
    ...tailored,
    summary: changes.has("summary") ? (changes.get("summary") ?? "") : tailored.summary,
    experience: (tailored.experience || []).map((e, i) => written(`experience.${i}`, e)),
    projects: (tailored.projects || []).map((p, i) => written(`projects.${i}`, p)),
    custom_sections: (tailored.custom_sections || []).map((cs, i) => {
      const content = `custom_sections.${i}.content`;
      return {
        ...cs,
        ...(changes.has(content) ? { content: changes.get(content) ?? "" } : {}),
        ...(cs.entries ? { entries: cs.entries.map((e, j) => written(`custom_sections.${i}.entries.${j}`, e)) } : {}),
      };
    }),
  };
}
