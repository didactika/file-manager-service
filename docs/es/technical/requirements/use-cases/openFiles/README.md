---
id: UC-003
name: openFiles
title: Buscar archivos
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005
entryPoints: "GET /v1/libraries/:provider/:external_id/files"
includes: 
extends: 
---

# UC-003 Buscar archivos

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/openFiles/README.md) | [Diseño](../../../design/use-cases/openFiles/README.md) | [Implementación](../../../implementation/use-cases/openFiles/README.md) | [Pruebas](../../../implementation/use-cases/openFiles/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Encontrar los archivos de una biblioteca por su carpeta, estado, tipo, nombre o último cambio, página a página. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-005 |
| Entidades del dominio | Archivo, Biblioteca, Adjunto, Variante |

## Contexto

Una vez guardados los archivos, una aplicación los busca. Una biblioteca puede tener muchos, así que la lista se lee por páginas y una lista larga cuesta lo mismo al final que al principio.

## Precondiciones

- La aplicación tiene `files:read` y puede ver la biblioteca.

## Postcondiciones

- Éxito: la aplicación recibe una página de archivos con sus enlaces; nada cambia.
- Fallo: un filtro o una página erróneos se rechazan; nada cambia.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Lista los archivos de una biblioteca (`GET /v1/libraries/{provider}/{external_id}/files`), filtrados por `uuid`, `folder`, `status`, `media_type` (exacto o `type/*`), `q` y `updated_since`, con hasta 200 por página. | Abre la biblioteca y responde la página en HAL, del más nuevo al más antiguo, que continúa por cursor, o por número cuando se da `page`. |
| 2 | Pide `include=renditions`, `include=attachments` o los dos. | Añade los adjuntos desde la base de datos y las variantes que guarda cada archivo; solo las de más de `RENDITIONS_CACHE_SECONDS` se vuelven a pedir al proveedor. |
| 3 | Sigue el enlace a la página siguiente. | Continúa después del último archivo de la página anterior. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | Se envían `page` y `cursor` a la vez, el cursor no lo escribió el servicio o un parámetro no está en el contrato. | Responde `400`. | Paso 1 |
| A2 | 2 | `include` nombra algo distinto de `renditions` y `attachments`. | Responde `400`. | Paso 1 |
| A3 | 1 | La identidad no puede ver la biblioteca. | Responde `404`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-001 | Todo identificador que muestra el servicio es un `uuid`. |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
