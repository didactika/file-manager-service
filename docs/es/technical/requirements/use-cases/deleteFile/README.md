---
id: UC-015
name: deleteFile
title: Borrar archivos
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005, RF-015
entryPoints: "DELETE /v1/files/:uuid, POST /v1/files/batch/delete, GET /v1/tasks/:uuid, BATCH_DELETE, PROVIDER_OBJECT_DELETION"
includes: 
extends: 
---

# UC-015 Borrar archivos

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/deleteFile/README.md) | [Diseño](../../../design/use-cases/deleteFile/README.md) | [Implementación](../../../implementation/use-cases/deleteFile/README.md) | [Pruebas](../../../implementation/use-cases/deleteFile/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Borrar un archivo, o muchos en una sola llamada, aquí y en el proveedor. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-005, RF-015 |
| Entidades del dominio | Archivo, Biblioteca, Tarea, Trabajo, Marca de borrado, Evento |

## Contexto

Una aplicación borra lo que ya no necesita. Primero se va el registro, así que el archivo deja de existir para todos al momento; su contenido se quita del proveedor justo después, y un trabajo se asegura de ello si eso falla.

## Precondiciones

- La aplicación tiene `files:delete` y puede ver las bibliotecas implicadas.

## Postcondiciones

- Éxito: cada archivo borrado desaparece de aquí, con una marca de borrado y `file_deleted`, y su contenido se quita del proveedor, al momento o con su trabajo.
- Fallo: una petición rechazada no borra nada.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Borra un archivo (`DELETE /v1/files/{uuid}`). | En una transacción borra el registro, con sus adjuntos, subidas y permisos, deja la marca de borrado, escribe `file_deleted` y encola `PROVIDER_OBJECT_DELETION` para cinco minutos después. |
| 2 |  | Quita el contenido del proveedor al momento y cancela el trabajo. |
| 3 |  | Escribe la acción en el registro de auditoría y responde `204`. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 2 | El proveedor no puede quitarlo ahora, o el proceso se detiene antes. | Responde `204` igualmente; el trabajo lo quita más tarde y lo vuelve a intentar hasta que el proveedor lo confirma. | Fin |
| A2 | 1 | Hasta 10.000 archivos en una llamada (`POST /v1/files/batch/delete`), 100 como máximo. | Los borra, biblioteca por biblioteca, y responde `200` con el resultado de cada uno, `deleted` o `not_found`. | Fin |
| A3 | 1 | El lote tiene más de 100 archivos. | Crea una tarea `batch_delete`, encola `BATCH_DELETE` y responde `202` con la tarea; el worker la ejecuta en partes de 100, tras comprobar otra vez que el solicitante tiene `files:delete`, y `GET /v1/tasks/{uuid}` muestra hasta dónde llegó. | Fin |
| A4 | 1 | El archivo no existe o no se puede ver. | Responde `404`, o `not_found` para ese elemento de un lote. | Fin |
| A5 | 1 | El archivo ya se borró, también por una llamada que se ejecuta a la vez. | Responde `410 file_deleted` y no publica nada. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |
| RN-007 | Los lotes de hasta 100 se hacen en la llamada; hasta 10.000 pasan a ser una tarea. |
| RN-012 | Un archivo borrado deja una marca que impide que vuelva. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
