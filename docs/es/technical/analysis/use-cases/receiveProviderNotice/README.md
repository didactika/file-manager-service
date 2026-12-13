---
id: UC-008
name: receiveProviderNotice
title: Recibir un aviso del proveedor
status: draft
origin: code
sourceOfTruth: code
---

# UC-008 Recibir un aviso del proveedor — realización del análisis

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/receiveProviderNotice/README.md) | **Análisis** | [Diseño](../../../design/use-cases/receiveProviderNotice/README.md) | [Implementación](../../../implementation/use-cases/receiveProviderNotice/README.md) | [Pruebas](../../../implementation/use-cases/receiveProviderNotice/README.md#pruebas) |

Requisitos: [README](../../../requirements/use-cases/receiveProviderNotice/README.md)

## Clases participantes

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| Direcciones públicas | frontera | Recibe el aviso; no necesita clave. |
| Recepción de avisos | control | Abre la biblioteca, pide al módulo que compruebe la firma y encola el trabajo. |
| Pasarela de proveedores | control | Comprueba la firma y lee el estado del archivo. |
| Trabajador | control | Ejecuta el trabajo. |
| Guardián del estado de los archivos | control | Aplica el estado y escribe el hecho. |
| Archivo, Trabajo, Evento | entidad | El registro, la comprobación encolada y los hechos. |

## Colaboración

![Colaboración](./collaboration.svg)

## Notas

La API nunca aplica un aviso por sí misma: solo encola el trabajo, así que una ráfaga de avisos cuesta una fila cada uno y el trabajo se hace al ritmo del trabajador. De los módulos del servicio, Bunny Stream acepta avisos, firmados con HMAC-SHA256 y comparados en tiempo constante.
