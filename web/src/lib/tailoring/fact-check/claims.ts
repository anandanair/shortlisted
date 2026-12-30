import type { Resume } from "@/types";
import { listItems, type FactItem, type TailoredContent } from "./items";
import { isNameSupported, isOrdinary, readNames, readNameSource, readOrdinaryWords, wordStems } from "./names";
import { isNumberSupported, readNumbers, readSourceNumbers } from "./numbers";
import { readMaster, sentencesOf, type MasterSources, type SourceLine } from "./sources";

/** What the tailored resume claims, line by line, each with the few master lines that should back it up. */

export interface Claim {
  /** The piece it is in, e.g. "experience.0.bullets.2". A summary has one claim per sentence. */
  itemId: string;
  text: string;
  sources: SourceLine[];
}

/** Which master lines the AI says it used, by the text it wrote. Plain data, so a draft can keep it. */
export type Cites = Record<string, string[]>;

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%+#$€£]+/gu, " ")
    .trim();

export function addCite(cites: Cites, text: string, from: unknown) {
  const ids = Array.isArray(from) ? from.filter((id): id is string => typeof id === "string") : [];
  if (ids.length > 0 && plain(text)) cites[plain(text)] = ids;
}

function citesFor(cites: Cites, text: string): string[] {
  const key = plain(text);
  // The AI may have put two sentences in one piece.
  return cites[key] ?? Object.entries(cites).find(([written]) => written.includes(key) || key.includes(written))?.[1] ?? [];
}

const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

function byLikeness(lines: SourceLine[], text: string): SourceLine[] {
  const wanted = wordStems(text);
  return lines
    .map((line, i) => ({ line, i, score: shared(wordStems(line.text), wanted) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ line }) => line);
}

/** The most lines found by likeness, next to what the AI named. */
const CLOSEST = 2;
const CLOSEST_WITHOUT_CITES = 4;
/** A skill is only a few words, so the line that proves it is harder to find. */
const CLOSEST_TO_SKILL = 10;

/**
 * The lines the AI named, as far as this piece may use them. Light models name wrong ones or none, so
 * the closest lines come along, and so does a line for every number or name the others don't have.
 */
export function sourcesFor(item: FactItem, text: string, cites: Cites, ordinary: Set<string>): SourceLine[] {
  const allowed = item.source?.lines ?? [];
  const cited = new Set(citesFor(cites, text));
  const chosen = new Set(allowed.filter((l) => cited.has(l.id)));
  const ranked = byLikeness(allowed, text);
  const like = item.id === "skills" ? CLOSEST_TO_SKILL : chosen.size > 0 ? CLOSEST : CLOSEST_WITHOUT_CITES;
  const entry = (id: string) => id.split(".")[0];
  const isHeading = (l: SourceLine) => l.kind === "about" && l.id === `${entry(l.id)}.about`;
  for (const line of ranked.filter((l) => !isHeading(l)).slice(0, like)) chosen.add(line);
  // Where and when it was, and the tools used there.
  for (const line of [...chosen]) for (const l of allowed) if (isHeading(l) && entry(l.id) === entry(line.id)) chosen.add(l);
  if (item.id === "summary" || item.id.endsWith(".content")) for (const l of allowed) if (l.id === "me.years" || l.id === "me.title") chosen.add(l);

  const needs: ((line: string) => boolean)[] = [
    ...readNumbers(text).map((n) => (line: string) => isNumberSupported(n, readSourceNumbers(line))),
    ...readNames(text)
      .filter((n) => !isOrdinary(n, ordinary))
      .map((n) => (line: string) => isNameSupported(n, readNameSource(line))),
  ];
  for (const has of needs) {
    if ([...chosen].some((l) => has(l.text))) continue;
    const line = ranked.find((l) => has(l.text));
    if (line) chosen.add(line);
  }
  return allowed.filter((l) => chosen.has(l));
}

/** The text without what only looks different, to see that a line was taken over as it is. */
const isVerbatim = (item: FactItem, text: string) => {
  const key = plain(text);
  return (item.source?.lines ?? []).some((l) => plain(l.text) === key);
};

/**
 * Every claim that isn't word for word on the master. Pieces the master has no entry for were added
 * by the user, so they are left alone.
 */
export function listClaims(master: Resume | MasterSources, tailored: TailoredContent, cites: Cites): Claim[] {
  const from = "whole" in master ? master : readMaster(master);
  const ordinary = readOrdinaryWords(from.whole.text);
  return listItems(from, tailored).flatMap((item) => {
    if (!item.source) return [];
    const texts = item.id.includes(".bullets.") ? [item.text] : sentencesOf(item.text);
    return texts.filter((t) => !isVerbatim(item, t)).map((text) => ({ itemId: item.id, text, sources: sourcesFor(item, text, cites, ordinary) }));
  });
}

/** Skills the master doesn't name in these words, such as "Workflow Automation". */
export function listSkillClaims(from: MasterSources, skills: string[]): Claim[] {
  const ordinary = readOrdinaryWords(from.whole.text);
  const master = ` ${plain(from.whole.text)} `;
  return skills
    .filter((s) => plain(s) && !master.includes(` ${plain(s)} `))
    .map((skill) => {
      const item: FactItem = { id: "skills", text: skill, where: "Skills", source: from.whole };
      const sources = sourcesFor(item, skill, {}, ordinary);
      const list = from.whole.lines.filter((l) => l.id === "me.skills" && !sources.includes(l));
      return { itemId: "skills", text: skill, sources: [...list, ...sources] };
    });
}

/** The bullet of the master a rewritten one comes from. Null when it only used notes. */
export function originalOf(item: FactItem, cites: Cites): string | null {
  const bullets = (item.source?.lines ?? []).filter((l) => l.kind === "bullet");
  const cited = new Set(citesFor(cites, item.text));
  const named = bullets.filter((l) => cited.has(l.id));
  if (named.length > 0) return byLikeness(named, item.text)[0].text;
  const [closest] = byLikeness(bullets, item.text);
  return closest && shared(wordStems(closest.text), wordStems(item.text)) >= 2 ? closest.text : null;
}

export const isSameText = (a: string, b: string) => plain(a) === plain(b);
