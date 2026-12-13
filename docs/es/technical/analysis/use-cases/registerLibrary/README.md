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
| API HTTP | frontera | Recibe las rutas de bibliotecas y credenciales. |
| Guardián de acceso | control | Comprueba la clave o el token, el alcance `libraries:admin` y las bibliotecas que la identidad puede ver. |
| Gestor de bibliotecas | control | Valida ajustes y credenciales, guarda la biblioteca y sus credenciales. |
| Pasarela de proveedores | control | Abre la biblioteca en el proveedor para probar que existe y que las credenciales funcionan. |
| Bandeja de salida de eventos | control | Escribe el evento con el cambio. |
| Biblioteca | entidad | La biblioteca registrada y sus credenciales. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Se pregunta al proveedor antes de guardar nada, así que una biblioteca que no se puede abrir nunca queda registrada con credenciales. Los valores solo se descifran cuando una llamada los necesita, para esa llamada, en el resolvedor de bibliotecas.
