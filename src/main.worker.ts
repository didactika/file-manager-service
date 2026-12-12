import "reflect-metadata";
import RuntimeContext from "./runtime/runtime-context";
import { FileManagerWorker } from "./modules/worker/file-manager.worker";

/**
 * `worker`: provider notices, upload checks, synchronisations, batches and
 * retention. Several replicas can run together; each job is taken by one.
 *
 * @returns Resolves once the worker has stopped.
 */
async function bootstrap(): Promise<void> {
    const context = await RuntimeContext.create("worker");

    await context.get(FileManagerWorker).start();
    await context.close();
}

RuntimeContext.run("Worker", bootstrap);
