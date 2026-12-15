---
id: UC-003
name: manageFiles
title: Buscar, cambiar y borrar archivos
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005, RF-006
includes: 
extends: 
---

# UC-003 Buscar, cambiar y borrar archivos

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/manageFiles/README.md) | [Diseño](../../../design/use-cases/manageFiles/README.md) | [Implementación](../../../implementation/use-cases/manageFiles/README.md) | [Pruebas](../../../implementation/use-cases/manageFiles/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Files |
| Objetivo | Encontrar los archivos de una biblioteca, cambiar su descripción, ponerlos en carpetas y borrarlos, uno a uno o por lotes. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-005, RF-006 |
| Entidades del dominio | File, Folder, Library, Task, Job, DeletionMark, Event |

## Contexto

Una vez guardados los archivos, una aplicación los busca, les cambia el nombre, los mueve entre carpetas, los describe con metadatos y borra lo que ya no necesita. Las limpiezas grandes y los cambios de miles de archivos no deben bloquear una llamada, así que se convierten en tareas que se ejecutan en segundo plano.

## Precondiciones

- La aplicación tiene `files:read` para leer, `files:write` para cambiar y `files:delete` para borrar, y puede ver las bibliotecas implicadas.

## Postcondiciones

- Éxito: los archivos leídos se responden solo de las bibliotecas que la identidad puede ver; cada cambio real se guarda con `file_updated`, que lleva solo lo que cambió; cada archivo borrado desaparece del proveedor y de aquí, con una marca de borrado y `file_deleted`.
- Fallo: un elemento rechazado no cambia nada; en un lote, cada elemento informa de su propio resultado.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Lista los archivos de una biblioteca, del más nuevo al más antiguo, filtrados por carpeta, estado, tipo de medio (exacto o `type/*`), idioma, texto del nombre y último cambio, hasta 200 por página (`GET /v1/libraries/{provider}/{external_id}/files`). | Responde la página en HAL, por número o por cursor, con sus enlaces; con `include`, añade las versiones que indica el proveedor y los adjuntos. |
| 2 | Lee un archivo (`GET /v1/files/{uuid}`) o hasta 500 (`POST /v1/files/batch/get`). | Responde los archivos encontrados y lista los `uuid` no encontrados. |
| 3 | Cambia el nombre, la carpeta o los metadatos de un archivo (`PATCH /v1/files/{uuid}`). | Guarda solo lo que difiere, crea la carpeta si es nueva y escribe `file_updated` solo con esos campos. |
| 4 | Borra un archivo (`DELETE /v1/files/{uuid}`). | Borra el contenido en el proveedor y después el registro con sus adjuntos, subidas y permisos; deja una marca de borrado y escribe `file_deleted`. |
| 5 | Organiza carpetas (`GET`, `POST`, `DELETE /v1/libraries/{provider}/{external_id}/folders`). | Lista las carpetas con su número de archivos, las crea y borra una carpeta con sus subcarpetas cuando no contienen ningún archivo. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 3, 4 | Cambios o borrados de hasta 10.000 archivos en una llamada (`POST /v1/files/batch/update`, `POST /v1/files/batch/delete`). | Hasta 100 se hacen en la llamada y se responden `200` con el resultado de cada elemento (`updated`, `deleted`, `not_found` o `rejected` con su código); más se responden `202` con una tarea. | Fin |
| A2 | A1 | El lote pasó a ser una tarea. | El trabajador lo ejecuta por partes con las bibliotecas de quien lo pidió, mueve sus contadores y la cierra; `GET /v1/tasks/{uuid}` muestra hasta dónde llegó. | Fin |
| A3 | 3 | No cambia nada de verdad. | No guarda nada ni escribe ningún evento. | Fin |
| A4 | 2 | La aplicación vuelve a preguntar al proveedor (`POST /v1/files/{uuid}/refresh`). | Lee el estado con una llamada y lo aplica; si el proveedor ya no tiene un archivo disponible, lo olvida y responde `404`. | Fin |
| A5 | 5 | La carpeta o una de sus subcarpetas aún contiene archivos. | Responde `409 folder_not_empty`. | Paso 5 |
| A6 | 1 | `include` nombra algo distinto de `renditions` y `attachments`. | Responde `400 invalid_request`. | Paso 1 |
| A7 | cualquiera | El archivo o la biblioteca es uno que la identidad no puede ver. | Responde `404`, o `not_found` para ese elemento de un lote. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-001 | Todo identificador que muestra el servicio es un `uuid`. |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |
| RN-006 | `file_updated` lleva solo lo que cambió de verdad. |
| RN-007 | Los lotes de hasta 100 se hacen en la llamada; hasta 10.000 pasan a ser una tarea. |
| RN-012 | Un archivo borrado deja una marca que impide que vuelva. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
