---
id: UC-002
name: uploadFile
title: Subir un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-002 Subir un archivo — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/uploadFile/README.md) | **Análisis** | [Diseño](../../../design/use-cases/uploadFile/README.md) | [Implementación](../../../implementation/use-cases/uploadFile/README.md) | [Pruebas](../../../implementation/use-cases/uploadFile/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/uploadFile/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FilesApi | frontera | Recibe la creación de un archivo. |
| UploadsApi | frontera | Recibe el contenido que pasa por el servicio. |
| AccessGuard | control | Comprueba la clave o el token, el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| FileController | control | Crea el archivo y entrega su subida. |
| JobController | control | Toma los trabajos de la cola, los ejecuta y los reintenta. |
| FileStateController | control | Aplica a un archivo lo que dice el proveedor y publica solo lo que cambió. |
| ProviderGateway | control | Habla con el proveedor mediante su módulo. |
| File, Upload, Job, Event | entidad | El registro, la subida en curso, la comprobación y los hechos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

El servicio nunca guarda el contenido. Se llama al proveedor antes de la transacción, así que un archivo solo se escribe cuando el proveedor pudo reservarlo; la primera comprobación se encola en la misma transacción, así que ningún archivo queda sin una forma de pasar a disponible cuando el proveedor no envía avisos.
