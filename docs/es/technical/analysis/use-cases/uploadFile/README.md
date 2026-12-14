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
| API HTTP | frontera | Recibe la petición de un archivo. |
| Direcciones públicas | frontera | Recibe el contenido de una subida a través del servicio. |
| Gestor de archivos | control | Valida la petición, reserva el archivo y lo escribe con su subida y su primera comprobación. |
| Pasarela de proveedores | control | Reserva el archivo, firma el permiso o escribe el contenido, lee el estado. |
| Guardián del estado de los archivos | control | Aplica el estado del proveedor y escribe `file_available` una sola vez. |
| Trabajador | control | Ejecuta el trabajo de comprobación, cada pocos segundos mientras el archivo es nuevo. |
| Archivo, Subida, Trabajo, Evento | entidad | El registro, la subida pendiente, la comprobación y los hechos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

El servicio nunca guarda el contenido. Se llama al proveedor antes de la transacción, así que un archivo solo se escribe cuando el proveedor pudo reservarlo; la primera comprobación se encola en la misma transacción, así que ningún archivo queda sin una forma de pasar a disponible cuando el proveedor no envía avisos.
