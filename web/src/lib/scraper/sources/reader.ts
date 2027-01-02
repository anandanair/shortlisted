import * as cheerio from "cheerio";
import { readTextCapped } from "@/lib/net/safe-fetch";
import { convertHtmlToMarkdown, unescapeHtml } from "../html-to-markdown";
import type { ScrapedJob } from "../types";
import { conversionOf, type JobRules, type ListDefinition, type SiteDefinition, type ValueRule } from "./definition";
import { isBadJob } from "./health";

/** Reads the lists and single jobs of a site that is described as data (definition.ts). */

export const USER_AGENT = "Shortlisted/2.0 (Open Source Job Discovery Engine)";
const TIMEOUT_MS = 20_000;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const PAGE_PAUSE_MS = 2_500;
const DAY_MS = 86_400_000;

const ACCEPT = { json: "application/json", rss: "application/rss+xml, application/xml, text/xml" };

/** refused: it doesn't want us, or not so often. not_found: the address is gone. no_answer: too slow or broken. unexpected: not what the description says. */
export type ListFailure = "refused" | "not_found" | "no_answer" | "unexpected";
export type ListResult = { ok: true } | { ok: false; failure: ListFailure; detail: string };

export interface ListPage {
  jobs: ScrapedJob[];
  /** Everything on the page, with what was left out: no title or company, or too old. */
  items: number;
  /** Items that show the site changed (health.ts). */
  bad: number;
}

class ListError extends Error {
  constructor(
    readonly failure: ListFailure,
    message: string
  ) {
    super(message);
  }
}

export const failureOf = (status: number): ListFailure =>
  status === 404 || status === 410 ? "not_found" : status === 401 || status === 403 || status === 429 ? "refused" : status >= 500 ? "no_answer" : "unexpected";

/** Only https, and only the hosts the description names. */
function checkUrl(url: URL, definition: SiteDefinition): void {
  const hosts = [...[...definition.lists, ...(definition.page ? [definition.page] : [])].map(({ url }) => new URL(url).hostname), ...(definition.hosts ?? [])];
  if (url.protocol !== "https:" || url.port || !hosts.includes(url.hostname)) throw new ListError("unexpected", `It sent us to ${url.origin}`);
}

async function fetchText(address: string, definition: SiteDefinition): Promise<string> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    checkUrl(url, definition);
    let res: Response;
    try {
      res = await fetch(url.href, { headers: { "User-Agent": USER_AGENT, Accept: ACCEPT[definition.format] }, redirect: "manual", signal });
    } catch (err) {
      throw new ListError("no_answer", (err as Error).message);
    }
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (next && URL.canParse(next, url)) {
      await res.body?.cancel().catch(() => {});
      url = new URL(next, url);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new ListError(failureOf(res.status), `HTTP ${res.status}`);
    }
    try {
      return await readTextCapped(res, MAX_BYTES);
    } catch (err) {
      throw new ListError((err as Error).name === "UnsafeUrlError" ? "unexpected" : "no_answer", (err as Error).message);
    }
  }
  throw new ListError("unexpected", "Too many redirects");
}

/** Gives the value of one of the item's fields. */
type Item = (field: string) => unknown;

/** "company.name" inside `value`. */
const inside = (value: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((v, key) => (typeof v === "object" && v !== null && Object.hasOwn(v, key) ? (v as Record<string, unknown>)[key] : undefined), value);

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new ListError("unexpected", "The answer isn't JSON");
  }
}

function jsonItems(body: string, definition: SiteDefinition): Item[] {
  const data = parseJson(body);
  const items = definition.items ? inside(data, definition.items) : data;
  if (!Array.isArray(items)) throw new ListError("unexpected", "The answer has no list of jobs");
  return items.map((item) => (field) => inside(item, field));
}

/** A field is a child element of the item. Its text is decoded once, so HTML in it stays HTML. */
function rssItems(body: string): Item[] {
  const $ = cheerio.load(body, { xml: true });
  if ($("channel").length === 0) throw new ListError("unexpected", "The answer isn't an RSS feed");
  return $("channel > item")
    .toArray()
    .map((item) => (field) => {
      const child = item.children.find((node) => "name" in node && node.name === field);
      return child && $(child).text();
    });
}

function convert(text: string, as: ReturnType<typeof conversionOf>): string | number | null {
  switch (as) {
    case "text":
      return text;
    case "html":
      // Some sites send a few of their texts escaped. Those start with a tag; one in the middle is just text.
      return convertHtmlToMarkdown(/^&lt;[a-z]/i.test(text) ? unescapeHtml(text) : text) || null;
    case "number":
      return Number.isFinite(Number(text)) ? Number(text) : null;
    case "unix_seconds": {
      const date = new Date(Number(text) * 1000);
      return Number(text) > 0 && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
    }
    case "date":
      if (Number.isNaN(Date.parse(text))) return null;
      return /^\d{4}-\d{2}-\d{2}/.test(text) ? text : new Date(text).toISOString();
  }
}

/** The value a rule gives, or null when the site doesn't say. Never a guess. */
function valueOf(item: Item, field: keyof JobRules, rule: ValueRule | undefined): string | number | null {
  if (!rule) return null;
  const raw = rule.from === undefined ? null : item(rule.from);
  let text = typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean" ? String(raw).trim() : "";
  for (const [part, separator] of [["before", rule.before], ["after", rule.after]] as const) {
    if (separator === undefined) continue;
    const at = text.indexOf(separator);
    text = at < 0 ? "" : (part === "before" ? text.slice(0, at) : text.slice(at + separator.length)).trim();
  }
  let value = text ? convert(text, conversionOf(field, rule)) : null;
  if (rule.map && value !== null) value = Object.hasOwn(rule.map, String(value)) ? rule.map[String(value)] : null;
  return value ?? rule.default ?? null;
}

const isLink = (text: string) => URL.canParse(text) && /^https?:$/.test(new URL(text).protocol);

/** One job, or null when it has no id, title or company. */
function toJob(item: Item, definition: SiteDefinition): ScrapedJob | null {
  const rules = definition.job;
  const text = (field: keyof JobRules) => valueOf(item, field, rules[field]) as string | null;
  const number = (field: "salaryMin" | "salaryMax") => valueOf(item, field, rules[field]) as number | null;
  const [id, title, company] = [text("id"), text("title"), text("company")];
  if (!id || !title || !company) return null;

  const known: Record<string, string> = { id, title, company };
  const filled = (field: "url" | "description") => {
    const value = text(field);
    // Only the default holds placeholders. What the site says is never changed.
    return value !== null && value === rules[field]?.default ? value.replace(/\{(id|title|company)\}/g, (_, name: string) => known[name]) : value;
  };
  const url = filled("url");
  const [salaryMin, salaryMax] = [number("salaryMin"), number("salaryMax")];
  const period = text("salaryPeriod");
  // An amount without a period counts as a month's pay elsewhere, which would be wrong for an hour's.
  const unclear = rules.salaryPeriod !== undefined && !period;
  const paid = !unclear && Boolean(salaryMin || salaryMax);
  return {
    job_id: `${definition.idPrefix}${id}`,
    company,
    job_title: title,
    location: text("location"),
    level: "Not specified",
    provider: definition.id,
    description: filled("description"),
    posted_at: text("postedAt"),
    salary_min: unclear ? null : salaryMin,
    salary_max: unclear ? null : salaryMax,
    salary_currency: paid ? text("salaryCurrency") : null,
    salary_period: paid ? period : null,
    workplace_type: text("workplace") as ScrapedJob["workplace_type"],
    application_url: url && isLink(url) ? url : null,
  };
}

/** The jobs in one answer of the site. Throws a ListError when it isn't what the description says. */
function readPage(body: string, definition: SiteDefinition, now: number): ListPage {
  const items = definition.format === "rss" ? rssItems(body) : jsonItems(body, definition);
  const oldest = now - definition.maxAgeDays * DAY_MS;
  const ownHosts = [new URL(definition.homepage).hostname, ...(definition.hosts ?? [])];
  let bad = 0;
  const jobs = items.flatMap((item) => {
    let job: ScrapedJob | null = null;
    try {
      job = toJob(item, definition);
    } catch {} // one bad item never stops the others
    if (isBadJob(job, ownHosts)) bad++;
    return job && !(Date.parse(job.posted_at ?? "") < oldest) ? [job] : [];
  });
  return { jobs, items: items.length, bad };
}

/**
 * Reads one list page by page and hands each page to `onPage`, which says whether anything on it
 * was new. Stops at a page without anything new. Errors from `onPage` itself are passed on.
 */
export async function readList(
  definition: SiteDefinition,
  { list, tag }: { list: ListDefinition; tag?: string },
  onPage: (page: ListPage) => Promise<boolean>,
  now: number = Date.now()
): Promise<ListResult> {
  const first = list.firstPage ?? 1;
  for (let page = first; page < first + (list.maxPages ?? 1); page++) {
    if (page > first) await new Promise((resolve) => setTimeout(resolve, PAGE_PAUSE_MS));
    let read: ListPage;
    try {
      const values: Record<string, string> = { page: String(page), tag: encodeURIComponent(tag ?? "") };
      read = readPage(await fetchText(list.url.replace(/\{(page|tag)\}/g, (_, name: string) => values[name]), definition), definition, now);
    } catch (err) {
      if (!(err instanceof ListError)) throw err;
      console.warn(`[${definition.name}] The list "${tag ?? list.name}" couldn't be read: ${err.message}`);
      return { ok: false, failure: err.failure, detail: err.message };
    }
    if (!(await onPage(read))) break;
  }
  return { ok: true };
}

/** Reads one job by the id it has in the queue. Null when it can't be read. */
export async function readJob(definition: SiteDefinition, listingId: string, onGone: () => void): Promise<ScrapedJob | null> {
  if (!definition.page || !listingId.startsWith(definition.idPrefix)) return null;
  const { url, item } = definition.page;
  const id = encodeURIComponent(listingId.slice(definition.idPrefix.length));
  try {
    const data = parseJson(await fetchText(url.replace("{id}", () => id), definition));
    const found = (item && inside(data, item)) || data;
    const job = toJob((field) => inside(found, field), definition);
    if (job?.job_id !== listingId) throw new ListError("unexpected", "The answer isn't this job");
    return job;
  } catch (err) {
    if (!(err instanceof ListError)) throw err;
    if (err.failure === "not_found") onGone();
    else console.warn(`[${definition.name}] The job "${listingId}" couldn't be read: ${err.message}`);
    return null;
  }
}
