---
id: UC-006
name: keepAttachments
title: Guardar los adjuntos de un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-006 Guardar los adjuntos de un archivo — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/keepAttachments/README.md) | **Análisis** | [Diseño](../../../design/use-cases/keepAttachments/README.md) | [Implementación](../../../implementation/use-cases/keepAttachments/README.md) | [Pruebas](../../../implementation/use-cases/keepAttachments/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/keepAttachments/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| AttachmentsApi | frontera | Recibe las rutas de adjuntos. |
| AccessGuard | control | Comprueba la clave o el token, el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| AttachmentController | control | Escribe los adjuntos con sus condiciones y guarda sus fichas. |
| ProviderGateway | control | Habla con el proveedor mediante su módulo. |
| EventOutbox | control | Escribe cada evento en la transacción de su cambio. |
| File, Attachment, Event | entidad | El archivo, la ficha y lo que se comunica. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

El contenido se escribe en el proveedor antes de la transacción que guarda las fichas, así que una ficha nunca apunta a un contenido que no está. Escribir otra vez el mismo contenido con el mismo origen e idioma guarda la ficha pero no publica nada.
