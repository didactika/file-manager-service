---
id: UC-020
name: orderGrantRevocation
title: Pedir por el bus la revocación de permisos de lectura
status: draft
origin: code
sourceOfTruth: code
---

# UC-020 Pedir por el bus la revocación de permisos de lectura — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderGrantRevocation/README.md) | **Análisis** | [Diseño](../../../design/use-cases/orderGrantRevocation/README.md) | [Implementación](../../../implementation/use-cases/orderGrantRevocation/README.md) | [Pruebas](../../../implementation/use-cases/orderGrantRevocation/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/orderGrantRevocation/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| OrderConsumer | boundary | Recibe la orden del bus y la comprueba. |
| OrderController | control | Ejecuta la orden una vez y escribe su respuesta. |
| ReadGrantController | control | Revoca los permisos del solicitante. |
| EventOutbox | control | Guarda la respuesta hasta que se publica. |
| Order, Job, ReadGrant, Event | entity | La orden, su trabajo, los permisos y la respuesta. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Un permiso emitido a otro solicitante se informa como no encontrado, como si no existiera.
