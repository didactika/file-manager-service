---
id: UC-021
name: createKeys
title: Crear claves
actor: Operator
package: Operations
status: draft
origin: code
sourceOfTruth: code
requirement: RF-018
entryPoints: main.keys
includes: 
extends: 
---

# UC-021 Crear claves

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/createKeys/README.md) | [Diseño](../../../design/use-cases/createKeys/README.md) | [Implementación](../../../implementation/use-cases/createKeys/README.md) | [Pruebas](../../../implementation/use-cases/createKeys/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Operador |
| Paquete | Operaciones |
| Objetivo | Crear una clave de servicio para quien llama, o las claves que firman y sellan los mensajes del servicio. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-018 |
| Entidades del dominio | — |

## Contexto

Quienes llaman a la API necesitan una clave, y el bus puede exigir firmas y campos sellados. El operador crea ambas con una orden de consola que las imprime y no escribe nada.

## Precondiciones

- El operador puede ejecutar la imagen o el servicio compilado.

## Postcondiciones

- Éxito: la clave y la entrada que hay que añadir a la configuración se imprimen una sola vez.
- Fallo: se imprime un error y la orden termina con un código distinto de cero.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Ejecuta `keys` con `--id`, `--scopes` y, opcionalmente, `--libraries` y `--expires`. | Comprueba los argumentos, crea un secreto aleatorio y pone en la entrada solo su huella Argon2id. |
| 2 |  | Imprime la clave y la entrada para `AUTH_KEYS_FILE`. |
| 3 | Añade la entrada al archivo de claves y entrega la clave a quien va a usarla. |  |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | `--event-keys` con `--namespace`. | Crea una clave de firma Ed25519 y una clave X25519, y las imprime con las entradas que otros servicios añaden a sus archivos; `--types` lista los tipos de mensaje que puede firmar. | Fin |
| A2 | 1 | Falta un argumento o está mal. | Imprime el motivo y termina con código 1. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| — | Solo se guarda la huella de una clave de servicio; la clave se muestra una vez. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
