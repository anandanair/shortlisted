import { describe, expect, it } from "vitest";
import arbeitnow from "./definitions/arbeitnow.json";
import { DefinitionError, definitionProblems, parseDefinition } from "./definition";

type Change = Record<string, unknown>;
const changed = (change: Change) => ({ ...arbeitnow, ...change });
const job = (change: Change) => changed({ job: { ...arbeitnow.job, ...change } });
const list = (change: Change) => changed({ lists: [{ ...arbeitnow.lists[0], ...change }] });

it("accepts a good description", () => {
  expect(definitionProblems(arbeitnow)).toEqual([]);
  expect(parseDefinition(arbeitnow).name).toBe("Arbeitnow");
});

describe("refuses, and says what is wrong", () => {
  const cases: [string, unknown, string][] = [
    ["no object", [], "A description must be a JSON object."],
    ["another version", changed({ schemaVersion: 2 }), "schemaVersion: must be 1"],
    ["an unknown field", changed({ script: "x" }), "script: isn't a known field"],
    ["a wrong id", changed({ id: "Arbeit Now" }), "id: must be small letters, digits and _"],
    ["no name", changed({ name: " " }), "name: must be a text"],
    ["no reason", changed({ reason: undefined }), "reason: must be a text"],
    ["no homepage", changed({ homepage: "arbeitnow" }), "homepage: must be a full address"],
    ["no terms", changed({ terms: undefined }), "terms: must say where the site allows this use"],
    ["a wrong date", changed({ terms: { ...arbeitnow.terms, checkedOn: "yesterday" } }), "terms.checkedOn: must be a date like 2026-12-31"],
    ["a wrong country", changed({ covers: { ...arbeitnow.covers, countries: ["Germany"] } }), 'covers.countries: "Germany" isn\'t right, for example "DE"'],
    ["no remoteOnly", changed({ covers: { ...arbeitnow.covers, remoteOnly: "no" } }), "covers.remoteOnly: must be true or false"],
    ["another format", changed({ format: "html" }), "format: must be"],
    ["a wrong host", changed({ hosts: ["localhost"] }), 'hosts: "localhost" isn\'t right'],
    ["no items", changed({ items: undefined }), "items: must name the field that holds the jobs"],
    ["items in a feed", changed({ format: "rss" }), "items: isn't used with rss"],
    ["a job page without {id}", changed({ page: { url: "https://www.arbeitnow.com/job" } }), "page.url: must hold {id} once"],
    ["a job page elsewhere", changed({ page: { url: "http://www.arbeitnow.com/{id}" } }), "page.url: must start with https://"],
    ["a job page with an id in the host", changed({ page: { url: "https://{id}.arbeitnow.com/" } }), "page.url: {id} can't be part of the host"],
    ["a job page that is a text", changed({ page: "https://www.arbeitnow.com/{id}" }), "page: must say where one job is"],
    ["a job page in a feed", changed({ format: "rss", items: undefined, page: { url: "https://www.arbeitnow.com/{id}" } }), "page: isn't used with rss"],
    ["a wrong prefix", changed({ idPrefix: "arbeitnow" }), "idPrefix: must be small letters or digits and end with _"],
    ["a wrong age", changed({ maxAgeDays: 0 }), "maxAgeDays: must be a whole number from 1 to 365"],
    ["no lists", changed({ lists: [] }), "lists: must hold at least one list"],
    ["two lists with one name", changed({ lists: [arbeitnow.lists[0], arbeitnow.lists[0]] }), "lists[1].name: is used twice"],
    ["http", list({ url: "http://www.arbeitnow.com/{page}" }), "lists[0].url: must start with https://"],
    ["a private address", list({ url: "https://127.0.0.1/{page}" }), "lists[0].url: must be on a public site"],
    ["a port", list({ url: "https://www.arbeitnow.com:8443/{page}" }), "lists[0].url: must be on a public site"],
    ["an unknown placeholder", list({ url: "https://www.arbeitnow.com/{page}/{city}" }), "lists[0].url: {city} isn't known"],
    ["a placeholder in the host", list({ url: "https://{tag}.arbeitnow.com/{page}" }), "lists[0].url:"],
    ["too many pages", list({ maxPages: 500 }), "lists[0].maxPages: must be a whole number from 1 to 10"],
    ["pages without {page}", list({ url: "https://www.arbeitnow.com/api" }), "lists[0].url: needs {page}"],
    ["site words without {tag}", list({ tags: { dev: "engineering" } }), "lists[0].url: needs {tag}"],
    ["site words that aren't texts", list({ url: "https://www.arbeitnow.com/{page}?t={tag}", maxTags: 2, tags: { dev: 1 } }), "lists[0].tags: must be pairs of texts"],
    ["tags without a limit", list({ url: "https://www.arbeitnow.com/{page}?t={tag}" }), "lists[0].maxTags: must be a whole number from 1 to 20"],
    ["a limit without tags", list({ maxTags: 3 }), "lists[0].url: needs {tag}"],
    ["no title", job({ title: undefined }), "job.title: is missing"],
    ["a made-up title", job({ title: { from: "title", default: "Job" } }), "job.title.default: isn't allowed"],
    ["a rule that is a text", job({ url: "url" }), 'job.url: must be a rule like { "from": "title" }'],
    ["an empty rule", job({ url: {} }), 'job.url: needs "from" or "default"'],
    ["a pattern", job({ url: { from: "url", pattern: ".*" } }), "job.url.pattern: isn't a known field"],
    ["an unknown job field", job({ benefits: { from: "x" } }), "job.benefits: isn't a known field"],
    ["a wrong conversion", job({ postedAt: { from: "created_at", as: "number" } }), "job.postedAt.as: must be date or unix_seconds"],
    ["an empty separator", job({ url: { from: "url", after: "" } }), "job.url.after: must be a text"],
    ["a wrong map", job({ workplace: { from: "remote", map: { true: 1 } } }), "job.workplace.map: must be pairs of texts"],
    ["an unknown work mode", job({ workplace: { from: "remote", map: { true: "home" } } }), 'job.workplace: "home" must be remote, hybrid, onsite'],
    ["a made-up salary", job({ salaryMin: { default: "50000" } }), "job.salaryMin: can't have a map or a default"],
    ["a placeholder that isn't known", job({ url: { default: "https://x.example/{slug}" } }), "job.url.default: {slug} can't be used here"],
    ["a placeholder in the wrong place", job({ location: { default: "{title}" } }), "job.location.default: {title} can't be used here"],
  ];
  it.each(cases)("%s", (_, raw, message) => {
    expect(definitionProblems(raw).join("\n")).toContain(message);
    expect(() => parseDefinition(raw)).toThrow(DefinitionError);
  });

  it("everything at once", () => {
    expect(definitionProblems(changed({ id: 1, name: "", format: "xml" }))).toHaveLength(3);
  });
});
