---
id: UC-014
name: refreshFile
title: Actualizar un archivo desde su proveedor
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005
entryPoints: "POST /v1/files/:uuid/refresh"
includes: 
extends: 
---

# UC-014 Actualizar un archivo desde su proveedor

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/refreshFile/README.md) | [Diseño](../../../design/use-cases/refreshFile/README.md) | [Implementación](../../../implementation/use-cases/refreshFile/README.md) | [Pruebas](../../../implementation/use-cases/refreshFile/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Leer ahora el estado de un archivo en su proveedor, sin esperar a un aviso o a una comprobación. |
| Tipo | Secundario |
| Nivel | Objetivo de usuario |
| Requisito | RF-005 |
| Entidades del dominio | Archivo, Biblioteca, Evento, Marca de borrado |

## Contexto

El servicio conoce el estado de un archivo por las subidas, los avisos y las comprobaciones. Cuando una aplicación sospecha que el registro va retrasado, pide al servicio que vuelva a leer el proveedor.

## Precondiciones

- La aplicación tiene `files:write` y puede ver la biblioteca del archivo.

## Postcondiciones

- Éxito: el registro sigue al proveedor, con el hecho que corresponde.
- Fallo: el registro se queda como estaba cuando el proveedor no puede responder.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Pide actualizar un archivo (`POST /v1/files/{uuid}/refresh`). | Encuentra el archivo y lee su estado en el proveedor con una llamada. |
| 2 |  | Aplica el estado, con el evento de lo que cambió, y responde `200` con el archivo. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 2 | El proveedor ya no tiene un archivo cuyo contenido había llegado. | Lo olvida, escribe `file_deleted` y responde `404`. | Fin |
| A2 | 1 | El proveedor aún no ha reservado el archivo. | Responde el archivo como está, sin llamar al proveedor. | Fin |
| A3 | 1 | El archivo no existe o no se puede ver, o se borró. | Responde `404`, o `410 file_deleted`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-004 | Un archivo pasa a `available` solo cuando el proveedor dice que su contenido está listo; un archivo `pending_upload` que el proveedor no tiene no se borra. |
| RN-006 | `file_updated` lleva solo lo que cambió de verdad. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
