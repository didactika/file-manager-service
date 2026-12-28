---
id: UC-017
name: createFolder
title: Crear una carpeta
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-006
entryPoints: "POST /v1/libraries/:provider/:external_id/folders"
includes: 
extends: 
---

# UC-017 Crear una carpeta

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/createFolder/README.md) | [Diseño](../../../design/use-cases/createFolder/README.md) | [Implementación](../../../implementation/use-cases/createFolder/README.md) | [Pruebas](../../../implementation/use-cases/createFolder/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Crear una carpeta vacía en una biblioteca. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-006 |
| Entidades del dominio | Carpeta, Biblioteca |

## Contexto

Una aplicación prepara la agrupación antes de tener archivos que poner en ella.

## Precondiciones

- La aplicación tiene `files:write` y puede ver la biblioteca.

## Postcondiciones

- Éxito: la carpeta existe y la acción queda en el registro de auditoría.
- Fallo: no se crea nada.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Crea una carpeta con su ruta (`POST /v1/libraries/{provider}/{external_id}/folders`). | La guarda y responde `201` con su ruta y su número de archivos. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | La carpeta ya existe. | La responde igual; no es un error. | Fin |
| A2 | 1 | La ruta no es válida. | Responde `400`. | Paso 1 |
| A3 | 1 | La identidad no puede ver la biblioteca. | Responde `404`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
