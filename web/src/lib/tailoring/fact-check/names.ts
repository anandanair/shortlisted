/**
 * Finds tools, products, standards and other names in resume text and checks them against a source.
 * Works from how a word is written (PostgreSQL, AWS, C++, Epic), so it isn't tied to one line of work.
 */

/** Different ways to write the same thing. */
const ALIASES: string[][] = [
  ["kubernetes", "k8s"],
  ["postgresql", "postgres", "psql"],
  ["javascript", "js"],
  ["typescript", "ts"],
  ["golang", "go"],
  ["csharp", "c#"],
  ["dotnet", ".net"],
  ["mongodb", "mongo"],
  ["elasticsearch", "elastic"],
  ["terraform", "tf"],
  ["amazon web services", "aws"],
  ["google cloud platform", "google cloud", "gcp"],
  ["microsoft azure", "azure"],
  ["continuous integration", "ci"],
  ["continuous delivery", "continuous deployment", "cd"],
  ["infrastructure as code", "iac"],
  ["machine learning", "ml"],
  ["artificial intelligence", "ai"],
  ["generative ai", "genai", "gen ai"],
  ["large language model", "large language models", "llm"],
  ["natural language processing", "nlp"],
  ["retrieval augmented generation", "rag"],
  ["user interface", "ui"],
  ["user experience", "ux"],
  ["single sign on", "sso"],
  ["microsoft excel", "ms excel", "excel"],
  ["microsoft office", "ms office"],
  ["microsoft teams", "ms teams"],
  ["microsoft sql server", "ms sql", "mssql", "sql server"],
  ["power bi", "powerbi"],
  ["electronic health record", "electronic health records", "ehr", "electronic medical record", "electronic medical records", "emr"],
  ["registered nurse", "rn"],
  ["basic life support", "bls"],
  ["anti money laundering", "aml"],
  ["know your customer", "kyc"],
  ["accounts payable", "ap"],
  ["accounts receivable", "ar"],
  ["united states", "usa", "us"],
  ["united kingdom", "uk"],
];

/** The first one always includes the second. */
const IMPLIES: [string, string][] = [
  ...["postgresql", "mysql", "mssql", "sqlite", "plsql", "tsql"].map((s) => [s, "sql"] as [string, string]),
  ...["ec2", "s3", "rds", "lambda", "dynamodb", "cloudwatch", "ecs", "eks", "sqs", "sns"].map((s) => [s, "aws"] as [string, string]),
  ["nextjs", "react"],
  ["llm", "ai"],
  ["genai", "ai"],
  ["eks", "kubernetes"],
  ["gke", "kubernetes"],
  ["aks", "kubernetes"],
];

/** Tools that are flagged in lower case too. Left out: tools that are also everyday words (react, go, spring). */
const LOWERCASE_TOOLS = new Set(
  `kubernetes k8s postgresql postgres psql mysql sqlite mongodb redis kafka rabbitmq elasticsearch docker terraform ansible
   jenkins github gitlab bitbucket jira confluence javascript typescript golang python django fastapi laravel nodejs nextjs
   reactjs vuejs angular graphql aws gcp azure dynamodb snowflake databricks airflow pandas numpy pytorch tensorflow
   langchain openai tableau powerbi salesforce servicenow quickbooks hubspot figma photoshop autocad solidworks matlab
   firebase supabase vercel datadog dynatrace grafana splunk selenium cypress playwright`
    .split(/\s+/)
    .filter(Boolean),
);

/** Written with capitals but not a claim about a tool, place or company. */
const NOT_CLAIMS = new Set(
  `i a ok eg ie etc vs am pm id ids kpi kpis it hr qa
   january february march april may june july august september october november december
   usd sgd eur gbp inr aud cad myr
   jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday`
    .split(/\s+/)
    .filter(Boolean),
);

/** One spelling per word: lower case, no dots or spaces, no plural or possessive. */
function key(word: string): string {
  const w = word.toLowerCase().replace(/['’]s$/, "").replace(/['’]/g, "");
  if (w === ".net") return "dotnet";
  if (w === "c#") return "csharp";
  return w.replace(/[.-]/g, ""); // "T-SQL" is one word
}

const singular = (k: string) => (k.length > 3 && k.endsWith("s") && !k.endsWith("ss") && !k.endsWith("js") ? k.slice(0, -1) : k);

/** Rough word stem, so "Managed" and "Management" meet. Only for ordinary words. */
export function stem(k: string): string {
  let s = k;
  for (const end of ["ations", "ation", "ements", "ement", "ments", "ment", "ings", "ing", "ions", "ion", "ers", "er", "ors", "or", "ies", "es", "ed", "s", "e", "y"]) {
    if (s.endsWith(end) && s.length - end.length >= 4) {
      s = s.slice(0, -end.length);
      break;
    }
  }
  return s;
}

interface Word {
  raw: string;
  /** First word of a sentence, line or label, where a capital says nothing. */
  first: boolean;
  /** Text between this word and the one before it. */
  gap: string;
}

const WORD = /\.NET\b|\b\p{L}-\p{L}{2,}|\p{L}[\p{L}\p{N}.'’&]*(?:\+\+|#)?|\p{N}+\p{L}[\p{L}\p{N}]*/gu;

function words(text: string): Word[] {
  const out: Word[] = [];
  let end = 0;
  for (const m of text.matchAll(WORD)) {
    const raw = m[0].replace(/[.'’&]+$/, "");
    if (!raw) continue;
    const gap = text.slice(end, m.index);
    const previousEndsSentence = out.length > 0 && /[.!?]["')\]]?\s*$/.test(text.slice(Math.max(0, m.index - 6), m.index));
    out.push({ raw, gap, first: out.length === 0 || previousEndsSentence || /[\n:;•|"“(]/.test(gap) });
    end = m.index + m[0].length;
  }
  return out;
}

/** Stems of the words the text writes without a capital: "support" makes "Support" an ordinary word. */
export function readOrdinaryWords(text: string): Set<string> {
  const out = new Set("the and for with from into across through over under during while where which this that".split(" ").map(stem));
  for (const w of words(text)) if (/^\p{Ll}+$/u.test(w.raw)) out.add(stem(key(w.raw)));
  return out;
}

/** A capital in mid-sentence on a word that is ordinary elsewhere, as in "Support" or "Management". */
export const isOrdinary = (fact: NameFact, ordinary: Set<string>) => !fact.strong && ordinary.has(stem(key(fact.raw)));

/** What a piece of source text mentions, with other spellings filled in. */
export interface NameSource {
  keys: Set<string>;
  stems: Set<string>;
  /** First letters of all words in order, to recognise "EHR" from "electronic health records". */
  initials: string;
  acronyms: Set<string>;
}

export function readNameSource(text: string): NameSource {
  const list = words(text);
  const keys = new Set<string>();
  const stems = new Set<string>();
  const acronyms = new Set<string>();
  const add = (k: string) => {
    if (!k) return;
    keys.add(k);
    keys.add(singular(k));
    stems.add(stem(k));
    if (k.length > 4 && k.endsWith("js")) keys.add(k.slice(0, -2));
  };
  for (const w of list) {
    add(key(w.raw));
    if (/^\p{Lu}{2,6}s?$/u.test(w.raw)) acronyms.add(singular(key(w.raw)));
  }
  // "Post-greSQL", "Power BI" and "PowerBI" should meet.
  for (let i = 0; i + 1 < list.length; i++) {
    if (/^[\s-]$/.test(list[i + 1].gap)) keys.add(key(list[i].raw) + key(list[i + 1].raw));
  }
  const flat = ` ${list.map((w) => key(w.raw)).join(" ")} `;
  for (const group of ALIASES) {
    const present = group.some((a) => flat.includes(` ${a} `) || (!a.includes(" ") && keys.has(key(a))));
    if (present) for (const a of group) a.split(" ").forEach((part) => add(key(part)));
  }
  for (const [from, to] of IMPLIES) if (keys.has(from)) add(to);
  return { keys, stems, acronyms, initials: list.map((w) => key(w.raw)[0] ?? "").join("") };
}

export interface NameFact {
  raw: string;
  /** Clearly a name by its spelling (AWS, Node.js). Otherwise only a capital in mid-sentence. */
  strong: boolean;
  /** First letters of the run of capitalised words it is part of. */
  runInitials: string;
}

const isCapitalised = (raw: string) => /^\p{Lu}/u.test(raw);

function isStrong(raw: string): boolean {
  if (/^\p{N}/u.test(raw)) return false; // "200ms", "35th": the number check reads these
  if (/^\.NET$|[+#]$/i.test(raw)) return true;
  if (/^\p{L}+\p{N}/u.test(raw)) return true; // L3, HTML5, k8s
  if (/\p{L}\.\p{L}{2}/u.test(raw)) return true; // Node.js
  return /^.+\p{Lu}/u.test(raw); // AWS, iOS, PostgreSQL
}

/** Names mentioned in tailored text that need a source. */
export function readNames(text: string): NameFact[] {
  const list = words(text);
  const letters = list.filter((w) => /^\p{L}/u.test(w.raw));
  const capitalised = letters.filter((w) => isCapitalised(w.raw)).length;
  // Headline Case Text or ALL CAPS: a capital says nothing there.
  const titleCase = letters.length >= 4 && capitalised / letters.length > 0.6;
  const shouting = letters.length >= 4 && letters.every((w) => w.raw === w.raw.toUpperCase());

  const facts: NameFact[] = [];
  list.forEach((w, i) => {
    const k = key(w.raw);
    if (!k || NOT_CLAIMS.has(k)) return;
    const strong = !shouting && isStrong(w.raw);
    const midSentence = !w.first && !titleCase && isCapitalised(w.raw);
    if (!strong && !midSentence && !LOWERCASE_TOOLS.has(k)) return;

    let from = i;
    let to = i;
    const joined = (n: number) => /^[\s-]$/.test(list[n].gap);
    while (from > 0 && joined(from) && isCapitalised(list[from - 1].raw)) from--;
    while (to + 1 < list.length && joined(to + 1) && isCapitalised(list[to + 1].raw)) to++;
    facts.push({
      raw: w.raw,
      strong: strong || LOWERCASE_TOOLS.has(k),
      runInitials: to > from ? list.slice(from, to + 1).map((x) => key(x.raw)[0]).join("") : "",
    });
  });
  return facts;
}

export function isNameSupported(fact: NameFact, source: NameSource): boolean {
  const k = key(fact.raw);
  if (source.keys.has(k) || source.keys.has(singular(k))) return true;
  if (k.length > 4 && k.endsWith("js") && source.keys.has(k.slice(0, -2))) return true;
  // The source spells it out: "EHR" from "electronic health records".
  if (/^\p{Lu}{3,6}s?$/u.test(fact.raw) && source.initials.includes(singular(k))) return true;
  // The source shortens it: "Electronic Health Records" from "EHR".
  if (fact.runInitials.length >= 2 && [...source.acronyms].some((a) => fact.runInitials.includes(a))) return true;
  return !fact.strong && source.stems.has(stem(k));
}

const SMALL_WORDS = new Set("a an and or of in on for to with the by at as using via based".split(" "));

/** A skill counts when the source mentions every word of it, in any form. */
export function isSkillSupported(skill: string, source: NameSource): boolean {
  const list = words(skill).filter((w) => !SMALL_WORDS.has(key(w.raw)));
  if (list.length === 0) return true;
  if (list.length > 1 && source.keys.has(list.map((w) => key(w.raw)).join(""))) return true;
  const all = list.map((w) => key(w.raw)[0]).join("");
  if (all.length >= 2 && source.acronyms.has(all)) return true;
  return list.every((w) => isNameSupported({ raw: w.raw, strong: isStrong(w.raw), runInitials: "" }, source));
}

/** The words that carry meaning, to compare how alike two bullets are. */
export const wordStems = (text: string): Set<string> =>
  new Set(words(text).map((w) => key(w.raw)).filter((k) => k.length > 2 && !SMALL_WORDS.has(k)).map(stem));
