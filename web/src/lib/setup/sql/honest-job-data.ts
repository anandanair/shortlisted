/**
 * DDL for migration 20261227_01_honest_job_data (mirrored in supabase_setup/init.sql).
 * Idempotent and PGlite-safe: re-running it changes nothing.
 */
export const HONEST_JOB_DATA_SQL = `-- 1. A company counts as the same one however its name is spelled ("Acme Pte. Ltd." and "Acme").
--    The app works the key out (lib/scraper/company-key.ts). Rows without one use the plain name.
ALTER TABLE "public"."job_queue" ADD COLUMN IF NOT EXISTS "company_key" text;
COMMENT ON COLUMN "public"."job_queue"."company_key" IS 'The company name without legal forms, to find the same job under another spelling.';

DROP INDEX IF EXISTS "public"."idx_job_queue_same_job";
CREATE INDEX "idx_job_queue_same_job" ON "public"."job_queue" (COALESCE("company_key", lower(btrim("company"))), lower(btrim("title")));

CREATE OR REPLACE FUNCTION "public"."queue_add_listings"("p_source" text, "p_rows" jsonb, "p_repeat_days" integer DEFAULT 14) RETURNS json
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    r record;
    v_added text[] := '{}';
    v_seen text[] := '{}';
    v_repeats text[] := '{}';
BEGIN
    FOR r IN
        SELECT * FROM jsonb_to_recordset(p_rows) AS x(
            "listing_id" text, "title" text, "company" text, "company_key" text, "location" text, "url" text,
            "posted_at" timestamp with time zone, "search_word" text, "direction" text, "post" jsonb
        )
    LOOP
        UPDATE "public"."job_queue" q SET
            "last_seen_at" = now(),
            "search_words" = CASE
                WHEN r."search_word" IS NULL OR r."search_word" = ANY (q."search_words") THEN q."search_words"
                ELSE array_append(q."search_words", r."search_word")
            END,
            "direction" = COALESCE(r."direction", q."direction")
        WHERE q."source" = p_source AND q."listing_id" = r."listing_id";
        IF FOUND THEN
            v_seen := array_append(v_seen, r."listing_id");
            CONTINUE;
        END IF;

        IF EXISTS (
            SELECT 1 FROM "public"."job_queue" q
            WHERE COALESCE(q."company_key", lower(btrim(q."company"))) = COALESCE(r."company_key", lower(btrim(r."company")))
              AND lower(btrim(q."title")) = lower(btrim(r."title"))
              AND btrim(r."company") <> ''
              AND q."found_at" > now() - make_interval(days => p_repeat_days)
              AND q."status" NOT IN ('not_opened', 'closed', 'failed')
              -- A company's own page lists one job per place, so another place is another job.
              AND (p_source NOT IN ('greenhouse', 'lever', 'ashby') OR q."source" <> p_source
                   OR lower(btrim(COALESCE(q."location", ''))) = lower(btrim(COALESCE(r."location", ''))))
        ) THEN
            v_repeats := array_append(v_repeats, r."listing_id");
            CONTINUE;
        END IF;

        INSERT INTO "public"."job_queue" ("source", "listing_id", "title", "company", "company_key", "location", "url", "posted_at", "search_words", "direction", "post")
        VALUES (
            p_source, r."listing_id", r."title", r."company", r."company_key", r."location", r."url", r."posted_at",
            CASE WHEN r."search_word" IS NULL THEN '{}'::text[] ELSE ARRAY[r."search_word"] END,
            r."direction", NULLIF(r."post", 'null'::jsonb)
        )
        ON CONFLICT ("source", "listing_id") DO NOTHING;
        IF FOUND THEN
            v_added := array_append(v_added, r."listing_id");
        ELSE
            v_seen := array_append(v_seen, r."listing_id"); -- another computer added it just now
        END IF;
    END LOOP;
    RETURN json_build_object('added', v_added, 'seen', v_seen, 'repeats', v_repeats);
END;
$$;

REVOKE ALL ON FUNCTION "public"."queue_add_listings"("p_source" text, "p_rows" jsonb, "p_repeat_days" integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION "public"."queue_add_listings"("p_source" text, "p_rows" jsonb, "p_repeat_days" integer) TO service_role;

-- 2. LinkedIn only gives the day, so its real dates are at midnight UTC. Any other time was made
--    up when the date wasn't known.
UPDATE "public"."jobs" SET "posted_at" = NULL
WHERE "provider" = 'linkedin' AND "posted_at" IS NOT NULL AND ("posted_at" AT TIME ZONE 'UTC')::time <> '00:00';`;
