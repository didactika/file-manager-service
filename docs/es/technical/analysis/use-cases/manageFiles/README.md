---
id: UC-003
name: manageFiles
title: Buscar, cambiar y borrar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Buscar, cambiar y borrar archivos — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/manageFiles/README.md) | **Análisis** | [Diseño](../../../design/use-cases/manageFiles/README.md) | [Implementación](../../../implementation/use-cases/manageFiles/README.md) | [Pruebas](../../../implementation/use-cases/manageFiles/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/manageFiles/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| API HTTP | frontera | Recibe las rutas de archivos, carpetas y tareas. |
| Guardián de acceso | control | Comprueba el alcance de cada ruta y las bibliotecas que la identidad puede ver. |
| Gestor de archivos | control | Lista, lee, cambia y borra archivos; convierte los lotes grandes en tareas. |
| Guardián del estado de los archivos | control | Olvida un archivo borrado, deja su marca y escribe `file_deleted`. |
| Pasarela de proveedores | control | Indica las versiones, lee el estado, borra contenidos. |
| Trabajador | control | Ejecuta las tareas de lote por partes. |
| Archivo, Carpeta, Tarea, Evento | entidad | Los registros, su agrupación, el trabajo largo y los hechos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

El contenido se borra en el proveedor antes que el registro, así que un proveedor que falla deja el archivo como estaba. Las carpetas son rutas: un archivo nombra su carpeta, y existe una fila de carpeta para poder listar las carpetas vacías.
