"use client";

import { useId, useState, type ReactNode } from "react";
import { AlertTriangle, Check, ChevronRight, Pencil, Undo2, X } from "lucide-react";
import { planInput } from "@/components/plan/fields";
import { Checkbox } from "@/components/ui/checkbox";
import { bulletChange, bulletSummary, changesEntry, openMarks, toolsForSkills, withSkills } from "@/lib/resume-interview/draft";
import type { DraftLine } from "@/lib/resume-interview/types";
import type { Resume } from "@/types";

type Change = (line: DraftLine) => void;

const iconButton =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:size-9";
const textButton =
  "inline-flex min-h-11 cursor-pointer items-center rounded-lg text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:min-h-8";
const rows = "divide-y divide-border border-y border-border";

function Marks({ lines }: { lines: DraftLine[] }) {
  const values = [...new Set(lines.filter((l) => l.on).flatMap((l) => openMarks(l).map((m) => m.value)))];
  if (values.length === 0) return null;
  return (
    <p className="flex items-start gap-1.5 text-xs font-medium text-warning-soft-foreground">
      <AlertTriangle className="mt-px size-3.5 shrink-0 text-warning" aria-hidden />
      <span className="min-w-0 break-words">You didn&apos;t mention {values.join(", ")}. Is that right?</span>
    </p>
  );
}

/** Text to read, with a button to edit it and, for something new, one to leave it out. */
function TextRow({ line, name, label, canLeaveOut = false, children, onChange }: {
  line: DraftLine;
  /** For screen readers, such as "bullet 2". */
  name: string;
  /** A short word in front of the text. */
  label?: string;
  canLeaveOut?: boolean;
  /** Under the text. */
  children?: ReactNode;
  onChange: Change;
}) {
  const [editing, setEditing] = useState(false);
  const open = editing && line.on;
  const canEdit = line.on;
  return (
    <div className="flex items-start gap-1">
      <div className="min-w-0 flex-1 space-y-1.5 py-2">
        {open ? (
          <textarea
            autoFocus
            aria-label={`Edit ${name}`}
            rows={Math.min(8, Math.max(2, Math.ceil(line.text.length / 55)))}
            value={line.text}
            onChange={(e) => onChange({ ...line, text: e.target.value })}
            className={`${planInput} field-sizing-content resize-y py-2 leading-relaxed`}
          />
        ) : (
          <p className={`break-words text-sm leading-relaxed ${line.on ? "text-foreground" : "text-muted-foreground line-through"}`}>
            {label && <span className="mr-2 inline-block rounded-md bg-success-soft px-1.5 text-xs font-semibold text-success-soft-foreground">{label}</span>}
            {line.text.trim() || <span className="text-muted-foreground">Empty, so it&apos;s left out</span>}
          </p>
        )}
        <Marks lines={[line]} />
        {children}
      </div>
      {canEdit && (
        <button type="button" className={iconButton} title={open ? "Done" : "Edit"} aria-label={open ? `Done editing ${name}` : `Edit ${name}`} onClick={() => setEditing(!open)}>
          {open ? <Check className="size-4" aria-hidden /> : <Pencil className="size-4" aria-hidden />}
        </button>
      )}
      {canLeaveOut && (
        <button
          key="leave-out"
          type="button"
          className={iconButton}
          title={line.on ? "Leave out" : "Bring back"}
          aria-label={`${line.on ? "Leave out" : "Bring back"} ${name}`}
          onClick={() => {
            setEditing(false);
            onChange({ ...line, on: !line.on });
          }}
        >
          {line.on ? <X className="size-4" aria-hidden /> : <Undo2 className="size-4" aria-hidden />}
        </button>
      )}
    </div>
  );
}

function OldText({ texts, struck }: { texts: string[]; struck: boolean }) {
  return texts.map((text, i) => (
    <p key={i} className={`break-words text-sm leading-relaxed ${struck ? "text-muted-foreground line-through decoration-muted-foreground/50" : "text-foreground"}`}>
      {text}
    </p>
  ));
}

function BulletRow({ line, name, isNew, onChange }: { line: DraftLine; name: string; isNew: boolean; onChange: Change }) {
  const kind = bulletChange(line);
  const flip = (label: string) => (
    <button type="button" className={textButton} aria-label={`${label}: ${name}`} onClick={() => onChange({ ...line, on: !line.on })}>
      {label}
    </button>
  );
  if (kind === "left-out") {
    return (
      <div className="py-2">
        <p className="text-xs font-semibold text-muted-foreground">{line.on ? "Will be removed" : "Not in the draft, so it stays"}</p>
        <OldText texts={line.old} struck={line.on} />
        {flip(line.on ? "Keep it" : "Remove it")}
      </div>
    );
  }
  if (kind === "changed") {
    return (
      <div>
        <div className="pt-2">
          <OldText texts={line.old} struck={line.on} />
        </div>
        <TextRow line={line} name={name} onChange={onChange}>
          {flip(line.on ? (line.old.length > 1 ? "Keep the old ones" : "Keep the old one") : "Use the new text")}
        </TextRow>
      </div>
    );
  }
  return <TextRow line={line} name={name} label={kind === "new" && !isNew ? "New" : undefined} canLeaveOut={kind === "new"} onChange={onChange} />;
}

/** Closed until asked for, so the lines that need reading stand out. */
function Fold({ title, hint, startOpen = false, children }: { title: string; hint?: string; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:min-h-9 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
        <span>
          {title}
          {hint && <span className="font-medium text-muted-foreground"> · {hint}</span>}
        </span>
      </summary>
      {children}
    </details>
  );
}

function Title({ id, children, hint }: { id?: string; children: ReactNode; hint?: string }) {
  return (
    <h3 id={id} className="text-sm font-bold text-foreground">
      {children}
      {hint && <span className="font-medium text-muted-foreground"> · {hint}</span>}
    </h3>
  );
}

/** The draft to read through, next to what the entry says now. */
export function DraftReview({
  lines,
  resume,
  isNew,
  onChange,
}: {
  lines: DraftLine[];
  resume: Resume;
  /** The entry isn't on the resume yet, so there is nothing to compare with. */
  isNew: boolean;
  onChange: (lines: DraftLine[]) => void;
}) {
  const toolsTitle = useId();
  const change = (line: DraftLine) => onChange(lines.map((l) => (l.id === line.id ? line : l)));
  const bullets = lines.filter((l) => l.kind === "bullet").map((line, i) => ({ line, name: `bullet ${i + 1}` }));
  // A draft kept from when a tool's name could be edited may have an empty one.
  const tools = lines.filter((l) => l.kind === "tool" && l.text.trim());
  const notes = lines.filter((l) => l.kind === "note");
  const same = bullets.filter((b) => bulletChange(b.line) === "same");
  const shown = bullets.filter((b) => bulletChange(b.line) !== "same");
  const edited = same.filter((b) => changesEntry(b.line)).length;
  const forSkills = toolsForSkills(resume, lines);

  return (
    <div className="space-y-6">
      {bullets.length > 0 && (
        <section className="space-y-2">
          <Title hint={isNew ? undefined : bulletSummary(lines)}>Bullets</Title>
          {shown.length > 0 && (
            <ul className={rows}>
              {shown.map(({ line, name }) => (
                <li key={line.id}>
                  <BulletRow line={line} name={name} isNew={isNew} onChange={change} />
                </li>
              ))}
            </ul>
          )}
          {same.length > 0 && (
            <Fold title={`${same.length} ${same.length === 1 ? "bullet stays" : "bullets stay"} the same`} hint={edited > 0 ? `${edited} edited by you` : undefined}>
              <ul className={rows}>
                {same.map(({ line, name }) => (
                  <li key={line.id}>
                    <BulletRow line={line} name={name} isNew={isNew} onChange={change} />
                  </li>
                ))}
              </ul>
            </Fold>
          )}
        </section>
      )}
      {tools.length > 0 && (
        <section className="space-y-2.5">
          <Title id={toolsTitle} hint="tap one to leave it out">
            {isNew ? "Tools" : "New tools"}
          </Title>
          <div role="group" aria-labelledby={toolsTitle} className="flex flex-wrap gap-2">
            {tools.map((line) => (
              <button
                key={line.id}
                type="button"
                aria-pressed={line.on}
                onClick={() => change({ ...line, on: !line.on })}
                className={`inline-flex min-h-11 max-w-full cursor-pointer items-center gap-1.5 rounded-2xl border px-3 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:min-h-8 ${
                  !line.on
                    ? "border-dashed border-border-strong text-muted-foreground line-through"
                    : openMarks(line).length > 0
                      ? "border-warning-border bg-warning-soft text-warning-soft-foreground"
                      : "border-primary-border bg-primary-soft text-primary-soft-foreground"
                }`}
              >
                {line.on && <Check className="size-3.5 shrink-0" aria-hidden />}
                <span className="min-w-0 break-words">{line.text}</span>
              </button>
            ))}
          </div>
          <Marks lines={tools} />
          {forSkills.length > 0 && (
            <label className="flex w-fit cursor-pointer items-center gap-2.5 py-1 text-sm font-medium text-foreground">
              <Checkbox checked={forSkills.some((l) => l.skill)} onCheckedChange={(on) => onChange(withSkills(lines, on))} />
              Also add the new ones to my skills
            </label>
          )}
        </section>
      )}
      {notes.length > 0 && (
        <Fold title={`${isNew ? "Private notes" : "New private notes"} (${notes.length})`} hint="never on the PDF" startOpen={notes.some((l) => l.on && openMarks(l).length > 0)}>
          <ul className={rows}>
            {notes.map((line, i) => (
              <li key={line.id}>
                <TextRow line={line} name={`note ${i + 1}`} canLeaveOut onChange={change} />
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </div>
  );
}
