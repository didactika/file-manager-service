---
id: UC-016
name: openFolders
title: Listar las carpetas
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-006
entryPoints: "GET /v1/libraries/:provider/:external_id/folders"
includes: 
extends: 
---

# UC-016 Listar las carpetas

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/openFolders/README.md) | [Diseño](../../../design/use-cases/openFolders/README.md) | [Implementación](../../../implementation/use-cases/openFolders/README.md) | [Pruebas](../../../implementation/use-cases/openFolders/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Ver cómo se agrupan los archivos de una biblioteca. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-006 |
| Entidades del dominio | Carpeta, Archivo, Biblioteca |

## Contexto

Las carpetas agrupan los archivos de una biblioteca. Una aplicación las lee para mostrar un árbol o elegir dónde archivar algo.

## Precondiciones

- La aplicación tiene `files:read` y puede ver la biblioteca.

## Postcondiciones

- Éxito: la aplicación recibe una página de carpetas; nada cambia.
- Fallo: no se responde nada sobre una biblioteca que la identidad no puede ver.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Lista las carpetas de una biblioteca (`GET /v1/libraries/{provider}/{external_id}/folders`). | Responde una página HAL de carpetas ordenadas por ruta, cada una con el número de archivos que contiene directamente. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | Se da `parent`. | Responde solo las carpetas que están directamente dentro. | Fin |
| A2 | 1 | La identidad no puede ver la biblioteca. | Responde `404`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
