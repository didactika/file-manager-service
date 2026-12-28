---
id: UC-010
name: orderReadGrant
title: Pedir un permiso de lectura por el bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-010 Pedir un permiso de lectura por el bus — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderReadGrant/README.md) | **Análisis** | [Diseño](../../../design/use-cases/orderReadGrant/README.md) | [Implementación](../../../implementation/use-cases/orderReadGrant/README.md) | [Pruebas](../../../implementation/use-cases/orderReadGrant/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/orderReadGrant/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| OrderConsumer | frontera | Recibe la orden del bus y la comprueba. |
| JobController | control | Toma los trabajos de la cola, los ejecuta y los reintenta. |
| OrderController | control | Ejecuta la orden una vez y escribe su respuesta. |
| ReadGrantController | control | Elige la variante y emite el permiso. |
| EventOutbox | control | Escribe cada evento en la transacción de su cambio. |
| Order, Job, File, ReadGrant, Event | entidad | La orden, su trabajo, el permiso y la respuesta. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

La identidad de una orden ve todas las bibliotecas y tiene `files:read`, `grants:create` y `attachments:write`: el bus es la frontera que se comprobó. Como el `uuid` de la respuesta se deriva de la orden, la propia bandeja de salida rechaza una segunda respuesta.
