/**
 * Data fix for migration 20261230_01_honest_work_setup (mirrored in supabase_setup/init.sql).
 * Idempotent and PGlite-safe: re-running it changes nothing.
 */
export const HONEST_WORK_SETUP_SQL = `-- "Onsite" was written on every job whose text didn't hold the word "remote" or "hybrid", so it meant
-- "not stated". Jobs typed in by hand (provider 'imported') keep what the user chose.
-- 1. What the post says, where a visit has checked it. Company pages may have stated more than the text.
UPDATE "public"."jobs" j SET "workplace_type" = NULLIF(q."answers"->'setup'->>'choice', 'unstated')
FROM "public"."job_queue" q
WHERE q."source" = j."provider" AND q."listing_id" = j."job_id"
  AND (q."answers"->'setup'->>'choice' IN ('remote', 'hybrid', 'onsite') AND j."provider" IN ('linkedin', 'careers_future', 'greenhouse', 'lever', 'ashby')
       OR q."answers"->'setup'->>'choice' = 'unstated' AND j."provider" IN ('linkedin', 'careers_future'));

-- 2. No label for the other jobs that only got the default.
UPDATE "public"."jobs" j SET "workplace_type" = NULL
WHERE j."workplace_type" = 'onsite' AND j."provider" IN ('linkedin', 'careers_future', 'greenhouse', 'lever', 'ashby')
  AND NOT EXISTS (
      SELECT 1 FROM "public"."job_queue" q
      WHERE q."source" = j."provider" AND q."listing_id" = j."job_id" AND q."answers"->'setup'->>'choice' = 'onsite'
  );

-- 3. Texts that wait in the queue hold the same guess.
UPDATE "public"."job_queue" SET "post" = "post" - 'workplace_type'
WHERE "post"->>'workplace_type' IS NOT NULL AND "source" IN ('linkedin', 'careers_future', 'greenhouse', 'lever', 'ashby');`;
