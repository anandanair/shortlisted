"use client";

import { useId } from "react";
import { FieldLabel, planInput } from "@/components/plan/fields";
import { DoneAtSelect, hasNamedJob } from "@/components/resume/DoneAtSelect";
import { entryFromForm } from "@/lib/resume-interview/entry";
import { LIMITS, type EntryKind, type NewEntryForm } from "@/lib/resume-interview/types";
import type { Experience, Project } from "@/types";

type TextField = Exclude<keyof NewEntryForm, "done_at">;

/** What a new entry is called and when it was. The interview asks about the rest. */
export function NewEntryFields({
  kind,
  form,
  experience,
  onChange,
}: {
  kind: EntryKind;
  form: NewEntryForm;
  experience: Experience[] | null | undefined;
  onChange: (form: NewEntryForm) => void;
}) {
  const id = useId();
  const field = (name: TextField, label: string, placeholder: string) => (
    <div className="space-y-2">
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <input
        type="text"
        id={`${id}-${name}`}
        value={form[name]}
        maxLength={LIMITS.field}
        onChange={(e) => onChange({ ...form, [name]: e.target.value })}
        placeholder={placeholder}
        className={`${planInput} h-11`}
      />
    </div>
  );
  if (kind === "experience") {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        {field("company", "Company", "Acme Corporation")}
        {field("job_title", "Job title", "Office manager")}
        {field("start_date", "Start date", "Jan 2022")}
        {field("end_date", "End date", "Present")}
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">{field("name", "Project name", "New booking system")}</div>
      {field("date", "Date", "2024")}
      {hasNamedJob(experience) && (
        <div className="space-y-2">
          <FieldLabel htmlFor={`${id}-job`}>Done at</FieldLabel>
          <DoneAtSelect
            id={`${id}-job`}
            experience={experience}
            project={entryFromForm("project", form) as Project}
            onChange={(done_at) => onChange({ ...form, done_at })}
          />
        </div>
      )}
    </div>
  );
}
