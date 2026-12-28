---
id: UC-008
name: receiveProviderNotice
title: Recibir un aviso del proveedor
actor: StorageProvider
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-011
entryPoints: "POST /v1/providers/:provider/webhooks/:external_id, PROVIDER_NOTIFICATION"
includes: 
extends: 
---

# UC-008 Recibir un aviso del proveedor

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/receiveProviderNotice/README.md) | [Diseño](../../../design/use-cases/receiveProviderNotice/README.md) | [Implementación](../../../implementation/use-cases/receiveProviderNotice/README.md) | [Pruebas](../../../implementation/use-cases/receiveProviderNotice/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Proveedor de almacenamiento |
| Paquete | Archivos |
| Objetivo | Decir al servicio que algo le pasó a un archivo, para que su registro siga al proveedor. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-011 |
| Entidades del dominio | Archivo, Biblioteca, Trabajo, Evento, Entrada de auditoría |

## Contexto

Algunos proveedores, como una biblioteca de vídeos que codifica lo que recibe, envían un aviso cuando un archivo cambia: terminó la codificación, se borró el vídeo. El servicio trata el aviso solo como una pista: comprueba la firma, y un trabajo lee el estado real en el proveedor antes de cambiar nada. Un aviso falso o repetido cuesta como mucho una llamada al proveedor.

## Precondiciones

- La biblioteca está registrada, su módulo ofrece `webhooks` y la biblioteca tiene el secreto que firma sus avisos.

## Postcondiciones

- Éxito: queda encolado un trabajo `PROVIDER_NOTIFICATION` y, una vez ejecutado, el archivo sigue el estado del proveedor con el hecho que corresponde.
- Fallo: no se encola nada; un aviso cuya firma no coincide se escribe en el registro de auditoría.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Envía un aviso a `POST /v1/providers/{provider}/webhooks/{external_id}`, sin ninguna clave del servicio. | Abre la biblioteca que la dirección nombra con su proveedor y su `external_id`, y exige la capacidad `webhooks`. |
| 2 |  | Pide al módulo que compruebe la firma del cuerpo en bruto con el secreto de la biblioteca y que lea qué archivo nombra el aviso. |
| 3 |  | Encola un trabajo `PROVIDER_NOTIFICATION` para esa biblioteca y ese archivo, y responde `202`. |
| 4 |  | El worker busca el archivo por su lugar en el proveedor, lee allí su estado y lo aplica: `file_available` cuando el contenido quedó listo, `file_updated` cuando cambió su tamaño o su duración, `file_deleted` cuando un archivo disponible ya no está. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 2 | La firma no coincide, o el aviso nombra otra biblioteca. | Responde `401 invalid_signature` y escribe el rechazo en el registro de auditoría; no se encola nada. | Fin |
| A2 | 1 | La biblioteca no existe, o su módulo no acepta avisos. | Responde `404`, o `501 not_supported`. | Fin |
| A3 | 3 | Aún espera un trabajo para el mismo archivo. | No encola un segundo. | Fin |
| A4 | 4 | El archivo no se conoce aquí: se creó fuera del servicio o se borró a través de él. | Omite el trabajo; una sincronización adopta los archivos creados fuera. | Fin |
| A5 | 4 | La biblioteca se eliminó entretanto. | Omite el trabajo. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-004 | Un archivo `pending_upload` que el proveedor no tiene no se borra. |
| RN-015 | Un aviso es una pista: el estado se lee en el proveedor antes de cambiar nada. |
| RN-019 | El mismo trabajo no se encola dos veces mientras uno no ha terminado. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
