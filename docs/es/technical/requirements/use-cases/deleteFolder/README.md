---
id: UC-018
name: deleteFolder
title: Borrar una carpeta
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-006
entryPoints: "DELETE /v1/libraries/:provider/:external_id/folders"
includes: 
extends: 
---

# UC-018 Borrar una carpeta

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/deleteFolder/README.md) | [Diseño](../../../design/use-cases/deleteFolder/README.md) | [Implementación](../../../implementation/use-cases/deleteFolder/README.md) | [Pruebas](../../../implementation/use-cases/deleteFolder/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Quitar una carpeta, con sus subcarpetas, que no contenga ningún archivo. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-006 |
| Entidades del dominio | Carpeta, Archivo, Biblioteca |

## Contexto

Una aplicación ordena una agrupación que ya no usa. Borrar una carpeta nunca borra archivos.

## Precondiciones

- La aplicación tiene `files:delete` y puede ver la biblioteca.

## Postcondiciones

- Éxito: la carpeta y sus subcarpetas desaparecen y la acción queda en el registro de auditoría.
- Fallo: no se borra nada.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Borra una carpeta por su ruta (`DELETE /v1/libraries/{provider}/{external_id}/folders`). | Comprueba que ni ella ni sus subcarpetas contienen archivos, las borra y responde `204`. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | La carpeta o una de sus subcarpetas aún contiene archivos. | Responde `409 folder_not_empty`. | Fin |
| A2 | 1 | No existe la carpeta, o la identidad no puede ver la biblioteca. | Responde `404`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
