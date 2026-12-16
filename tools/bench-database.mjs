/**
 * Seeds a database of its own with a production-sized library and times every
 * hot statement of the service with EXPLAIN (ANALYZE, BUFFERS): the lists of
 * files with their filters, the search by name, the cursor, the read of a
 * grant, the reads and writes of a synchronisation, the removal of a file,
 * the claims of the queue, the outbox and the retention.
 *
 * It empties the tables of the database it is given, so it refuses any database
 * whose name does not contain "bench". Run the migrations on it first.
 *
 *   BENCH_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/file_manager_bench \
 *   BENCH_FILES=50000 node tools/bench-database.mjs
 *
 * Every statement runs without the JIT compiler, as the service runs them;
 * BENCH_JIT=on times them with it. BENCH_RUNS (default 5) is how many times each statement is timed; the median
 * is printed. BENCH_SEED=false times the statements on what is already there,
 * BENCH_ONLY=<regular expression> times only the statements it matches and
 * BENCH_PLANS=true prints each plan.
 */
import pg from "pg";

const url = process.env.BENCH_DATABASE_URL ?? "";
const size = Number(process.env.BENCH_FILES ?? 2000);
const runs = Number(process.env.BENCH_RUNS ?? 5);

if (!/bench/.test(new URL(url || "postgresql://x/none").pathname)) {
    console.error("BENCH_DATABASE_URL must name a database whose name contains \"bench\": the tool empties it.");
    process.exit(1);
}

const client = new pg.Client({ connectionString: url, ...(process.env.BENCH_JIT === "on" ? {} : { options: "-c jit=off" }) });

await client.connect();

if (process.env.BENCH_SEED !== "false") {
    const started = Date.now();

    await client.query(`TRUNCATE "file_manager"."library", "file_manager"."task", "operations"."process_queue", "operations"."provider_call", "operations"."audit_log",
        "operations"."deleted_record", "operations"."order_answer", "resilientmq"."outbox_events", "resilientmq"."inbox_events", "resilientmq"."metric_events" RESTART IDENTITY CASCADE`);
    await client.query("SET session_replication_role = replica");
    await client.query(`INSERT INTO "file_manager"."library" ("provider", "external_id", "name", "settings", "created_at", "updated_at")
        VALUES ('bunny-stream', '100001', 'Videos', '{}', now(), now()), ('local', 'documents', 'Documents', '{}', now(), now())`);
    await client.query(`
        INSERT INTO "file_manager"."file" ("uuid", "library_id", "folder", "name", "media_type", "size_bytes", "duration_seconds", "status", "provider_ref", "provider_data",
            "metadata", "synced_at", "sync_generation", "renditions", "renditions_at", "created_at", "updated_at")
        SELECT md5('file' || i)::uuid, 1 + (i % 10 = 0)::int, 'course-' || (i % 50), 'Lesson ' || i || ' ' || (ARRAY['algebra','history','biology','marketing','statistics'])[1 + i % 5] || ' introduction',
               'video/mp4', 50000000, 600, CASE WHEN i % 100 = 0 THEN 'processing' ELSE 'available' END::"file_manager"."FileStatus", md5('ref' || i)::uuid::text,
               '{"status": 4, "mp4_fallback": true, "available_resolutions": ["240p", "360p", "720p"]}', '{}', now(), md5('generation')::uuid,
               '[{"key":"original","kind":"original","has_audio":true,"has_video":true,"size_bytes":50000000,"media_type":"video/mp4"},{"key":"play_240p","kind":"video","height":240,"has_audio":true,"has_video":true,"size_bytes":null,"media_type":"video/mp4"},{"key":"play_720p","kind":"video","height":720,"has_audio":true,"has_video":true,"size_bytes":null,"media_type":"video/mp4"}]',
               now(), now() - ((($1::int - i) * 60.0 / $1::int) || ' days')::interval, now()
        FROM generate_series(1, $1::int) AS i`, [size]);
    await client.query(`
        INSERT INTO "file_manager"."attachment" ("file_id", "kind", "key", "label", "language", "origin", "content_state", "sha256", "media_type", "size_bytes", "provider_ref", "updated_at")
        SELECT f."id", 'caption', a.key, a.label, a.language, a.origin::"file_manager"."AttachmentOrigin", 'known', repeat('b', 64), 'text/vtt', 8000, 'captions/' || a.key, now()
        FROM "file_manager"."file" f CROSS JOIN (VALUES ('es', 'Español', 'es', 'manual'), ('en-auto', 'English (auto)', 'en', 'generated'), ('fr-auto', 'Français (auto)', 'fr', 'generated')) AS a(key, label, language, origin)`);
    await client.query(`
        INSERT INTO "file_manager"."access_grant" ("uuid", "file_id", "rendition", "token_hash", "expires_at", "max_uses", "uses", "created_by", "requester", "created_at")
        SELECT md5('grant' || f."id" || g)::uuid, f."id", 'play_240p', md5('token' || f."id" || g) || md5('more' || f."id" || g), now() + ((g * 2 - 3) || ' days')::interval, NULL, 1, 'captioning-key', 'requester', now() - (g || ' days')::interval
        FROM "file_manager"."file" f CROSS JOIN generate_series(1, 2) AS g`);
    await client.query(`
        INSERT INTO "file_manager"."task" ("uuid", "kind", "status", "outcome", "library_id", "total", "done", "result", "parts", "created_by", "created_at", "started_at", "updated_at", "finished_at")
        SELECT md5('task' || i)::uuid, 'library_sync', 'completed', 'clean', 1, 2000, 2000, '{}', '{}', 'scheduler', now() - (i || ' hours')::interval, now() - (i || ' hours')::interval, now(), now() - (i || ' hours')::interval
        FROM generate_series(1, $1::int / 100) AS i`, [size]);
    await client.query(`
        INSERT INTO "operations"."process_queue" ("type", "status", "details", "priority", "attempts", "available_at", "created_at", "updated_at")
        SELECT (ARRAY['ISSUE_READ_GRANT','STORE_ATTACHMENT','READ_ATTACHMENT','LIBRARY_SYNC_PAGE'])[1 + i % 4]::"operations"."ProcessType",
               CASE WHEN i % 50 = 0 THEN 'PENDING' ELSE 'COMPLETED' END::"operations"."ProcessStatus", '{}', 50, 1, now(), now() - ((i % 20160) || ' minutes')::interval, now() - ((i % 20160) || ' minutes')::interval
        FROM generate_series(1, $1::int * 6) AS i`, [size]);
    await client.query(`
        INSERT INTO "resilientmq"."outbox_events" ("id", "namespace", "messageId", "type", "payloadJson", "routingKey", "propertiesJson", "status", "attempt", "publishedAt", "createdAt", "updatedAt")
        SELECT md5('out' || i), 'file-manager', md5('out-message' || i)::uuid::text, 'file-manager.read_grant_issued', '{}', 'file-manager.read_grant_issued', '{}',
               CASE WHEN i % 100 = 0 THEN 'PENDING_PUBLICATION' ELSE 'PUBLISHED' END, 1, now(), now() - ((i % 14400) || ' minutes')::interval, now()
        FROM generate_series(1, $1::int * 4) AS i`, [size]);
    await client.query(`
        INSERT INTO "resilientmq"."inbox_events" ("id", "namespace", "serviceId", "messageId", "type", "payloadJson", "status", "attempt", "createdAt", "updatedAt")
        SELECT md5('in' || i), 'file-manager', 'subscriber', md5('in-message' || i)::uuid::text, 'file-manager.issue_read_grant', '{}', 'DONE', 1, now() - ((i % 14400) || ' minutes')::interval, now()
        FROM generate_series(1, $1::int * 3) AS i`, [size]);
    await client.query(`
        INSERT INTO "operations"."deleted_record" ("model_name", "key", "deleted_at", "expires_at", "created_at")
        SELECT 'file', '1:' || md5('gone' || i)::uuid, now(), now() + CASE WHEN i % 2 = 0 THEN interval '1 day' ELSE interval '-1 day' END, now() FROM generate_series(1, $1::int / 10) AS i`, [size]);
    await client.query(`
        INSERT INTO "operations"."audit_log" ("subject", "action", "target", "target_uuid", "result", "created_at")
        SELECT 'grant', 'redeem_grant', 'grant', md5('grant' || i)::uuid, 'ok', now() - ((i % 525600) || ' minutes')::interval FROM generate_series(1, $1::int * 2) AS i`, [size]);
    await client.query("SET session_replication_role = origin");
    await client.query("VACUUM ANALYZE");
    console.log(`Seeded ${size} files in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

const page = (await client.query("SELECT array_agg(\"provider_ref\") AS refs FROM (SELECT \"provider_ref\" FROM \"file_manager\".\"file\" WHERE \"library_id\" = 1 ORDER BY \"id\" LIMIT 1000) AS page")).rows[0].refs;
const refs = `ARRAY[${page.map((ref) => `'${ref}'`).join(",")}]`;
const middle = (await client.query("SELECT \"created_at\", \"uuid\" FROM \"file_manager\".\"file\" WHERE \"library_id\" = 1 ORDER BY \"created_at\" DESC OFFSET $1 LIMIT 1", [Math.floor(size / 3)])).rows[0];
const token = (await client.query("SELECT \"token_hash\" FROM \"file_manager\".\"access_grant\" LIMIT 1")).rows[0].token_hash;
const one = (await client.query("SELECT \"id\", \"uuid\" FROM \"file_manager\".\"file\" WHERE \"library_id\" = 1 ORDER BY \"id\" DESC LIMIT 1")).rows[0];
const trigram = (await client.query("SELECT count(*) > 0 AS found FROM pg_indexes WHERE indexname = 'file_name_idx'")).rows[0].found;
const ordered = "ORDER BY \"created_at\" DESC, \"uuid\" DESC LIMIT 51";

const statements = {
    "files: first page": `SELECT * FROM "file_manager"."file" WHERE "library_id" = 1 ${ordered} OFFSET 0`,
    "files: count": "SELECT COUNT(*) FROM (SELECT \"id\" FROM \"file_manager\".\"file\" WHERE \"library_id\" = 1) AS sub",
    "files: page 100": `SELECT * FROM "file_manager"."file" WHERE "library_id" = 1 ${ordered} OFFSET 4950`,
    "files: cursor in the middle": `SELECT * FROM "file_manager"."file" WHERE "library_id" = 1 AND ("created_at" < '${middle.created_at.toISOString()}' OR ("created_at" = '${middle.created_at.toISOString()}' AND "uuid" < '${middle.uuid}')) ${ordered}`,
    "files: of a folder": `SELECT * FROM "file_manager"."file" WHERE "library_id" = 1 AND "folder" = 'course-7' ${ordered}`,
    "files: of a folder, count": "SELECT COUNT(*) FROM (SELECT \"id\" FROM \"file_manager\".\"file\" WHERE \"library_id\" = 1 AND \"folder\" = 'course-7') AS sub",
    "files: by status": `SELECT * FROM "file_manager"."file" WHERE "library_id" = 1 AND "status" = 'processing' ${ordered}`,
    "files: by status, count": "SELECT COUNT(*) FROM (SELECT \"id\" FROM \"file_manager\".\"file\" WHERE \"library_id\" = 1 AND \"status\" = 'processing') AS sub",
    [`files: q anywhere in the name (${trigram ? "pg_trgm" : "no pg_trgm"})`]: `SELECT * FROM "file_manager"."file" WHERE "library_id" = 1 AND ("name" ILIKE '%statistics intro%' OR "provider_ref" = 'statistics intro') ${ordered}`,
    [`files: q anywhere in the name, count (${trigram ? "pg_trgm" : "no pg_trgm"})`]: "SELECT COUNT(*) FROM (SELECT \"id\" FROM \"file_manager\".\"file\" WHERE \"library_id\" = 1 AND (\"name\" ILIKE '%statistics intro%' OR \"provider_ref\" = 'statistics intro')) AS sub",
    "files: q at the start of the name": `SELECT * FROM "file_manager"."file" WHERE "library_id" = 1 AND ("name" ILIKE 'lesson 1234%' OR "provider_ref" = 'lesson 1234') ${ordered}`,
    "files: attachments of a page": `SELECT * FROM "file_manager"."attachment" WHERE "file_id" IN (SELECT "id" FROM "file_manager"."file" WHERE "library_id" = 1 ${ordered})`,
    "files: one by uuid": `SELECT * FROM "file_manager"."file" WHERE "uuid" = '${one.uuid}'`,
    "grants: redeem by token": `SELECT * FROM "file_manager"."access_grant" WHERE "token_hash" = '${token}'`,
    "grants: count a use": `UPDATE "file_manager"."access_grant" SET "uses" = "uses" + 1 WHERE "token_hash" = '${token}' AND "revoked_at" IS NULL AND "expires_at" > now()`,
    "files: remove one (cascades to grants, uploads, attachments)": `DELETE FROM "file_manager"."file" WHERE "id" = ${one.id}`,
    "sync: files of a page with attachments": `SELECT * FROM "file_manager"."attachment" WHERE "file_id" IN (SELECT "id" FROM "file_manager"."file" WHERE "library_id" = 1 AND "provider_ref" = ANY(${refs}))`,
    "sync: deletion marks of a page": `SELECT * FROM "operations"."deleted_record" WHERE "model_name" = 'file' AND "key" = ANY(ARRAY(SELECT '1:' || r FROM unnest(${refs}) AS r)) AND "expires_at" > now()`,
    "sync: stamp a page with its generation": `UPDATE "file_manager"."file" SET "sync_generation" = gen_random_uuid(), "synced_at" = now() WHERE "library_id" = 1 AND "provider_ref" = ANY(${refs})`,
    "sync: renew the renditions of a page": `UPDATE "file_manager"."file" SET "renditions_at" = now() WHERE "library_id" = 1 AND "provider_ref" = ANY(${refs}) AND "status" = 'available'`,
    "sync: files not listed": "SELECT COUNT(*) FROM \"file_manager\".\"file\" WHERE \"library_id\" = 1 AND \"status\" <> 'pending_upload' AND (\"sync_generation\" IS NULL OR \"sync_generation\" <> '00000000-0000-0000-0000-000000000001')",
    "queue: claim every kind, joined to the picked set (before)": `WITH "candidates" AS MATERIALIZED (SELECT "picked"."id" FROM unnest('{ISSUE_READ_GRANT,STORE_ATTACHMENT,READ_ATTACHMENT,LIBRARY_SYNC_PAGE}'::"operations"."ProcessType"[], '{8,8,8,2}'::int[]) AS "kind"("type", "room")
        CROSS JOIN LATERAL (SELECT c."id" FROM "operations"."process_queue" c WHERE c."type" = "kind"."type" AND c."status" IN ('PENDING','RETRYING') AND c."available_at" <= NOW()
        ORDER BY c."priority", c."available_at", c."id" LIMIT "kind"."room" FOR UPDATE SKIP LOCKED) AS "picked")
        UPDATE "operations"."process_queue" SET "status" = 'PROCESSING', "locked_by" = 'bench', "locked_at" = NOW() FROM "candidates" WHERE "process_queue"."id" = "candidates"."id"`,
    "queue: claim every kind, by an array of ids": `WITH "candidates" AS MATERIALIZED (SELECT "picked"."id" FROM unnest('{ISSUE_READ_GRANT,STORE_ATTACHMENT,READ_ATTACHMENT,LIBRARY_SYNC_PAGE}'::"operations"."ProcessType"[], '{8,8,8,2}'::int[]) AS "kind"("type", "room")
        CROSS JOIN LATERAL (SELECT c."id" FROM "operations"."process_queue" c WHERE c."type" = "kind"."type" AND c."status" IN ('PENDING','RETRYING') AND c."available_at" <= NOW()
        ORDER BY c."priority", c."available_at", c."id" LIMIT "kind"."room" FOR UPDATE SKIP LOCKED) AS "picked")
        UPDATE "operations"."process_queue" SET "status" = 'PROCESSING', "locked_by" = 'bench', "locked_at" = NOW() WHERE "process_queue"."id" = ANY(ARRAY(SELECT "id" FROM "candidates"))`,
    "operations: queue by type and status, whole table (before)": "SELECT \"type\", \"status\", COUNT(*), MIN(\"available_at\") FROM \"operations\".\"process_queue\" GROUP BY \"type\", \"status\"",
    "operations: queue by type and status, open jobs only": "SELECT \"type\", \"status\", COUNT(*), MIN(\"available_at\") FROM \"operations\".\"process_queue\" WHERE \"status\" IN ('PENDING', 'PROCESSING', 'RETRYING', 'FAILED') GROUP BY \"type\", \"status\"",
    "outbox: claim a batch": `WITH "picked" AS MATERIALIZED (SELECT "id" FROM "resilientmq"."outbox_events" WHERE "namespace" = 'file-manager' AND (("status" IN ('PENDING_PUBLICATION','PUBLICATION_ERROR') AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= now()))
        OR ("status" = 'PUBLISHING' AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= now()))) ORDER BY "nextAttemptAt" ASC NULLS LAST, "createdAt" ASC, "id" ASC LIMIT 100 FOR UPDATE SKIP LOCKED)
        UPDATE "resilientmq"."outbox_events" e SET "status" = 'PUBLISHING', "fencingToken" = 'bench' FROM "picked" WHERE e."id" = "picked"."id"`,
    "retention: grants": "DELETE FROM \"file_manager\".\"access_grant\" WHERE \"id\" IN (SELECT \"id\" FROM \"file_manager\".\"access_grant\" WHERE COALESCE(\"revoked_at\", \"expires_at\") < now() - make_interval(days => 30) LIMIT 5000)",
    "retention: finished jobs": "DELETE FROM \"operations\".\"process_queue\" WHERE \"id\" IN (SELECT \"id\" FROM \"operations\".\"process_queue\" WHERE \"status\" IN ('COMPLETED', 'CANCELED', 'SKIPPED') AND \"updated_at\" < now() - make_interval(days => 7) LIMIT 5000)",
    "retention: messages": "DELETE FROM \"resilientmq\".\"outbox_events\" WHERE \"id\" IN (SELECT \"id\" FROM \"resilientmq\".\"outbox_events\" WHERE \"status\" = 'PUBLISHED' AND \"createdAt\" < now() - make_interval(days => 7) LIMIT 5000)",
    "retention: received messages": "DELETE FROM \"resilientmq\".\"inbox_events\" WHERE \"id\" IN (SELECT \"id\" FROM \"resilientmq\".\"inbox_events\" WHERE \"status\" = 'DONE' AND \"createdAt\" < now() - make_interval(days => 7) LIMIT 5000)",
    "retention: tasks": "DELETE FROM \"file_manager\".\"task\" WHERE \"id\" IN (SELECT \"id\" FROM \"file_manager\".\"task\" WHERE \"finished_at\" < now() - make_interval(days => 30) LIMIT 5000)",
    "retention: deletion marks": "DELETE FROM \"operations\".\"deleted_record\" WHERE \"id\" IN (SELECT \"id\" FROM \"operations\".\"deleted_record\" WHERE \"expires_at\" <= now() LIMIT 5000)",
};

const only = process.env.BENCH_ONLY ? new RegExp(process.env.BENCH_ONLY) : null;
const results = [];

for (const [name, sql] of Object.entries(statements)) {
    if (only && !only.test(name)) continue;

    const times = [];
    let plan = null;

    for (let run = 0; run < runs; run++) {
        await client.query("BEGIN");

        try {
            plan = (await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`)).rows[0]["QUERY PLAN"][0];
            times.push(plan["Execution Time"] + plan["Planning Time"] + (plan.Triggers ?? []).reduce((sum, trigger) => sum + trigger.Time, 0));
        } finally {
            await client.query("ROLLBACK");
        }
    }

    const scans = [];
    const walk = (node) => {
        if (/Scan/.test(node["Node Type"])) scans.push(`${node["Node Type"]}${node["Index Name"] ? ` ${node["Index Name"]}` : ""}${node["Relation Name"] ? ` on ${node["Relation Name"]}` : ""}`);
        for (const child of node.Plans ?? []) walk(child);
    };

    walk(plan.Plan);
    times.sort((a, b) => a - b);
    results.push({ statement: name, ms: Number(times[Math.floor(times.length / 2)].toFixed(2)), scans: [...new Set(scans)].join("; ") });

    if (process.env.BENCH_PLANS === "true") {
        await client.query("BEGIN");
        console.log(`\n## ${name}\n${(await client.query(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`)).rows.map((row) => row["QUERY PLAN"]).join("\n")}`);
        await client.query("ROLLBACK");
    }
}

console.log("\n| Statement | ms (median) | Scans |\n|---|---|---|");

for (const row of results) console.log(`| ${row.statement} | ${row.ms} | ${row.scans} |`);

await client.end();
