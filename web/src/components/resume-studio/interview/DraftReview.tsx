"use client";

import { AlertTriangle } from "lucide-react";
import { planInput } from "@/components/plan/fields";
import { Checkbox } from "@/components/ui/checkbox";
import { changesEntry, isInSkills, openMarks } from "@/lib/resume-interview/draft";
import type { DraftLine } from "@/lib/resume-interview/types";
import type { Resume } from "@/types";

const box = "rounded-xl border border-border bg-card p-3 space-y-2.5";

function Marks({ line }: { line: DraftLine }) {
  const marks = openMarks(line);
  if (!line.on || marks.length === 0) return null;
  return (
    <p className="flex items-start gap-1.5 text-xs font-medium text-warning-soft-foreground">
      <AlertTriangle className="mt-px size-3.5 shrink-0 text-warning" aria-hidden />
      <span className="min-w-0 break-words">You didn&apos;t mention {marks.map((m) => m.value).join(", ")}. Is that right?</span>
    </p>
  );
}

function Choice({ line, label, onChange }: { line: DraftLine; label: string; onChange: (line: DraftLine) => void }) {
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2.5 py-1 text-sm font-medium text-foreground">
      <Checkbox checked={line.on} onCheckedChange={(on) => onChange({ ...line, on })} />
      {label}
    </label>
  );
}

function TextBox({ line, label, onChange }: { line: DraftLine; label: string; onChange: (line: DraftLine) => void }) {
  return (
    <textarea
      aria-label={label}
      rows={Math.min(8, Math.max(2, Math.ceil(line.text.length / 55)))}
      value={line.text}
      disabled={!line.on}
      onChange={(e) => onChange({ ...line, text: e.target.value })}
      className={`${planInput} field-sizing-content resize-y py-2 leading-relaxed disabled:opacity-50`}
    />
  );
}

function BulletRow({ line, isNew, onChange }: { line: DraftLine; isNew: boolean; onChange: (line: DraftLine) => void }) {
  const leftOut = line.written === "";
  const same = line.old.length === 1 && line.old[0] === line.written;
  const before = (line.old.length > 0 && !same) || leftOut;
  return (
    <li className={box}>
      {before && (
        <div className="space-y-1 text-sm text-muted-foreground">
          <p className="text-xs font-semibold">{!leftOut ? "Now" : line.on ? "Will be removed" : "Not in the draft, so it stays"}</p>
          {line.old.map((text) => (
            <p key={text} className={`break-words leading-relaxed ${line.on ? "line-through decoration-muted-foreground/50" : ""}`}>
              {text}
            </p>
          ))}
        </div>
      )}
      {!leftOut && (
        <div className="space-y-1">
          {!isNew && <p className="text-xs font-semibold text-muted-foreground">{same ? (changesEntry(line) ? "Edited by you" : "Stays the same") : "New"}</p>}
          <TextBox line={line} label="Bullet" onChange={onChange} />
        </div>
      )}
      <Marks line={line} />
      {!same && <Choice line={line} label={leftOut ? "Remove this bullet" : line.old.length > 0 ? "Use the new text" : "Add this bullet"} onChange={onChange} />}
    </li>
  );
}

function AddedRow({ line, resume, onChange }: { line: DraftLine; resume: Resume; onChange: (line: DraftLine) => void }) {
  const isTool = line.kind === "tool";
  return (
    <li className={box}>
      {isTool ? (
        <input
          type="text"
          aria-label="Tool"
          value={line.text}
          disabled={!line.on}
          onChange={(e) => onChange({ ...line, text: e.target.value })}
          className={`${planInput} h-10 disabled:opacity-50`}
        />
      ) : (
        <TextBox line={line} label="Private note" onChange={onChange} />
      )}
      <Marks line={line} />
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <Choice line={line} label={isTool ? "Add this tool" : "Add this note"} onChange={onChange} />
        {isTool && line.on && line.text.trim() && !isInSkills(resume, line.text) && (
          <label className="flex w-fit cursor-pointer items-center gap-2.5 py-1 text-sm font-medium text-foreground">
            <Checkbox checked={line.skill} onCheckedChange={(skill) => onChange({ ...line, skill })} />
            Also add to my skills
          </label>
        )}
      </div>
    </li>
  );
}

/** The draft line by line, next to what the entry says now. */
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
  const change = (line: DraftLine) => onChange(lines.map((l) => (l.id === line.id ? line : l)));
  const part = (kind: DraftLine["kind"], title: string, hint?: string) => {
    const own = lines.filter((l) => l.kind === kind);
    if (own.length === 0) return null;
    return (
      <section className="space-y-2">
        <h3 className="text-sm font-bold text-foreground">
          {title}
          {hint && <span className="font-medium text-muted-foreground"> · {hint}</span>}
        </h3>
        <ul className="space-y-2.5">
          {own.map((line) =>
            kind === "bullet" ? <BulletRow key={line.id} line={line} isNew={isNew} onChange={change} /> : <AddedRow key={line.id} line={line} resume={resume} onChange={change} />
          )}
        </ul>
      </section>
    );
  };
  return (
    <div className="space-y-6">
      {part("bullet", "Bullets")}
      {part("tool", isNew ? "Tools" : "New tools")}
      {part("note", isNew ? "Private notes" : "New private notes", "never on the PDF")}
    </div>
  );
}
