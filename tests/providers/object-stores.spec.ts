import { BlobServiceClient, StorageSharedKeyCredential } from "@azure/storage-blob";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { describe } from "vitest";
import { AzureBlobProvider } from "../../src/modules/providers/azure/azure-blob.provider";
import { GcsProvider } from "../../src/modules/providers/gcs/gcs.provider";
import { LocalProvider } from "../../src/modules/providers/local/local.provider";
import { S3Provider } from "../../src/modules/providers/s3/s3.provider";
import { WebdavProvider } from "../../src/modules/providers/webdav/webdav.provider";
import { objectStoreContract, testCalls, testConfig } from "../support/provider-harness";

const S3_ENDPOINT = process.env.TEST_S3_ENDPOINT ?? "http://127.0.0.1:59000";
const GCS_ENDPOINT = process.env.TEST_GCS_ENDPOINT ?? "http://127.0.0.1:54443";
const AZURE_ENDPOINT = process.env.TEST_AZURE_ENDPOINT ?? "http://127.0.0.1:50000/devstoreaccount1";
const WEBDAV_URL = process.env.TEST_WEBDAV_URL ?? "http://127.0.0.1:58080";

/** The well-known key of the Azure storage emulator, public by design. */
const AZURITE_KEY = "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==";

const run = randomBytes(3).toString("hex");

describe("local disk", () => {
    objectStoreContract({
        setup: async () => ({
            provider: new LocalProvider(testConfig(), testCalls().calls),
            library: { name: `local:contract-${run}`, externalId: `contract-${run}`, settings: {}, credentials: {} },
        }),
    });
});

describe("S3", () => {
    const bucket = `contract-${run}`;
    let created = false;

    objectStoreContract({
        setup: async () => {
            const credentials = { access_key_id: "test-access-key", secret_access_key: "test-secret-key" };

            if (!created) {
                const client = new S3Client({ region: "us-east-1", endpoint: S3_ENDPOINT, forcePathStyle: true, credentials: { accessKeyId: credentials.access_key_id, secretAccessKey: credentials.secret_access_key } });

                await client.send(new CreateBucketCommand({ Bucket: bucket }));
                created = true;
            }

            return {
                provider: new S3Provider(testCalls().calls),
                library: { name: `s3:${bucket}`, externalId: bucket, settings: { region: "us-east-1", endpoint: S3_ENDPOINT, force_path_style: true, prefix: "media" }, credentials },
            };
        },
    });
});

describe("Google Cloud Storage", () => {
    const bucket = `contract-${run}`;
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
    let created = false;

    objectStoreContract({
        signedUrlsReachable: false,
        setup: async () => {
            if (!created) {
                await fetch(`${GCS_ENDPOINT}/storage/v1/b?project=test-project`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: bucket }) });
                created = true;
            }

            return {
                provider: new GcsProvider(testCalls().calls),
                library: {
                    name: `gcs:${bucket}`,
                    externalId: bucket,
                    settings: { project_id: "test-project", api_endpoint: GCS_ENDPOINT, emulator: true },
                    credentials: { service_account_json: JSON.stringify({ client_email: "tests@test-project.iam.example.org", private_key: privateKey, project_id: "test-project" }) },
                },
            };
        },
    });
});

describe("Azure Blob Storage", () => {
    const container = `contract-${run}`;
    let created = false;

    objectStoreContract({
        setup: async () => {
            if (!created) {
                const service = new BlobServiceClient(AZURE_ENDPOINT, new StorageSharedKeyCredential("devstoreaccount1", AZURITE_KEY));

                await service.getContainerClient(container).createIfNotExists();
                created = true;
            }

            return {
                provider: new AzureBlobProvider(testCalls().calls),
                library: { name: `azure-blob:${container}`, externalId: container, settings: { endpoint: AZURE_ENDPOINT }, credentials: { account_name: "devstoreaccount1", account_key: AZURITE_KEY } },
            };
        },
    });
});

describe("WebDAV", () => {
    objectStoreContract({
        setup: async () => ({
            provider: new WebdavProvider(testCalls().calls),
            library: { name: `webdav:contract-${run}`, externalId: `contract-${run}`, settings: { base_url: WEBDAV_URL }, credentials: { username: "test-user", password: "test-password" } },
        }),
    });
});
