---
id: UC-012
name: openFile
title: Leer un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-012 Leer un archivo — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFile/README.md) | **Análisis** | [Diseño](../../../design/use-cases/openFile/README.md) | [Implementación](../../../implementation/use-cases/openFile/README.md) | [Pruebas](../../../implementation/use-cases/openFile/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/openFile/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FilesApi | boundary | Recibe las rutas de lectura. |
| AccessGuard | control | Comprueba el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FileController | control | Encuentra los archivos que la identidad puede ver. |
| ProviderGateway | control | Da las variantes de un archivo. |
| File, Attachment, DeletionMark | entity | El registro, sus adjuntos y la memoria de un borrado. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Leer varios archivos nunca falla por uno de ellos: los no encontrados se listan aparte.
