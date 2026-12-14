---
id: UC-009
name: operateService
title: Operar el servicio
status: draft
origin: code
sourceOfTruth: code
---

# UC-009 Operar el servicio — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/operateService/README.md) | [Análisis](../../../analysis/use-cases/operateService/README.md) | [Diseño](../../../design/use-cases/operateService/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/operateService/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/operateService/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `OperationsController` | controlador | `src/modules/operations/operations.controller.ts:10` | sí |
| `OperationsService.queue` | servicio | `src/modules/operations/operations.service.ts:24` | sí |
| `OperationsService.metrics` | servicio | `src/modules/operations/operations.service.ts:51` | sí |
| `FileManagerWorker.saveResult` | trabajador | `src/modules/worker/file-manager.worker.ts:102` | sí |
| `FileManagerWorker.onIdle` | trabajador | `src/modules/worker/file-manager.worker.ts:159` | sí |
| `RetentionRunner.run` | ejecutor de trabajos | `src/modules/worker/runners/retention.runner.ts:29` | sí |
| `AuthGuard.canActivate` | guardián | `src/modules/auth/auth.guard.ts:35` | sí |
| `RetryBackoffUtils` | utilidad | `src/shared/utils/retry-backoff.utils.ts` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "answers health without credentials and the queue only with its scope" | pasos 1 y 2, A1 | `tests/integration/api-flow.spec.ts:458` |
| "writes every refusal to the audit log" | A1 | `tests/integration/api-flow.spec.ts:466` |
| "refuses a request without a credential and one with a wrong key" | A1 | `tests/integration/api-flow.spec.ts:49` |
| "answers 403 when the key lacks the scope of the route" | A1 | `tests/integration/api-flow.spec.ts:54` |
| "publishes notification_generated when a job ends in FAILED, and closes its task" | paso 4, RN-018 | `tests/integration/worker.spec.ts:210` |
| "gives up on a job that keeps asking to be tried again once it reaches the attempt ceiling" | A2 | `tests/integration/worker.spec.ts:224` |
| "removes what passed its retention, in every target" | paso 5, RN-021 | `tests/integration/worker.spec.ts:187` |
