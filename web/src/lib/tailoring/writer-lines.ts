import type { Resume } from "@/types";
import { addCite, isWork, readMaster, type Cites, type SourceLine } from "./fact-check";

/** What the writer reads (the main resume as numbered lines) and how its answer is read back. */

const shown = (l: SourceLine) => `${l.id}${l.kind === "note" ? " (private note)" : ""}: ${l.text.replace(/\s+/g, " ")}`;

/** The main resume for the writer: every job, the chosen projects and sections, and projects done at a job. */
export function writerLines(resume: Resume, chosen: { projects: string[]; sections: string[] }): string {
  const from = readMaster(resume);
  const { master } = from;
  const wanted = new Set(chosen.projects);
  const sections = (master.custom_sections || []).map((cs, i) => ({ cs, i })).filter(({ cs }) => chosen.sections.includes(cs.id));
  const usable = new Set(sections.map(({ i }) => `section_${i + 1}`));
  const about = from.whole.lines.filter((l) => l.id.startsWith("me."));

  const blocks = [
    ["ABOUT THE PERSON (only for the summary)", ...about.map(shown)],
    ...from.jobs.map((job, i) => {
      const done = from.projectJobs.flatMap((at, p) => (at === i ? [`project_${p + 1}`] : []));
      return [
        `JOB job_${i + 1}${isWork(master.experience[i]) ? "" : " (not a job, keep it short)"}${done.length ? ` (${done.join(", ")} was done here, so its lines may be used here too)` : ""}`,
        ...job.lines.map(shown),
      ];
    }),
    ...from.projects.flatMap((project, i) => {
      const write = wanted.has(project.label);
      if (!write && from.projectJobs[i] < 0) return [];
      return [[`PROJECT project_${i + 1}, name "${project.label}"${write ? "" : " (only as a source for its job, don't return it as a project)"}`, ...project.lines.map(shown)]];
    }),
    ...sections.map(({ cs, i }) => [
      `SECTION id "${cs.id}", title "${cs.title}", layout "${cs.layout}"`,
      ...from.whole.lines.filter((l) => usable.has(l.id.split(".")[0]) && l.id.startsWith(`section_${i + 1}.`)).map(shown),
      ...from.custom[i].flatMap((entry) => [`ENTRY title "${entry.label}"`, ...entry.lines.map(shown)]),
    ]),
  ];
  return blocks.map((lines) => lines.join("\n")).join("\n\n");
}

/** Takes the texts out of `{ text, from }` and remembers the lines each one is based on. Plain text is fine too. */
export function readWritten(raw: unknown): { content: Record<string, unknown>; cites: Cites } {
  const cites: Cites = {};
  const take = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [value]).flatMap((piece) => {
      const text = typeof piece === "string" ? piece : (piece as { text?: unknown } | null)?.text;
      if (typeof text !== "string" || !text.trim()) return [];
      addCite(cites, text, (piece as { from?: unknown }).from);
      return [text.trim()];
    });
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === "object") : []);
  const withBullets = (entry: Record<string, unknown>) => (entry.bullets === undefined ? entry : { ...entry, bullets: take(entry.bullets) });

  const answer = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    content: {
      ...answer,
      summary: take(answer.summary).join(" "),
      experience: list(answer.experience).map(withBullets),
      projects: list(answer.projects).map(withBullets),
      custom_sections: list(answer.custom_sections).map((cs) => ({
        ...cs,
        ...(cs.content === undefined ? {} : { content: take(cs.content).join(" ") }),
        ...(cs.entries === undefined ? {} : { entries: list(cs.entries).map(withBullets) }),
      })),
    },
    cites,
  };
}
