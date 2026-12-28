---
id: UC-011
name: orderAttachment
title: Pedir un adjunto por el bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-011 Pedir un adjunto por el bus — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderAttachment/README.md) | **Análisis** | [Diseño](../../../design/use-cases/orderAttachment/README.md) | [Implementación](../../../implementation/use-cases/orderAttachment/README.md) | [Pruebas](../../../implementation/use-cases/orderAttachment/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/orderAttachment/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| OrderConsumer | frontera | Recibe la orden del bus y la comprueba. |
| JobController | control | Toma los trabajos de la cola, los ejecuta y los reintenta. |
| OrderController | control | Ejecuta la orden una vez y escribe su respuesta. |
| AttachmentController | control | Decide según `replace` y escribe el adjunto. |
| ProviderGateway | control | Habla con el proveedor mediante su módulo. |
| EventOutbox | control | Escribe cada evento en la transacción de su cambio. |
| Order, Job, Attachment, Event | entidad | La orden, su trabajo, la ficha y la respuesta. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

La comprobación y la escritura son una sola decisión: la política se expresa como las condiciones de la API, así que una persona que cambia el adjunto entre las dos hace que la escritura falle en lugar de ser sobrescrita. La respuesta `attachment_stored` se escribe aunque no cambie nada, porque es la respuesta.
