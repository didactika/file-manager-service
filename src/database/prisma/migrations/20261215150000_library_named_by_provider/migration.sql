-- A library is named outside by its provider and by what identifies it there,
-- which were already unique together. The key that named it before is no
-- longer read by anything and goes with its index.

-- DropIndex
DROP INDEX "file_manager"."library_key_key";

-- AlterTable
ALTER TABLE "file_manager"."library" DROP COLUMN "key";
