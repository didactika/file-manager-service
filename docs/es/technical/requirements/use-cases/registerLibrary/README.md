---
id: UC-001
name: registerLibrary
title: Registrar y mantener una biblioteca
actor: Operator
package: Libraries
status: draft
origin: code
sourceOfTruth: code
requirement: RF-001, RF-002
entryPoints: "GET /v1/providers, GET /v1/providers/:provider, GET /v1/libraries, GET /v1/libraries/:provider, POST /v1/libraries/:provider, GET /v1/libraries/:provider/:external_id, PATCH /v1/libraries/:provider/:external_id, DELETE /v1/libraries/:provider/:external_id, PUT /v1/libraries/:provider/:external_id/credentials, GET /v1/providers/bunny-stream/video-libraries, POST /v1/providers/bunny-stream/video-libraries, POST /v1/providers/bunny-stream/video-libraries/:id/registration, PUT /v1/providers/bunny-stream/video-libraries/:id/webhook, POST /v1/providers/bunny-storage/storage-zones"
includes: 
extends: 
---

# UC-001 Registrar y mantener una biblioteca

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/registerLibrary/README.md) | [Diseño](../../../design/use-cases/registerLibrary/README.md) | [Implementación](../../../implementation/use-cases/registerLibrary/README.md) | [Pruebas](../../../implementation/use-cases/registerLibrary/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Operador |
| Paquete | Bibliotecas |
| Objetivo | Poner a disposición de las aplicaciones un lugar de almacenamiento de un proveedor, con sus ajustes y credenciales, y mantenerlo al día. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-001, RF-002 |
| Entidades del dominio | Biblioteca, Credencial de biblioteca, Módulo de proveedor, Evento |

## Contexto

Una biblioteca es un lugar donde un proveedor guarda archivos: un bucket, un contenedor, una biblioteca de vídeos, una carpeta de un disco o un recurso WebDAV. Las aplicaciones solo la nombran; el operador la registra una vez con su proveedor y el identificador que le da el proveedor, y entrega al servicio las credenciales que la abren, de modo que ninguna aplicación las tenga nunca.

## Precondiciones

- El operador llama con una clave de servicio o un token que tiene el permiso `libraries:admin` y puede ver la biblioteca, o todas las de su proveedor.
- El módulo del proveedor está activado en `PROVIDERS`.

## Postcondiciones

- Éxito: la biblioteca existe una sola vez por proveedor y lugar en el proveedor, y se nombra con los dos: su proveedor y su `external_id`; sus credenciales se guardan, cifradas o como referencias, solo después de que el proveedor las aceptara; `library_registered`, `library_updated` o `library_removed` queda en la bandeja de salida con el cambio, y la acción queda en el registro de auditoría.
- Fallo: no se guarda nada; las credenciales que el proveedor rechazó no se guardan nunca.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Lista los módulos de proveedor del despliegue (`GET /v1/providers`). | Responde cada módulo con sus capacidades, el nombre y el esquema de su bloque y los nombres de las credenciales que pide. |
| 2 | Registra la biblioteca en su proveedor, con su nombre y el bloque del proveedor, que dice dónde está la biblioteca en el proveedor y sus ajustes (`POST /v1/libraries/{provider}`). | Comprueba los ajustes contra el módulo y rechaza una biblioteca que ya está registrada. Lo que identifica a la biblioteca en el proveedor pasa a ser su `external_id`. |
| 3 |  | Si el módulo no necesita credenciales, abre la biblioteca en el proveedor en ese momento. |
| 4 |  | Guarda la biblioteca y escribe `library_registered` en una transacción, y responde `201`. |
| 5 | Fija las credenciales, como valores o como referencias `secret:<name>` al directorio de secretos (`PUT /v1/libraries/{provider}/{external_id}/credentials`). | Comprueba que cada nombre es conocido y que cada uno obligatorio está fijado, resuelve las referencias y abre la biblioteca en el proveedor con ellas. |
| 6 |  | Guarda los valores cifrados con la clave maestra y las referencias como nombres, y responde solo sus nombres, orígenes, fechas y los cuatro últimos caracteres de los valores de al menos 12 caracteres. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 2 | El módulo del proveedor no existe o no está activado. | Responde `422 provider_not_available`. | Fin |
| A2 | 2 | La biblioteca ya está registrada. | Responde `409 library_exists`. | Fin |
| A3 | 2 | Un ajuste no es válido para el módulo, o el cuerpo contiene un campo que no tiene, como el bloque de otro proveedor. | Responde `400 invalid_request` nombrándolo. | Paso 2 |
| A4 | 5 | Un nombre de credencial es desconocido, o falta uno obligatorio que nunca se fijó. | Responde `400 invalid_request` con los nombres. | Paso 5 |
| A5 | 3, 5 | El proveedor rechaza la biblioteca o las credenciales. | Responde el error del módulo (`422 library_not_found_at_provider` o `502 provider_error`); no se guarda nada. | Paso 5 |
| A6 | 2 | El operador cambia el nombre o los ajustes del bloque del proveedor (`PATCH /v1/libraries/{provider}/{external_id}`). | Los guarda; escribe `library_updated` cuando cambió el nombre. Un bloque que nombra otro lugar del proveedor responde `422 library_place_fixed`. | Fin |
| A7 | 2 | El operador elimina la biblioteca (`DELETE /v1/libraries/{provider}/{external_id}`). | La borra con sus credenciales, archivos, carpetas y lo que cuelga de ellos, escribe `library_removed` y responde `204`; el contenido sigue en el proveedor. | Fin |
| A8 | cualquiera | La identidad no puede ver la biblioteca. | Responde `404`, como si no existiera. | Fin |
| A9 | 1 | El operador o una aplicación lista las bibliotecas, o lee una (`GET /v1/libraries`, `GET /v1/libraries/{provider}`, `GET /v1/libraries/{provider}/{external_id}`), con el permiso `files:read`. | Responde solo las bibliotecas que la identidad puede ver. | Fin |
| A10 | 2 | El despliegue tiene la clave de una cuenta de Bunny. | Lista y crea bibliotecas de vídeos, registra una con su webhook y crea zonas de almacenamiento (`/v1/providers/bunny-stream/video-libraries`, `/v1/providers/bunny-storage/storage-zones`). | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-002 | Una biblioteca que una identidad no puede ver responde como si no existiera. |
| RN-003 | Las credenciales se comprueban en el proveedor antes de guardarse, y nunca se devuelven. |
| RN-005 | Cada cambio escribe su evento en la misma transacción. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
