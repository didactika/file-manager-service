---
id: UC-005
name: readSharedFile
title: Leer un archivo con un permiso
status: draft
origin: code
sourceOfTruth: code
---

# UC-005 Leer un archivo con un permiso — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/readSharedFile/README.md) | **Análisis** | [Diseño](../../../design/use-cases/readSharedFile/README.md) | [Implementación](../../../implementation/use-cases/readSharedFile/README.md) | [Pruebas](../../../implementation/use-cases/readSharedFile/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/readSharedFile/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| Direcciones públicas | frontera | Recibe la dirección del permiso; no necesita clave. |
| Gestor de permisos | control | Cuenta el uso, dice por qué se rechaza un permiso y elige una redirección o un flujo. |
| Pasarela de proveedores | control | Firma una dirección de lectura o lee el contenido. |
| Permiso de lectura, Entrada de auditoría | entidad | El permiso y su contador; el rastro de cada uso y de cada rechazo. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Dos lectores que compiten por el último uso no pueden ganar los dos, porque el contador solo avanza si la condición se cumple en la misma sentencia. El motivo de un rechazo se lee después en la misma fila.
