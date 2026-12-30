import type { Resume } from "@/types";
import { bulletsOf, customSource, jobSource, projectSource, readMaster, type MasterEntry, type MasterSources, type Written } from "./sources";

/** The checkable pieces of a tailored resume, each with the part of the master it must come from. */

export type TailoredContent = Pick<Resume, "summary" | "skills" | "experience" | "projects" | "custom_sections">;

export interface FactItem {
  /** e.g. "experience.0.bullets.2" */
  id: string;
  text: string;
  /** Where it is, in the user's words, e.g. "Acme". */
  where: string;
  /** The only part it may take facts from. Null when the entry isn't on the master (added by hand). */
  source: MasterEntry | null;
}

export function listItems(master: Resume | MasterSources, tailored: TailoredContent): FactItem[] {
  const from = "whole" in master ? master : readMaster(master);
  const items: FactItem[] = [];
  const addBullets = (path: string, where: string, entry: Written, source: MasterEntry | null) =>
    bulletsOf(entry).forEach((text, i) => items.push({ id: `${path}.bullets.${i}`, text, where, source }));

  if (tailored.summary?.trim()) items.push({ id: "summary", text: tailored.summary, where: "Summary", source: from.whole });
  (tailored.experience || []).forEach((exp, i) => addBullets(`experience.${i}`, exp.company || exp.job_title, exp, jobSource(from, exp)));
  (tailored.projects || []).forEach((proj, i) => addBullets(`projects.${i}`, proj.name, proj, projectSource(from, proj.name)));
  (tailored.custom_sections || []).forEach((cs, i) => {
    if (cs.layout === "text" && cs.content?.trim()) {
      const known = (from.master.custom_sections || []).some((b) => b.id === cs.id);
      items.push({ id: `custom_sections.${i}.content`, text: cs.content, where: cs.title, source: known ? from.whole : null });
    }
    if (cs.layout !== "entries") return;
    (cs.entries || []).forEach((entry, j) =>
      addBullets(`custom_sections.${i}.entries.${j}`, entry.title, entry, customSource(from, cs.id, entry.title))
    );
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
