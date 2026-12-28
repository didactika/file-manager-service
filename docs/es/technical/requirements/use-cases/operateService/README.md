---
id: UC-009
name: operateService
title: Operar el servicio
actor: Operator
package: Operations
status: draft
origin: code
sourceOfTruth: code
requirement: RF-012
entryPoints: main.api, main.worker, main.publisher, main.subscriber, GET /v1/openapi.json, GET /v1/openapi.yaml, GET /v1/asyncapi.json, GET /v1/asyncapi.yaml, GET /v1/operations/queue, GET /v1/operations/metrics, GET /health/live, GET /health/ready, RETENTION_CLEANUP
includes: 
extends: 
---

# UC-009 Operar el servicio

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/operateService/README.md) | [Diseño](../../../design/use-cases/operateService/README.md) | [Implementación](../../../implementation/use-cases/operateService/README.md) | [Pruebas](../../../implementation/use-cases/operateService/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Operador |
| Paquete | Operaciones |
| Objetivo | Vigilar la salud, la cola y las cifras del servicio, enterarse de los trabajos que fallaron e impedir que la base de datos crezca sin fin. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-012 |
| Entidades del dominio | Trabajo, Tarea, Entrada de auditoría, Evento |

## Contexto

Quien ejecuta el servicio necesita saber que está en marcha, si el trabajo en segundo plano se acumula, cómo responden los proveedores y si se rechazan permisos, sin abrir la base de datos. El trabajo que falla del todo debe llegar a alguien, y los registros de operación no deben crecer para siempre.

## Precondiciones

- Las rutas de salud no necesitan credencial; la cola y las métricas necesitan el permiso `operations:read`.

## Postcondiciones

- Éxito: el operador ve la salud, la cola por tipo y las cifras de la última hora; cada trabajo que termina en `FAILED` se anuncia con `notification_generated`; los registros que pasaron su retención se borran.
- Fallo: una petición sin el permiso se rechaza y se escribe en el registro de auditoría.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Comprueba que un proceso está en marcha (`GET /health/live`) y que puede atender (`GET /health/ready`). | Responde `200`; `ready` responde `503` cuando la base de datos no responde. |
| 2 | Lee la cola por tipo de trabajo (`GET /v1/operations/queue`). | Responde, por tipo, los trabajos pendientes, en proceso, en reintento y fallidos, y cuánto lleva esperando el pendiente más antiguo. |
| 3 | Lee las cifras de la última hora (`GET /v1/operations/metrics`), en JSON o, con `Accept: text/plain`, en el formato de texto de Prometheus. | Responde los mensajes publicados, consumidos, reintentados, enviados a la cola de descarte y las reconexiones; la cola; las llamadas por proveedor con fallos y duración media; los permisos creados, usados y rechazados. |
| 4 | Recibe `notification_generated` en el bus. | Lo escribe cuando un trabajo termina en `FAILED`, en la transacción que registra el fallo, y en la misma transacción cierra su tarea como fallida y responde su orden con `retries_exhausted`. |
| 5 |  | Una vez cada `RETENTION_INTERVAL_MS`, el worker encola un trabajo de retención por destino, y cada uno borra en lotes de 5.000 lo que pasó su retención. |
| 6 | Lee los contratos de la API y de los mensajes (`GET /v1/openapi.json`, `openapi.yaml`, `asyncapi.json`, `asyncapi.yaml`), con `files:read`. | Responde los documentos de la versión en marcha. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 2, 3 | La llamada no trae una credencial válida, o le falta `operations:read`. | Responde `401` o `403` y escribe el rechazo en el registro de auditoría. | Fin |
| A2 | 4 | Un trabajo pide que se vuelva a probar. | Gasta un intento y vuelve tras una espera aleatoria de hasta 2, 4, 8 … segundos, como mucho 15 minutos; esperar al proveedor no gasta intentos, hasta 400 esperas. | Paso 4 |
| A3 | 4 | Un worker se detiene mientras tiene un trabajo. | Su reserva se recupera tras diez veces `WORKER_POLL_MAX_MS`, como mínimo cinco minutos, y otro worker ejecuta el trabajo. | Paso 4 |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-018 | Un trabajo que agota sus intentos termina en `FAILED`, publica `notification_generated`, cierra su tarea y responde su orden. |
| RN-019 | El mismo trabajo no se encola dos veces mientras uno no ha terminado. |
| RN-021 | Los registros de operación se borran cuando pasa su retención. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
