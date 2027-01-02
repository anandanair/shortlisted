import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, it } from "vitest";
import { openTestDb } from "@/lib/queue/test-db";
import { countOtherSites } from "./queries";

let db: PGlite;
let supabase: SupabaseClient;
beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);
afterAll(() => db.close());

it("counts the active jobs of sites the database function doesn't know", async () => {
  await db.exec(`INSERT INTO jobs (job_id, company, job_title, provider, is_active, job_state) VALUES
    ('arbeitnow_1', 'A', 'Nurse', 'arbeitnow', true, 'new'), ('arbeitnow_2', 'B', 'Cook', 'arbeitnow', true, 'new'),
    ('arbeitnow_3', 'C', 'Baker', 'arbeitnow', false, 'new'), ('arbeitnow_4', 'D', 'Driver', 'arbeitnow', true, 'expired'), ('1', 'E', 'Clerk', 'linkedin', true, 'new')`);
  expect(await countOtherSites(supabase)).toEqual({ arbeitnow: 2, fresh_remote_roles: 0 });
});
