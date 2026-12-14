-- The languages of a file were never the provider's nor the service's: they
-- were a note of whoever uploaded it. They stay with the file as metadata,
-- under `languages`, or under `file.languages` when the file already has
-- metadata of that name.
UPDATE "file_manager"."file"
SET "metadata" = "metadata" || jsonb_build_object(CASE WHEN "metadata" ? 'languages' THEN 'file.languages' ELSE 'languages' END, array_to_string("languages", ','))
WHERE cardinality("languages") > 0;

-- DropColumn
ALTER TABLE "file_manager"."file" DROP COLUMN "languages";
