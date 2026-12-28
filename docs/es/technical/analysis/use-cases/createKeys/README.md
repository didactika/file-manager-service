---
id: UC-021
name: createKeys
title: Crear claves
status: draft
origin: code
sourceOfTruth: code
---

# UC-021 Crear claves — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/createKeys/README.md) | **Análisis** | [Diseño](../../../design/use-cases/createKeys/README.md) | [Implementación](../../../implementation/use-cases/createKeys/README.md) | [Pruebas](../../../implementation/use-cases/createKeys/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/createKeys/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| CreateKeysCommand | boundary | Lee los argumentos e imprime. |
| CreateKeysController | control | Crea secretos y pares de claves. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

La orden no usa la base de datos. Una clave perdida no se recupera: se crea otra y se quita la entrada antigua.
