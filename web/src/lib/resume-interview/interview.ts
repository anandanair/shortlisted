import { changeAnswer, sanitizeTurns } from "@/lib/plan/interview/engine";
import { record } from "@/lib/plan/validate";
import { LIMITS, type Draft, type DraftLine, type EntryIdentity, type ResumeInterview } from "./types";

/** The rules of an interview that is kept in the browser. */

/** start: the first screen. question: the user's turn. waiting: the AI's turn. draft: the user checks it. */
export type Stage = "start" | "question" | "waiting" | "draft";

export function stageOf({ draft, started, turns }: Pick<ResumeInterview, "draft" | "started" | "turns">): Stage {
  if (draft) return "draft";
  if (!started) return "start";
  const last = turns.at(-1);
  return last?.question && !last.answer ? "question" : "waiting";
}

export const newInterview = (id: string, entry: EntryIdentity): ResumeInterview => ({
  id,
  entry,
  goal: "",
  material: "",
  started: false,
  turns: [],
  answer: { choices: [], text: "" },
  draft: null,
  corrections: [],
  correction: null,
});

/** There is something to go on with. */
export const isWorthKeeping = (i: ResumeInterview): boolean => i.started || Boolean(i.goal.trim() || i.material.trim());

/** Sends the answer to the open question. */
export const withAnswer = (i: ResumeInterview, skipped = false): ResumeInterview => ({
  ...i,
  turns: changeAnswer(i.turns, i.turns.length - 1, skipped ? { choices: [], text: "", skipped } : { ...i.answer, text: i.answer.text.trim(), skipped }),
  answer: { choices: [], text: "" },
});

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : []);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(record) : []);

function readDraft(raw: unknown): Draft | null {
  const d = record(raw);
  if (typeof d.base !== "string" || !Array.isArray(d.lines)) return null;
  return {
    base: d.base,
    lines: list(d.lines).flatMap((l): DraftLine[] =>
      l.kind === "bullet" || l.kind === "tool" || l.kind === "note"
        ? [
            {
              id: text(l.id),
              kind: l.kind,
              old: texts(l.old),
              written: text(l.written),
              text: text(l.text),
              on: l.on === true,
              marks: list(l.marks).map((m) => ({ kind: m.kind === "number" ? "number" : "name", value: text(m.value) })),
              skill: l.skill === true,
            },
          ]
        : []
    ),
  };
}

/** The interviews as saved. Anything that can't be read is left out. */
export function readInterviews(saved: string | null): ResumeInterview[] {
  let raw: unknown;
  try {
    raw = JSON.parse(saved || "[]");
  } catch {
    return [];
  }
  return list(raw).flatMap((i): ResumeInterview[] => {
    const { kind, key, content } = record(i.entry);
    if (!text(i.id) || (kind !== "experience" && kind !== "project") || typeof key !== "string") return [];
    const answer = record(i.answer);
    return [
      {
        id: text(i.id),
        entry: { kind, key, content: text(content) },
        goal: text(i.goal),
        material: text(i.material),
        started: i.started === true,
        turns: sanitizeTurns(i.turns, LIMITS.answer),
        answer: { choices: texts(answer.choices), text: text(answer.text) },
        draft: readDraft(i.draft),
        corrections: texts(i.corrections),
        correction: typeof i.correction === "string" ? i.correction : null,
      },
    ];
  });
}
