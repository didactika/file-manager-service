---
id: UC-013
name: editFile
title: Cambiar un archivo
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005, RF-015
entryPoints: "PATCH /v1/files/:uuid, POST /v1/files/batch/update, GET /v1/tasks/:uuid, BATCH_UPDATE"
includes: 
extends: 
---

# UC-013 Cambiar un archivo

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/editFile/README.md) | [Diseño](../../../design/use-cases/editFile/README.md) | [Implementación](../../../implementation/use-cases/editFile/README.md) | [Pruebas](../../../implementation/use-cases/editFile/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Cambiar el nombre, la carpeta o los metadatos de un archivo, o de muchos en una sola llamada. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-005, RF-015 |
| Entidades del dominio | Archivo, Carpeta, Biblioteca, Tarea, Trabajo, Evento |

## Contexto

Una aplicación cambia el nombre de los archivos, los mueve entre carpetas y los describe con metadatos. Los cambios de miles de archivos no deben bloquear una llamada, así que se convierten en una tarea que se ejecuta en segundo plano.

## Precondiciones

- La aplicación tiene `files:write` y puede ver las bibliotecas implicadas.

## Postcondiciones

- Éxito: cada cambio real se guarda con `file_updated`, que lleva solo lo que cambió.
- Fallo: una petición rechazada no cambia nada.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Cambia el nombre, la carpeta o los metadatos de un archivo (`PATCH /v1/files/{uuid}`). | Encuentra el archivo y se queda solo con lo que difiere. |
| 2 |  | En una transacción crea la carpeta si es nueva, guarda el archivo y escribe `file_updated` solo con los campos cambiados. |
| 3 |  | Escribe la acción en el registro de auditoría y responde `200` con el archivo. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | Cambios de hasta 10.000 archivos en una llamada (`POST /v1/files/batch/update`), 100 como máximo. | Los cambia en una transacción y responde `200` con el resultado de cada elemento, `updated` o `not_found`. | Fin |
| A2 | 1 | El lote tiene más de 100 archivos. | Crea una tarea `batch_update`, encola `BATCH_UPDATE` y responde `202` con la tarea. | Paso de A3 |
| A3 | A2 | El worker ejecuta la tarea. | Vuelve a comprobar el acceso de quien la pidió, ejecuta partes de 100, mueve los contadores y cierra la tarea `completed` con `clean` o `partial`; `GET /v1/tasks/{uuid}` muestra hasta dónde llegó. | Fin |
| A4 | A3 | La clave del solicitante ya no sirve, o ya no tiene `files:write`. | Cierra la tarea `failed` con `requester_revoked` o `scope_missing`. | Fin |
| A5 | 1 | No cambia nada de verdad. | No guarda nada ni escribe ningún evento. | Paso 3 |
| A6 | 1 | El archivo no existe o no se puede ver, o se borró. | Responde `404`, o `410 file_deleted`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |
| RN-006 | `file_updated` lleva solo lo que cambió de verdad. |
| RN-007 | Los lotes de hasta 100 se hacen en la llamada; hasta 10.000 pasan a ser una tarea. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
