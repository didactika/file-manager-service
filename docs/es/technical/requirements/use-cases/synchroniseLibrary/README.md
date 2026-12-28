---
id: UC-007
name: synchroniseLibrary
title: Sincronizar una biblioteca
actor: Operator
package: Libraries
status: draft
origin: code
sourceOfTruth: code
requirement: RF-010
entryPoints: "POST /v1/libraries/:provider/:external_id/sync, GET /v1/tasks/:uuid, LIBRARY_SYNC, LIBRARY_SYNC_PAGE"
includes: 
extends: 
---

# UC-007 Sincronizar una biblioteca

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/synchroniseLibrary/README.md) | [Diseño](../../../design/use-cases/synchroniseLibrary/README.md) | [Implementación](../../../implementation/use-cases/synchroniseLibrary/README.md) | [Pruebas](../../../implementation/use-cases/synchroniseLibrary/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Operador |
| Paquete | Bibliotecas |
| Objetivo | Poner los registros de una biblioteca al día con lo que tiene su proveedor, incluidos los archivos creados fuera del servicio. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-010 |
| Entidades del dominio | Biblioteca, Archivo, Adjunto, Tarea, Trabajo, Marca de borrado, Evento |

## Contexto

Una biblioteca puede tener ya archivos cuando se registra, y en el proveedor se pueden añadir o quitar archivos por otros medios. Una sincronización lee el proveedor página a página y pone al día los registros del servicio, publicando un hecho solo por lo que de verdad era distinto. Se ejecuta cuando el operador la pide y, si `LIBRARY_SYNC_INTERVAL_MINUTES` es mayor que `0`, con ese intervalo.

## Precondiciones

- El operador tiene `libraries:admin` y puede ver la biblioteca.
- El módulo del proveedor ofrece `listing`.

## Postcondiciones

- Éxito: se adoptan los archivos que el servicio no conocía, se ponen al día los conocidos y se quitan los archivos disponibles que el proveedor ya no tiene; la tarea termina en `completed` con los recuentos de creados, actualizados y borrados, y se escribe `library_synchronised`.
- Fallo: la tarea termina en `failed` con el motivo; lo que aplicaron las páginas anteriores queda aplicado.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Pide una sincronización de una biblioteca (`POST /v1/libraries/{provider}/{external_id}/sync`). | Exige la capacidad `listing`; crea una tarea `library_sync` y encola `LIBRARY_SYNC` en una transacción, y responde `202` con la tarea. |
| 2 |  | El worker marca la tarea como `running` y encola la primera página, con la hora en que empezó la sincronización. |
| 3 |  | Para cada página, del mayor tamaño que lista el proveedor, pone al día los archivos conocidos mediante el guardián del estado y registra los adjuntos que no conocía. |
| 4 |  | Adopta los archivos que no conocía, en una transacción por página con un `file_imported` por archivo; mueve los contadores y encola la página siguiente. |
| 5 |  | Tras la última página, quita en lotes de 500 los archivos `available` creados antes del comienzo que ninguna página listó, cada uno con su marca de borrado y `file_deleted`. |
| 6 |  | Cierra la tarea con los recuentos y escribe `library_synchronised` en una transacción. |
| 7 | Sigue la tarea (`GET /v1/tasks/{uuid}`). | Responde su estado, contadores y resultado. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | Hay una sincronización de la biblioteca en cola o en marcha. | Responde `202` con esa tarea en lugar de empezar otra. | Fin |
| A2 | 1 | El módulo no puede listar. | Responde `501 not_supported`. | Fin |
| A3 | 4 | Un archivo listado tiene una marca de borrado. | No lo adopta. | Paso 4 |
| A4 | 5 | Un archivo que no está `available` no aparece en la lista. | Lo mantiene: su contenido aún puede estar llegando. | Paso 6 |
| A5 | 2, 3 | La biblioteca se eliminó entretanto. | Cierra la tarea en `failed` con el motivo y omite el trabajo. | Fin |
| A6 | 3 | Una página sigue fallando hasta `WORKER_MAX_ATTEMPTS`. | El trabajo termina en `FAILED`, se escribe `notification_generated` y la tarea se cierra en `failed` con `retries_exhausted`. | Fin |
| A7 | 3 | El proveedor tiene listo un archivo que había desistido de preparar. | Lo pasa a `available` y publica `file_available`. | Paso 4 |
| A8 | 1 | `LIBRARY_SYNC_INTERVAL_MINUTES` es mayor que `0` y a la biblioteca le toca. | El worker inicia él mismo la sincronización, como `scheduler`. | Paso 2 |
| A9 | 5 | El proveedor no lista nada, o los archivos que faltan superan el `LIBRARY_SYNC_MAX_DELETE_PERCENT` de la biblioteca. | Retiene las retiradas, escribe `notification_generated` y cierra la tarea `completed` con el resultado `withheld`. | Paso 6 |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-004 | Un archivo pasa a `available` cuando el proveedor dice que su contenido está listo, también si había desistido de prepararlo. |
| RN-006 | Solo las diferencias reales publican hechos. |
| RN-012 | Un archivo borrado por el servicio no vuelve mientras se guarde su marca. |
| RN-013 | Una sincronización quita, al final, solo los archivos `available` creados antes de que empezara que el proveedor no listó. |
| RN-014 | Una sola sincronización a la vez por biblioteca. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
