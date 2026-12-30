import type { CurationPlan, KeptLine, Resume, TailoringAuditResult, TailoringPreferences, TailoringViolation } from "@/types";
import { callLLM } from "@/lib/llm/gateway";
import { parseJson } from "@/lib/plan/interview/engine";
import { auditTailoredResumeGrounding, getVerifiedMissingSkills, restoreOriginals, type TailoredResumePayload } from "@/lib/resume-tailor-guardrails";
import { addCite, changeItems, listClaims, listItems, listSkillClaims, readMaster, type Cites, type Claim } from "./fact-check";
import { checkMeaning, type MeaningChecker, type Verdict } from "./fact-check/meaning";

/**
 * Makes sure a freshly written resume says nothing the main resume doesn't: code looks at numbers,
 * names, titles and years, an AI at the meaning. What is wrong gets one fix, and otherwise the
 * user's own words.
 */

/** A written resume that hasn't been checked yet. Plain data, so it can be saved and checked later. */
export interface TailoredDraft {
  resume: TailoredResumePayload;
  curation_plan: CurationPlan;
  tailoring_preferences: TailoringPreferences;
  cites: Cites;
}

export type CheckedResume = TailoredResumePayload & { curation_plan: CurationPlan; tailoring_preferences: TailoringPreferences };

export interface CheckOptions {
  checkers: MeaningChecker[];
  model?: string;
}

const keyOf = (claim: Claim) => `${claim.itemId}\n${claim.text}`;

/** Throws CheckUnavailableError when no AI could check the meaning. The draft is still good then. */
export async function checkDraft(
  master: Resume,
  draft: TailoredDraft,
  job: { job_title: string },
  { checkers, model }: CheckOptions,
): Promise<CheckedResume> {
  const from = readMaster(master);
  const cites = { ...draft.cites };
  const verdicts = new Map<string, Verdict>();
  let checkedBy: MeaningChecker["id"] | null = null;

  /** Only asks about lines it hasn't seen yet. */
  const ask = async (resume: TailoredResumePayload) => {
    const open = [...listClaims(from, resume, cites), ...listSkillClaims(from, resume.skills)].filter((c) => !verdicts.has(keyOf(c)));
    const { verdicts: answers, by } = await checkMeaning(open, checkers);
    open.forEach((c, i) => verdicts.set(keyOf(c), answers[i]));
    checkedBy = by ?? checkedBy;
  };
  const audit = (resume: TailoredResumePayload): TailoringAuditResult => {
    const { violations } = auditTailoredResumeGrounding(master, resume, draft.curation_plan, job);
    const meaning = listClaims(from, resume, cites).flatMap((claim): TailoringViolation[] => {
      const verdict = verdicts.get(keyOf(claim));
      if (verdict?.ok) return [];
      return [
        {
          code: "unsupported_meaning",
          field: claim.itemId.split(".")[0] as TailoringViolation["field"],
          item_id: claim.itemId,
          text: claim.text,
          detail: `"${claim.text}" says more than its source.${verdict?.added ? ` Not in the source: ${verdict.added}.` : ""}`,
        },
      ];
    });
    const all = [...violations, ...meaning];
    return { passed: all.length === 0, violations: all };
  };

  let { resume } = draft;
  let kept: KeptLine[] = [];
  await ask(resume);
  // A skill is a name, so there is nothing to correct: it stays or it goes.
  const stretched = listSkillClaims(from, resume.skills).filter((c) => !verdicts.get(keyOf(c))?.ok).map((c) => c.text);
  if (stretched.length > 0) {
    const skills = resume.skills.filter((s) => !stretched.includes(s));
    resume = { ...resume, skills: skills.length > 0 ? skills : (from.master.skills || []).slice(0, 15) };
  }
  const first = audit(resume);
  if (!first.passed) {
    try {
      resume = await fixWrongItems(master, { ...draft, resume, cites }, first, job, model);
      await ask(resume);
    } catch (err) {
      // Lines nobody checked count as wrong, so the originals go in.
      console.warn(`  [FactCheck] Correcting didn't work, using the original lines: ${(err as Error).message}`);
    }
    const second = audit(resume);
    if (!second.passed) ({ resume, kept } = restoreOriginals(master, resume, draft.curation_plan, second, job, cites));
    const pieces = (a: TailoringAuditResult) => new Set(a.violations.map((v) => v.item_id ?? v.field)).size;
    console.log(`  [FactCheck] ${pieces(first)} piece(s) said something wrong, ${pieces(second)} after correcting. ${kept.length} line(s) not taken over.`);
  }

  return {
    ...resume,
    curation_plan: {
      ...draft.curation_plan,
      fact_check: {
        checked_at: new Date().toISOString(),
        checked_by: checkedBy,
        kept: [...kept, ...stretched.map((text) => ({ where: "Skills", text, original: null, reason: "Says more than your main resume" }))],
      },
    },
    tailoring_preferences: draft.tailoring_preferences,
  };
}

/** One AI call for the wrong pieces only, each next to the part of the main resume it may use. */
async function fixWrongItems(
  master: Resume,
  { resume, curation_plan, cites }: TailoredDraft,
  audit: TailoringAuditResult,
  job: { job_title: string },
  model?: string,
): Promise<TailoredResumePayload> {
  const from = readMaster(master);
  const wrong = listItems(from, resume).filter((item) => audit.violations.some((v) => v.item_id === item.id));
  if (wrong.length === 0) return resume;

  const sources = [...new Set(wrong.map((item) => (item.source?.lines ?? []).map((l) => `${l.id}: ${l.text.replace(/\s+/g, " ")}`).join("\n")))];
  const sourceOf = (item: (typeof wrong)[number]) => sources.findIndex((s) => s.startsWith(`${item.source?.lines[0]?.id}: `)) + 1;
  const claims = listClaims(from, resume, cites);
  const missing = getVerifiedMissingSkills(master, curation_plan);

  const raw = await callLLM({
    modelOverride: model,
    systemPrompt: `You are a strict resume fact-checker and editor for all industries.
Correct ONLY the listed pieces of a resume. Each has its problems, its source, and the source lines closest to it.
RULES:
1. Say only what the source lines say, in other words where that suits the target role. No other number, tool, duty, audience, purpose, result, seniority or scope. Keep words that limit a claim, such as "helped", "trial" or "for review".
2. Take out whatever the problems name. Don't replace it with something the source doesn't say. A shorter true piece is better than a longer one.
3. Keep the parts that are right, and the relevance to the target role.
4. The summary opens with a job title the person really held, never '${job.job_title}' unless they held it. Never tie total career years to skills used only in some jobs or projects.
5. Never mention: ${missing.join(", ") || "none"}.
6. No personal pronouns, and never the name of the company that is hiring.
7. "from": the ids of the source lines you used. "text": null when nothing true is left to say.`,
    prompt: `Target role (for relevance only): ${job.job_title}

${sources.map((text, i) => `[source_${i + 1}]\n${text}`).join("\n\n")}

Pieces to correct:
${JSON.stringify(
  wrong.map((item) => ({
    id: item.id,
    source: `source_${sourceOf(item)}`,
    closest_lines: [...new Set(claims.filter((c) => c.itemId === item.id).flatMap((c) => c.sources.map((s) => s.id)))],
    problems: audit.violations.filter((v) => v.item_id === item.id).map((v) => v.detail),
    text: item.text,
  })),
  null,
  2,
)}

Return strictly valid JSON: { "items": [{ "id": string, "text": string | null, "from": string[] }] }`,
    temperature: 0.2,
    reasoningEffort: "low",
    maxTokens: 8192,
    timeoutMs: 90_000,
    jsonMode: true,
  });

  const asked = new Set(wrong.map((item) => item.id));
  const fixed = new Map<string, string>();
  const items = parseJson(raw)?.items;
  for (const item of Array.isArray(items) ? items : []) {
    if (!asked.has(item?.id) || typeof item.text !== "string") continue;
    const text = item.text.replace(/\s*\n\s*/g, " ").trim();
    if (text.length < 15) continue;
    fixed.set(item.id, text);
    addCite(cites, text, item.from);
  }
  return changeItems(resume, fixed);
}
