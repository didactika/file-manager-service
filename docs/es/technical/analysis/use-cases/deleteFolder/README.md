---
id: UC-018
name: deleteFolder
title: Borrar una carpeta
status: draft
origin: code
sourceOfTruth: code
---

# UC-018 Borrar una carpeta — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/deleteFolder/README.md) | **Análisis** | [Diseño](../../../design/use-cases/deleteFolder/README.md) | [Implementación](../../../implementation/use-cases/deleteFolder/README.md) | [Pruebas](../../../implementation/use-cases/deleteFolder/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/deleteFolder/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FoldersApi | boundary | Recibe las rutas de carpetas. |
| AccessGuard | control | Comprueba el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FolderController | control | Borra carpetas vacías. |
| Folder, File, Library | entity | La agrupación y lo que la retendría. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

La comprobación cuenta los archivos de todo el subárbol.
