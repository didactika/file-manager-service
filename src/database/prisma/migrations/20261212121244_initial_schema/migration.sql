-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "file_manager";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "operations";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "resilientmq";

-- CreateEnum
CREATE TYPE "file_manager"."CredentialSource" AS ENUM ('value', 'reference');

-- CreateEnum
CREATE TYPE "file_manager"."FileStatus" AS ENUM ('pending', 'available');

-- CreateEnum
CREATE TYPE "file_manager"."AttachmentOrigin" AS ENUM ('manual', 'generated');

-- CreateEnum
CREATE TYPE "file_manager"."TaskKind" AS ENUM ('library_sync', 'batch_update', 'batch_delete');

-- CreateEnum
CREATE TYPE "file_manager"."TaskStatus" AS ENUM ('queued', 'running', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "operations"."ProcessStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'RETRYING', 'CANCELED', 'SKIPPED', 'MISSING_INFORMATION');

-- CreateEnum
CREATE TYPE "operations"."ProcessType" AS ENUM ('PROVIDER_NOTIFICATION', 'UPLOAD_VERIFICATION', 'LIBRARY_SYNC', 'LIBRARY_SYNC_PAGE', 'BATCH_UPDATE', 'BATCH_DELETE', 'RETENTION_CLEANUP');

-- CreateEnum
CREATE TYPE "operations"."JobWebServiceStatus" AS ENUM ('started', 'completed', 'failed');

-- CreateTable
CREATE TABLE "file_manager"."library" (
    "id" BIGSERIAL NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "external_id" VARCHAR(255) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "library_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_manager"."library_credential" (
    "id" BIGSERIAL NOT NULL,
    "library_id" BIGINT NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "source" "file_manager"."CredentialSource" NOT NULL,
    "ciphertext" BYTEA,
    "reference" VARCHAR(255),
    "last4" VARCHAR(4),
    "set_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_credential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_manager"."file" (
    "id" BIGSERIAL NOT NULL,
    "uuid" UUID NOT NULL,
    "library_id" BIGINT NOT NULL,
    "folder" VARCHAR(1024),
    "name" VARCHAR(1024) NOT NULL,
    "media_type" VARCHAR(255) NOT NULL,
    "size_bytes" BIGINT,
    "duration_seconds" DOUBLE PRECISION,
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "file_manager"."FileStatus" NOT NULL DEFAULT 'pending',
    "sha256" CHAR(64),
    "provider_ref" VARCHAR(1024) NOT NULL,
    "provider_data" JSONB NOT NULL DEFAULT '{}',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "synced_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "file_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_manager"."folder" (
    "id" BIGSERIAL NOT NULL,
    "library_id" BIGINT NOT NULL,
    "path" VARCHAR(1024) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "folder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_manager"."attachment" (
    "id" BIGSERIAL NOT NULL,
    "file_id" BIGINT NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "label" VARCHAR(255),
    "language" VARCHAR(35),
    "origin" "file_manager"."AttachmentOrigin" NOT NULL DEFAULT 'manual',
    "sha256" CHAR(64),
    "media_type" VARCHAR(255) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "provider_ref" VARCHAR(1024) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_manager"."upload" (
    "id" BIGSERIAL NOT NULL,
    "file_id" BIGINT NOT NULL,
    "protocol" VARCHAR(20) NOT NULL,
    "token_hash" CHAR(64),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "upload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_manager"."access_grant" (
    "id" BIGSERIAL NOT NULL,
    "uuid" UUID NOT NULL,
    "file_id" BIGINT NOT NULL,
    "rendition" VARCHAR(120) NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "max_uses" INTEGER,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "revoked_at" TIMESTAMPTZ(3),
    "created_by" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_grant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_manager"."task" (
    "id" BIGSERIAL NOT NULL,
    "uuid" UUID NOT NULL,
    "kind" "file_manager"."TaskKind" NOT NULL,
    "status" "file_manager"."TaskStatus" NOT NULL DEFAULT 'queued',
    "library_id" BIGINT,
    "total" INTEGER,
    "done" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "result" JSONB,
    "created_by" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operations"."process_queue" (
    "id" SERIAL NOT NULL,
    "type" "operations"."ProcessType" NOT NULL,
    "status" "operations"."ProcessStatus" NOT NULL,
    "details" JSONB NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "dedupe_key" VARCHAR(255),
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_by" VARCHAR(100),
    "locked_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "process_queue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operations"."webservice_log" (
    "id" SERIAL NOT NULL,
    "webservice_name" TEXT NOT NULL,
    "status" "operations"."JobWebServiceStatus" NOT NULL DEFAULT 'started',
    "details" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webservice_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operations"."audit_log" (
    "id" BIGSERIAL NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "target" VARCHAR(255) NOT NULL,
    "target_uuid" UUID,
    "result" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operations"."deleted_record" (
    "id" SERIAL NOT NULL,
    "model_name" VARCHAR(50) NOT NULL,
    "key" VARCHAR(1100) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deleted_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resilientmq"."inbox_events" (
    "id" TEXT NOT NULL,
    "namespace" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "type" TEXT,
    "payloadJson" JSONB NOT NULL,
    "routingKey" TEXT,
    "propertiesJson" JSONB,
    "status" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "instanceId" TEXT,
    "fencingToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "errorName" TEXT,
    "errorMessage" TEXT,
    "errorStack" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resilientmq"."outbox_events" (
    "id" TEXT NOT NULL,
    "namespace" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "type" TEXT,
    "payloadJson" JSONB NOT NULL,
    "routingKey" TEXT,
    "propertiesJson" JSONB,
    "status" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "serviceId" TEXT,
    "instanceId" TEXT,
    "fencingToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "nextAttemptAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "errorName" TEXT,
    "errorMessage" TEXT,
    "errorStack" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resilientmq"."metric_events" (
    "id" TEXT NOT NULL,
    "namespace" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "messageId" TEXT,
    "serviceId" TEXT,
    "instanceId" TEXT,
    "attempt" INTEGER,
    "durationMs" INTEGER,
    "errorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metric_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "library_provider_external_id_key" ON "file_manager"."library"("provider", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "library_credential_library_id_name_key" ON "file_manager"."library_credential"("library_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "file_uuid_key" ON "file_manager"."file"("uuid");

-- CreateIndex
CREATE INDEX "file_library_id_created_at_uuid_idx" ON "file_manager"."file"("library_id", "created_at", "uuid");

-- CreateIndex
CREATE INDEX "file_library_id_folder_idx" ON "file_manager"."file"("library_id", "folder");

-- CreateIndex
CREATE UNIQUE INDEX "file_library_id_provider_ref_key" ON "file_manager"."file"("library_id", "provider_ref");

-- CreateIndex
CREATE UNIQUE INDEX "folder_library_id_path_key" ON "file_manager"."folder"("library_id", "path");

-- CreateIndex
CREATE UNIQUE INDEX "attachment_file_id_kind_key_key" ON "file_manager"."attachment"("file_id", "kind", "key");

-- CreateIndex
CREATE UNIQUE INDEX "upload_token_hash_key" ON "file_manager"."upload"("token_hash");

-- CreateIndex
CREATE INDEX "upload_expires_at_idx" ON "file_manager"."upload"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "access_grant_uuid_key" ON "file_manager"."access_grant"("uuid");

-- CreateIndex
CREATE UNIQUE INDEX "access_grant_token_hash_key" ON "file_manager"."access_grant"("token_hash");

-- CreateIndex
CREATE INDEX "access_grant_expires_at_idx" ON "file_manager"."access_grant"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "task_uuid_key" ON "file_manager"."task"("uuid");

-- CreateIndex
CREATE INDEX "task_status_created_at_idx" ON "file_manager"."task"("status", "created_at");

-- CreateIndex
CREATE INDEX "process_queue_type_status_available_at_priority_idx" ON "operations"."process_queue"("type", "status", "available_at", "priority");

-- CreateIndex
CREATE INDEX "process_queue_status_locked_at_idx" ON "operations"."process_queue"("status", "locked_at");

-- CreateIndex
CREATE UNIQUE INDEX "process_queue_dedupe_key_key" ON "operations"."process_queue"("dedupe_key");

-- CreateIndex
CREATE INDEX "webservice_log_status_idx" ON "operations"."webservice_log"("status");

-- CreateIndex
CREATE INDEX "webservice_log_webservice_name_status_idx" ON "operations"."webservice_log"("webservice_name", "status");

-- CreateIndex
CREATE INDEX "webservice_log_created_at_idx" ON "operations"."webservice_log"("created_at");

-- CreateIndex
CREATE INDEX "audit_log_created_at_idx" ON "operations"."audit_log"("created_at");

-- CreateIndex
CREATE INDEX "audit_log_target_uuid_idx" ON "operations"."audit_log"("target_uuid");

-- CreateIndex
CREATE INDEX "deleted_record_expires_at_idx" ON "operations"."deleted_record"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "deleted_record_model_name_key_key" ON "operations"."deleted_record"("model_name", "key");

-- CreateIndex
CREATE INDEX "inbox_events_namespace_status_leaseExpiresAt_idx" ON "resilientmq"."inbox_events"("namespace", "status", "leaseExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "inbox_events_namespace_serviceId_messageId_key" ON "resilientmq"."inbox_events"("namespace", "serviceId", "messageId");

-- CreateIndex
CREATE INDEX "outbox_events_namespace_status_nextAttemptAt_leaseExpiresAt_idx" ON "resilientmq"."outbox_events"("namespace", "status", "nextAttemptAt", "leaseExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_events_namespace_messageId_key" ON "resilientmq"."outbox_events"("namespace", "messageId");

-- CreateIndex
CREATE INDEX "metric_events_namespace_timestamp_idx" ON "resilientmq"."metric_events"("namespace", "timestamp");

-- CreateIndex
CREATE INDEX "metric_events_namespace_name_timestamp_idx" ON "resilientmq"."metric_events"("namespace", "name", "timestamp");

-- AddForeignKey
ALTER TABLE "file_manager"."library_credential" ADD CONSTRAINT "library_credential_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "file_manager"."library"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_manager"."file" ADD CONSTRAINT "file_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "file_manager"."library"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_manager"."folder" ADD CONSTRAINT "folder_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "file_manager"."library"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_manager"."attachment" ADD CONSTRAINT "attachment_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file_manager"."file"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_manager"."upload" ADD CONSTRAINT "upload_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file_manager"."file"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_manager"."access_grant" ADD CONSTRAINT "access_grant_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file_manager"."file"("id") ON DELETE CASCADE ON UPDATE CASCADE;
