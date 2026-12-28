---
id: UC-021
name: createKeys
title: Crear claves
status: draft
origin: code
sourceOfTruth: code
---

# UC-021 Crear claves — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/createKeys/README.md) | [Análisis](../../../analysis/use-cases/createKeys/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/createKeys/README.md) | [Pruebas](../../../implementation/use-cases/createKeys/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/createKeys/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `main.keys` | orden de consola | `src/main.keys.ts` |
| `ServiceKeyFormat` | utilidad | `src/modules/auth/service-key.format.ts` |
| `EventCrypto` | utilidad | `src/modules/events/security/event-crypto.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `keys --id --scopes` | `--libraries`, `--expires` | la clave y su entrada | código de salida 1 |
| `keys --event-keys --namespace` | `--types` | dos pares de claves y sus entradas | código de salida 1 |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| — | no se lee ni se escribe nada |
