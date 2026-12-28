---
id: UC-001
name: registerLibrary
title: Registrar y mantener una biblioteca
status: draft
origin: code
sourceOfTruth: code
---

# UC-001 Registrar y mantener una biblioteca — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/registerLibrary/README.md) | **Análisis** | [Diseño](../../../design/use-cases/registerLibrary/README.md) | [Implementación](../../../implementation/use-cases/registerLibrary/README.md) | [Pruebas](../../../implementation/use-cases/registerLibrary/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/registerLibrary/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| LibrariesApi | frontera | Recibe las rutas de bibliotecas. |
| AccessGuard | control | Comprueba la clave o el token, el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| LibraryController | control | Registra bibliotecas y comprueba sus ajustes y credenciales. |
| ProviderGateway | control | Habla con el proveedor mediante su módulo. |
| EventOutbox | control | Escribe cada evento en la transacción de su cambio. |
| Library, LibraryCredential, ProviderModule, Event | entidad | Lo que se registra, cómo se abre y lo que se comunica. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Se pregunta al proveedor antes de guardar nada, así que una biblioteca que no se puede abrir nunca queda registrada con credenciales. Los valores solo se descifran cuando una llamada los necesita, para esa llamada, en el resolvedor de bibliotecas.
