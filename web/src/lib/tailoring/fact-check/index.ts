import type { Resume } from "@/types";
import { containsTermWithBoundary } from "@/lib/tailoring/resume-text";
import { listItems, type FactItem, type TailoredContent } from "./items";
import { isNameSupported, isOrdinary, isSkillSupported, readNames, readNameSource, readOrdinaryWords, wordStems, type NameSource } from "./names";
import { isNumberSupported, readNumbers, readSourceNumbers, type NumberFact } from "./numbers";
import { readMaster, shortNames, type MasterEntry } from "./sources";

/**
 * Checks a tailored resume against the master with code only: every number and every named tool must
 * be in the same job on the master, or in a project done there. It can't judge meaning ("helped" becoming "led").
 */

export interface FactProblem {
  itemId: string;
  /** The job, project or section it is in. */
  where: string;
  text: string;
  kind: "number" | "name";
  /** The number or name as written. */
  value: string;
  /** The job or project on the master it does belong to. */
  foundIn?: string;
}

export interface FactCheck {
  problems: FactProblem[];
  /** Skills in the skills list that the master doesn't mention. */
  unknownSkills: string[];
  checked: number;
  /** Items whose job or project isn't on the master, so there was nothing to compare with. */
  withoutSource: number;
}

interface ReadSource {
  names: NameSource;
  numbers: NumberFact[];
  workYears: number;
}

/** "Tier 2", "Level-2" and "L2" support are the same thing. */
const sameLevels = (text: string) => text.replace(/\b(?:tier|level)[\s-]?(\d)\b/gi, "L$1");

const read = (entry: MasterEntry): ReadSource => ({
  names: readNameSource(sameLevels(entry.text)),
  numbers: readSourceNumbers(sameLevels(entry.text)),
  workYears: entry.workYears,
});

export function checkFacts(master: Resume, tailored: TailoredContent): FactCheck {
  return factChecker(master)(tailored);
}

/** Reads the master once, for checking several versions against it. */
export function factChecker(master: Resume): (tailored: TailoredContent) => FactCheck {
  const from = readMaster(master);
  const { whole } = from;
  const ordinary = readOrdinaryWords(whole.text);
  const cache = new Map<string, ReadSource>();
  const readOnce = (entry: MasterEntry) => {
    const found = cache.get(entry.text) ?? read(entry);
    cache.set(entry.text, found);
    return found;
  };
  /** Where a name does belong. Projects the text itself names go first. */
  const elsewhere = (item: FactItem, supported: (s: ReadSource) => boolean) => {
    const others = [...from.projects, ...from.jobs, ...from.custom.flat()].filter((e) => e.label !== item.where && supported(readOnce(e)));
    return (others.find((e) => shortNames(e.label).some((n) => containsTermWithBoundary(item.text, n))) ?? others[0])?.label;
  };

  return (tailored) => {
    const items = listItems(from, tailored);
    const problems: FactProblem[] = [];
    for (const item of items) {
      if (!item.source) continue;
      const source = readOnce(item.source);
      const text = sameLevels(item.text);
      const seen = new Set<string>();
      const report = (kind: FactProblem["kind"], value: string, supported: (s: ReadSource) => boolean) => {
        if (supported(source) || seen.has(value.toLowerCase())) return;
        seen.add(value.toLowerCase());
        // A "30" is in many places, so naming one would only confuse.
        const foundIn = kind === "name" ? elsewhere(item, supported) : undefined;
        problems.push({ itemId: item.id, where: item.where, text: item.text, kind, value, ...(foundIn ? { foundIn } : {}) });
      };
      for (const n of readNumbers(text)) report("number", n.raw, (s) => isNumberSupported(n, s.numbers, s.workYears));
      for (const n of readNames(text)) if (!isOrdinary(n, ordinary)) report("name", n.raw, (s) => isNameSupported(n, s.names));
    }

    const names = readOnce(whole).names;
    return {
      problems,
      unknownSkills: (tailored.skills || []).filter((s) => s?.trim() && !isSkillSupported(s, names)),
      checked: items.length,
      withoutSource: items.filter((i) => !i.source).length,
    };
  };
}

/** A number or name that the sources don't have. */
export interface Untraced {
  kind: FactProblem["kind"];
  /** As written in the text. */
  value: string;
}

/** Finds the numbers and names in a text, or a tool on its own, that these sources don't mention. */
export function sourceChecker(sources: string, workYears = 0) {
  const text = sameLevels(sources);
  const [names, numbers, ordinary] = [readNameSource(text), readSourceNumbers(text), readOrdinaryWords(text)];
  return {
    text(written: string): Untraced[] {
      const line = sameLevels(written);
      // "L3" may stand for "Tier 3" here, and the user has to find it in the text.
      const asWritten = (value: string) =>
        (/^L\d$/.test(value) && !written.includes(value) && written.match(new RegExp(`\\b(?:tier|level)[\\s-]?${value[1]}\\b`, "i"))?.[0]) || value;
      const found: Untraced[] = [
        ...readNumbers(line).filter((n) => !isNumberSupported(n, numbers, workYears)).map((n): Untraced => ({ kind: "number", value: n.raw })),
        ...readNames(line).filter((n) => !isOrdinary(n, ordinary) && !isNameSupported(n, names)).map((n): Untraced => ({ kind: "name", value: asWritten(n.raw) })),
      ];
      return found.filter((f, i) => found.findIndex((o) => o.value.toLowerCase() === f.value.toLowerCase()) === i);
    },
    tool: (name: string): Untraced[] => (isSkillSupported(name, names) ? [] : [{ kind: "name", value: name }]),
  };
}

/** Skills the master mentions, in any form. */
export function keepKnownSkills(master: Resume, skills: string[]): string[] {
  const names = read(readMaster(master).whole).names;
  return skills.filter((s) => isSkillSupported(s, names));
}

/** The master bullets that share most words with `like`, in the order of the master. */
export function closestBullets(bullets: string[], like: string, limit: number): string[] {
  const wanted = wordStems(like);
  const score = (b: string) => [...wordStems(b)].filter((w) => wanted.has(w)).length;
  const best = bullets
    .map((text, i) => ({ text, i, score: score(text) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit);
  return best.sort((a, b) => a.i - b.i).map((b) => b.text);
}

export { addCite, isSameText, listClaims, listSkillClaims, originalOf } from "./claims";
export type { Claim, Cites } from "./claims";
export { changeItems, listItems } from "./items";
export type { FactItem, TailoredContent } from "./items";
export { isWork, jobRef, projectJob, readMaster, sentencesOf, totalWorkYears } from "./sources";
export type { MasterSources, SourceLine } from "./sources";
