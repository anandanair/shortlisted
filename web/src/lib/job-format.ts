import type { Job } from "@/types";

/** Some sites save "Not specified" instead of leaving a field empty: treat that as empty. */
export function realValue(value: string | null | undefined): string | null {
  return value && !/^not (specified|applicable)$/i.test(value.trim()) ? value : null;
}

/** "SGD 6k–8.5k", or null when the pay isn't known. */
export function shortSalary(job: Pick<Job, "salary_min" | "salary_max" | "salary_currency">): string | null {
  if (!job.salary_min && !job.salary_max) return null;
  const range = [job.salary_min, job.salary_max]
    .filter(Boolean)
    .map((n) => (Number(n) >= 1000 ? `${Math.round(Number(n) / 100) / 10}k` : String(n)))
    .join("–");
  return `${job.salary_currency || ""} ${range}`.trim();
}

const DAY_MS = 86_400_000;

/**
 * How long ago a job was posted, from two weeks on. Null for newer jobs and unknown dates.
 * After 30 days it may be filled already (`old`), but that never hides it.
 */
export function postedAge(postedAt: string | null | undefined, now: number = Date.now()): { text: string; old: boolean } | null {
  const days = Math.floor((now - Date.parse(postedAt ?? "")) / DAY_MS);
  if (!(days >= 14)) return null;
  const months = Math.floor(days / 30);
  const text = days < 60 ? `${Math.floor(days / 7)} weeks` : days < 365 ? `${months} months` : "over a year";
  return { text: `Posted ${text} ago`, old: days > 30 };
}

/** "posted Dec 3", or null when the date isn't known. In UTC, because most sites only give the day. */
export function postedOn(postedAt: string | null | undefined, now: Date = new Date()): string | null {
  const at = new Date(postedAt ?? "");
  if (Number.isNaN(at.getTime())) return null;
  const year = at.getUTCFullYear() === now.getUTCFullYear() ? undefined : "numeric";
  return `posted ${at.toLocaleDateString("en-US", { month: "short", day: "numeric", year, timeZone: "UTC" })}`;
}
