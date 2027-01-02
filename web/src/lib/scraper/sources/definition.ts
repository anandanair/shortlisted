/**
 * A job site described as data: where its lists are and which field is what. It can only name
 * fields and pick from the fixed rules below, so nothing in a description ever runs. How to add
 * one: docs/DEVELOPMENT.md. No fetching here, because client components read the names.
 */
export const DEFINITION_VERSION = 1;

const FORMATS = ["json", "rss"] as const;
const WORKPLACES = ["remote", "hybrid", "onsite"];
type Conversion = "text" | "html" | "date" | "unix_seconds" | "number";

/** Where a value comes from. The parts are applied in this order. */
export interface ValueRule {
  /** The item's field, in JSON "company.name" for one inside another. Without it, only the default is used. */
  from?: string;
  /** Only the part before, or after, the first of these. Unknown when the text doesn't hold it. */
  before?: string;
  after?: string;
  /** text when left out. */
  as?: Conversion;
  /** Other words for the site's values. A value that isn't listed is unknown. */
  map?: Record<string, string>;
  /** Used when the value is unknown. The link may name {id}, the text also {title} and {company}. */
  default?: string;
}

export interface JobRules {
  id: ValueRule;
  title: ValueRule;
  company: ValueRule;
  location?: ValueRule;
  url?: ValueRule;
  postedAt?: ValueRule;
  description?: ValueRule;
  workplace?: ValueRule;
  salaryMin?: ValueRule;
  salaryMax?: ValueRule;
  /** These two only count for a job that gives an amount. */
  salaryCurrency?: ValueRule;
  /** Where the site gives one that isn't known, such as an hour, the pay is left out. */
  salaryPeriod?: ValueRule;
}

export interface ListDefinition {
  name: string;
  /** May hold {page}, and {tag} for a list per tag of the plan. */
  url: string;
  firstPage?: number;
  maxPages?: number;
  /** With {tag}: how many tags are read at most. */
  maxTags?: number;
  /** With {tag}: the site's own word for each tag of the plan. Other tags aren't asked for. Without it, every tag is sent as it is. */
  tags?: Record<string, string>;
}

/** One job by its id, for a site that leaves the text out of some lists. Such a job is opened only when it looks promising. */
export interface PageDefinition {
  /** Holds {id}, the site's own id of the job. */
  url: string;
  /** The field that holds the job, when the answer isn't the job itself. */
  item?: string;
}

export interface SiteDefinition {
  schemaVersion: typeof DEFINITION_VERSION;
  id: string;
  name: string;
  homepage: string;
  /** Where the site allows this use, and when that was last looked at. */
  terms: { url: string; checkedOn: string };
  /** No countries, languages or fields means all of them. */
  covers: { countries: string[]; remoteOnly: boolean; languages: string[]; fields: string[] };
  /** Why it is worth searching, and what is shown instead while it is off. */
  reason: string;
  offReason?: string;
  format: (typeof FORMATS)[number];
  lists: ListDefinition[];
  /** The site's other addresses. Its lists may redirect there, and its jobs may link there. */
  hosts?: string[];
  /** JSON only: the field that holds the jobs. Empty when the answer itself is the list. */
  items?: string;
  /** JSON only. Without it, every list has to hold the texts. */
  page?: PageDefinition;
  idPrefix: string;
  /** Older jobs are left out. Jobs without a date stay. */
  maxAgeDays: number;
  job: JobRules;
}

export class DefinitionError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join("\n"));
    this.name = "DefinitionError";
  }
}

/** What each field of a job can be. The first is used when the rule doesn't say. */
const JOB_FIELDS: Record<keyof JobRules, { as: Conversion[]; required?: boolean; oneOf?: string[]; names?: string[] }> = {
  id: { as: ["text"], required: true },
  title: { as: ["text"], required: true },
  company: { as: ["text"], required: true },
  location: { as: ["text"] },
  url: { as: ["text"], names: ["id"] },
  postedAt: { as: ["date", "unix_seconds"] },
  description: { as: ["text", "html"], names: ["id", "title", "company"] },
  workplace: { as: ["text"], oneOf: WORKPLACES },
  salaryMin: { as: ["number"] },
  salaryMax: { as: ["number"] },
  salaryCurrency: { as: ["text"] },
  salaryPeriod: { as: ["text"], oneOf: ["month", "year"] },
};

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isCount = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max;
const PUBLIC_HOST = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const placeholders = (text: string) => [...text.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]);

/** Everything wrong with a description, in plain words. Empty when it can be used. */
export function definitionProblems(raw: unknown): string[] {
  if (!isObject(raw)) return ["A description must be a JSON object."];
  const problems: string[] = [];
  const say = (where: string, what: string) => void problems.push(`${where}: ${what}`);

  const onlyKnown = (value: Raw, where: string, known: string[]) => {
    for (const key of Object.keys(value)) if (!known.includes(key)) say(where ? `${where}.${key}` : key, "isn't a known field");
  };
  const text = (value: unknown, where: string) => {
    if (!isText(value)) say(where, "must be a text");
  };
  const list = (value: unknown, where: string, item: RegExp, example: string) => {
    if (!Array.isArray(value)) say(where, "must be a list");
    else for (const v of value) if (typeof v !== "string" || !item.test(v)) say(where, `${JSON.stringify(v)} isn't right, for example ${example}`);
  };
  const link = (value: unknown, where: string) => {
    let url: URL | null = null;
    try {
      url = new URL(String(value));
    } catch {}
    if (!isText(value) || !url) return say(where, "must be a full address");
    if (url.protocol !== "https:") say(where, "must start with https://");
    else if (!PUBLIC_HOST.test(url.hostname) || url.port || url.username || url.password) say(where, "must be on a public site, without a port or a login");
  };

  onlyKnown(raw, "", ["schemaVersion", "id", "name", "homepage", "terms", "covers", "reason", "offReason", "format", "lists", "hosts", "items", "page", "idPrefix", "maxAgeDays", "job"]);
  if (raw.schemaVersion !== DEFINITION_VERSION) say("schemaVersion", `must be ${DEFINITION_VERSION}`);
  if (typeof raw.id !== "string" || !/^[a-z][a-z0-9_]*$/.test(raw.id)) say("id", "must be small letters, digits and _");
  text(raw.name, "name");
  link(raw.homepage, "homepage");
  text(raw.reason, "reason");
  if (raw.offReason !== undefined) text(raw.offReason, "offReason");
  if (!FORMATS.includes(raw.format as never)) say("format", `must be ${FORMATS.join(" or ")}`);
  if (raw.hosts !== undefined) list(raw.hosts, "hosts", PUBLIC_HOST, '"www.example.com"');
  if (raw.format === "rss") {
    if (raw.items !== undefined) say("items", "isn't used with rss, where every item is a job");
  } else if (typeof raw.items !== "string") say("items", "must name the field that holds the jobs, or be empty when the answer is the list");
  if (raw.page !== undefined) {
    if (raw.format === "rss") say("page", "isn't used with rss");
    if (!isObject(raw.page)) say("page", "must say where one job is");
    else {
      onlyKnown(raw.page, "page", ["url", "item"]);
      link(raw.page.url, "page.url");
      if (placeholders(String(raw.page.url)).join() !== "id") say("page.url", "must hold {id} once, and nothing else in { }");
      if (/^https:\/\/[^/?#]*[{}]/.test(String(raw.page.url))) say("page.url", "{id} can't be part of the host");
      if (raw.page.item !== undefined) text(raw.page.item, "page.item");
    }
  }
  if (typeof raw.idPrefix !== "string" || !/^[a-z0-9]+_$/.test(raw.idPrefix)) say("idPrefix", 'must be small letters or digits and end with _, for example "example_"');
  if (!isCount(raw.maxAgeDays, 365)) say("maxAgeDays", "must be a whole number from 1 to 365");

  if (!isObject(raw.terms)) say("terms", "must say where the site allows this use");
  else {
    onlyKnown(raw.terms, "terms", ["url", "checkedOn"]);
    link(raw.terms.url, "terms.url");
    const day = raw.terms.checkedOn;
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) say("terms.checkedOn", "must be a date like 2026-12-31");
  }

  if (!isObject(raw.covers)) say("covers", "must say which countries, languages and fields the site has jobs for");
  else {
    onlyKnown(raw.covers, "covers", ["countries", "remoteOnly", "languages", "fields"]);
    list(raw.covers.countries, "covers.countries", /^[A-Z]{2}$/, '"DE"');
    list(raw.covers.languages, "covers.languages", /^[a-z]{2}$/, '"de"');
    list(raw.covers.fields, "covers.fields", /\S/, '"healthcare"');
    if (typeof raw.covers.remoteOnly !== "boolean") say("covers.remoteOnly", "must be true or false");
  }

  if (!Array.isArray(raw.lists) || raw.lists.length === 0) say("lists", "must hold at least one list");
  else {
    const names = new Set<unknown>();
    raw.lists.forEach((entry: unknown, i) => {
      const where = `lists[${i}]`;
      if (!isObject(entry)) return say(where, "must be an object");
      onlyKnown(entry, where, ["name", "url", "firstPage", "maxPages", "maxTags", "tags"]);
      text(entry.name, `${where}.name`);
      if (names.has(entry.name)) say(`${where}.name`, "is used twice");
      names.add(entry.name);
      link(entry.url, `${where}.url`);
      const used = placeholders(String(entry.url));
      for (const name of used) if (name !== "page" && name !== "tag") say(`${where}.url`, `{${name}} isn't known, only {page} and {tag}`);
      if (/^https:\/\/[^/?#]*[{}]/.test(String(entry.url))) say(`${where}.url`, "{page} and {tag} can't be part of the host");
      if (used.includes("page")) {
        if (!isCount(entry.maxPages, 10)) say(`${where}.maxPages`, "must be a whole number from 1 to 10, because the address has {page}");
        if (entry.firstPage !== 0 && !isCount(entry.firstPage, 1)) say(`${where}.firstPage`, "must be 0 or 1, because the address has {page}");
      } else if (entry.maxPages !== undefined || entry.firstPage !== undefined) say(`${where}.url`, "needs {page} to read more than one page");
      if (used.includes("tag")) {
        if (!isCount(entry.maxTags, 20)) say(`${where}.maxTags`, "must be a whole number from 1 to 20, because the address has {tag}");
        if (entry.tags !== undefined && (!isObject(entry.tags) || !Object.values(entry.tags).every(isText))) say(`${where}.tags`, 'must be pairs of texts like { "frontend": "engineering" }');
      } else if (entry.maxTags !== undefined || entry.tags !== undefined) say(`${where}.url`, "needs {tag} to read a list per tag");
    });
  }

  if (!isObject(raw.job)) say("job", "must say which field is what");
  else {
    onlyKnown(raw.job, "job", Object.keys(JOB_FIELDS));
    for (const [name, field] of Object.entries(JOB_FIELDS)) {
      const where = `job.${name}`;
      const rule = raw.job[name];
      if (rule === undefined) {
        if (field.required) say(where, "is missing");
        continue;
      }
      if (!isObject(rule)) {
        say(where, 'must be a rule like { "from": "title" }');
        continue;
      }
      onlyKnown(rule, where, ["from", "before", "after", "as", "map", "default"]);
      for (const key of ["from", "default"]) if (rule[key] !== undefined) text(rule[key], `${where}.${key}`);
      for (const key of ["before", "after"]) if (rule[key] !== undefined && (typeof rule[key] !== "string" || !rule[key])) say(`${where}.${key}`, "must be a text");
      if (rule.from === undefined && (field.required || rule.default === undefined)) say(where, field.required ? 'needs "from"' : 'needs "from" or "default"');
      if (field.required && rule.default !== undefined) say(`${where}.default`, "isn't allowed: a job without it is left out");
      if (rule.as !== undefined && !field.as.includes(rule.as as Conversion)) say(`${where}.as`, `must be ${field.as.join(" or ")}`);
      const words: unknown[] = rule.default === undefined ? [] : [rule.default];
      if (rule.map !== undefined) {
        if (!isObject(rule.map) || !Object.values(rule.map).every(isText)) say(`${where}.map`, 'must be pairs of texts like { "true": "remote" }');
        else words.push(...Object.values(rule.map));
      }
      if (field.oneOf) for (const word of words) if (!field.oneOf.includes(word as string)) say(where, `${JSON.stringify(word)} must be ${field.oneOf.join(", ")}`);
      if ((field.as[0] === "number" || field.as[0] === "date") && words.length > 0) say(where, "can't have a map or a default");
      for (const used of placeholders(String(rule.default ?? ""))) {
        if (!field.names?.includes(used)) say(`${where}.default`, `{${used}} can't be used here`);
      }
    }
  }
  return problems;
}

/** The description, or a DefinitionError that lists everything wrong with it. */
export function parseDefinition(raw: unknown): SiteDefinition {
  const problems = definitionProblems(raw);
  if (problems.length > 0) throw new DefinitionError(problems);
  return raw as SiteDefinition;
}

/** How a field is converted when its rule doesn't say. */
export const conversionOf = (field: keyof JobRules, rule: ValueRule): Conversion => rule.as ?? JOB_FIELDS[field].as[0];
