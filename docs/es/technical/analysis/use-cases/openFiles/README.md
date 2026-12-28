---
id: UC-003
name: openFiles
title: Buscar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Buscar archivos — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFiles/README.md) | **Análisis** | [Diseño](../../../design/use-cases/openFiles/README.md) | [Implementación](../../../implementation/use-cases/openFiles/README.md) | [Pruebas](../../../implementation/use-cases/openFiles/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/openFiles/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FilesApi | boundary | Recibe la ruta de la lista. |
| AccessGuard | control | Comprueba el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FileController | control | Filtra y pagina los archivos de una biblioteca. |
| ProviderGateway | control | Da las variantes que ya no están al día. |
| File, Library, Attachment | entity | Lo que se lista y dónde está. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

El total cuenta todos los archivos que cumplen los filtros, no solo los de la página.
