---
id: UC-010
name: orderReadGrant
title: Pedir un permiso de lectura por el bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-010 Pedir un permiso de lectura por el bus — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderReadGrant/README.md) | [Análisis](../../../analysis/use-cases/orderReadGrant/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/orderReadGrant/README.md) | [Pruebas](../../../implementation/use-cases/orderReadGrant/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/orderReadGrant/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `OrderSubscriberService.handlers`, `queueGrant` | subscriber | `src/modules/orders/order-subscriber.service.ts` |
| `MessageGuard` | seguridad de mensajes | `src/modules/events/security/message-guard.ts` |
| `IssueReadGrantRunner` | ejecutor de trabajos | `src/modules/grants/issue-read-grant.runner.ts` |
| `RenditionPicker.lightestWithAudio` | servicio | `src/modules/grants/rendition-picker.ts` |
| `RenditionChoice.withAudio` | regla | `src/modules/grants/rendition-choice.ts` |
| `GrantsService.issue` | servicio | `src/modules/grants/grants.service.ts` |
| `OrderAnswers.uuidOf`, `answered`, `answer` | servicio | `src/modules/orders/order-answers.ts` |
| `OrderIdentity.of` | identidad | `src/modules/orders/order-identity.ts` |
| `FieldSealer.seal` | seguridad de mensajes | `src/modules/events/security/field-sealer.ts` |
| `IssueReadGrantOrderSchema` | esquema | `src/modules/orders/order.schemas.ts` |

## Secuencia

### Recogida de la orden

![Secuencia: recogida de la orden](./sequence.svg)

### Emisión y respuesta

![Secuencia: emisión y respuesta](./sequence-issue.svg)

### Elección de la variante para audio

![Secuencia: elección de la variante para audio](./sequence-rendition.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| Orden `<EVENT_NAMESPACE>.issue_read_grant` | `uuid`, `fired_at`, `request` (`uuid`, `reference`), `requester`, `file.uuid`, `rendition`, `expires_in_seconds`, `max_uses` | un trabajo | se confirma sin respuesta si no es de confianza o no es válida |
| Respuesta `read_grant_issued` | la orden | `request`, `requester`, `file`, `grant` (`uuid`, `rendition`, `url`, `expires_at`, `max_uses`) | ninguno |
| Respuesta `read_grant_refused` | la orden | `request`, `requester`, `file`, `failure` (`reason_code`, `message`, `retryable`) | `file_not_found`, `file_not_available`, `no_audio`, `rendition_not_found`, `retries_exhausted` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `resilientmq.inbox_events` | inserción |
| `operations.process_queue` | inserción de `ISSUE_READ_GRANT` |
| `file_manager.access_grant` | inserción |
| `resilientmq.outbox_events` | lectura (¿tiene respuesta?), inserción de la respuesta |
| `operations.audit_log` | inserción |
