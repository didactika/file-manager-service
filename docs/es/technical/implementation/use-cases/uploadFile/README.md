---
id: UC-002
name: uploadFile
title: Subir un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-002 Subir un archivo — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/uploadFile/README.md) | [Análisis](../../../analysis/use-cases/uploadFile/README.md) | [Diseño](../../../design/use-cases/uploadFile/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/uploadFile/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/uploadFile/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FilesController.create` | controlador | `src/modules/files/files.controller.ts:35` | sí |
| `FilesService.create` | servicio | `src/modules/files/files.service.ts:91` | sí |
| `AddressGuard.check` | validación | `src/shared/utils/address-guard.ts:37` | sí |
| `UploadsController.receive` | controlador | `src/modules/uploads/uploads.controller.ts:30` | sí |
| `UploadsService.receive` | servicio | `src/modules/uploads/uploads.service.ts:51` | sí |
| `UploadVerificationRunner.run` | ejecutor de trabajos | `src/modules/worker/runners/upload-verification.runner.ts:45` | sí |
| `FileStateService.apply` | servicio | `src/modules/files/file-state.service.ts:71` | sí |
| `FileStateService.availableEvent` | servicio | `src/modules/files/file-state.service.ts:210` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "creates a file, receives its content through the service and makes it available" | flujo principal, A3 | `tests/integration/api-flow.spec.ts:211` |
| "does not accept the content of a file twice" | A4 | `tests/integration/api-flow.spec.ts:232` |
| "validates metadata and folders, and takes no languages: they are not the business of a file manager" | paso 1 | `tests/integration/api-flow.spec.ts:332` |
| "checks an upload the provider did not announce, again within seconds while it is new" | paso 6, A5 | `tests/integration/worker.spec.ts:116` |
| "lets a client upload straight to it with the grant, when it can" | paso 2, paso 5 | `tests/support/provider-harness.ts:159` |
| "reserves a video and gives a TUS grant the provider accepts" | paso 2 | `tests/providers/bunny.spec.ts:84` |
| "asks the provider to copy a video from an address" | A1 | `tests/providers/bunny.spec.ts:173` |
| "refuses private, loopback and link-local addresses and non-HTTPS ones" | A1, RN-020 | `tests/unit/shared.spec.ts:75` |
