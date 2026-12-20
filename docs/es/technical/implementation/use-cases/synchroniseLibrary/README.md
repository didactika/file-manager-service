---
id: UC-007
name: synchroniseLibrary
title: Sincronizar una biblioteca
status: draft
origin: code
sourceOfTruth: code
---

# UC-007 Sincronizar una biblioteca — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/synchroniseLibrary/README.md) | [Análisis](../../../analysis/use-cases/synchroniseLibrary/README.md) | [Diseño](../../../design/use-cases/synchroniseLibrary/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/synchroniseLibrary/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/synchroniseLibrary/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `LibrariesService.synchronise` | servicio | `src/modules/libraries/libraries.service.ts:264` | sí |
| `LibrarySyncRunner.run` | ejecutor de trabajos | `src/modules/worker/runners/library-sync.runner.ts:29` | sí |
| `LibrarySyncPageRunner.run` | ejecutor de trabajos | `src/modules/worker/runners/library-sync-page.runner.ts:75` | sí |
| `LibrarySyncPageRunner.applyPage` | ejecutor de trabajos | `src/modules/worker/runners/library-sync-page.runner.ts:118` | sí |
| `LibrarySyncPageRunner.adopt` | ejecutor de trabajos | `src/modules/worker/runners/library-sync-page.runner.ts:174` | sí |
| `LibrarySyncPageRunner.finish` | ejecutor de trabajos | `src/modules/worker/runners/library-sync-page.runner.ts:346` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "adopts what was created outside as imported, never as created or newly available, publishes only real differences and does not bring back deleted files" | flujo principal, A3, RN-006, RN-012 | `tests/integration/worker.spec.ts:47` |
| "keeps a pending file that the synchronisation does not find, because its content is still arriving" | A4, RN-013 | `tests/integration/worker.spec.ts:90` |
| "answers with the running synchronisation instead of starting a second one" | A1, RN-014 | `tests/integration/worker.spec.ts:107` |
| "publishes notification_generated when a job ends in FAILED, and closes its task" | A6 | `tests/integration/worker.spec.ts:215` |
| "makes available a failed file the provider has prepared since, once, with its renditions, through a synchronisation and through a refresh" | paso 3, A7, RN-004 | `tests/integration/file-life.spec.ts:95` |
| "lists videos page by page with their captions" | paso 3 | `tests/providers/bunny.spec.ts:157` |
