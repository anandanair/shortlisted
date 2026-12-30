import type { Experience, Resume } from "@/types";
import { resolveResumeSectionConfig } from "@/lib/resume-sections";

/** Reading resume text, shared by the tailoring guardrails and the fact checker. */

const LEADING_BULLET_REGEX = /^[\s•*–—◦▪‣⁃+\-]+/g;

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

/**
 * Normalizes bullet arrays or newline-delimited descriptions into clean bullet strings.
 */
export function cleanBulletList(
  rawBullets: unknown,
  fallbackDescription?: string | null,
  baseBullets?: string[] | null,
): string[] {
  const strip = (b: string) => b.trim().replace(LEADING_BULLET_REGEX, "").trim();

  if (Array.isArray(rawBullets)) {
    const cleaned = rawBullets
      .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
      .map(strip)
      .filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }

  if (fallbackDescription && fallbackDescription.trim().length > 0) {
    const cleaned = fallbackDescription
      .split("\n")
      .map(strip)
      .filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }

  if (Array.isArray(baseBullets) && baseBullets.length > 0) {
    return baseBullets.map(strip).filter(Boolean);
  }

  return [];
}

/**
 * Escapes regex metacharacters and matches a technical term with safe token boundaries
 * (supporting symbols like C++, C#, .NET, Node.js, React/Next.js).
 */
export function containsTermWithBoundary(haystack: string, term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed || !haystack) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefix = /^[a-z0-9]/i.test(trimmed) ? "(?<![a-z0-9])" : "(?<![a-z0-9.])";
  const suffix = /[a-z0-9]$/i.test(trimmed) ? "(?![a-z0-9])" : "(?=$|[\\s.,;:/()\\[\\]])";
  return new RegExp(`${prefix}${escaped}${suffix}`, "i").test(haystack);
}

/**
 * Serializes all factual content of the Master Resume for deterministic verification.
 */
export function serializeBaseResumeText(baseResume: Resume): string {
  const parts: string[] = [];
  if (baseResume.professional_title) parts.push(baseResume.professional_title);
  if (baseResume.header_note) parts.push(baseResume.header_note);
  if (baseResume.location) parts.push(baseResume.location);
  if (baseResume.summary) parts.push(baseResume.summary);
  if (baseResume.skills?.length) parts.push(baseResume.skills.join(" | "));

  if (baseResume.languages?.length) parts.push(baseResume.languages.join(" | "));

  for (const edu of baseResume.education || []) {
    parts.push([edu.degree, edu.field_of_study, edu.institution, edu.start_year, edu.end_year].filter(Boolean).join(" | "));
  }

  for (const exp of baseResume.experience || []) {
    parts.push(exp.job_title || "");
    parts.push(exp.company || "");
    parts.push([exp.location, exp.start_date, exp.end_date].filter(Boolean).join(" | "));
    if (exp.technologies?.length) parts.push(exp.technologies.join(" | "));
    if (exp.bullets?.length) parts.push(exp.bullets.join("\n"));
    if (exp.description) parts.push(exp.description);
    if (exp.context_notes) parts.push(exp.context_notes);
  }

  for (const proj of baseResume.projects || []) {
    parts.push(proj.name || "");
    if (proj.role) parts.push(proj.role);
    if (proj.date) parts.push(proj.date);
    if (proj.technologies?.length) parts.push(proj.technologies.join(" | "));
    if (proj.bullets?.length) parts.push(proj.bullets.join("\n"));
    if (proj.description) parts.push(proj.description);
    if (proj.context_notes) parts.push(proj.context_notes);
  }

  for (const cert of baseResume.certifications || []) {
    parts.push(cert.name || "");
    if (cert.issuer) parts.push(cert.issuer);
    if (cert.year) parts.push(cert.year);
  }

  const { hiddenSections } = resolveResumeSectionConfig(baseResume);
  for (const cs of baseResume.custom_sections || []) {
    if (!cs || hiddenSections.has(cs.id)) continue;
    parts.push(cs.title || "");
    if (cs.layout === "tags" && cs.items?.length) {
      parts.push(cs.items.join(" | "));
    } else if (cs.layout === "text" && cs.content) {
      parts.push(cs.content);
    } else if (cs.layout === "entries" && cs.entries?.length) {
      for (const entry of cs.entries) {
        parts.push(entry.title || "");
        if (entry.subtitle) parts.push(entry.subtitle);
        parts.push([entry.location, entry.date].filter(Boolean).join(" | "));
        if (entry.bullets?.length) parts.push(entry.bullets.join("\n"));
        if (entry.description) parts.push(entry.description);
        if (entry.context_notes) parts.push(entry.context_notes);
      }
    }
  }

  return parts.filter(Boolean).join("\n");
}

/**
 * Parses fuzzy resume dates ("Jul 2025", "2025-07", "2024", "Present") into fractional years.
 */
export function parseFuzzyYear(raw?: string | null): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  if (/^(present|current|now|ongoing|today)$/.test(trimmed)) {
    const now = new Date();
    return now.getFullYear() + now.getMonth() / 12;
  }

  const ym = trimmed.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
  if (ym) {
    const year = parseInt(ym[1], 10);
    const month = Math.max(1, Math.min(12, parseInt(ym[2], 10))) - 1;
    return year + month / 12;
  }

  const my = trimmed.match(/^([a-z]+)\s+(\d{4})$/);
  if (my && MONTH_MAP[my[1]] !== undefined) {
    return parseInt(my[2], 10) + MONTH_MAP[my[1]] / 12;
  }

  const yOnly = trimmed.match(/^(\d{4})$/);
  if (yOnly) {
    return parseInt(yOnly[1], 10) + 0.5;
  }

  return null;
}

export function getExperienceDurationYears(exp: Experience): number | null {
  const start = parseFuzzyYear(exp.start_date);
  const end = parseFuzzyYear(exp.end_date || "Present");
  if (start === null || end === null || end < start) return null;
  return Math.max(0.1, Math.min(40, end - start));
}
