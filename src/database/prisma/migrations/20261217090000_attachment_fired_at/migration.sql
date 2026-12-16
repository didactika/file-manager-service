-- When the write an attachment holds was asked for: the fired_at of the order
-- store_attachment that wrote it, or the moment the API wrote it. An order
-- asked for before it does not replace it, whatever order the orders arrive
-- in. Nothing is dropped: one nullable column is added, and attachments written
-- before it existed have none, so the first order after it replaces them as
-- before.

-- AlterTable
ALTER TABLE "file_manager"."attachment" ADD COLUMN IF NOT EXISTS "fired_at" TIMESTAMPTZ(3);
