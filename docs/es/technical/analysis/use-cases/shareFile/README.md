---
id: UC-004
name: shareFile
title: Compartir un archivo con un permiso de lectura
status: draft
origin: code
sourceOfTruth: code
---

# UC-004 Compartir un archivo con un permiso de lectura — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/shareFile/README.md) | **Análisis** | [Diseño](../../../design/use-cases/shareFile/README.md) | [Implementación](../../../implementation/use-cases/shareFile/README.md) | [Pruebas](../../../implementation/use-cases/shareFile/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/shareFile/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| GrantsApi | frontera | Recibe las rutas de permisos de lectura. |
| AccessGuard | control | Comprueba la clave o el token, el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| ReadGrantController | control | Emite, consulta y revoca permisos de lectura. |
| ProviderGateway | control | Habla con el proveedor mediante su módulo. |
| File, ReadGrant | entidad | El archivo y el permiso. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

El token es la única credencial del permiso y no se guarda: perder la dirección obliga a pedir un permiso nuevo. Crear un permiso por la API no publica ningún evento; el mismo permiso pedido por el bus se responde con un evento (UC-010).
