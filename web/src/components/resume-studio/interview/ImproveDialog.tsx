"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { plainButton, primaryButton, quietButton } from "@/components/plan/buttons";
import { FieldLabel, planInput } from "@/components/plan/fields";
import { Conversation, Thinking } from "@/components/plan/interview/Conversation";
import { hasAnswer, QuestionCard } from "@/components/plan/interview/QuestionCard";
import { AppDialog, AppDialogBody, AppDialogFooter, AppDialogHeader } from "@/components/ui/app-dialog";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { withoutOpenQuestion } from "@/lib/plan/interview/engine";
import { applyDraft, changesEntry, isCurrent } from "@/lib/resume-interview/draft";
import { entryAt, entryName, findEntry } from "@/lib/resume-interview/entry";
import { isWorthKeeping, stageOf, withAnswer } from "@/lib/resume-interview/interview";
import { LIMITS, MAX_QUESTIONS, type ResumeInterview, type Wanted } from "@/lib/resume-interview/types";
import type { Resume } from "@/types";
import { DraftReview } from "./DraftReview";
import { goOn, justAsked, putInterview, removeInterview, useInterviews } from "./store";

const THINKING: Record<Wanted, string[]> = {
  ask: ["Reading what you wrote…", "Picking the next question…"],
  draft: ["Going through your answers…", "Writing the draft…"],
};

/** The interview about one experience or project. Closing it keeps everything; only accepting changes the resume. */
export function ImproveDialog({
  id,
  resume,
  onAccept,
  onClose,
}: {
  /** The open interview, or null. */
  id: string | null;
  /** As it is in the editor, unsaved changes included. */
  resume: Resume;
  onAccept: (resume: Resume) => void;
  onClose: () => void;
}) {
  const { interviews, busy, failed } = useInterviews();
  const interview = interviews.find((i) => i.id === id);
  const index = interview ? findEntry(resume, interview.entry) : -1;
  const leave = () => {
    if (!interview || !justAsked(interview.id)) onClose();
  };
  return (
    <AppDialog open={Boolean(interview) && index >= 0} onOpenChange={(open) => !open && leave()} size="lg">
      {interview && index >= 0 && (
        <Steps
          interview={interview}
          index={index}
          resume={resume}
          busy={busy[interview.id] ?? null}
          failed={failed[interview.id] ?? null}
          onAccept={onAccept}
          onLeave={leave}
          onClose={onClose}
        />
      )}
    </AppDialog>
  );
}

function Steps({
  interview,
  index,
  resume,
  busy,
  failed,
  onAccept,
  onLeave,
  onClose,
}: {
  interview: ResumeInterview;
  index: number;
  resume: Resume;
  busy: Wanted | null;
  failed: string | null;
  onAccept: (resume: Resume) => void;
  /** Closes it, unless this is the second press of a double click. */
  onLeave: () => void;
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const field = useId();
  const here = useRef<HTMLDivElement>(null);
  const { turns, draft, answer, correction, goal, material } = interview;
  const stage = stageOf(interview);
  const question = stage === "question" ? turns.at(-1)?.question : null;
  const entry = entryAt(resume, interview.entry.kind, index);

  // Each new part comes into view, also for people who listen to the page.
  const view = `${stage}-${turns.length}-${busy}-${interview.corrections.length}`;
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    here.current?.scrollIntoView({ block: "start" });
    here.current?.focus({ preventScroll: true });
  }, [view]);

  const change = (changes: Partial<ResumeInterview>) => putInterview({ ...interview, ...changes });
  const go = (next: ResumeInterview, wanted: Wanted) => goOn(next, resume, wanted);

  const throwAway = async () => {
    if (justAsked(interview.id)) return;
    const ok = await confirm({
      title: "Throw this away?",
      description: "Your answers and the draft are deleted. Your resume stays as it is.",
      tone: "danger",
      confirmLabel: "Throw away",
      cancelLabel: "Keep it",
    });
    if (!ok) return;
    removeInterview(interview.id);
    onClose();
  };

  const frame = (title: string, body: ReactNode, actions: ReactNode, badge?: string) => (
    <>
      <AppDialogHeader
        icon={<Sparkles className="size-4.5" />}
        tone="brand"
        title={title}
        description={entry && entryName(entry)}
        badge={badge && <span className="text-xs font-medium text-muted-foreground">{badge}</span>}
      />
      <AppDialogBody>{body}</AppDialogBody>
      <AppDialogFooter
        meta={
          isWorthKeeping(interview) && (
            <button type="button" className="cursor-pointer py-1 font-semibold hover:text-foreground hover:underline" onClick={() => void throwAway()}>
              Throw away
            </button>
          )
        }
      >
        {actions}
      </AppDialogFooter>
    </>
  );

  const talk = (now: ReactNode) => (
    <div className="space-y-5">
      {turns.some((t) => t.answer) && <Conversation turns={turns} canChange={() => false} onChange={() => {}} editing={null} editor={null} skippedText="Skipped" />}
      <div ref={here} tabIndex={-1} className="scroll-mt-4 outline-none">
        {now}
      </div>
    </div>
  );

  if (busy) {
    return frame(
      busy === "draft" ? "Writing the draft" : "Improve with AI",
      talk(<Thinking key={busy} lines={THINKING[busy]} />),
      <button type="button" className={quietButton} onClick={onLeave}>
        Close, and go on later
      </button>
    );
  }

  const draftNow = (next: ResumeInterview) => (
    <button type="button" className={plainButton} onClick={() => void go(next, "draft")}>
      Draft it now
    </button>
  );

  if (stage === "start") {
    const over = material.length > LIMITS.material;
    const next = { ...interview, started: true };
    return frame(
      "Improve with AI",
      <div className="space-y-5">
        <div className="space-y-2">
          <FieldLabel htmlFor={`${field}-goal`} hint="Leave it empty, and the AI looks for the weak spots.">
            What would you like to change?
          </FieldLabel>
          <textarea
            id={`${field}-goal`}
            rows={2}
            value={goal}
            maxLength={LIMITS.goal}
            onChange={(e) => change({ goal: e.target.value })}
            placeholder="Add the migration work, make it less vague…"
            className={`${planInput} resize-y py-2.5`}
          />
        </div>
        <div className="space-y-2">
          <FieldLabel
            htmlFor={`${field}-material`}
            hint={`Paste a README, your notes or a chatbot's summary, and you get fewer questions. Up to ${LIMITS.material.toLocaleString("en")} characters.`}
          >
            Background material
          </FieldLabel>
          <textarea
            id={`${field}-material`}
            rows={6}
            value={material}
            aria-invalid={over}
            onChange={(e) => change({ material: e.target.value })}
            className={`${planInput} max-h-72 resize-y py-2.5`}
          />
          {over && (
            <p role="alert" className="text-xs font-medium text-danger">
              That&apos;s {(material.length - LIMITS.material).toLocaleString("en")} characters too many. Shorten it to go on.
            </p>
          )}
        </div>
      </div>,
      <>
        <button type="button" className={plainButton} disabled={over} onClick={() => void go(next, "draft")}>
          Draft it now
        </button>
        <button type="button" className={primaryButton} disabled={over} onClick={() => void go(next, "ask")}>
          Start
        </button>
      </>
    );
  }

  if (stage === "question" && question) {
    const sent = { ...answer, skipped: false };
    const submit = () => {
      if (hasAnswer(sent)) void go(withAnswer(interview), "ask");
    };
    return frame(
      "Improve with AI",
      talk(
        <QuestionCard
          key={turns.length}
          question={question}
          answer={sent}
          maxLength={LIMITS.answer}
          onChange={({ choices, text }) => change({ answer: { choices, text } })}
          onSubmit={submit}
        />
      ),
      <>
        {draftNow(hasAnswer(sent) ? withAnswer(interview) : { ...interview, turns: withoutOpenQuestion(turns) })}
        <button type="button" className={plainButton} onClick={() => void go(withAnswer(interview, true), "ask")}>
          Skip
        </button>
        <button type="button" className={primaryButton} disabled={!hasAnswer(sent)} onClick={submit}>
          Next
        </button>
      </>,
      `Question ${turns.length}, ${MAX_QUESTIONS} at most`
    );
  }

  if (stage === "waiting" || !draft) {
    return frame(
      "Improve with AI",
      talk(
        <p className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-foreground-secondary">
          {failed ? `${failed} Your answers are kept.` : "Ready to go on where you stopped."}
        </p>
      ),
      <>
        {draftNow(interview)}
        <button type="button" className={primaryButton} onClick={() => void go(interview, "ask")}>
          {failed && <RefreshCw className="size-4" aria-hidden />} {failed ? "Try again" : "Continue"}
        </button>
      </>
    );
  }

  if (!isCurrent(resume, index, interview)) {
    return frame(
      "Check the draft",
      <p ref={here} tabIndex={-1} className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-foreground-secondary outline-none">
        {failed ? `${failed} Your answers are kept.` : "You changed this entry after the draft was written, so it needs a new one. Your answers are kept."}
      </p>,
      <button type="button" className={primaryButton} onClick={() => void go({ ...interview, draft: null, correction: null }, "draft")}>
        <RefreshCw className="size-4" aria-hidden /> Write a new draft
      </button>
    );
  }

  const accept = () => {
    const next = applyDraft(resume, interview);
    if (!next) {
      toast.error("This entry has changed. Write a new draft first.");
      return;
    }
    onAccept(next);
    removeInterview(interview.id);
    onClose();
  };
  const redraft = async () => {
    const said = correction?.trim();
    if (!said) return;
    const problem = await go({ ...interview, corrections: [...interview.corrections, said] }, "draft");
    // The draft and what they wrote are still there to send again.
    if (problem) {
      putInterview(interview);
      toast.error(problem, { description: "Your draft is still here." });
    }
  };

  return frame(
    "Check the draft",
    <div ref={here} tabIndex={-1} className="scroll-mt-6 space-y-6 outline-none">
      <DraftReview lines={draft.lines} resume={resume} onChange={(lines) => change({ draft: { ...draft, lines } })} />
      {correction !== null && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void redraft();
          }}
        >
          <FieldLabel htmlFor={`${field}-correction`}>What should be different?</FieldLabel>
          <textarea
            id={`${field}-correction`}
            autoFocus
            rows={3}
            value={correction}
            maxLength={LIMITS.correction}
            onChange={(e) => change({ correction: e.target.value })}
            className={`${planInput} resize-y py-2.5`}
          />
          <div className="flex gap-2">
            <button type="submit" className={primaryButton} disabled={!correction.trim()}>
              Write it again
            </button>
            <button type="button" className={quietButton} onClick={() => change({ correction: null })}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>,
    <>
      <button type="button" className={plainButton} disabled={correction !== null} onClick={() => change({ correction: "" })}>
        Something&apos;s off
      </button>
      <button type="button" className={primaryButton} disabled={!draft.lines.some(changesEntry)} onClick={accept}>
        Put in my resume
      </button>
    </>
  );
}
