import type { Untraced } from "@/lib/tailoring/fact-check";
import type { Resume } from "@/types";
import { withoutContact } from "./contact";
import { entryAt, entryBullets, entryContent, placeOf, type Entry } from "./entry";
import type { Draft, DraftLine, EntryKind, ResumeInterview, WrittenDraft } from "./types";

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Puts the AI's draft next to what the entry says now. Bullets it doesn't mention stay, unless the user says otherwise. */
export function makeDraft(resume: Resume, kind: EntryKind, index: number, written: WrittenDraft): Draft | null {
  const entry = entryAt(resume, kind, index);
  if (!entry) return null;
  const old = entryBullets(entry);
  const taken = new Set<number>();
  const line = (type: DraftLine["kind"], n: number, text: string, marks: Untraced[], before: string[] = []): DraftLine => ({
    id: `${type}-${n}`,
    kind: type,
    old: before,
    written: text,
    text,
    on: true,
    marks,
    skill: false,
  });

  const rows = written.bullets.map((b, n) => {
    // The AI saw the bullets without contact details, so one it left alone may look different here.
    const same = old.findIndex((o, i) => !taken.has(i) && (sameText(o, b.text) || sameText(withoutContact(o, resume), b.text)));
    let places = b.from.map((f) => f - 1).filter((i) => i >= 0 && i < old.length && !taken.has(i));
    // The AI can get a number wrong. A bullet it repeated word for word is that bullet.
    if (same >= 0 && !places.includes(same)) places = [same];
    places.forEach((i) => taken.add(i));
    const untouched = places.length === 1 && places[0] === same;
    return { places, row: line("bullet", n, untouched ? old[same] : b.text, untouched ? [] : b.marks, places.map((i) => old[i])) };
  });

  old.forEach((text, i) => {
    if (taken.has(i)) return;
    const after = rows.findIndex((r) => r.places.includes(i - 1));
    rows.splice(i === 0 ? 0 : after >= 0 ? after + 1 : rows.length, 0, {
      places: [i],
      row: { ...line("bullet", written.bullets.length + i, "", [], [text]), on: false },
    });
  });

  return {
    base: entryContent(entry),
    lines: [
      ...rows.map((r) => r.row),
      ...written.tools.map((t, n) => line("tool", n, t.text, t.marks)),
      ...written.notes.map((t, n) => line("note", n, t.text, t.marks)),
    ],
  };
}

/** Finds a marked number or name on its own: "5" isn't in "50" or "1.5", but it is in "5ms". */
function markPattern({ kind, value }: Untraced): RegExp {
  const end = kind === "number" ? "(?!\\d|[.,]\\d)" : "(?![\\p{L}\\p{N}])";
  return new RegExp(`(?<![\\p{L}\\p{N}]|\\d[.,])${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${end}`, "giu");
}

/** The marks that still count: a number the user has changed or taken out is theirs now. */
export const openMarks = (line: DraftLine): Untraced[] => line.marks.filter((m) => markPattern(m).test(line.text));

/** The line without what is still marked, so only the user's own words back up a next draft. */
export const keptText = (line: DraftLine): string => openMarks(line).reduce((text, m) => text.replace(markPattern(m), " "), line.text);

/** What the line puts in the entry. */
const result = (line: DraftLine): string[] => (!line.on ? line.old : oneLine(line.text) ? [oneLine(line.text)] : []);

export const changesEntry = (line: DraftLine): boolean => JSON.stringify(result(line)) !== JSON.stringify(line.old);

/** What the draft does with a bullet. "left-out": it has no place for the old one, which stays unless the user removes it. */
export function bulletChange({ old, written }: DraftLine): "new" | "changed" | "same" | "left-out" {
  if (written === "") return "left-out";
  if (old.length === 0) return "new";
  return old.length === 1 && old[0] === written ? "same" : "changed";
}

/** What happens to the bullets of an existing entry, such as "1 changed, 2 new". */
export function bulletSummary(lines: DraftLine[]): string {
  const count = (kind: ReturnType<typeof bulletChange>) => lines.filter((l) => l.kind === "bullet" && l.on && bulletChange(l) === kind).length;
  const parts = [[count("changed"), "changed"], [count("new"), "new"], [count("left-out"), "removed"]] as const;
  return parts.filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}`).join(", ") || "none changed";
}

/** The draft was written for what the entry says now. */
export function isCurrent(resume: Resume, index: number, interview: ResumeInterview): boolean {
  const entry = entryAt(resume, interview.entry.kind, index);
  return Boolean(entry && interview.draft?.base === entryContent(entry));
}

export const isInSkills = (resume: Resume, tool: string): boolean => (resume.skills || []).some((s) => sameText(s, tool));

/** The tools that will be added and aren't in the skills yet. */
export const toolsForSkills = (resume: Resume, lines: DraftLine[]): DraftLine[] =>
  lines.filter((l) => l.kind === "tool" && l.on && oneLine(l.text) && !isInSkills(resume, oneLine(l.text)));

/** One choice for all tools, so one that is brought back later follows it too. */
export const withSkills = (lines: DraftLine[], skill: boolean): DraftLine[] => lines.map((l) => (l.kind === "tool" ? { ...l, skill } : l));

/**
 * The resume with the accepted lines in this one entry, or null when the entry isn't the one the
 * draft was made for. A new entry is added at the end.
 */
export function applyDraft(current: Resume, interview: ResumeInterview): Resume | null {
  const { draft, entry: identity } = interview;
  const { resume, index } = placeOf(current, interview);
  if (!draft || index < 0 || !isCurrent(resume, index, interview)) return null;

  const changed = (kind: DraftLine["kind"]) => draft.lines.filter((l) => l.kind === kind);
  const added = (kind: DraftLine["kind"]) => changed(kind).filter((l) => l.on).flatMap(result);
  const unique = (list: string[]) => list.filter((t, i) => list.findIndex((o) => sameText(o, t)) === i);

  const change = <T extends Entry>(entry: T): T => {
    const next = { ...entry };
    if (changed("bullet").some(changesEntry)) {
      next.bullets = changed("bullet").flatMap(result);
      next.description = next.bullets.join("\n");
    }
    const tools = entry.technologies || [];
    const newTools = unique(added("tool")).filter((t) => !tools.some((o) => sameText(o, t)));
    if (newTools.length > 0) next.technologies = [...tools, ...newTools];
    const notes = added("note");
    if (notes.length > 0) next.context_notes = [(entry.context_notes || "").trimEnd(), ...notes].filter(Boolean).join("\n");
    return next;
  };

  const newSkills = unique(changed("tool").filter((l) => l.on && l.skill).flatMap(result)).filter((t) => !isInSkills(resume, t));
  return {
    ...resume,
    ...(identity.kind === "experience"
      ? { experience: resume.experience.map((e, i) => (i === index ? change(e) : e)) }
      : { projects: resume.projects.map((p, i) => (i === index ? change(p) : p)) }),
    ...(newSkills.length > 0 ? { skills: [...(resume.skills || []), ...newSkills] } : {}),
  };
}
