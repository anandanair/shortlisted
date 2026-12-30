/** Reads numbers out of resume text, so "$1.2M" and "1.2 million dollars" are the same fact. */

export type NumberKind = "percent" | "money" | "plain";

export interface NumberFact {
  /** As written, e.g. "$1.2M". */
  raw: string;
  /** What it may mean. More than one when the text is unclear: "30m" is 30 or 30 million. */
  values: number[];
  kind: NumberKind;
  /** "200+", "over 200": the real number may be a bit higher. */
  atLeast: boolean;
  /** "~200", "about 200", "nearly 200". */
  about: boolean;
  /** "5+ years": may also come from the work dates. */
  years: boolean;
}

const MULTIPLIERS: Record<string, number> = {
  k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, mm: 1e6, mil: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9,
};

const CURRENCY = String.raw`(?:(?:US|S|A|C|HK|NZ|NT|R|RM)?[$€£¥₹]|\b(?:USD|SGD|EUR|GBP|INR|AUD|CAD|MYR|RM|Rs\.?)\s?)`;
const AMOUNT = String.raw`\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const NUMBER = new RegExp(
  String.raw`(?<![A-Za-z0-9.,])(${CURRENCY}\s?)?(?<![A-Za-z0-9])(${AMOUNT})` +
    String.raw`(?:(\s?(?:thousand|million|billion|mil)\b)|(k|mn|mm|m|bn|b)(?![A-Za-z0-9]))?` +
    String.raw`(\+)?(\s?%|\s?(?:percent|per cent|pct|percentage points?)\b)?` +
    String.raw`(\s?(?:USD|SGD|EUR|GBP|INR|AUD|CAD|MYR|dollars|euros|pounds)\b)?`,
  "gi",
);

const AT_LEAST_BEFORE = /(?:over|more than|at least|above|exceeding|upwards of|>)\s*$/i;
const ABOUT_BEFORE = /(?:about|around|approximately|approx\.?|roughly|nearly|almost|close to|up to|~|≈)\s*$/i;

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const WORD_VALUES = new Map<string, number>([
  ...ONES.map((w, i) => [w, i] as const),
  ...TENS.map((w, i) => [w, (i + 2) * 10] as const),
  ["dozen", 12],
  ["first", 1], ["second", 2], ["third", 3], ["fourth", 4], ["fifth", 5],
]);

/** Words that state a size without a digit. Only read from the source, never flagged. */
const SIZE_WORDS: [RegExp, NumberFact["kind"], number][] = [
  [/\b(?:half|halved|halving)\b/i, "percent", 50],
  [/\b(?:quarter)\b/i, "percent", 25],
  [/\b(?:doubled|doubling|twice)\b/i, "percent", 100],
  [/\b(?:doubled|doubling|twice|double)\b/i, "plain", 2],
  [/\b(?:tripled|tripling|triple)\b/i, "plain", 3],
  [/\b(?:tripled|tripling|triple)\b/i, "percent", 200],
];

/** Every number written with digits. */
export function readNumbers(text: string): NumberFact[] {
  const found: (NumberFact & { start: number; end: number; factor: number; base: number })[] = [];
  for (const m of text.matchAll(NUMBER)) {
    const [raw, currency, amount, word, letter, plus, percent, currencyAfter] = m;
    const start = m.index;
    const end = start + raw.length;
    const base = Number(amount.replace(/,/g, ""));
    const suffix = (word ?? letter ?? "").trim().toLowerCase();
    const factor = MULTIPLIERS[suffix] ?? 1;
    const money = Boolean(currency || currencyAfter);
    const values = [base * factor];
    // "30m" may be minutes or metres, "5b" a label. Next to a currency it can only be an amount.
    if (letter && !money && letter.toLowerCase() !== "k") values.push(base);
    const before = text.slice(Math.max(0, start - 20), start);
    const after = text.slice(end, end + 16);
    found.push({
      raw: raw.trim(),
      values,
      kind: percent ? "percent" : money ? "money" : "plain",
      atLeast: Boolean(plus) || /^\s?\+/.test(after) || AT_LEAST_BEFORE.test(before),
      about: ABOUT_BEFORE.test(before),
      years: /^\s?\+?[\s-]*(?:years?|yrs?)\b/i.test(after),
      start,
      end,
      factor,
      base,
    });
  }
  // "30-40%" and "$1-2M": the first number shares the unit of the second.
  for (let i = 0; i + 1 < found.length; i++) {
    const [a, b] = [found[i], found[i + 1]];
    if (!/^\s*(?:-|–|—|to)\s*$/i.test(text.slice(a.end, b.start))) continue;
    if (a.kind === "plain" && b.kind === "percent") a.kind = "percent";
    if (a.kind === "plain" && b.kind === "money") a.kind = "money";
    if (a.kind === "money" && b.kind === "plain") b.kind = "money";
    if (a.factor === 1 && b.factor !== 1) a.values.push(a.base * b.factor);
    if (b.years) a.years = true;
  }
  return found.map(({ raw, values, kind, atLeast, about, years }) => ({ raw, values, kind, atLeast, about, years }));
}

/** Numbers written as words ("three", "twenty-five", "halved"). */
function readNumberWords(text: string): NumberFact[] {
  const facts: NumberFact[] = [];
  const add = (raw: string, value: number, kind: NumberKind = "plain") =>
    facts.push({ raw, values: [value], kind, atLeast: false, about: false, years: false });

  const words = [...text.toLowerCase().matchAll(/[a-z]+/g)].map((m) => m[0]);
  for (let i = 0; i < words.length; i++) {
    const value = WORD_VALUES.get(words[i]);
    if (value === undefined) {
      if (words[i] === "hundred") add(words[i], 100);
      continue;
    }
    const next = WORD_VALUES.get(words[i + 1] ?? "");
    let total = value;
    let used = 1;
    if (value >= 20 && next !== undefined && next > 0 && next < 10) {
      total += next;
      used = 2;
    }
    const scale = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 }[words[i + used] ?? ""];
    const percent = ["percent", "pct"].includes(words[i + used] ?? "");
    add(words[i], scale ? total * scale : total, percent ? "percent" : "plain");
    i += used - 1;
  }
  for (const [pattern, kind, value] of SIZE_WORDS) if (pattern.test(text)) add("", value, kind);
  return facts;
}

/** Everything the source says about amounts, digits and words together. */
export function readSourceNumbers(text: string): NumberFact[] {
  return [...readNumbers(text), ...readNumberWords(text)];
}

const decimals = (n: number) => (String(n).split(".")[1] ?? "").length;

function sameValue(claim: number, source: number, fact: NumberFact): boolean {
  if (claim === source) return true;
  if (fact.atLeast && source > claim && source <= claim * 1.25) return true;
  if (fact.about && Math.abs(source - claim) <= Math.abs(source) * 0.1) return true;
  // 99.97% written as 99.9% or 100%, or 40.2% as 40%.
  const places = decimals(claim);
  if (decimals(source) <= places) return false;
  const p = 10 ** places;
  return Math.round(source * p) / p === claim || Math.trunc(source * p) / p === claim;
}

export function isNumberSupported(fact: NumberFact, source: NumberFact[], workYears = 0): boolean {
  if (fact.years && workYears > 0 && fact.values.some((v) => v <= workYears + 0.5)) return true;
  return source.some((s) => s.kind === fact.kind && s.values.some((sv) => fact.values.some((v) => sameValue(v, sv, fact))));
}
