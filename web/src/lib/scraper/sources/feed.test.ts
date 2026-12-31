import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { definitionProblems, type SiteDefinition } from "./definition";
import { DEFINED_SITES, DEFINITIONS } from "./definitions";
import { feedSource } from "./feed";
import { readList } from "./reader";
import type { ScrapedJob } from "../types";

afterEach(() => void vi.unstubAllGlobals());
const NOW = Date.parse("2026-12-31T00:00:00Z");
const file = (name: string) => readFileSync(path.join(__dirname, name), "utf8");

async function read(definition: SiteDefinition, body: string): Promise<ScrapedJob[]> {
  vi.stubGlobal("fetch", async () => new Response(body));
  const jobs: ScrapedJob[] = [];
  const result = await readList(definition, { list: definition.lists[0] }, async (page) => (jobs.push(...page.jobs), false), NOW);
  expect(result).toEqual({ ok: true });
  return jobs;
}

it.each(DEFINED_SITES)("%s has a good description, under its own id", (id) => {
  expect(definitionProblems(DEFINITIONS[id])).toEqual([]);
  expect(DEFINITIONS[id].id).toBe(id);
});

it("lists every description in the folder", () => {
  const files = readdirSync(path.join(__dirname, "definitions")).filter((name) => name.endsWith(".json"));
  expect(files.sort()).toEqual(DEFINED_SITES.map((id) => `${id}.json`).sort());
});

it("refuses a description under another site's name", () => {
  expect(() => feedSource("remote_ok", { ...DEFINITIONS.remote_ok, id: "other" })).toThrow('"other" is listed as "remote_ok"');
});

// The expected jobs were saved from the hand-written code this description replaced.
it("RemoteOK gives exactly the jobs it gave before it was a description", async () => {
  expect(await read(DEFINITIONS.remote_ok, file("samples/remote-ok.json"))).toEqual(JSON.parse(file("samples/remote-ok.expected.json")));
});

it("RemoteOK: a job without a date stays on the list, without a date", async () => {
  const jobs = await read(DEFINITIONS.remote_ok, JSON.stringify([{ legal: "notice" }, { id: 1, position: "Nurse", company: "Acme" }]));
  expect(jobs).toMatchObject([{ job_id: "remoteok_1", posted_at: null }]);
});
