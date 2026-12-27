import "./load-env";
import { factChecker } from "../src/lib/tailoring/fact-check";
import { customizeResumeWithLLM } from "../src/lib/llm";
import { loadBaseResume } from "../src/lib/scoring/score-one";
import type { Job, Resume } from "../src/types";
import { createSupabaseStaticClient } from "../src/utils/supabase/server";

/**
 * Looks for numbers and tools in tailored resumes that aren't on the main resume.
 *
 *   npm run check:tailored -- --saved [--limit 50]   resumes already saved. Free, and changes nothing.
 *   npm run check:tailored -- --job <id>[,<id>] [--model <name>]
 *       tailors these jobs with the AI, without saving anything. Two or three AI calls per job.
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

/** Tailors a few jobs at the same time and checks the results. Nothing is saved. */
async function checkJobs(ids: string[]) {
  const supabase = createSupabaseStaticClient();
  const master = await loadBaseResume(supabase);
  const { data, error } = await supabase.from("jobs").select("job_id, job_title, company, level, description").in("job_id", ids);
  if (error) throw new Error(`Could not read the jobs: ${error.message}`);
  const jobs = (data || []) as Pick<Job, "job_id" | "job_title" | "company" | "level" | "description">[];
  if (jobs.length < ids.length) console.warn(`Only ${jobs.length} of ${ids.length} jobs were found.`);
  const model = option("model") || undefined;

  const results = await Promise.allSettled(
    jobs.map(async (job) => ({
      label: `${job.job_title} at ${job.company}`,
      resume: (await customizeResumeWithLLM(
        master,
        { job_title: job.job_title, company: job.company, level: job.level ?? undefined, description: job.description || "" },
        null,
        { model },
      )) as unknown as Resume,
    })),
  );
  results.forEach((r, i) => r.status === "rejected" && console.warn(`${jobs[i].job_title} failed: ${(r.reason as Error).message}`));
  report(master, results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])));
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

async function main() {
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
