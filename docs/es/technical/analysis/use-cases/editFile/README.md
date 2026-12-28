---
id: UC-013
name: editFile
title: Cambiar un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-013 Cambiar un archivo — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/editFile/README.md) | **Análisis** | [Diseño](../../../design/use-cases/editFile/README.md) | [Implementación](../../../implementation/use-cases/editFile/README.md) | [Pruebas](../../../implementation/use-cases/editFile/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/editFile/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FilesApi | boundary | Recibe las rutas de cambio y la ruta de una tarea. |
| AccessGuard | control | Comprueba el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FileController | control | Cambia archivos y convierte los lotes grandes en tareas. |
| JobController | control | Ejecuta por partes la tarea de lote. |
| EventOutbox | control | Escribe `file_updated` con el cambio. |
| File, Folder, Task, Event | entity | Los registros, su agrupación, el trabajo largo y los hechos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Las carpetas son rutas: un archivo nombra su carpeta, y la fila de una carpeta existe para poder listar carpetas vacías.
