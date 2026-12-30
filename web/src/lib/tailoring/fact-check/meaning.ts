import { callLLM, validateLLMSettings } from "@/lib/llm/gateway";
import { parseJson } from "@/lib/plan/interview/engine";
import { sorterGoogleKey, type SorterSettings } from "@/lib/sorter";
import { askGoogle, type GoogleOptions } from "@/lib/sorter/google";
import type { SorterQuestion } from "@/lib/sorter/types";
import type { Claim } from "./claims";

/**
 * Asks an AI whether a rewritten line says more than the master lines behind it ("helped" becoming
 * "led"). It sees only those lines, never the job post or what the writer was asked to do.
 */

export interface Verdict {
  /** 0 to 1: how sure the AI is that every part is backed up. */
  sure: number;
  ok: boolean;
  /** What the line adds, when the AI can say it. Only for the fixer, not for the user. */
  added?: string;
}

export interface MeaningChecker {
  id: "google" | "main";
  /** One verdict per claim, in the same order. Throws when it can't check at all. */
  check(claims: Claim[]): Promise<Verdict[]>;
}

/** The check couldn't run, which says nothing about the resume. */
export class CheckUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckUnavailableError";
  }
}

/** An answer that is missing or can't be read. Never counts as fine. */
const UNKNOWN: Verdict = { sure: 0, ok: false };

const RULES = `A person's resume was rewritten for a job. Each rewritten line must say only what its source lines say. The source lines are true.
Fine: other words for the same thing, a shorter version, leaving things out, joining facts from the source lines, a more general word for something in them, naming the line of work the job titles and dates show, and an active verb for work the person clearly did alone.
Not fine: anything the source lines don't say, such as a new duty, tool, audience, customer, purpose or result; a bigger role ("helped" becoming "led", "used" becoming "designed", work of a team becoming the person's own); a wider scope or more frequency; a number tied to something else; a cause the source doesn't give; or leaving out what limits the claim, such as "trial", "assisted", "for someone else to approve", or which cases a result was measured on.`;

const sourceText = (claim: Claim) => claim.sources.map((s) => `- ${s.text.replace(/\s+/g, " ")}`).join("\n");

const lineText = (claim: Claim) => (claim.itemId === "skills" ? `Has experience with: ${claim.text}` : claim.text.replace(/\s+/g, " "));

const googleQuestion = (claim: Claim): SorterQuestion => ({
  kind: "yesno",
  ask: `SOURCE LINES:\n${sourceText(claim)}\n\nREWRITTEN LINE:\n${lineText(claim)}\n\nDo the source lines say everything the rewritten line says, with nothing added and nothing made bigger?`,
});

/**
 * Tested on 2026-12-30 with 65 subtle errors and 58 true lines (`npm run check:tailored -- --planted`):
 * Google caught 64 and rejected 5 true lines, the main AI (DeepSeek V4.1 Flash) caught 62 and rejected 4.
 * The misses left out which cases a result was measured on.
 * A few words more or less in the rules move the answers, so change them only with a new test.
 */
export const CUT_OFFS = { google: 0.6, main: 0.6 };

export function googleChecker(apiKey: string, options: GoogleOptions = {}, cutOff = CUT_OFFS.google): MeaningChecker {
  const ask = askGoogle(apiKey, options);
  return {
    id: "google",
    async check(claims) {
      const answers = await ask(RULES, Object.fromEntries(claims.map((c, i) => [`l${i + 1}`, googleQuestion(c)])));
      const verdicts = claims.map((_, i): Verdict => {
        const answer = answers[`l${i + 1}`];
        return answer?.kind === "yesno" ? { sure: answer.yes, ok: answer.yes >= cutOff } : UNKNOWN;
      });
      if (verdicts.every((v) => v === UNKNOWN)) throw new CheckUnavailableError("None of Google's answers can be read.");
      return verdicts;
    },
  };
}

type Call = (options: Parameters<typeof callLLM>[0]) => Promise<string>;

export function mainAiChecker({ call = callLLM, model }: { call?: Call; model?: string } = {}, cutOff = CUT_OFFS.main): MeaningChecker {
  return {
    id: "main",
    async check(claims) {
      const text = await call({
        modelOverride: model,
        systemPrompt: `You check resumes for claims that aren't true.\n${RULES}\nBe strict: the person sends the resume without reading it. Judge every line by itself, and compare it with its sources word by word.`,
        prompt: `${claims.map((c, i) => `=== LINE ${i + 1} ===\nSOURCE LINES:\n${sourceText(c)}\nREWRITTEN LINE:\n${lineText(c)}`).join("\n\n")}

Return valid JSON with one item per line: { "lines": [{ "line": integer, "added": string, "backed": integer }] }
"added": what the rewritten line says that its source lines don't, in a few words, or "" when there is nothing.
"backed": how sure you are, from 0 to 100, that the source lines say everything in it.`,
        temperature: 0.1,
        reasoningEffort: "low",
        jsonMode: true,
        maxTokens: 16_384,
        timeoutMs: 120_000,
      });
      const rows = parseJson(text)?.lines;
      if (!Array.isArray(rows)) throw new CheckUnavailableError("The AI's answer can't be read.");
      const byLine = new Map(rows.map((r: Record<string, unknown> | null) => [Number(r?.line), r]));
      return claims.map((_, i): Verdict => {
        const row = byLine.get(i + 1);
        const backed = row?.backed;
        if (typeof backed !== "number" || !(backed >= 0 && backed <= 100)) return UNKNOWN;
        const added = typeof row?.added === "string" ? row.added.trim() : "";
        return { sure: backed / 100, ok: backed / 100 >= cutOff && !added, ...(added ? { added } : {}) };
      });
    },
  };
}

/** The checkers there are keys for, the best one first. Google is left out when the user chose the main AI for sorting. */
export function loadCheckers(settings: SorterSettings, { model }: { model?: string } = {}): MeaningChecker[] {
  const googleKey = settings.sorter_provider === "main" ? "" : sorterGoogleKey(settings);
  const checkers: MeaningChecker[] = googleKey ? [googleChecker(googleKey)] : [];
  try {
    validateLLMSettings({ provider: settings.llm_provider, model: settings.llm_model, apiKey: settings.llm_api_key, baseUrl: settings.llm_base_url });
    checkers.push(mainAiChecker({ model }));
  } catch {
    // Without a main AI nothing gets written either.
  }
  return checkers;
}

/** Asks the first checker that works. */
export async function checkMeaning(claims: Claim[], checkers: MeaningChecker[]): Promise<{ verdicts: Verdict[]; by: MeaningChecker["id"] | null }> {
  if (claims.length === 0) return { verdicts: [], by: null };
  let problem = "No AI is set up for it.";
  for (const checker of checkers) {
    try {
      return { verdicts: await checker.check(claims), by: checker.id };
    } catch (err) {
      problem = (err as Error).message;
      console.warn(`  [FactCheck] The ${checker.id} check didn't work: ${problem}`);
    }
  }
  throw new CheckUnavailableError(`The resume couldn't be checked: ${problem}`);
}
