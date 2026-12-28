---
id: UC-002
name: uploadFile
title: Upload a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-002 Upload a file — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/uploadFile/README.md) | [Analysis](../../../analysis/use-cases/uploadFile/README.md) | **Design** | [Implementation](../../../implementation/use-cases/uploadFile/README.md) | [Tests](../../../implementation/use-cases/uploadFile/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/uploadFile/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FilesController.create` | controller | `src/modules/files/files.controller.ts` |
| `FilesService.create` | service | `src/modules/files/files.service.ts` |
| `AddressGuard.check` | validation | `src/shared/utils/address-guard.ts` |
| `StorageProvider.reserve`, `uploadGrant`, `copyFrom`, `write`, `stat` | provider module | `src/modules/providers/core/storage-provider.ts` |
| `UploadsController.receive`, `UploadsService.receive`, `UploadsService.deliver` | controller, service | `src/modules/uploads/` |
| `FormUploadController.upload`, `FormUploadService.upload`, `FilesService.createForUpload` | controller, service | `src/modules/uploads/`, `src/modules/files/files.service.ts` |
| `MultipartReader` | stream parser | `src/shared/http/multipart-reader.ts` |
| `UploadVerificationRunner` | job runner | `src/modules/worker/runners/upload-verification.runner.ts` |
| `FileStateService.apply`, `availableEvent` | service | `src/modules/files/file-state.service.ts` |
| `FileCreateSchema`, `FileUploadFormSchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

### Asking for the upload

![Sequence: asking for the upload](./sequence.svg)

### Sending the content

![Sequence: sending the content](./sequence-content.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `POST /v1/libraries/{provider}/{external_id}/files` | `name`, `media_type`, `size_bytes`, `folder`, `metadata`, `source_url` | `201` with `file` and `upload` (`protocol`, `url`, `headers`, `expires_at`), or `upload: null` for a copy | `400`, `404`, `422 upload_too_large`, `501 not_supported`, `502 provider_error` |
| `PUT /v1/uploads/{token}` | the raw content, `Content-Type`, `Content-Length` | `200` with `uuid` and `status: available` | `404`, `409 file_already_available`, `413 payload_too_large`, `422 upload_body_not_raw`, `502` |
| `POST /v1/libraries/{provider}/{external_id}/files/upload` | `multipart/form-data`: `name`, `media_type`, `folder`, `metadata`, then `file` last | `201` with `file`, `available` or `processing` while the provider prepares it | `400`, `403`, `404`, `413 payload_too_large`, `502`; the file is deleted when the upload fails |
| Events `file_created`, `file_available` | the sheet of the file; renditions and attachments | rows in the outbox | none |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.file` | insert as `pending_upload`; update with the reference of the provider, then to `processing`, `available`, `failed` or `expired` |
| `file_manager.upload` | insert; delete when an upload through the service ends |
| `file_manager.folder` | insert when new |
| `operations.deleted_record` | delete the mark of the same place |
| `operations.process_queue` | insert `UPLOAD_VERIFICATION` |
| `resilientmq.outbox_events` | insert |
