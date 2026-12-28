---
id: UC-017
name: createFolder
title: Crear una carpeta
status: draft
origin: code
sourceOfTruth: code
---

# UC-017 Crear una carpeta — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/createFolder/README.md) | **Análisis** | [Diseño](../../../design/use-cases/createFolder/README.md) | [Implementación](../../../implementation/use-cases/createFolder/README.md) | [Pruebas](../../../implementation/use-cases/createFolder/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/createFolder/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FoldersApi | boundary | Recibe las rutas de carpetas. |
| AccessGuard | control | Comprueba el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FolderController | control | Crea la carpeta. |
| Folder, Library | entity | La agrupación y su biblioteca. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Un archivo que nombra una carpeta nueva también la crea.
