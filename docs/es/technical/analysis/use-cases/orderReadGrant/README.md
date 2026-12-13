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
| Recepción de órdenes | frontera | Lee las órdenes del bus, comprueba firmas y esquemas, las guarda y encola un trabajo. |
| Trabajador | control | Ejecuta el trabajo de la orden. |
| Gestor de permisos | control | Comprueba el archivo y la versión y emite el permiso. |
| Respuestas a órdenes | control | Deriva el `uuid` de la respuesta y la escribe una sola vez. |
| Sellador de campos | control | Sella la dirección para el solicitante. |
| Orden, Permiso de lectura, Evento | entidad | La orden, el permiso emitido y la respuesta. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

La identidad de una orden ve todas las bibliotecas y tiene `files:read`, `grants:create` y `attachments:write`: el bus es la frontera que se comprobó. Como el `uuid` de la respuesta se deriva de la orden, la propia bandeja de salida rechaza una segunda respuesta.
