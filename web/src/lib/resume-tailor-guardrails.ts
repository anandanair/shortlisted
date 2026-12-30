import type {
  CurationPlan,
  KeptLine,
  Experience,
  CustomSection,
  CustomSectionEntry,
  Resume,
  TailoringAuditResult,
  TailoringViolation,
} from "@/types";
import { resolveResumeSectionConfig } from "@/lib/resume-sections";
import {
  cleanBulletList,
  containsTermWithBoundary,
  getExperienceDurationYears,
  parseFuzzyYear,
  serializeBaseResumeText,
} from "@/lib/tailoring/resume-text";

import {
  changeItems,
  checkFacts,
  closestBullets,
  isSameText,
  isWork,
  jobRef,
  keepKnownSkills,
  listItems,
  originalOf,
  sentencesOf,
  totalWorkYears,
  type Cites,
} from "@/lib/tailoring/fact-check";

export { containsTermWithBoundary, jobRef, parseFuzzyYear, serializeBaseResumeText };

export type TailoredResumePayload = Omit<
  Resume,
  "id" | "created_at" | "parsed_at" | "last_updated" | "resume_link"
>;

const TITLE_NOISE_MODIFIERS = new Set([
  "senior",
  "sr",
  "junior",
  "jr",
  "mid",
  "mid-level",
  "midlevel",
  "lead",
  "principal",
  "associate",
  "entry",
  "entry-level",
  "intern",
  "internship",
  "trainee",
  "remote",
  "hybrid",
  "onsite",
  "on-site",
  "contract",
  "freelance",
  "part-time",
  "full-time",
  "i",
  "ii",
  "iii",
  "iv",
  "v",
]);

const GENERIC_SOFT_SKILLS = new Set([
  "communication",
  "leadership",
  "teamwork",
  "collaboration",
  "problem solving",
  "problem-solving",
  "time management",
  "interpersonal skills",
  "organization",
  "adaptability",
]);

/**
 * Filters Stage 1's missing_skills_acknowledged to concrete terms genuinely absent from baseResume.
 */
export function getVerifiedMissingSkills(
  baseResume: Resume,
  curationPlan: CurationPlan,
): string[] {
  const candidates = Array.isArray(curationPlan.missing_skills_acknowledged)
    ? curationPlan.missing_skills_acknowledged
    : [];
  if (candidates.length === 0) return [];

  const baseText = serializeBaseResumeText(baseResume);
  const verified: string[] = [];
  const seen = new Set<string>();

  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const term = raw.trim();
    if (!term || term.length < 2 || term.length > 45) continue;
    if (term.split(/\s+/).length > 5) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    if (!containsTermWithBoundary(baseText, term)) {
      seen.add(key);
      verified.push(term);
    }
  }

  return verified;
}

/**
 * Normalizes a job title into core role tokens by stripping universal seniority and work-mode modifiers.
 */
function normalizeCoreRoleTokens(rawTitle: string): string[] {
  const cleaned = rawTitle
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[-–—|/,:]+/g, " ")
    .toLowerCase();

  return cleaned
    .split(/\s+/)
    .map((t) => t.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ""))
    .filter((t) => t && !TITLE_NOISE_MODIFIERS.has(t));
}

/**
 * Extracts normalized title variants structurally (both full title and primary title before
 * qualifiers such as "- Corporate Banking", "- Cloud", or "(ICU)") without domain-specific hardcoding.
 */
function getCoreRoleVariants(rawTitle: string): string[] {
  const variants = new Set<string>();

  const fullNormalized = normalizeCoreRoleTokens(rawTitle).join(" ");
  if (fullNormalized.length >= 4) variants.add(fullNormalized);

  const primarySegment = rawTitle.split(/\s+[-–—|/]\s+|\s*[(\[]/)[0] || "";
  const primaryNormalized = normalizeCoreRoleTokens(primarySegment).join(" ");
  if (primaryNormalized.length >= 4) variants.add(primaryNormalized);

  return Array.from(variants);
}

function isTargetTitleHeldInBaseResume(baseResume: Resume, targetJobTitle: string): boolean {
  const targetVariants = getCoreRoleVariants(targetJobTitle);
  if (targetVariants.length === 0) return true;

  const baseTitles: string[] = (baseResume.experience || [])
    .map((e) => e.job_title)
    .filter((t): t is string => Boolean(t && t.trim()));

  // Also include the opening headline identity of baseResume.summary
  if (baseResume.summary) {
    const firstSentence = baseResume.summary.split(/[.\n]/)[0] || "";
    const openingClause = firstSentence.split(/\bwith\s+\d+/i)[0] || firstSentence;
    baseTitles.push(openingClause);
  }

  for (const held of baseTitles) {
    const heldNormalized = normalizeCoreRoleTokens(held).join(" ");
    if (!heldNormalized) continue;
    for (const target of targetVariants) {
      const targetNorm = normalizeCoreRoleTokens(target).join(" ");
      if (
        heldNormalized === targetNorm ||
        containsTermWithBoundary(heldNormalized, targetNorm) ||
        containsTermWithBoundary(targetNorm, heldNormalized)
      ) {
        return true;
      }
    }
  }

  return false;
}

function detectUnheldTargetTitleClaim(
  baseResume: Resume,
  tailoredSummary: string,
  targetJobTitle?: string,
): TailoringViolation | null {
  if (!targetJobTitle || !targetJobTitle.trim() || !tailoredSummary.trim()) {
    return null;
  }

  if (isTargetTitleHeldInBaseResume(baseResume, targetJobTitle)) {
    return null;
  }

  const targetVariants = getCoreRoleVariants(targetJobTitle);
  if (targetVariants.length === 0) return null;

  const firstSentence = (tailoredSummary.split(/(?<=[.!?])\s+|\n/)[0] || "").trim();
  // Inspect the headline identity clause before "with X+ years" / "specializing" / comma
  const headlineClause = (
    firstSentence.split(/\bwith\s+\d+\+?|\bspecializing\b|\bbringing\b|\boffering\b|,/i)[0] ||
    firstSentence
  ).trim();

  const normalizedHeadline = normalizeCoreRoleTokens(headlineClause).join(" ");
  for (const variant of targetVariants) {
    const normVariant = normalizeCoreRoleTokens(variant).join(" ");
    if (normVariant && containsTermWithBoundary(normalizedHeadline, normVariant)) {
      return {
        code: "unheld_target_title_claim",
        field: "summary",
        matched_term: targetJobTitle,
        detail: `Summary opens by claiming "${headlineClause}" as headline identity, but target title "${targetJobTitle}" was not held in Master Resume.`,
      };
    }
  }

  return null;
}

function collectCheckableDomainSkills(baseResume: Resume): string[] {
  const terms = new Set<string>();
  const add = (t?: string | null) => {
    if (!t) return;
    const clean = t.trim();
    if (clean.length < 2 || clean.length > 40) return;
    if (GENERIC_SOFT_SKILLS.has(clean.toLowerCase())) return;
    terms.add(clean);
  };

  for (const s of baseResume.skills || []) add(s);
  for (const e of baseResume.experience || []) {
    for (const t of e.technologies || []) add(t);
  }
  for (const p of baseResume.projects || []) {
    for (const t of p.technologies || []) add(t);
  }

  return Array.from(terms);
}

function detectTenureStackFusion(
  baseResume: Resume,
  tailoredSummary: string,
): TailoringViolation | null {
  const experiences = baseResume.experience || [];
  if (experiences.length === 0 || !tailoredSummary.trim()) return null;

  const expMeta = experiences.map((exp) => ({
    duration: getExperienceDurationYears(exp),
    text: [
      exp.job_title || "",
      (exp.technologies || []).join(" | "),
      (exp.bullets || []).join("\n"),
      exp.description || "",
      exp.context_notes || "",
    ].join("\n"),
  }));

  // Require at least one parseable role duration before running tenure math
  if (!expMeta.some((e) => e.duration !== null)) return null;

  const domainSkills = collectCheckableDomainSkills(baseResume);
  if (domainSkills.length === 0) return null;

  const tenurePattern =
    /(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:(?:hands-on|professional|industry|relevant|combined|practical|clinical|direct)\s+)?(?:experience\s+)?(?:in|with|managing|leading|supporting|analyzing|auditing|administering|operating|overseeing|handling|treating|advising|underwriting|building|developing|engineering|designing|delivering|using|utilizing|across)\s+([^.;\n]+)/gi;

  let match: RegExpExecArray | null;
  while ((match = tenurePattern.exec(tailoredSummary)) !== null) {
    const claimedYears = parseFloat(match[1]);
    if (isNaN(claimedYears) || claimedYears < 2) continue;

    // Stop clause before secondary bridge connectors (", while...", ", and hands-on...", etc.)
    const rawClause = match[2];
    const scopedClause = rawClause
      .split(/,\s*(?:and|with|while|plus|combined with|alongside)\b|\band\s+(?:hands-on|practical|proven|recent|additional|custom)\b/i)[0]
      .trim();

    for (const term of domainSkills) {
      if (!containsTermWithBoundary(scopedClause, term)) continue;

      let backedYears = 0;
      let hasUnparseableMatch = false;
      for (const meta of expMeta) {
        if (containsTermWithBoundary(meta.text, term)) {
          if (meta.duration === null) {
            hasUnparseableMatch = true;
          } else {
            backedYears += meta.duration;
          }
        }
      }

      if (hasUnparseableMatch) continue;

      if (claimedYears > backedYears + 1.5) {
        return {
          code: "tenure_stack_fusion",
          field: "summary",
          matched_term: term,
          detail: `Summary attributes ${claimedYears}+ years of experience to "${term}", but Master Resume work history backs ~${backedYears.toFixed(1)} years.`,
        };
      }
    }
  }

  return null;
}

/** Bullets for a restored entry when the plan doesn't say how many. */
const DEFAULT_BULLETS = 3;

/**
 * Finds the AI's version of each job. Never by position alone and never the same one twice:
 * that would put the bullets of one job under another.
 */
function matchJobs(base: Experience[], raw: any[]): any[] {
  const same = (a: unknown, b: unknown) =>
    typeof a === "string" && typeof b === "string" && a.trim() !== "" && a.trim().toLowerCase() === b.trim().toLowerCase();
  const matched: any[] = base.map(() => undefined);
  const used = new Set<any>();
  const pass = (fits: (job: Experience, candidate: any, index: number) => boolean) =>
    base.forEach((job, i) => {
      if (matched[i]) return;
      const found = raw.find((r) => r && !used.has(r) && fits(job, r, i));
      if (!found) return;
      matched[i] = found;
      used.add(found);
    });

  // A light model may mix up the ids. The company then says which job is meant.
  pass((job, r, i) => r.ref === jobRef(i) && (same(r.company, job.company) || !base.some((b) => same(b.company, r.company))));
  pass((job, r) => same(r.company, job.company) && same(r.job_title, job.job_title));
  pass((job, r) => same(r.company, job.company));
  return matched;
}

/**
 * Stage 2.5a: Deterministic Code Validation & Integrity Healing (0 LLM Cost)
 * Enforces zero dropped jobs, strict timeline fidelity, exact project subsets,
 * strips verified missing skills from skills[], and merges base static sections.
 */
export function validateAndHealResume(
  baseResume: Resume,
  tailoredRaw: any,
  curationPlan: CurationPlan,
): TailoredResumePayload {
  // 1. Summary healing
  let summary = tailoredRaw?.summary;
  if (!summary || typeof summary !== "string" || summary.trim().length < 20) {
    summary = curationPlan.strategy_summary || summaryOpener(baseResume);
  }

  // 2. Skills healing (ensure non-empty and strip genuinely missing skills)
  const verifiedMissing = getVerifiedMissingSkills(baseResume, curationPlan);
  let skills: string[] = [];
  if (Array.isArray(tailoredRaw?.skills) && tailoredRaw.skills.length > 0) {
    skills = tailoredRaw.skills.filter(
      (s: any): s is string => typeof s === "string" && s.trim().length > 0,
    );
  }
  skills = keepKnownSkills(baseResume, skills);
  if (skills.length === 0) {
    skills =
      keepKnownSkills(baseResume, curationPlan.selected_skills || []).length > 0
        ? keepKnownSkills(baseResume, curationPlan.selected_skills)
        : (baseResume.skills || []).slice(0, 15);
  }

  if (verifiedMissing.length > 0) {
    skills = skills.filter(
      (skill) => !verifiedMissing.some((m) => containsTermWithBoundary(skill, m)),
    );
    if (skills.length === 0) {
      skills = (baseResume.skills || []).slice(0, 15);
    }
  }

  // 3. Experience healing (Skip hidden Master items; strictly preserve timeline, employers, titles, dates)
  const baseExp = (baseResume.experience || []).filter((e) => !e?.hidden);
  const rawExp = Array.isArray(tailoredRaw?.experience)
    ? tailoredRaw.experience
    : [];

  const matchedJobs = matchJobs(baseExp, rawExp);
  const healedExperience = baseExp.map((origExp, index) => {
    const matchingTailored = matchedJobs[index];
    const rawDescription = matchingTailored?.description;
    const description =
      typeof rawDescription === "string" && rawDescription.trim().length >= 15 ? rawDescription : "";

    let bullets = cleanBulletList(matchingTailored?.bullets, description);
    if (bullets.length === 0) {
      // Nothing usable from the AI: the originals that fit the plan best, not all of a long master.
      const guidance = curationPlan.experience_guidance?.find(
        (g) =>
          g?.company?.toLowerCase().trim() === origExp.company?.toLowerCase().trim() &&
          g?.job_title?.toLowerCase().trim() === origExp.job_title?.toLowerCase().trim(),
      );
      const limit = Math.min(5, Math.max(1, Math.round(Number(guidance?.target_bullets)) || DEFAULT_BULLETS));
      const wanted = [
        ...(guidance?.key_achievements_to_highlight || []),
        ...(curationPlan.verified_bridge_keywords || []),
      ].join(" ");
      bullets = closestBullets(cleanBulletList(origExp.bullets, origExp.description), wanted, limit);
    }

    return {
      job_title: origExp.job_title,
      company: origExp.company,
      location: origExp.location,
      start_date: origExp.start_date,
      end_date: origExp.end_date,
      technologies: origExp.technologies || [],
      bullets,
      description: bullets.join("\n"),
      ...(origExp.pinned ? { pinned: true } : {}),
    };
  });

  // 4. Projects healing (Skip hidden Master projects, preserve pinned projects, max 3 unless more pinned)
  const baseProjects = (baseResume.projects || []).filter((p) => !p?.hidden);
  const rawProjects = Array.isArray(tailoredRaw?.projects)
    ? tailoredRaw.projects
    : [];

  const wantedInProjects = [...(curationPlan.verified_bridge_keywords || []), ...(curationPlan.selected_skills || [])].join(" ");
  const originalsOf = (p: { bullets?: string[]; description?: string | null }) =>
    closestBullets(cleanBulletList(p.bullets, p.description), wantedInProjects, DEFAULT_BULLETS);

  let healedProjects: any[] = [];
  for (const p of rawProjects) {
    if (!p || !p.name) continue;
    const origProj = baseProjects.find(
      (bp) =>
        bp.name && bp.name.toLowerCase().trim() === p.name.toLowerCase().trim(),
    );
    if (origProj) {
      const projDesc =
        p.description &&
        typeof p.description === "string" &&
        p.description.trim().length > 10
          ? p.description.trim()
          : "";

      const written = cleanBulletList(p.bullets, projDesc);
      const bullets = written.length > 0 ? written : originalsOf(origProj);

      healedProjects.push({
        name: origProj.name,
        role: origProj.role || p.role || null,
        url: origProj.url || p.url || null,
        date: origProj.date || p.date || null,
        technologies: origProj.technologies || p.technologies || [],
        bullets,
        description: bullets.length > 0 ? bullets.join("\n") : projDesc,
        ...(origProj.pinned ? { pinned: true } : {}),
      });
    }
  }

  // Ensure pinned Master projects are always included
  for (const bp of baseProjects) {
    if (!bp.pinned) continue;
    const alreadyPresent = healedProjects.some(
      (hp) => hp.name.toLowerCase().trim() === bp.name.toLowerCase().trim(),
    );
    if (!alreadyPresent) {
      const bullets = originalsOf(bp);
      healedProjects.push({
        name: bp.name,
        role: bp.role || null,
        url: bp.url || null,
        date: bp.date || null,
        technologies: bp.technologies || [],
        bullets,
        description: bullets.join("\n"),
        pinned: true,
      });
    }
  }

  if (healedProjects.length === 0 && baseProjects.length > 0) {
    const selectedNames = new Set(
      (curationPlan.selected_project_names || []).map((n) =>
        n.toLowerCase().trim(),
      ),
    );
    const matching = baseProjects.filter((bp) =>
      selectedNames.has(bp.name.toLowerCase().trim()),
    );
    const fallbackProjects =
      matching.length > 0 ? matching : baseProjects.slice(0, 2);

    healedProjects = fallbackProjects.map((bp) => {
      const bullets = originalsOf(bp);
      return {
        name: bp.name,
        role: bp.role || null,
        url: bp.url || null,
        date: bp.date || null,
        technologies: bp.technologies || [],
        bullets,
        description: bullets.join("\n"),
        ...(bp.pinned ? { pinned: true } : {}),
      };
    });
  }

  const pinnedProjectCount = baseProjects.filter((bp) => bp.pinned).length;
  healedProjects = healedProjects.slice(0, Math.max(3, pinnedProjectCount));

  // 5. Custom sections healing (enforce always_include, anchor metadata to baseResume, block invented entries/tags)
  const resolvedSections = resolveResumeSectionConfig(baseResume);
  const activeBaseCustomSections = (baseResume.custom_sections || []).filter(
    (cs) => cs && !resolvedSections.hiddenSections.has(cs.id),
  );
  const rawCustomSections: any[] = Array.isArray(tailoredRaw?.custom_sections)
    ? tailoredRaw.custom_sections
    : [];
  const hasExplicitSelection = Array.isArray(
    curationPlan.selected_custom_section_ids,
  );
  const selectedCustomIds = new Set(
    (curationPlan.selected_custom_section_ids || []).map((id) =>
      String(id).trim().toLowerCase(),
    ),
  );

  const healedCustomSections: CustomSection[] = [];
  const includedCustomIds = new Set<string>();

  for (const baseSec of activeBaseCustomSections) {
    const isAlwaysInclude = baseSec.always_include !== false;
    const isSelected =
      !hasExplicitSelection ||
      selectedCustomIds.has(baseSec.id.toLowerCase()) ||
      selectedCustomIds.has(baseSec.title.toLowerCase());

    if (!isAlwaysInclude && !isSelected) {
      continue;
    }

    includedCustomIds.add(baseSec.id);

    const matchingRaw = rawCustomSections.find(
      (rc) =>
        rc &&
        ((typeof rc.id === "string" &&
          rc.id.trim().toLowerCase() === baseSec.id.toLowerCase()) ||
          (typeof rc.title === "string" &&
            rc.title.trim().toLowerCase() === baseSec.title.toLowerCase())),
    );

    if (baseSec.layout === "tags") {
      const baseItems = (baseSec.items || []).filter(Boolean);
      const baseItemsByLower = new Map(
        baseItems.map((item) => [item.trim().toLowerCase(), item.trim()]),
      );
      const rawItems = Array.isArray(matchingRaw?.items)
        ? matchingRaw.items
        : [];
      let healedItems: string[] = rawItems
        .filter((i: unknown): i is string => typeof i === "string" && Boolean(i.trim()))
        .map((i: string) => baseItemsByLower.get(i.trim().toLowerCase()))
        .filter((i: string | undefined): i is string => Boolean(i));

      if (healedItems.length === 0) {
        healedItems = [...baseItems];
      }
      if (verifiedMissing.length > 0) {
        healedItems = healedItems.filter(
          (item: string) =>
            !verifiedMissing.some((m) => containsTermWithBoundary(item, m)),
        );
      }

      healedCustomSections.push({
        id: baseSec.id,
        title: baseSec.title,
        layout: "tags",
        always_include: isAlwaysInclude,
        items: healedItems,
      });
    } else if (baseSec.layout === "text") {
      const rawContent =
        typeof matchingRaw?.content === "string" ? matchingRaw.content.trim() : "";
      const healedContent =
        rawContent.length >= 15 ? rawContent : (baseSec.content || "").trim();

      healedCustomSections.push({
        id: baseSec.id,
        title: baseSec.title,
        layout: "text",
        always_include: isAlwaysInclude,
        content: healedContent,
      });
    } else {
      const baseEntries = (baseSec.entries || []).filter((e) => !e?.hidden);
      const rawEntries = Array.isArray(matchingRaw?.entries)
        ? matchingRaw.entries
        : [];

      let healedEntries: CustomSectionEntry[] = [];
      for (const re of rawEntries) {
        if (!re || typeof re.title !== "string" || !re.title.trim()) continue;
        const origEntry = baseEntries.find(
          (be) =>
            be.title &&
            be.title.trim().toLowerCase() === re.title.trim().toLowerCase(),
        );
        if (!origEntry) continue;

        const rawDesc =
          typeof re.description === "string" && re.description.trim().length > 10
            ? re.description.trim()
            : origEntry.description || "";
        const bullets = cleanBulletList(re.bullets, rawDesc, origEntry.bullets);

        healedEntries.push({
          title: origEntry.title,
          subtitle: origEntry.subtitle || null,
          location: origEntry.location || null,
          date: origEntry.date || null,
          url: origEntry.url || null,
          bullets,
          description:
            bullets.length > 0 ? bullets.join("\n") : rawDesc || null,
        });
      }

      if (healedEntries.length === 0 && baseEntries.length > 0) {
        healedEntries = baseEntries.map((be) => {
          const bullets = cleanBulletList(be.bullets, be.description);
          return {
            title: be.title,
            subtitle: be.subtitle || null,
            location: be.location || null,
            date: be.date || null,
            url: be.url || null,
            bullets,
            description:
              bullets.length > 0
                ? bullets.join("\n")
                : (be.description || "").trim() || null,
          };
        });
      }

      healedCustomSections.push({
        id: baseSec.id,
        title: baseSec.title,
        layout: "entries",
        always_include: isAlwaysInclude,
        entries: healedEntries,
      });
    }
  }

  const healedSectionOrder = resolvedSections.sectionOrder.filter(
    (key) =>
      !resolvedSections.customSectionMap.has(key) || includedCustomIds.has(key),
  );

  return {
    name: baseResume.name || "",
    email: baseResume.email || "",
    phone: baseResume.phone || "",
    location: baseResume.location || "",
    professional_title: baseResume.professional_title || null,
    header_note: baseResume.header_note || null,
    hide_phone: Boolean(baseResume.hide_phone),
    hide_location: Boolean(baseResume.hide_location),
    summary: summary.trim(),
    skills,
    education: (baseResume.education || []).filter((e) => !e?.hidden),
    experience: healedExperience,
    projects: healedProjects,
    certifications: (baseResume.certifications || []).filter((c) => !c?.hidden),
    languages: baseResume.languages || [],
    links: baseResume.links || [],
    custom_sections: healedCustomSections,
    section_order: healedSectionOrder,
    hidden_sections: Array.from(resolvedSections.hiddenSections),
    section_titles: baseResume.section_titles ? { ...baseResume.section_titles } : {},
  };
}

/**
 * Stage 2.5b: Deterministic Grounding & Truthfulness Audit (0 LLM Cost).
 * Finds job titles never held, inflated years, skills the plan says are missing, and numbers or
 * tools that aren't in the same job or project on the master. Each finding names the exact piece.
 */
export function auditTailoredResumeGrounding(
  baseResume: Resume,
  tailoredResume: TailoredResumePayload,
  curationPlan: CurationPlan,
  jobDetails: { job_title?: string },
  options: { facts?: boolean } = {},
): TailoringAuditResult {
  const violations: TailoringViolation[] = [];
  const items = listItems(baseResume, tailoredResume);
  const verifiedMissing = getVerifiedMissingSkills(baseResume, curationPlan);

  for (const item of items) {
    const at = { field: fieldOf(item.id), item_id: item.id };
    if (item.id === "summary" || item.id.endsWith(".content")) {
      const title = detectUnheldTargetTitleClaim(baseResume, item.text, jobDetails.job_title);
      if (title) violations.push({ ...title, ...at });
      const tenure = detectTenureStackFusion(baseResume, item.text);
      if (tenure) violations.push({ ...tenure, ...at });
    }
    for (const term of verifiedMissing) {
      if (!containsTermWithBoundary(item.text, term)) continue;
      violations.push({
        code: "missing_skill_leak",
        ...at,
        matched_term: term,
        detail: `Mentions "${term}", which the candidate doesn't have.`,
      });
    }
  }

  for (const term of verifiedMissing) {
    const inSkills = (tailoredResume.skills || []).some((s) => containsTermWithBoundary(s, term));
    const inTags = (tailoredResume.custom_sections || []).some(
      (cs) => cs.layout === "tags" && (cs.items || []).some((i) => containsTermWithBoundary(i, term)),
    );
    for (const field of [inSkills && "skills", inTags && "custom_sections"] as const) {
      if (field) {
        violations.push({ code: "missing_skill_leak", field, matched_term: term, detail: `Lists the missing skill "${term}".` });
      }
    }
  }

  if (options.facts !== false) {
    for (const p of checkFacts(baseResume, tailoredResume).problems) {
      if (violations.some((v) => v.item_id === p.itemId && v.matched_term?.toLowerCase() === p.value.toLowerCase())) continue;
      violations.push({
        code: p.kind === "number" ? "unsupported_number" : "unsupported_name",
        field: fieldOf(p.itemId),
        item_id: p.itemId,
        matched_term: p.value,
        ...(p.foundIn ? { found_in: p.foundIn } : {}),
        detail: `"${p.value}" is not in the source text.${p.foundIn ? ` It belongs to "${p.foundIn}".` : ""}`,
      });
    }
  }

  return { passed: violations.length === 0, violations };
}

const fieldOf = (itemId: string) => itemId.split(".")[0] as TailoringViolation["field"];

/** "Systems Analyst with 5+ years of experience.", from the job titles and dates on the master. */
function summaryOpener(baseResume: Resume): string {
  const jobs = (baseResume.experience || []).filter((e) => !e?.hidden && isWork(e));
  const title = jobs[0]?.job_title?.trim();
  if (!title) return "Experienced professional.";
  const years = Math.floor(totalWorkYears(jobs));
  return years >= 1 ? `${title} with ${years}+ years of experience.` : `${title}.`;
}

/**
 * A summary without the wrong sentences. Never the summary of the main resume itself: that one isn't
 * written for this job and may ask for a different one.
 */
function safeSummary(
  baseResume: Resume,
  tailoredResume: TailoredResumePayload,
  curationPlan: CurationPlan,
  jobDetails: { job_title?: string },
  unproven: Set<string>,
): { summary: string; left: string[] } {
  const opener = summaryOpener(baseResume);
  const passes = (summary: string) =>
    auditTailoredResumeGrounding(
      baseResume,
      { ...tailoredResume, summary, skills: [], experience: [], projects: [], custom_sections: [] },
      curationPlan,
      jobDetails,
    ).passed;

  const sentences = sentencesOf(tailoredResume.summary || "");
  const fine = sentences.map((s, i) => !unproven.has(s) && passes(i === 0 ? s : `${opener} ${s}`));
  const left = sentences.filter((_, i) => !fine[i]);
  const kept = sentences.filter((_, i) => fine[i]);
  if (kept.length > 0) {
    const summary = [...(fine[0] ? [] : [opener]), ...kept].join(" ");
    if (passes(summary)) return { summary, left };
  }
  const skills = tailoredResume.skills.slice(0, 5);
  return { summary: skills.length > 0 ? `${opener} Skilled in ${skills.join(", ")}.` : opener, left: sentences };
}

/** Why a line wasn't used, in words for the user. */
function plainReason(violations: TailoringViolation[], where: string): string {
  // A number or name says more than "it isn't there".
  const violation = violations.find((v) => v.matched_term && v.code !== "tenure_stack_fusion") ?? violations[0];
  const term = violation?.matched_term;
  if (!term || violation.code === "unsupported_meaning" || violation.code === "tenure_stack_fusion") return "Says more than your main resume";
  if (violation.code === "missing_skill_leak" || where === "Summary") return `${term} isn't on your main resume`;
  if (violation.code === "unheld_target_title_claim") return `${term} isn't a job title you had`;
  return `${term} isn't under ${where} on your main resume${violation.found_in ? `, but under ${violation.found_in}` : ""}`;
}

/**
 * Puts the user's own lines in place of what is still wrong after the AI had its chance to fix it.
 * A line whose original is already in the resume is left out, but no job or project ends up empty.
 */
export function restoreOriginals(
  baseResume: Resume,
  tailoredResume: TailoredResumePayload,
  curationPlan: CurationPlan,
  audit: TailoringAuditResult,
  jobDetails: { job_title?: string },
  cites: Cites = {},
): { resume: TailoredResumePayload; kept: KeptLine[] } {
  const verifiedMissing = getVerifiedMissingSkills(baseResume, curationPlan);
  const hasMissing = (text: string) => verifiedMissing.some((m) => containsTermWithBoundary(text, m));
  const skills = tailoredResume.skills.filter((s) => !hasMissing(s));
  const cleaned: TailoredResumePayload = {
    ...tailoredResume,
    skills: skills.length > 0 ? skills : (baseResume.skills || []).slice(0, 15),
    custom_sections: (tailoredResume.custom_sections || []).map((cs) =>
      cs.layout === "tags" ? { ...cs, items: (cs.items || []).filter((i) => !hasMissing(i)) } : cs,
    ),
  };

  const items = listItems(baseResume, cleaned);
  const wrong = new Map(items.map((item) => [item.id, audit.violations.filter((v) => v.item_id === item.id)] as const).filter(([, v]) => v.length > 0));
  const changes = new Map<string, string | null>();
  const kept: KeptLine[] = [];
  /** What the lines that stay already tell. */
  const told = items.filter((i) => i.id.includes(".bullets.") && !wrong.has(i.id)).flatMap((i) => [i.text, originalOf(i, cites) ?? i.text]);
  const isTold = (text: string) => told.some((t) => isSameText(t, text));

  for (const item of items) {
    const violations = wrong.get(item.id);
    if (!violations) continue;
    if (item.id === "summary") {
      const unproven = new Set(violations.flatMap((v) => (v.text ? [v.text] : [])));
      const { summary, left } = safeSummary(baseResume, cleaned, curationPlan, jobDetails, unproven);
      changes.set(item.id, summary);
      for (const text of left) {
        const about = violations.filter((v) => (v.text ? v.text === text : v.matched_term && containsTermWithBoundary(text, v.matched_term)));
        kept.push({ where: item.where, text, original: null, reason: plainReason(about, item.where) });
      }
    } else if (item.id.endsWith(".content")) {
      const section = cleaned.custom_sections?.[Number(item.id.split(".")[1])];
      const original = (baseResume.custom_sections || []).find((cs) => cs.id === section?.id)?.content?.trim() || "";
      changes.set(item.id, original);
      kept.push({ where: item.where, text: item.text, original: original || null, reason: plainReason(violations, item.where) });
    } else {
      const found = originalOf(item, cites);
      const original = found && !isTold(found) ? found : null;
      if (original) told.push(original);
      changes.set(item.id, original);
      kept.push({ where: item.where, text: item.text, original, reason: plainReason(violations, item.where) });
    }
  }

  // Entries that would lose every bullet.
  const entryOf = (id: string) => id.replace(/\.bullets\.\d+$/, "");
  for (const entry of new Set(items.filter((i) => changes.get(i.id) === null).map((i) => entryOf(i.id)))) {
    const own = items.filter((i) => i.id.startsWith(`${entry}.bullets.`));
    if (own.some((i) => changes.get(i.id) !== null)) continue;
    const [closest] = closestBullets(own[0].source?.bullets || [], own.map((i) => i.text).join(" "), 1);
    if (!closest) continue;
    changes.set(own[0].id, closest);
    const line = kept.find((k) => k.text === own[0].text && k.where === own[0].where);
    if (line) line.original = closest;
  }

  return { resume: changeItems(cleaned, changes), kept };
}
