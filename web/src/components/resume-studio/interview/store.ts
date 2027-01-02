"use client";

import { useSyncExternalStore } from "react";
import { errorText } from "@/components/plan/client";
import { makeDraft } from "@/lib/resume-interview/draft";
import { placeOf } from "@/lib/resume-interview/entry";
import { isWorthKeeping, readInterviews } from "@/lib/resume-interview/interview";
import { buildRequest } from "@/lib/resume-interview/request";
import type { InterviewReply, ResumeInterview, Wanted } from "@/lib/resume-interview/types";
import type { Resume } from "@/types";

/** The interviews of this browser. They live outside the dialog, so closing it loses nothing. */

const KEY = "shortlisted-resume-interviews";
/** One per entry. The ones that weren't touched for longest go first. */
const MAX_KEPT = 20;

interface State {
  interviews: ResumeInterview[];
  /** What the AI is working on, by interview. */
  busy: Record<string, Wanted>;
  /** Why the last call failed, by interview. */
  failed: Record<string, string>;
}

const EMPTY: State = { interviews: [], busy: {}, failed: {} };
let state: State | undefined;
const listeners = new Set<() => void>();

function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const read = (): State => (state ??= { ...EMPTY, interviews: readInterviews(saved()) });

function set(change: Partial<State>) {
  state = { ...read(), ...change };
  if (change.interviews) {
    try {
      const kept = change.interviews.filter(isWorthKeeping);
      if (kept.length > 0) localStorage.setItem(KEY, JSON.stringify(kept));
      else localStorage.removeItem(KEY);
    } catch {
      // Storage is off or full: it lasts until the page closes.
    }
  }
  listeners.forEach((l) => l());
}

/** Another tab changed them. */
function onStorage(e: StorageEvent) {
  if (e.key !== KEY && e.key !== null) return;
  // One that was only just opened here isn't saved anywhere yet.
  const unsaved = read().interviews.filter((i) => !isWorthKeeping(i));
  state = { ...read(), interviews: [...readInterviews(saved()), ...unsaved] };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export const useInterviews = (): State => useSyncExternalStore(subscribe, read, () => EMPTY);

const without = <T,>(all: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));

/** Adds the interview, or puts it in place of what is there. Others that were only opened go. */
export const putInterview = (interview: ResumeInterview) =>
  set({ interviews: [interview, ...read().interviews.filter((i) => i.id !== interview.id && isWorthKeeping(i))].slice(0, MAX_KEPT) });

export function removeInterview(id: string) {
  const { interviews, busy, failed } = read();
  set({ interviews: interviews.filter((i) => i.id !== id), busy: without(busy, id), failed: without(failed, id) });
}

/** As long as a slow double click takes. */
const DOUBLE_CLICK_MS = 600;
let asked: { id: string; at: number } | undefined;

/**
 * Whether the AI was asked only a moment ago. The dialog changes size then, so the second press of
 * a double click lands next to it, or on another button.
 */
export const justAsked = (id: string): boolean => asked?.id === id && Date.now() - asked.at < DOUBLE_CLICK_MS;

async function ask(body: unknown): Promise<InterviewReply> {
  let res: Response;
  try {
    res = await fetch("/api/resume-interview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Couldn't reach Shortlisted. Check that it's running and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || "Something went wrong. Try again.");
  return data as InterviewReply;
}

/**
 * Saves the interview and lets the AI go on from it. What comes back is kept too when the dialog
 * was closed in the meantime. Gives the reason when it failed, else null.
 */
export async function goOn(interview: ResumeInterview, resume: Resume, wanted: Wanted): Promise<string | null> {
  const { id, entry } = interview;
  if (read().busy[id]) return null;
  putInterview(interview);
  const { resume: shown, index } = placeOf(resume, interview);
  const request = buildRequest(shown, index, interview, wanted);
  if (!request) return null;
  asked = { id, at: Date.now() };
  set({ busy: { ...read().busy, [id]: wanted }, failed: without(read().failed, id) });
  let problem: string | null = null;
  try {
    const reply = await ask(request);
    const now = read().interviews.find((i) => i.id === id);
    // Thrown away while the AI was thinking.
    if (!now) return null;
    if ("question" in reply) putInterview({ ...now, turns: [...interview.turns, { question: reply.question, answer: null }], draft: null });
    else putInterview({ ...now, draft: makeDraft(shown, entry.kind, index, reply.draft), corrections: interview.corrections, correction: null });
  } catch (err) {
    // Thrown away while the AI was thinking: there is nothing to try again.
    if (!read().interviews.some((i) => i.id === id)) return null;
    problem = errorText(err);
    set({ failed: { ...read().failed, [id]: problem } });
  } finally {
    set({ busy: without(read().busy, id) });
  }
  return problem;
}
