---
id: UC-019
name: orderAttachmentContent
title: Pedir por el bus el contenido de un adjunto
status: draft
origin: code
sourceOfTruth: code
---

# UC-019 Pedir por el bus el contenido de un adjunto — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderAttachmentContent/README.md) | **Análisis** | [Diseño](../../../design/use-cases/orderAttachmentContent/README.md) | [Implementación](../../../implementation/use-cases/orderAttachmentContent/README.md) | [Pruebas](../../../implementation/use-cases/orderAttachmentContent/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/orderAttachmentContent/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| OrderConsumer | boundary | Recibe la orden del bus y la comprueba. |
| OrderController | control | Ejecuta la orden una vez y escribe su respuesta. |
| AttachmentController | control | Elige el adjunto y lee su contenido. |
| ProviderGateway | control | Lee el contenido en el proveedor. |
| EventOutbox | control | Guarda la respuesta hasta que se publica. |
| Order, Job, Attachment, Event | entity | La orden, su trabajo, la ficha y la respuesta. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Por idioma se prefiere la misma etiqueta sin distinguir mayúsculas, después la misma subetiqueta principal y la primera por clave.
