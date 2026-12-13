---
id: UC-006
name: keepAttachments
title: Guardar los adjuntos de un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-006 Guardar los adjuntos de un archivo — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/keepAttachments/README.md) | [Análisis](../../../analysis/use-cases/keepAttachments/README.md) | [Diseño](../../../design/use-cases/keepAttachments/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/keepAttachments/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/keepAttachments/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `AttachmentsController` | controlador | `src/modules/attachments/attachments.controller.ts:13` | sí |
| `AttachmentsService.put` | servicio | `src/modules/attachments/attachments.service.ts:105` | sí |
| `AttachmentsService.batch` | servicio | `src/modules/attachments/attachments.service.ts:162` | sí |
| `AttachmentsService.delete` | servicio | `src/modules/attachments/attachments.service.ts:202` | sí |
| `AttachmentsService.conditionHolds` | servicio | `src/modules/attachments/attachments.service.ts:228` | sí |
| `AttachmentsService.write` | servicio | `src/modules/attachments/attachments.service.ts:245` | sí |
| `ATTACHMENT_MAX_BYTES` | constante | `src/modules/attachments/attachments.service.ts:21` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "stores attachments with conditions and serves their sheet or their content" | flujo principal, A1, RN-011 | `tests/integration/api-flow.spec.ts:170` |
| "stores a batch of attachments and reports the items whose condition fails" | A2 | `tests/integration/api-flow.spec.ts:190` |
| "lists the attachments of one kind, all in one answer" | paso 5 | `tests/integration/api-flow.spec.ts:201` |
| "keeps captions as attachments and refuses other kinds" | A4 | `tests/providers/bunny.spec.ts:83` |
| "writes, reads, describes and deletes a file with its attachments" | pasos 2, 5, 6 | `tests/support/provider-harness.ts:55` |
