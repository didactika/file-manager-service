---
id: UC-009
name: operateService
title: Operar el servicio
status: draft
origin: code
sourceOfTruth: code
---

# UC-009 Operar el servicio — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/operateService/README.md) | [Análisis](../../../analysis/use-cases/operateService/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/operateService/README.md) | [Pruebas](../../../implementation/use-cases/operateService/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/operateService/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `OperationsController` | controlador | `src/modules/operations/operations.controller.ts` |
| `OperationsService.queue`, `metrics`, `prometheus`, `databaseReady` | servicio | `src/modules/operations/operations.service.ts` |
| `FileManagerWorker.saveResult`, `answerExhausted`, `onIdle` | trabajador | `src/modules/worker/file-manager.worker.ts` |
| `BaseWorker`, `RoutedWorker` | trabajador | `src/modules/queue/` |
| `RetentionRunner` | ejecutor de trabajos | `src/modules/worker/runners/retention.runner.ts` |
| `AuthGuard`, `AuditService` | guardián, servicio | `src/modules/auth/auth.guard.ts`, `src/modules/audit/audit.service.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `GET /health/live`, `GET /health/ready` | nada | `200` con `status`; `ready` añade `checks.database` | `503` cuando la base de datos no responde |
| `GET /v1/operations/queue` | nada | `200` con `types` | `401`, `403` |
| `GET /v1/operations/metrics` | `Accept` | `200` en JSON o en texto de Prometheus | `401`, `403` |
| Evento `notification_generated` | `kind: file_manager_job_failed`, `severity: error`, el tipo de trabajo, el archivo o la tarea, `retries_exhausted`, los intentos | una fila en la bandeja de salida | ninguno |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `operations.process_queue` | lectura, actualización, borrado pasada la retención |
| `operations.webservice_log` | lectura, borrado pasada la retención |
| `operations.audit_log` | lectura, inserción, borrado pasada la retención |
| `operations.deleted_record` | borrado pasada la retención |
| `file_manager.task`, `access_grant`, `upload` | lectura, borrado pasada la retención |
| `resilientmq.outbox_events`, `inbox_events`, `metric_events` | lectura, inserción, borrado pasada la retención |
