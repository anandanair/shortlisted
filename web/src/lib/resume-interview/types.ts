import type { InterviewAnswer, InterviewQuestion, InterviewTurn } from "@/lib/plan/interview/types";
import type { Untraced } from "@/lib/tailoring/fact-check";
import type { Project } from "@/types";

export type EntryKind = "experience" | "project";

export const MAX_QUESTIONS = 12;

/** Characters. Longer background material is refused on screen, never cut without saying so. */
export const LIMITS = { goal: 1000, material: 12_000, answer: 2000, correction: 1000, field: 150 };

/** Which entry an interview is about. Entries have no id of their own. */
export interface EntryIdentity {
  kind: EntryKind;
  /** Title, company and start, or name and date. */
  key: string;
  /** What it said, to tell two entries with the same key apart. */
  content: string;
}

/** The form a new entry starts with. A job uses the first four, a project the rest. */
export interface NewEntryForm {
  job_title: string;
  company: string;
  start_date: string;
  end_date: string;
  name: string;
  date: string;
  /** As in `Project`: missing until the user picks, null for no job. */
  done_at?: Project["done_at"];
}

/** One line of the draft, next to the lines of the entry it takes the place of. */
export interface DraftLine {
  id: string;
  kind: "bullet" | "tool" | "note";
  /** Bullets it replaces. Empty for something new. */
  old: string[];
  /** As the AI wrote it. Empty when the draft leaves the old bullet out. */
  written: string;
  /** As it is now, with the user's edits. */
  text: string;
  /** Off: the old lines stay, and nothing new is added. */
  on: boolean;
  /** Numbers and names the user never gave. */
  marks: Untraced[];
  /** Also add this tool to the skills list. */
  skill: boolean;
}

export interface Draft {
  /** What the entry said when this was written. It can't be used on anything else. */
  base: string;
  lines: DraftLine[];
}

/** An interview about one entry, as kept in the browser. */
export interface ResumeInterview {
  id: string;
  entry: EntryIdentity;
  /** For an entry that isn't on the resume yet. Null when it is about an existing one. */
  form: NewEntryForm | null;
  goal: string;
  material: string;
  /** False while the user still fills in the first screen. */
  started: boolean;
  turns: InterviewTurn[];
  /** The answer to the open question that isn't sent yet. */
  answer: Pick<InterviewAnswer, "choices" | "text">;
  draft: Draft | null;
  /** What the user said was wrong with earlier drafts. */
  corrections: string[];
  /** The one being written, or null when that field is closed. */
  correction: string | null;
}

/** ask: the AI decides whether to ask on or write. draft: it has to write now. */
export type Wanted = "ask" | "draft";

/** Everything one AI call may use. The contact details are already out. */
export interface InterviewRequest {
  wanted: Wanted;
  entry: {
    kind: EntryKind;
    /** Nothing is written about it yet. */
    isNew: boolean;
    about: string;
    bullets: string[];
    technologies: string[];
    notes: string;
    workYears: number;
  };
  goal: string;
  material: string;
  turns: InterviewTurn[];
  /** Bullets from other entries. Only for how they are written. */
  style: string[];
  /** The draft the user wants changed. */
  previous: { text: string; wanted: boolean }[];
  /** What the user typed into that draft. */
  typed: string[];
  corrections: string[];
}

export interface WrittenDraft {
  /** `from`: the numbers of the bullets it replaces, counted from 1. */
  bullets: { text: string; from: number[]; marks: Untraced[] }[];
  tools: { text: string; marks: Untraced[] }[];
  notes: { text: string; marks: Untraced[] }[];
}

export type InterviewReply = { question: InterviewQuestion } | { draft: WrittenDraft };
