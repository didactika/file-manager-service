---
id: UC-007
name: synchroniseLibrary
title: Sincronizar una biblioteca
status: draft
origin: code
sourceOfTruth: code
---

# UC-007 Sincronizar una biblioteca — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/synchroniseLibrary/README.md) | **Análisis** | [Diseño](../../../design/use-cases/synchroniseLibrary/README.md) | [Implementación](../../../implementation/use-cases/synchroniseLibrary/README.md) | [Pruebas](../../../implementation/use-cases/synchroniseLibrary/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/synchroniseLibrary/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| API HTTP | frontera | Recibe la petición y el seguimiento de la tarea. |
| Gestor de bibliotecas | control | Crea la tarea o responde la que está en marcha. |
| Sincronizador | control | Lee el proveedor página a página, adopta, pone al día y quita. |
| Guardián del estado de los archivos | control | Aplica el estado de cada archivo conocido y olvida los que faltan. |
| Pasarela de proveedores | control | Lista la biblioteca. |
| Trabajador | control | Ejecuta una página por trabajo; cada página encola la siguiente. |
| Biblioteca, Archivo, Tarea, Evento | entidad | La biblioteca, sus archivos, el avance y los hechos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Cada página encola la siguiente porque un proveedor solo da el comienzo de una página junto con la anterior. Adoptar una página no necesita ninguna llamada más al proveedor: la lista dice nombre, tamaño, estado, versiones y adjuntos. Un adjunto adoptado cuya clave termina en `-auto` se registra como `generated`; los demás, como `manual`.
