/**
 * Measures a running service: how fast files are created, listed, uploaded through
 * the service and read with a grant, and what a credential check costs.
 *
 *     BENCH_BASE_URL=http://127.0.0.1:3000 BENCH_KEY=fmk_… node tools/bench.mjs
 *
 * It registers its own library on the local disk provider, with the key `bench-<time>`, and
 * leaves it behind, so run it against a test deployment.
 */
import { performance } from "node:perf_hooks";

const base = process.env.BENCH_BASE_URL ?? "http://127.0.0.1:3000";
const key = process.env.BENCH_KEY;
const files = Number(process.env.BENCH_FILES ?? 500);
const concurrency = Number(process.env.BENCH_CONCURRENCY ?? 16);
const uploadMiB = Number(process.env.BENCH_UPLOAD_MIB ?? 256);

if (!key) throw new Error("BENCH_KEY is required");

const headers = { authorization: `Bearer ${key}`, "content-type": "application/json" };
const library = `bench-${Date.now()}`;

const call = async (method, path, body, extra = {}) => {
    const response = await fetch(`${base}${path}`, { method, headers: { ...headers, ...extra }, body: body === undefined ? undefined : typeof body === "string" || body instanceof Uint8Array || body instanceof ReadableStream ? body : JSON.stringify(body), duplex: "half", redirect: "manual" });
    const text = await response.text();

    if (response.status >= 400) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 200)}`);

    return text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
};

const timed = async (count, limit, task) => {
    const durations = [];
    let next = 0;
    const started = performance.now();

    await Promise.all(Array.from({ length: limit }, async () => {
        while (next < count) {
            const index = next++;
            const start = performance.now();

            await task(index);
            durations.push(performance.now() - start);
        }
    }));

    const total = (performance.now() - started) / 1000;

    durations.sort((a, b) => a - b);

    const at = (p) => durations[Math.min(durations.length - 1, Math.floor(p * durations.length))].toFixed(1);

    return { count, seconds: total.toFixed(2), perSecond: (count / total).toFixed(1), p50: at(0.5), p95: at(0.95), p99: at(0.99) };
};

const results = {};

await call("POST", "/v1/libraries", { key: library, provider: "local", name: "Benchmark", local: { directory: library } });

const uuids = [];

results.createFile = await timed(files, concurrency, async (index) => {
    const created = await call("POST", `/v1/libraries/${library}/files`, { name: `f${index}.mp4`, media_type: "video/mp4", folder: `folder-${index % 10}`, metadata: { index: String(index) } });

    uuids.push({ uuid: created.file.uuid, upload: created.upload.url });
});

results.uploadSmall = await timed(files, concurrency, async (index) => {
    await call("PUT", new URL(uuids[index].upload).pathname, new Uint8Array(64 * 1024), { "content-type": "video/mp4" });
});

results.listPage50 = await timed(200, concurrency, async () => {
    await call("GET", `/v1/libraries/${library}/files?limit=50`);
});

results.getFile = await timed(1000, concurrency, async (index) => {
    await call("GET", `/v1/files/${uuids[index % uuids.length].uuid}`);
});

results.batchGet100 = await timed(100, concurrency, async (index) => {
    await call("POST", "/v1/files/batch/get", { uuids: uuids.slice((index % 4) * 100, (index % 4) * 100 + 100).map((one) => one.uuid) });
});

const big = await call("POST", `/v1/libraries/${library}/files`, { name: "big.mp4", media_type: "video/mp4" });
const chunk = new Uint8Array(1024 * 1024);
let sent = 0;
const stream = new ReadableStream({
    pull(controller) {
        if (sent === uploadMiB) return controller.close();
        sent++;
        controller.enqueue(chunk.slice());
    },
});
const uploadStart = performance.now();

await call("PUT", new URL(big.upload.url).pathname, stream, { "content-type": "video/mp4" });

const uploadSeconds = (performance.now() - uploadStart) / 1000;

results.uploadStreamed = { mib: uploadMiB, seconds: uploadSeconds.toFixed(2), mibPerSecond: (uploadMiB / uploadSeconds).toFixed(1) };

const grant = await call("POST", `/v1/files/${big.file.uuid}/grants`, {});
const readStart = performance.now();
const response = await fetch(grant.url);
let read = 0;

for await (const part of response.body) read += part.length;

const readSeconds = (performance.now() - readStart) / 1000;

results.readStreamed = { mib: (read / 1024 / 1024).toFixed(0), seconds: readSeconds.toFixed(2), mibPerSecond: (read / 1024 / 1024 / readSeconds).toFixed(1) };

const grants = [];

for (let index = 0; index < 200; index++) grants.push((await call("POST", `/v1/files/${uuids[index].uuid}/grants`, { max_uses: 1 })).url);

results.redeemGrant = await timed(200, concurrency, async (index) => {
    const answer = await fetch(grants[index]);

    await answer.arrayBuffer();
});

const firstCheck = performance.now();

await fetch(`${base}/v1/providers`, { headers: { authorization: `Bearer ${key.slice(0, -2)}xx` } });

results.refusedCredential = { milliseconds: (performance.now() - firstCheck).toFixed(1) };
results.cachedCredential = await timed(500, concurrency, async () => {
    await call("GET", "/v1/providers");
});

process.stdout.write(`${JSON.stringify({ base, library, files, concurrency, results }, null, 2)}\n`);
