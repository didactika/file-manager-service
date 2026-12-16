---
id: UC-006
name: keepAttachments
title: Guardar los adjuntos de un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-006 Guardar los adjuntos de un archivo — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/keepAttachments/README.md) | [Análisis](../../../analysis/use-cases/keepAttachments/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/keepAttachments/README.md) | [Pruebas](../../../implementation/use-cases/keepAttachments/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/keepAttachments/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `AttachmentsController` | controlador | `src/modules/attachments/attachments.controller.ts` |
| `AttachmentsService.list`, `get`, `content`, `put`, `batch`, `delete` | servicio | `src/modules/attachments/attachments.service.ts` |
| `AttachmentsService.write`, `conditionHolds` | servicio | `src/modules/attachments/attachments.service.ts` |
| `StorageProvider.putAttachment`, `readAttachment`, `removeAttachment` | módulo de proveedor | `src/modules/providers/core/storage-provider.ts` |
| `AttachmentWriteSchema`, `AttachmentBatchSchema`, `AttachmentName` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `GET /v1/files/{uuid}/attachments` | `kind` | `200` con las fichas | `404` |
| `GET /v1/files/{uuid}/attachments/{kind}/{key}` | `Accept` | `200` con la ficha o el contenido, `ETag` | `404`, `502` |
| `PUT /v1/files/{uuid}/attachments/{kind}/{key}` | `media_type`, `content`, `encoding`, `label`, `language`, `origin`; `If-Match` o `If-None-Match: *` | `201` o `200` con la ficha, `ETag` | `400`, `404`, `412`, `422`, `501`, `502` |
| `POST /v1/files/{uuid}/attachments/batch` | hasta 64 `items`, cada uno con `if_match` o `if_none_match` | `200` con `stored` o `precondition_failed` por elemento | `400`, `404`, `422`, `501`, `502` |
| `DELETE /v1/files/{uuid}/attachments/{kind}/{key}` | `If-Match` | `204` | `404`, `412`, `502` |
| Eventos `attachment_stored`, `attachment_removed` | el archivo y el adjunto | filas en la bandeja de salida | ninguno |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.attachment` | lectura, inserción o actualización, borrado |
| `file_manager.file` | lectura |
| `resilientmq.outbox_events` | inserción |
| `operations.audit_log` | inserción |
