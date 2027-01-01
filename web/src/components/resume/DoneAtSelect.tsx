"use client";

import { AppSelect } from "@/components/ui/app-select";
import { projectJob } from "@/lib/tailoring/fact-check/sources";
import type { Experience, Project } from "@/types";

const NO_JOB = "none";
export const jobKey = ({ company, job_title }: Experience) => ({ company, job_title });

const isNamed = (job: Experience) => Boolean(job.company || job.job_title);
/** There is a job to pick. */
export const hasNamedJob = (experience: Experience[] | null | undefined) => (experience || []).some(isNamed);

/** Which job a project was done at. */
export function DoneAtSelect({
  id,
  experience,
  project,
  onChange,
}: {
  id: string;
  experience: Experience[] | null | undefined;
  project: Project;
  onChange: (doneAt: Project["done_at"]) => void;
}) {
  const jobs = experience || [];
  const job = projectJob(jobs, project);
  return (
    <AppSelect
      id={id}
      value={job ? String(jobs.indexOf(job)) : NO_JOB}
      onValueChange={(value) => onChange(value === NO_JOB ? null : jobKey(jobs[Number(value)]))}
      options={[
        { value: NO_JOB, label: "No job" },
        ...jobs.flatMap((e, i) =>
          isNamed(e) ? [{ value: String(i), label: e.company || e.job_title, description: e.company ? e.job_title : undefined }] : []
        ),
      ]}
      className="w-full"
    />
  );
}
