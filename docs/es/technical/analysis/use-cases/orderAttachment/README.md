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
| Recepción de órdenes | frontera | Lee la orden, la comprueba, responde en el momento un adjunto no válido, guarda y encola lo demás. |
| Trabajador | control | Ejecuta el trabajo de la orden. |
| Política de sustitución | control | Convierte `replace` y el adjunto que hay ahora en condiciones de escritura o en un rechazo. |
| Gestor de adjuntos | control | Escribe bajo las condiciones y guarda la ficha con la respuesta. |
| Respuestas a órdenes | control | Escribe la única respuesta de la orden. |
| Orden, Adjunto, Evento | entidad | La orden, el adjunto y la respuesta. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

La comprobación y la escritura son una sola decisión: la política se expresa como las condiciones de la API, así que una persona que cambia el adjunto entre las dos hace que la escritura falle en lugar de ser sobrescrita. La respuesta `attachment_stored` se escribe aunque no cambie nada, porque es la respuesta.
