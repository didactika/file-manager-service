---
id: UC-015
name: deleteFile
title: Borrar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-015 Borrar archivos — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/deleteFile/README.md) | **Análisis** | [Diseño](../../../design/use-cases/deleteFile/README.md) | [Implementación](../../../implementation/use-cases/deleteFile/README.md) | [Pruebas](../../../implementation/use-cases/deleteFile/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/deleteFile/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FilesApi | boundary | Recibe las rutas de borrado y la ruta de una tarea. |
| AccessGuard | control | Comprueba el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FileController | control | Borra archivos y convierte los lotes grandes en tareas. |
| FileStateController | control | Olvida un archivo borrado, deja su marca y escribe `file_deleted`. |
| ProviderGateway | control | Quita contenidos en el proveedor. |
| JobController | control | Ejecuta las tareas de lote y las retiradas pendientes. |
| File, Task, Job, DeletionMark, Event | entity | El registro, el trabajo largo, la retirada pendiente, la memoria del borrado y el hecho. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Nada se queda en el proveedor ni nada espera a una sincronización: el trabajo de retirada se encola en la transacción que borra el registro.
