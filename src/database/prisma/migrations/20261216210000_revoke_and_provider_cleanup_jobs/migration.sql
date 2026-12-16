-- The order revoke_read_grant, and the jobs that remove at a provider what no
-- file owns: what a creation that never finished reserved, and the content of a
-- file deleted here whose removal at the provider failed. Nothing is dropped:
-- three values are added to the enum of the jobs and one nullable column to the
-- grants.

-- AlterEnum
ALTER TYPE "operations"."ProcessType" ADD VALUE IF NOT EXISTS 'REVOKE_READ_GRANT';
ALTER TYPE "operations"."ProcessType" ADD VALUE IF NOT EXISTS 'PROVIDER_ORPHAN_CLEANUP';
ALTER TYPE "operations"."ProcessType" ADD VALUE IF NOT EXISTS 'PROVIDER_OBJECT_DELETION';

-- The requester whose order issued a grant: only an order of the same requester,
-- signed by the same key, revokes it through the bus. Grants issued before this
-- column existed have none, and are revoked through the API or left to expire.
-- AlterTable
ALTER TABLE "file_manager"."access_grant" ADD COLUMN IF NOT EXISTS "requester" VARCHAR(64);
