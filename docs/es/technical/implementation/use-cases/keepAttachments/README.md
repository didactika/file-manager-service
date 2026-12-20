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
| `AttachmentsController` | controlador | `src/modules/attachments/attachments.controller.ts:17` | sí |
| `AttachmentsService.put` | servicio | `src/modules/attachments/attachments.service.ts:158` | sí |
| `AttachmentsService.batch` | servicio | `src/modules/attachments/attachments.service.ts:216` | sí |
| `AttachmentsService.delete` | servicio | `src/modules/attachments/attachments.service.ts:253` | sí |
| `AttachmentsService.conditionHolds` | servicio | `src/modules/attachments/attachments.service.ts:284` | sí |
| `AttachmentsService.write` | servicio | `src/modules/attachments/attachments.service.ts:315` | sí |
| `ATTACHMENT_MAX_BYTES` | constante | `src/modules/attachments/attachments.service.ts:26` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "stores attachments with conditions and serves their sheet or their content" | flujo principal, A1, RN-011 | `tests/integration/api-flow.spec.ts:386` |
| "stores a batch of attachments and reports the items whose condition fails" | A2 | `tests/integration/api-flow.spec.ts:406` |
| "lists the attachments of one kind in a HAL page" | paso 5 | `tests/integration/api-flow.spec.ts:417` |
| "keeps captions as attachments and refuses other kinds" | A4 | `tests/providers/bunny.spec.ts:141` |
| "writes, reads, describes and deletes a file with its attachments" | pasos 2, 5, 6 | `tests/support/provider-harness.ts:57` |
