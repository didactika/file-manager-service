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
| LibrariesApi | frontera | Recibe la petición de sincronizar. |
| AccessGuard | control | Comprueba la clave o el token, el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| LibraryController | control | Inicia la sincronización y lee la biblioteca página a página. |
| JobController | control | Toma los trabajos de la cola, los ejecuta y los reintenta. |
| ProviderGateway | control | Habla con el proveedor mediante su módulo. |
| FileStateController | control | Aplica a un archivo lo que dice el proveedor y publica solo lo que cambió. |
| Task, Job, File | entidad | El trabajo largo, sus páginas y los registros. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Cada página encola la siguiente porque un proveedor solo da el comienzo de una página junto con la anterior. Adoptar una página no necesita ninguna llamada más al proveedor: la lista dice nombre, tamaño, estado, variantes y adjuntos. Un adjunto adoptado cuya clave termina en `-auto` se registra como `generated`; los demás, como `manual`.
