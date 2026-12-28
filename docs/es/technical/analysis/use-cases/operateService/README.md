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
| OperationsApi | frontera | Recibe las rutas de salud, cola y métricas. |
| AccessGuard | control | Comprueba la clave o el token, el permiso de la ruta y las bibliotecas que la identidad puede ver. |
| JobController | control | Lee la cola, cierra lo que falló y barre lo que cumplió su retención. |
| EventOutbox | control | Escribe cada evento en la transacción de su cambio. |
| Job, Task, Event, AuditEntry | entidad | El trabajo, su final y lo que se comunica y se guarda. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

Las cifras se leen de las tablas que el servicio ya guarda; nada se cuenta dos veces. Un uso rechazado no deja rastro en su permiso, así que su línea de auditoría es lo que cuentan las métricas.
