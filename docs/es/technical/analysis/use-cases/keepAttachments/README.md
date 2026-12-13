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
| API HTTP | frontera | Recibe las rutas de adjuntos y sus condiciones. |
| Guardián de acceso | control | Comprueba `files:read` o `attachments:write` y las bibliotecas que la identidad puede ver. |
| Gestor de adjuntos | control | Comprueba condiciones y tamaños, escribe en el proveedor y guarda las fichas con sus hechos. |
| Pasarela de proveedores | control | Escribe, lee y borra el contenido de los adjuntos. |
| Adjunto, Evento | entidad | La ficha del adjunto y los hechos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

El contenido se escribe en el proveedor antes de la transacción que guarda las fichas, así que una ficha nunca apunta a un contenido que no está. Escribir otra vez el mismo contenido con el mismo origen e idioma guarda la ficha pero no publica nada.
