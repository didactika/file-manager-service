---
id: UC-016
name: openFolders
title: Listar las carpetas
status: draft
origin: code
sourceOfTruth: code
---

# UC-016 Listar las carpetas — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFolders/README.md) | **Análisis** | [Diseño](../../../design/use-cases/openFolders/README.md) | [Implementación](../../../implementation/use-cases/openFolders/README.md) | [Pruebas](../../../implementation/use-cases/openFolders/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/openFolders/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FoldersApi | boundary | Recibe las rutas de carpetas. |
| AccessGuard | control | Comprueba el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FolderController | control | Lista las carpetas de una biblioteca. |
| Folder, File, Library | entity | Las agrupaciones y lo que contienen. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Una carpeta existe cuando se creó o cuando hay un archivo en ella.
