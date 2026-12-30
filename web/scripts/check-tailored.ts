import "./load-env";
import fs from "fs";
import path from "path";
import { checkDraft } from "../src/lib/tailoring/check-draft";
import { addCite, factChecker, listClaims, listItems, listSkillClaims, readMaster, type Cites, type Claim, type TailoredContent } from "../src/lib/tailoring/fact-check";
import { loadCheckers, type Verdict } from "../src/lib/tailoring/fact-check/meaning";
import { draftResumeWithLLM } from "../src/lib/llm";
import { loadBaseResume, loadScoringSettings } from "../src/lib/scoring/score-one";
import type { Job, Resume } from "../src/types";
import { createSupabaseStaticClient } from "../src/utils/supabase/server";

/**
 * Looks for numbers and tools in tailored resumes that aren't on the main resume.
 *
 *   npm run check:tailored -- --saved [--limit 50]   resumes already saved. Free, and changes nothing.
 *   npm run check:tailored -- --job <id>[,<id>] [--model <name>]
 *       tailors these jobs with the AI, without saving anything. Two or three AI calls per job.
 *   npm run check:tailored -- --samples [--model <name>]     the same for a made-up nurse and accountant.
 *       Add --lines to see every new line next to the main resume lines behind it.
 *   npm run check:tailored -- --planted [file] [--model <name>]
 *       shows both meaning checkers true and subtly wrong lines, and says what each one gets right.
 *       One AI call per resume in the file for each checker. Without a file: a made-up nurse and accountant.
 */

function option(name: string): string | undefined {
  const args = process.argv.slice(2);
  const i = args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  return args[i].includes("=") ? args[i].slice(args[i].indexOf("=") + 1) : (args[i + 1] ?? "");
}

async function checkSaved() {
  const limit = Number(option("limit") || 50);
  if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit needs a whole number above 0.");
  const supabase = createSupabaseStaticClient();
  const master = await loadBaseResume(supabase);
  const { data, error } = await supabase
    .from("customized_resumes")
    .select("id, summary, skills, experience, projects, custom_sections, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not read the resumes: ${error.message}`);
  report(master, (data || []).map((r) => ({ label: `${r.created_at?.slice(0, 10)} ${r.id}`, resume: r as unknown as Resume })));
}

type JobPost = Pick<Job, "job_title" | "company" | "description"> & { level?: string | null };

/** Tailors a few resumes at the same time and checks the results. Nothing is saved. */
async function tailorAll(work: { master: Resume; job: JobPost }[]) {
  const model = option("model") || undefined;
  const { dbSettings } = await loadScoringSettings(createSupabaseStaticClient());
  const checkers = loadCheckers(dbSettings ?? {}, { model });
  await Promise.all(
    work.map(async ({ master, job }) => {
      const start = Date.now();
      const label = `${job.job_title} at ${job.company}`;
      try {
        const target = { job_title: job.job_title, company: job.company, level: job.level ?? undefined, description: job.description || "" };
        const draft = await draftResumeWithLLM(master, target, null, { model });
        const written = Date.now();
        const resume = await checkDraft(master, draft, target, { checkers, model });
        const { checked_by, kept } = resume.curation_plan.fact_check!;
        // In one piece, because the resumes come in at the same time.
        const times = `written in ${((written - start) / 1000).toFixed(0)} s, checked by ${checked_by} in ${((Date.now() - written) / 1000).toFixed(0)} s`;
        console.log(
          [
            `\n##### ${label}: ${times}`,
            ...kept.map((k) => `  NOT USED [${k.where}] ${k.text}\n      ${k.reason}. ${k.original ? `Instead: ${k.original}` : "Left out."}`),
            ...(process.argv.includes("--lines") ? newLines(master, resume, draft.cites) : []),
          ].join("\n"),
        );
        report(master, [{ label, resume: resume as unknown as Resume }]);
      } catch (err) {
        console.warn(`\n##### ${label} failed: ${(err as Error).message}`);
      }
    }),
  );
}

function newLines(master: Resume, resume: TailoredContent, cites: Cites): string[] {
  const claims = listClaims(master, resume, cites);
  const count = listItems(master, resume).filter((i) => i.id.includes(".bullets.")).length;
  return [
    `  ${claims.length} new lines or sentences, ${count} bullets in all. Skills: ${resume.skills.join(", ")}`,
    ...claims.map((c) => `  [${c.itemId}] ${c.text}\n${c.sources.filter((l) => !l.id.endsWith(".about")).map((l) => `        ${l.id}: ${l.text}`).join("\n")}`),
  ];
}

async function checkJobs(ids: string[]) {
  const supabase = createSupabaseStaticClient();
  const master = await loadBaseResume(supabase);
  const { data, error } = await supabase.from("jobs").select("job_id, job_title, company, level, description").in("job_id", ids);
  if (error) throw new Error(`Could not read the jobs: ${error.message}`);
  const jobs = (data || []) as JobPost[];
  if (jobs.length < ids.length) console.warn(`Only ${jobs.length} of ${ids.length} jobs were found.`);
  // Links that are only for this run, e.g. --done-at project_4=job_4
  const from = readMaster(master);
  for (const link of (option("done-at") || "").split(",").filter(Boolean)) {
    const [project, job] = link.split("=").map((id) => Number(id.split("_")[1]) - 1);
    const at = from.master.experience[job];
    const found = master.projects.find((p) => p.name === from.master.projects[project].name);
    if (found) found.done_at = { company: at.company, job_title: at.job_title };
  }
  await tailorAll(jobs.map((job) => ({ master, job })));
}

const SAMPLES = path.join(__dirname, "fixtures/planted-errors.json");

async function checkSamples() {
  const sets = JSON.parse(fs.readFileSync(SAMPLES, "utf-8")) as (PlantedSet & { job: JobPost })[];
  await tailorAll(sets.map(({ master, job }) => ({ master: master!, job })));
}

function report(master: Resume, resumes: { label: string; resume: Resume }[]) {
  const check = factChecker(master);
  const total = { checked: 0, wrong: 0, clean: 0, number: 0, name: 0, moved: 0, skills: 0, withoutSource: 0 };
  for (const { label, resume } of resumes) {
    const result = check(resume);
    const wrongItems = new Set(result.problems.map((p) => p.itemId));
    total.checked += result.checked;
    total.wrong += wrongItems.size;
    total.withoutSource += result.withoutSource;
    total.skills += result.unknownSkills.length;
    if (wrongItems.size === 0 && result.unknownSkills.length === 0) total.clean++;
    console.log(`\n${label}: ${wrongItems.size} of ${result.checked} flagged`);
    for (const id of wrongItems) {
      const found = result.problems.filter((p) => p.itemId === id);
      console.log(`  [${found[0].where}] ${found[0].text}`);
      for (const p of found) {
        total[p.kind]++;
        if (p.foundIn) total.moved++;
        console.log(`      ${p.kind}: ${p.value}${p.foundIn ? ` (found in ${p.foundIn})` : ""}`);
      }
    }
    if (result.unknownSkills.length) console.log(`  Skills not on the main resume: ${result.unknownSkills.join(", ")}`);
  }
  console.log(`\n${resumes.length} resumes, ${total.clean} clean. ${total.wrong} of ${total.checked} pieces flagged.`);
  console.log(`Numbers ${total.number}, names ${total.name}, of which ${total.moved} belong to another job. Unknown skills ${total.skills}.`);
  if (total.withoutSource) console.log(`${total.withoutSource} pieces belong to a job or project that isn't on the main resume, so they weren't checked.`);
}

interface PlantedSet {
  name: string;
  /** Left out: the main resume in the database. */
  master?: Resume;
  /** Extra "done at" links, e.g. { "project_4": "job_4" }. */
  doneAt?: Record<string, string>;
  cases: { place: string; text: string; from?: string[]; /** What is wrong with it. Left out: the line is true. */ wrong?: string }[];
}

function toClaims(master: Resume, cases: PlantedSet["cases"]): Claim[] {
  const from = readMaster(master);
  return cases.map(({ place, text, from: ids }) => {
    if (place === "skills") {
      const [claim] = listSkillClaims(from, [text]);
      if (!claim) throw new Error(`The main resume names this skill, so it isn't checked: ${text}`);
      return claim;
    }
    const [kind, number] = place.split("_");
    const index = Number(number) - 1;
    const tailored = {
      summary: kind === "summary" ? text : "",
      skills: [],
      experience: kind === "job" ? [{ ...from.master.experience[index], bullets: [text], description: null }] : [],
      projects: kind === "project" ? [{ ...from.master.projects[index], bullets: [text], description: null }] : [],
      custom_sections: [],
    };
    const cites: Cites = {};
    addCite(cites, text, ids);
    const [claim] = listClaims(from, tailored, cites);
    if (!claim) throw new Error(`No claim to check in: ${text}`);
    return { ...claim, text };
  });
}

async function checkPlanted(file: string) {
  const sets = JSON.parse(fs.readFileSync(file || SAMPLES, "utf-8")) as PlantedSet[];
  const supabase = createSupabaseStaticClient();
  const { dbSettings } = await loadScoringSettings(supabase);
  const work: { cases: PlantedSet["cases"]; claims: Claim[] }[] = [];
  for (const set of sets) {
    const saved = set.master ?? (await loadBaseResume(supabase));
    const master = structuredClone(saved);
    for (const [project, job] of Object.entries(set.doneAt ?? {})) {
      const at = readMaster(saved).master.experience[Number(job.split("_")[1]) - 1];
      const name = readMaster(saved).master.projects[Number(project.split("_")[1]) - 1].name;
      for (const p of master.projects) if (p.name === name) p.done_at = { company: at.company, job_title: at.job_title };
    }
    work.push({ cases: set.cases, claims: toClaims(master, set.cases) });
  }

  // Both at the same time, each going through the resumes one by one.
  const results = await Promise.allSettled(
    loadCheckers(dbSettings ?? {}, { model: option("model") || undefined }).map(async (checker) => {
      const start = Date.now();
      const rows: { set: string; text: string; wrong?: string; verdict: Verdict }[] = [];
      for (const [i, { cases, claims }] of work.entries()) {
        const verdicts = await checker.check(claims);
        cases.forEach((c, j) => rows.push({ set: sets[i].name, ...c, verdict: verdicts[j] }));
      }
      return { id: checker.id, seconds: (Date.now() - start) / 1000, rows };
    }),
  );
  for (const result of results) {
    if (result.status === "rejected") {
      console.log(`\nA checker didn't work: ${(result.reason as Error).message}`);
      continue;
    }
    const { id, seconds, rows } = result.value;
    const wrong = rows.filter((r) => r.wrong);
    const right = rows.filter((r) => !r.wrong);
    console.log(`\n=== ${id}: ${work.length} calls, ${seconds.toFixed(1)} seconds`);
    console.log(`Errors caught: ${wrong.filter((r) => !r.verdict.ok).length} of ${wrong.length}. True lines rejected: ${right.filter((r) => !r.verdict.ok).length} of ${right.length}.`);
    for (const r of rows.filter((row) => Boolean(row.wrong) === row.verdict.ok)) {
      console.log(`  ${r.wrong ? "MISSED  " : "REJECTED"} ${r.verdict.sure.toFixed(2)} [${r.set}] ${r.text}${r.wrong ? ` (${r.wrong})` : r.verdict.added ? ` (it says: ${r.verdict.added})` : ""}`);
    }
    const at = (cut: number) => `${cut}: ${wrong.filter((r) => r.verdict.sure < cut).length}/${right.filter((r) => r.verdict.sure < cut).length}`;
    console.log(`By cut-off (caught/rejected): ${[0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95].map(at).join("  ")}`);
  }
}

async function main() {
  if (process.argv.includes("--samples")) return checkSamples();
  if (option("planted") !== undefined) return checkPlanted(option("planted")!.startsWith("--") ? "" : option("planted")!);
  const ids = (option("job") || "").split(",").map((id) => id.trim()).filter(Boolean);
  if (ids.length > 3) throw new Error("Check at most 3 jobs at a time.");
  if (ids.length) return checkJobs(ids);
  if (option("saved") !== undefined) return checkSaved();
  throw new Error("Use --saved for the resumes already saved, or --job <id> to try a job.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error((err as Error).message);
    process.exit(1);
  });
