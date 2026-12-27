import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { openTestDb } from "@/lib/queue/test-db";
import { HONEST_JOB_DATA_SQL } from "./sql/honest-job-data";

let db: PGlite;
beforeAll(async () => void ({ db } = await openTestDb()), 60_000);
afterAll(() => db.close());

it("clears made-up LinkedIn dates and keeps the others, also the second time", async () => {
  await db.exec(`INSERT INTO jobs (job_id, provider, posted_at) VALUES
    ('real', 'linkedin', '2026-12-20T00:00:00Z'),
    ('invented', 'linkedin', '2026-12-20T09:14:31.123Z'),
    ('unknown', 'linkedin', NULL),
    ('other-site', 'ashby', '2026-12-20T09:14:31Z')`);
  for (let i = 0; i < 2; i++) {
    await db.exec(HONEST_JOB_DATA_SQL);
    const { rows } = await db.query<{ job_id: string }>("SELECT job_id FROM jobs WHERE posted_at IS NOT NULL ORDER BY job_id");
    expect(rows.map((r) => r.job_id)).toEqual(["other-site", "real"]);
  }
});
