import { NO_VISA_NEEDED, WORK_MODES, type SearchPlan, type WorkMode } from "@/lib/plan/types";
import type { JobLimitCheck } from "@/types";
import { isBelowSalaryFloor } from "@/lib/scoring";

/** A hard limit from the user's plan, numbered so the AI can point at it. */
export interface PlanLimit {
  id: string;
  /** Short text shown to the user. */
  label: string;
  /** What the AI checks the posting for. */
  rule: string;
  kind: "dealbreaker" | "setup" | "salary" | "language" | "authorization";
}

const money = (floor: NonNullable<SearchPlan["salaryFloor"]>) =>
  `${floor.currency} ${floor.amount.toLocaleString("en-US")} a ${floor.period}`;

/** The work setups the plan asks for. */
export const wantedSetups = (plan: SearchPlan): Set<WorkMode> => new Set(plan.locations.flatMap((l) => l.workModes));

const SETUP = /\b(on[\s-]?site|in[\s-](the[\s-])?office|remote(ly)?|hybrid|wfh|(work(ing)?\s+)?(from|at)\s+home)\b/gi;
const FILLER = new Set(
  "a all always an and any are arrangement be being completely entirely full fully is job jobs less little mainly mostly much never no not only option options or permanently policy position positions purely role roles setup strictly the time with without work working 100".split(" ")
);

/** A deal-breaker about nothing but the work setup, such as "Mostly on-site, little remote work". */
export function isOnlySetup(dealbreaker: string): boolean {
  const rest = dealbreaker.replace(SETUP, " ");
  if (rest === dealbreaker) return false;
  return (rest.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).every((word) => FILLER.has(word));
}

const SETUP_NAMES: Record<WorkMode, string> = { remote: "remote", hybrid: "hybrid", onsite: "on site" };

function dealbreakerLimit(plan: SearchPlan, text: string): Omit<PlanLimit, "id"> {
  const wanted = WORK_MODES.filter((mode) => wantedSetups(plan).has(mode));
  if (!isOnlySetup(text) || wanted.length === 0 || wanted.length === WORK_MODES.length) return { kind: "dealbreaker", label: text, rule: text };
  // The user's words can be read as a wish or as a limit, so the plan's work setup decides.
  const names = wanted.map((mode) => SETUP_NAMES[mode]).join(" or ");
  return { kind: "setup", label: text, rule: `They want ${names} work. Broken only when the posting says the work is done another way. A job that offers ${names} work never breaks this.` };
}

export function planLimits(plan: SearchPlan): PlanLimit[] {
  const limits = plan.dealbreakers.map((d) => dealbreakerLimit(plan, d));
  if (plan.salaryFloor) {
    limits.push({
      kind: "salary",
      label: `Pays at least ${money(plan.salaryFloor)}`,
      rule: `Pays at least ${money(plan.salaryFloor)}. Broken only when the posting states pay and its highest figure is clearly lower.`,
    });
  }
  if (plan.languages.length) {
    const known = plan.languages.join(", ");
    limits.push({
      kind: "language",
      label: `Only needs languages you speak (${known})`,
      rule: `They work in: ${known}. Broken when the posting requires another language (not when it is only a plus).`,
    });
  }
  if (plan.workAuthorization && plan.workAuthorization !== NO_VISA_NEEDED) {
    limits.push({
      kind: "authorization",
      label: `Fits your work permission: ${plan.workAuthorization}`,
      rule: `Their permission to work: ${plan.workAuthorization}. Broken when the posting rules this out.`,
    });
  }
  return limits.map((l, i) => ({ ...l, id: `L${i + 1}` }));
}

/** Letters and digits only, one space between words, so formatting differences don't matter. */
const normalize = (text: string): string =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * True when the quote really is in the posting. An invented line, or a scrap too short to mean
 * anything, doesn't count. A quote shortened with "..." must match piece by piece.
 */
export function quoteInPosting(quote: string, posting: string): boolean {
  const pieces = quote.split(/\.{3,}|…/).map(normalize).filter(Boolean);
  const total = pieces.join(" ");
  // Languages written without spaces (e.g. Chinese) say as much in fewer characters.
  const longEnough = total.length >= 8 || (total.length >= 4 && /[^\u0000-\u024f]/u.test(total));
  if (!longEnough) return false;
  const haystack = ` ${normalize(posting)} `;
  return pieces.every((p) => haystack.includes(/[^\u0000-\u024f]/u.test(p) ? p : ` ${p} `));
}

export interface PostingPay {
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
}

/**
 * Which limits this job breaks. The AI's "broken" only counts with a line that is really in the
 * posting; without one the limit is unclear, which is shown but changes no score. Pay given as
 * numbers is compared in code instead.
 */
export function checkLimits(plan: SearchPlan, claims: unknown, posting: string, pay: PostingPay): JobLimitCheck[] {
  const claimed = new Map<string, Record<string, unknown>>();
  for (const c of Array.isArray(claims) ? claims : []) {
    if (c && typeof c === "object" && typeof c.id === "string") claimed.set(c.id.trim().toUpperCase(), c);
  }

  const out: JobLimitCheck[] = [];
  for (const limit of planLimits(plan)) {
    if (limit.kind === "salary" && plan.salaryFloor) {
      const known = Boolean(pay.salary_max || pay.salary_min) && pay.salary_currency?.trim().toUpperCase() === plan.salaryFloor.currency;
      if (known) {
        const below = isBelowSalaryFloor({
          salaryMin: pay.salary_min,
          salaryMax: pay.salary_max,
          salaryCurrency: pay.salary_currency,
          salaryPeriod: pay.salary_period,
          floorMin: plan.salaryFloor.amount,
          floorCurrency: plan.salaryFloor.currency,
          floorPeriod: plan.salaryFloor.period,
        });
        if (below) {
          const top = Number(pay.salary_max || pay.salary_min).toLocaleString("en-US");
          out.push({
            limit: limit.label,
            status: "broken",
            quote: `Pays up to ${plan.salaryFloor.currency} ${top} a ${pay.salary_period || "month"}`,
          });
        }
        continue;
      }
    }
    const claim = claimed.get(limit.id);
    const status = claim?.status;
    if (status !== "broken" && status !== "unclear") continue;
    const quote = typeof claim?.quote === "string" ? claim.quote.replace(/\s+/g, " ").trim().slice(0, 300) : "";
    const real = quote ? quoteInPosting(quote, posting) : false;
    out.push({ limit: limit.label, status: status === "broken" && real ? "broken" : "unclear", quote: real ? quote : null });
  }
  return out;
}
