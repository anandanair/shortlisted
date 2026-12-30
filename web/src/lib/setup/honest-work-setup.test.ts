import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { openTestDb } from "@/lib/queue/test-db";
import { HONEST_WORK_SETUP_SQL } from "./sql/honest-work-setup";

let db: PGlite;
beforeAll(async () => void ({ db } = await openTestDb()), 60_000);
afterAll(() => db.close());

it("labels jobs with what the post says, and drops the default, also the second time", async () => {
  // id, site, label until now, the post's answer (null: never checked), label after
  const cases = [
    ["default", "linkedin", "onsite", "unstated", null],
    ["guessed", "careers_future", "hybrid", "unstated", null],
    ["wrong", "linkedin", "onsite", "hybrid", "hybrid"],
    ["right", "careers_future", "onsite", "onsite", "onsite"],
    ["unchecked", "linkedin", "onsite", null, null],
    ["stated-by-site", "ashby", "remote", "unstated", "remote"],
    ["company-default", "lever", "onsite", "unstated", null],
    ["remote-board", "remote_ok", "remote", "unstated", "remote"],
    ["typed-in", "imported", "onsite", null, "onsite"],
  ] as const;
  for (const [id, site, label, answer] of cases) {
    await db.query("INSERT INTO jobs (job_id, provider, workplace_type) VALUES ($1, $2, $3)", [id, site, label]);
    if (answer === null) continue;
    await db.query("INSERT INTO job_queue (source, listing_id, title, answers, post) VALUES ($1, $2, 'Nurse', $3, $4)", [
      site, id, JSON.stringify({ setup: { kind: "choice", choice: answer, odds: {} } }), JSON.stringify({ description: "Care", workplace_type: label }),
    ]);
  }
  for (let i = 0; i < 2; i++) {
    await db.exec(HONEST_WORK_SETUP_SQL);
    const { rows } = await db.query<{ job_id: string; workplace_type: string | null }>("SELECT job_id, workplace_type FROM jobs");
    expect(Object.fromEntries(rows.map((r) => [r.job_id, r.workplace_type]))).toEqual(Object.fromEntries(cases.map(([id, , , , after]) => [id, after])));
  }
  const { rows } = await db.query("SELECT listing_id, post->>'description' AS text FROM job_queue WHERE post ? 'workplace_type'");
  expect(rows).toEqual([{ listing_id: "remote-board", text: "Care" }]);
});
