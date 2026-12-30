import type { CurationPlan, CustomSection, Experience, Project, Resume } from "@/types";
import { scrubCompanyName } from "@/lib/llm";
import { callLLM } from "@/lib/llm/gateway";
import { parseJson } from "@/lib/plan/interview/engine";
import { auditTailoredResumeGrounding, type TailoredResumePayload } from "@/lib/resume-tailor-guardrails";
import { closestBullets, isSameText, listClaims, listItems, readMaster, type SourceLine } from "./fact-check";
import { checkMeaning, type MeaningChecker } from "./fact-check/meaning";
import { same } from "./fact-check/sources";
import { readWritten } from "./writer-lines";

/** The AI buttons in the resume editor. They rewrite one piece, and what can't be backed up stays as it was. */

export type PolishAction = "shorten" | "quantify" | "align_keywords" | "custom";

export type PolishTarget =
  | { targetType: "summary"; text: string }
  | { targetType: "experience"; company: string; jobTitle: string; bullets: string[] }
  | { targetType: "project"; name: string; bullets: string[] }
  | { targetType: "custom_entry"; sectionId: string; title: string; bullets: string[] };

export interface Polished {
  summary?: string;
  bullets?: string[];
  /** Lines the check didn't accept, so the text that was there stays. */
  keptLines: number;
}

const ACTIONS: Record<Exclude<PolishAction, "custom">, string> = {
  shorten: "Make it shorter: each bullet one crisp line, a summary two tight sentences. Keep the key metrics.",
  quantify: "Use stronger verbs that are still true, and bring out scope, numbers and results that are in the source lines. Never make up a number.",
  align_keywords: "Use the job post's words wherever they are an accurate name for what the source lines say.",
};

/** The main resume with the text in the editor added to its entry: the user may have typed facts there. */
function withCurrentText(master: Resume, target: PolishTarget): Resume {
  const { master: shown } = readMaster(master);
  if (target.targetType === "summary") return { ...shown, summary: [shown.summary, target.text].filter(Boolean).join("\n") };
  const add = <T extends { bullets?: string[]; description?: string | null }>(entries: T[], isIt: (e: T) => boolean, made: T): T[] => {
    const at = entries.findIndex(isIt);
    if (at < 0) return [...entries, made];
    const own = entries[at].bullets?.length ? entries[at].bullets : (entries[at].description || "").split("\n").filter((l) => l.trim());
    return entries.map((e, i) => (i === at ? { ...e, bullets: [...own, ...target.bullets] } : e));
  };
  if (target.targetType === "experience") {
    const made = { company: target.company, job_title: target.jobTitle, bullets: target.bullets, description: null } as unknown as Experience;
    return { ...shown, experience: add(shown.experience, (e) => same(e.company, target.company) && same(e.job_title, target.jobTitle), made) };
  }
  if (target.targetType === "project") {
    const made = { name: target.name, bullets: target.bullets, description: null } as unknown as Project;
    return { ...shown, projects: add(shown.projects, (p) => same(p.name, target.name), made) };
  }
  const made = { title: target.title, bullets: target.bullets };
  const sections = shown.custom_sections || [];
  const known = sections.some((cs) => cs.id === target.sectionId);
  const all: CustomSection[] = known ? sections : [...sections, { id: target.sectionId, title: target.title, layout: "entries", always_include: true, entries: [] }];
  return {
    ...shown,
    custom_sections: all.map((cs) => (cs.id === target.sectionId ? { ...cs, entries: add(cs.entries || [], (e) => same(e.title, target.title), made) } : cs)),
  };
}

/** A resume with only the piece in it, so the checks look at nothing else. */
function only(target: PolishTarget, texts: string[]): TailoredResumePayload {
  const written = { bullets: texts, description: null };
  return {
    name: "", email: "", phone: "", location: "",
    summary: target.targetType === "summary" ? texts.join(" ") : "",
    skills: [], education: [], certifications: [], languages: [], links: [],
    experience: target.targetType === "experience" ? [{ company: target.company, job_title: target.jobTitle, ...written } as unknown as Experience] : [],
    projects: target.targetType === "project" ? [{ name: target.name, ...written } as unknown as Project] : [],
    custom_sections:
      target.targetType === "custom_entry"
        ? [{ id: target.sectionId, title: target.title, layout: "entries", always_include: true, entries: [{ title: target.title, ...written }] }]
        : [],
  };
}

/** Throws CheckUnavailableError when nothing could check the new text. */
export async function polishItem(
  master: Resume,
  target: PolishTarget,
  how: { action: PolishAction; customPrompt?: string },
  job: { job_title: string; company: string; description: string },
  plan: CurationPlan | null | undefined,
  { checkers }: { checkers: MeaningChecker[] },
): Promise<Polished> {
  const current = target.targetType === "summary" ? [target.text.trim()].filter(Boolean) : target.bullets.map((b) => b.trim()).filter(Boolean);
  if (current.length === 0) return { ...(target.targetType === "summary" ? { summary: "" } : { bullets: [] }), keptLines: 0 };

  const from = readMaster(withCurrentText(master, target));
  const lines: SourceLine[] = listItems(from, only(target, current))[0]?.source?.lines ?? [];
  const isSummary = target.targetType === "summary";
  const raw = await callLLM({
    systemPrompt: `You are a strictly truthful resume editor for all industries. Rewrite ONLY the text you are given.
RULES:
1. ${how.action === "custom" ? `Follow this request, as far as the source lines back it up: ${how.customPrompt?.trim() || "Polish it."}` : ACTIONS[how.action]}
2. Say only what the source lines say. Never add or enlarge a duty, tool, number, audience, purpose, result, seniority or scope, and keep words that limit a claim, such as "helped" or "trial".
3. Never mention: ${(plan?.missing_skills_acknowledged || []).join(", ") || "nothing extra"}.
4. No personal pronouns, and never the name of the company that is hiring.
5. ${isSummary ? "Return the whole summary." : "Return one bullet for each current bullet, in the same order, unless rule 1 asks for something else."}
6. "from": the ids of the source lines each text is based on.`,
    prompt: `Job title: ${job.job_title}
Job post:
${scrubCompanyName(job.description, job.company).slice(0, 3500)}

Source lines:
${lines.map((l) => `${l.id}: ${l.text.replace(/\s+/g, " ")}`).join("\n")}

Text to rewrite:
${isSummary ? current[0] : current.map((b, i) => `${i + 1}. ${b}`).join("\n")}

Return valid JSON only: { "${isSummary ? "summary" : "bullets"}": [{ "text": string, "from": string[] }] }`,
    temperature: 0.25,
    reasoningEffort: "low",
    maxTokens: 4096,
    timeoutMs: 60_000,
    jsonMode: true,
  });

  const answer = parseJson(raw);
  const { content, cites } = readWritten(isSummary ? { summary: answer?.summary } : { projects: [{ bullets: answer?.bullets }] });
  const written = isSummary
    ? [content.summary as string].filter(Boolean)
    : ((content.projects as { bullets?: string[] }[])[0]?.bullets ?? []).map((b) => b.replace(/^[\s•*–—◦▪‣⁃+-]+/, "").replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  if (written.length === 0) throw new Error("The AI's answer couldn't be read. Try again.");

  const piece = only(target, written);
  const claims = listClaims(from, piece, cites);
  const { verdicts } = await checkMeaning(claims, checkers);
  const wrong = new Set(claims.filter((_, i) => !verdicts[i].ok).map((c) => c.itemId));
  const rules = { ...plan, missing_skills_acknowledged: plan?.missing_skills_acknowledged ?? [] } as CurationPlan;
  for (const v of auditTailoredResumeGrounding(from.master, piece, rules, job).violations) if (v.item_id) wrong.add(v.item_id);

  if (isSummary) return wrong.size > 0 ? { summary: current[0], keptLines: 1 } : { summary: written[0], keptLines: 0 };

  const isWrong = listItems(from, piece).map((item) => wrong.has(item.id));
  const bullets: string[] = [];
  written.forEach((text, i) => {
    const line = !isWrong[i] ? text : written.length === current.length ? current[i] : closestBullets(current, text, 1)[0];
    if (!bullets.some((b) => isSameText(b, line))) bullets.push(line);
  });
  return { bullets, keptLines: isWrong.filter(Boolean).length };
}
