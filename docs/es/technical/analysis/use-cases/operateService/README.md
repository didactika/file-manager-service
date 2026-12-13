---
id: UC-009
name: operateService
title: Operar el servicio
status: draft
origin: code
sourceOfTruth: code
---

# UC-009 Operar el servicio — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/operateService/README.md) | **Análisis** | [Diseño](../../../design/use-cases/operateService/README.md) | [Implementación](../../../implementation/use-cases/operateService/README.md) | [Pruebas](../../../implementation/use-cases/operateService/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/operateService/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| API HTTP | frontera | Recibe las rutas de salud, cola y métricas. |
| Guardián de acceso | control | Comprueba `operations:read` y escribe cada rechazo. |
| Lector de operaciones | control | Cuenta la cola, las llamadas a proveedores, los permisos y las cifras de la biblioteca de mensajería. |
| Trabajador | control | Ejecuta los trabajos, registra los fallos con su aviso y encola la retención. |
| Trabajo, Tarea, Entrada de auditoría, Evento | entidad | La cola, el trabajo largo, el rastro de los rechazos y los avisos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Las cifras se leen de las tablas que el servicio ya guarda; nada se cuenta dos veces. Un uso rechazado no deja rastro en su permiso, así que su línea de auditoría es lo que cuentan las métricas.
