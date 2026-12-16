-- Clear statuses of files, tasks and attachments, the bookkeeping the audit
-- fixes need, and the indexes of the lists and the scheduler. Nothing is
-- dropped: pending is renamed, never recreated, so rows and readers keep their
-- values, and every new column is nullable or has a default.

-- AlterEnum
ALTER TYPE "file_manager"."FileStatus" RENAME VALUE 'pending' TO 'pending_upload';
ALTER TYPE "file_manager"."FileStatus" ADD VALUE IF NOT EXISTS 'processing' AFTER 'pending_upload';
ALTER TYPE "file_manager"."FileStatus" ADD VALUE IF NOT EXISTS 'failed' AFTER 'available';
ALTER TYPE "file_manager"."FileStatus" ADD VALUE IF NOT EXISTS 'expired' AFTER 'failed';
ALTER TYPE "file_manager"."TaskStatus" ADD VALUE IF NOT EXISTS 'cancelled';

-- CreateEnum
CREATE TYPE "file_manager"."AttachmentContentState" AS ENUM ('unknown', 'known');
CREATE TYPE "file_manager"."TaskOutcome" AS ENUM ('clean', 'partial', 'withheld');

-- AlterTable
ALTER TABLE "file_manager"."library" ADD COLUMN "last_sync_at" TIMESTAMPTZ(3);

ALTER TABLE "file_manager"."file" ADD COLUMN "expires_at" TIMESTAMPTZ(3),
ADD COLUMN "failure_reason" VARCHAR(60),
ADD COLUMN "renditions" JSONB,
ADD COLUMN "renditions_at" TIMESTAMPTZ(3),
ADD COLUMN "sync_generation" UUID,
ALTER COLUMN "status" SET DEFAULT 'pending_upload';

ALTER TABLE "file_manager"."attachment" ADD COLUMN "content_state" "file_manager"."AttachmentContentState" NOT NULL DEFAULT 'known';

ALTER TABLE "file_manager"."upload" ADD COLUMN "claimed_at" TIMESTAMPTZ(3);

ALTER TABLE "file_manager"."task" ADD COLUMN "failure_reason" VARCHAR(60),
ADD COLUMN "outcome" "file_manager"."TaskOutcome",
ADD COLUMN "parts" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "requester_access" JSONB,
ADD COLUMN "started_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "operations"."order_answer" (
    "order_uuid" UUID NOT NULL,
    "answer_uuid" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_answer_pkey" PRIMARY KEY ("order_uuid")
);

CREATE TABLE "operations"."notice_rejection" (
    "id" BIGSERIAL NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "external_id" VARCHAR(255) NOT NULL,
    "address" VARCHAR(64) NOT NULL,
    "window_start" TIMESTAMPTZ(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "last_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notice_rejection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "operations"."scheduled_run" (
    "name" VARCHAR(80) NOT NULL,
    "last_run_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "scheduled_run_pkey" PRIMARY KEY ("name")
);

-- CreateIndex
CREATE INDEX "order_answer_created_at_idx" ON "operations"."order_answer"("created_at");
CREATE INDEX "notice_rejection_window_start_idx" ON "operations"."notice_rejection"("window_start");
CREATE UNIQUE INDEX "notice_rejection_provider_external_id_address_window_start_key" ON "operations"."notice_rejection"("provider", "external_id", "address", "window_start");
CREATE INDEX "library_provider_last_sync_at_idx" ON "file_manager"."library"("provider", "last_sync_at");
CREATE INDEX "file_status_expires_at_idx" ON "file_manager"."file"("status", "expires_at");

-- The search by name matches any part of it, whatever the case: a trigram
-- index serves it. The extension lives in the schema of the service, never in
-- public, unless the database already has it in another schema. A user that may
-- not create the extension, or a server without it, does not fail the deploy:
-- the index is skipped with a notice, and the service then matches names by
-- their start, which needs no index (see FileNameSearch).
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA "file_manager";
EXCEPTION WHEN insufficient_privilege OR feature_not_supported OR undefined_file THEN
    RAISE NOTICE 'pg_trgm could not be created (%): the trigram index of file names is skipped and names are matched by their start', SQLERRM;
END $$;

DO $$
DECLARE
    extension_schema text;
BEGIN
    SELECT "namespace"."nspname" INTO extension_schema
    FROM "pg_catalog"."pg_extension" AS "extension"
    JOIN "pg_catalog"."pg_namespace" AS "namespace" ON "namespace"."oid" = "extension"."extnamespace"
    WHERE "extension"."extname" = 'pg_trgm';

    IF extension_schema IS NULL THEN
        RAISE NOTICE 'pg_trgm is not installed: the trigram index of file names is skipped';
    ELSE
        EXECUTE format('CREATE INDEX IF NOT EXISTS "file_name_idx" ON "file_manager"."file" USING GIN ("name" %I.gin_trgm_ops)', extension_schema);
    END IF;
END $$;

-- Backfill: what the service did not write it does not know; a pending upload
-- is waited for 48 hours from its creation, the default of
-- UPLOAD_VERIFICATION_MAX_HOURS; the scheduler starts from the last
-- synchronisation each library had.
UPDATE "file_manager"."attachment" SET "content_state" = 'unknown' WHERE "sha256" IS NULL;
UPDATE "file_manager"."file" SET "expires_at" = "created_at" + interval '48 hours' WHERE "status" = 'pending_upload';
UPDATE "file_manager"."library" AS "library"
SET "last_sync_at" = "last"."created_at"
FROM (
    SELECT "library_id", max("created_at") AS "created_at"
    FROM "file_manager"."task"
    WHERE "kind" = 'library_sync' AND "library_id" IS NOT NULL
    GROUP BY "library_id"
) AS "last"
WHERE "library"."id" = "last"."library_id";
