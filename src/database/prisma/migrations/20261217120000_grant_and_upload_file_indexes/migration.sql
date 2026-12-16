-- Removing a file cascades to its read grants and its uploads, and neither table had an index on
-- "file_id": every file removed read the whole of "access_grant", which grows by a grant for every
-- read asked for. With 100 000 grants a removal took 14 ms instead of 1, and a synchronisation that
-- removes a page of files paid it once per file. Indexes only: nothing is changed or dropped.

-- CreateIndex
CREATE INDEX IF NOT EXISTS "access_grant_file_id_idx" ON "file_manager"."access_grant"("file_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "upload_file_id_idx" ON "file_manager"."upload"("file_id");
