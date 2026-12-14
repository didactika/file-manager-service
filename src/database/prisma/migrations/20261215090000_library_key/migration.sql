-- AddColumn
ALTER TABLE "file_manager"."library" ADD COLUMN "key" VARCHAR(63);

-- A library registered before it had a key gets one from its name: lower case,
-- without accents, anything else turned into hyphens. Two libraries whose names
-- give the same key are told apart by a number, the oldest keeping the plain one.
DO $$
DECLARE
    one RECORD;
    base TEXT;
    candidate TEXT;
    suffix INTEGER;
BEGIN
    FOR one IN SELECT "id", "name" FROM "file_manager"."library" WHERE "key" IS NULL ORDER BY "id" LOOP
        base := trim(both '-' from regexp_replace(translate(lower(one."name"), 'áàâäãåéèêëíìîïóòôöõúùûüñç', 'aaaaaaeeeeiiiiooooouuuunc'), '[^a-z0-9]+', '-', 'g'));
        base := trim(both '-' from left(base, 56));

        IF length(base) < 2 THEN
            base := trim(both '-' from 'library-' || base);
        END IF;

        candidate := base;
        suffix := 1;

        WHILE EXISTS (SELECT 1 FROM "file_manager"."library" WHERE "key" = candidate) LOOP
            suffix := suffix + 1;
            candidate := base || '-' || suffix;
        END LOOP;

        UPDATE "file_manager"."library" SET "key" = candidate WHERE "id" = one."id";
    END LOOP;
END $$;

ALTER TABLE "file_manager"."library" ALTER COLUMN "key" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "library_key_key" ON "file_manager"."library"("key");
