---
id: UC-014
name: refreshFile
title: Actualizar un archivo desde su proveedor
status: draft
origin: code
sourceOfTruth: code
---

# UC-014 Actualizar un archivo desde su proveedor — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/refreshFile/README.md) | **Análisis** | [Diseño](../../../design/use-cases/refreshFile/README.md) | [Implementación](../../../implementation/use-cases/refreshFile/README.md) | [Pruebas](../../../implementation/use-cases/refreshFile/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/refreshFile/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FilesApi | boundary | Recibe la ruta de actualización. |
| AccessGuard | control | Comprueba el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FileController | control | Encuentra el archivo y pide su estado. |
| ProviderGateway | control | Lee el estado en el proveedor. |
| FileStateController | control | Aplica el estado y publica solo lo que cambió. |
| File, Event | entity | El registro y sus hechos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Las mismas reglas aplican un estado venga de una actualización, un aviso, una comprobación o una sincronización.
