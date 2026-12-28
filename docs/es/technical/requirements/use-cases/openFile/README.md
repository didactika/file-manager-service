---
id: UC-012
name: openFile
title: Leer un archivo
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005
entryPoints: "GET /v1/files/:uuid, POST /v1/files/batch/get"
includes: 
extends: 
---

# UC-012 Leer un archivo

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/openFile/README.md) | [Diseño](../../../design/use-cases/openFile/README.md) | [Implementación](../../../implementation/use-cases/openFile/README.md) | [Pruebas](../../../implementation/use-cases/openFile/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Leer el registro de un archivo, o de varios a la vez, por su `uuid`. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-005 |
| Entidades del dominio | Archivo, Biblioteca, Adjunto, Variante, Marca de borrado |

## Contexto

Una aplicación que guarda el `uuid` de sus archivos pregunta por su estado: qué son, dónde están archivados, qué variantes se pueden leer y qué adjuntos llevan.

## Precondiciones

- La aplicación tiene `files:read` y puede ver las bibliotecas implicadas.

## Postcondiciones

- Éxito: se responden los archivos que la identidad puede ver; nada cambia.
- Fallo: no se responde nada sobre un archivo que la identidad no puede ver.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Lee un archivo (`GET /v1/files/{uuid}`), opcionalmente con `include`. | Responde el archivo con el bloque de su proveedor y lo que pide `include`. |
| 2 | Lee hasta 500 archivos a la vez (`POST /v1/files/batch/get`). | Responde los archivos encontrados en `items` y los `uuid` de los demás en `not_found`. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | El archivo no existe, o está en una biblioteca que la identidad no puede ver. | Responde `404`. | Fin |
| A2 | 1 | El archivo se borró y su marca de borrado sigue vigente. | Responde `410 file_deleted`. | Fin |
| A3 | 1, 2 | Se piden las variantes de un archivo que no está `available`. | Responde una lista de variantes vacía. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-001 | Todo identificador que muestra el servicio es un `uuid`. |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |
| RN-012 | Un archivo borrado deja una marca que impide que vuelva. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
