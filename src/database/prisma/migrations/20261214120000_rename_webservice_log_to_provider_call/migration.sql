-- RenameEnum
ALTER TYPE "operations"."JobWebServiceStatus" RENAME TO "ProviderCallStatus";

-- RenameTable
ALTER TABLE "operations"."webservice_log" RENAME TO "provider_call";
ALTER TABLE "operations"."provider_call" RENAME CONSTRAINT "webservice_log_pkey" TO "provider_call_pkey";
ALTER SEQUENCE "operations"."webservice_log_id_seq" RENAME TO "provider_call_id_seq";

-- SplitName
ALTER TABLE "operations"."provider_call" RENAME COLUMN "webservice_name" TO "operation";
ALTER TABLE "operations"."provider_call" ADD COLUMN "provider" TEXT NOT NULL DEFAULT '';
UPDATE "operations"."provider_call" SET "provider" = split_part("operation", '.', 1), "operation" = substr("operation", strpos("operation", '.') + 1) WHERE strpos("operation", '.') > 0;
ALTER TABLE "operations"."provider_call" ALTER COLUMN "provider" DROP DEFAULT;

-- RenameIndex
ALTER INDEX "operations"."webservice_log_status_idx" RENAME TO "provider_call_status_idx";
ALTER INDEX "operations"."webservice_log_created_at_idx" RENAME TO "provider_call_created_at_idx";
DROP INDEX "operations"."webservice_log_webservice_name_status_idx";
CREATE INDEX "provider_call_provider_status_idx" ON "operations"."provider_call"("provider", "status");
