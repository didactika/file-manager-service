---
id: UC-002
name: uploadFile
title: Subir un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-002 Subir un archivo — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/uploadFile/README.md) | [Análisis](../../../analysis/use-cases/uploadFile/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/uploadFile/README.md) | [Pruebas](../../../implementation/use-cases/uploadFile/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/uploadFile/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FilesController.create` | controlador | `src/modules/files/files.controller.ts` |
| `FilesService.create` | servicio | `src/modules/files/files.service.ts` |
| `AddressGuard.check` | validación | `src/shared/utils/address-guard.ts` |
| `StorageProvider.reserve`, `uploadGrant`, `copyFrom`, `write`, `stat` | módulo de proveedor | `src/modules/providers/core/storage-provider.ts` |
| `UploadsController.receive`, `UploadsService.receive`, `UploadsService.deliver` | controlador, servicio | `src/modules/uploads/` |
| `FormUploadController.upload`, `FormUploadService.upload`, `FilesService.createForUpload` | controlador, servicio | `src/modules/uploads/`, `src/modules/files/files.service.ts` |
| `MultipartReader` | lector de flujo | `src/shared/http/multipart-reader.ts` |
| `UploadVerificationRunner` | ejecutor de trabajos | `src/modules/worker/runners/upload-verification.runner.ts` |
| `FileStateService.apply`, `availableEvent` | servicio | `src/modules/files/file-state.service.ts` |
| `FileCreateSchema`, `FileUploadFormSchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

### Petición de la subida

![Secuencia: petición de la subida](./sequence.svg)

### Envío del contenido

![Secuencia: envío del contenido](./sequence-content.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `POST /v1/libraries/{provider}/{external_id}/files` | `name`, `media_type`, `size_bytes`, `folder`, `metadata`, `source_url` | `201` con `file` y `upload` (`protocol`, `url`, `headers`, `expires_at`), o `upload: null` para una copia | `400`, `404`, `422 upload_too_large`, `501 not_supported`, `502 provider_error` |
| `POST /v1/libraries/{provider}/{external_id}/files/upload` | `multipart/form-data`: `name`, `media_type`, `folder`, `metadata`, y, al final, `file` | `201` con `file`, `available` o `processing` mientras el proveedor lo prepara | `400`, `403`, `404`, `413 payload_too_large`, `502`; el archivo se borra si la subida falla |
| `PUT /v1/uploads/{token}` | el contenido en bruto, `Content-Type`, `Content-Length` | `200` con `uuid` y `status: available` | `404`, `409 file_already_available`, `413 payload_too_large`, `422 upload_body_not_raw`, `502` |
| Eventos `file_created`, `file_available` | la ficha del archivo; variantes y adjuntos | filas en la bandeja de salida | ninguno |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.file` | inserción como `pending_upload`; actualización con la referencia del proveedor y después a `processing`, `available`, `failed` o `expired` |
| `file_manager.upload` | inserción; borrado al terminar una subida a través del servicio |
| `file_manager.folder` | inserción si es nueva |
| `operations.deleted_record` | borrado de la marca del mismo lugar |
| `operations.process_queue` | inserción de `UPLOAD_VERIFICATION` |
| `resilientmq.outbox_events` | inserción |
