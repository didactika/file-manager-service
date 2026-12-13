---
title: Documentación técnica
summary: Índice de la documentación de diseño del servicio, para qué sirve, qué hace, cómo está construido y dónde está cada requisito en el código, organizada según las disciplinas del Proceso Unificado de Rational.
order: 10
---

# Documentación técnica

Esta parte de la documentación está dirigida a quien mantiene o amplía el servicio. Sigue las disciplinas del Proceso Unificado de Rational (RUP), una forma de organizar la documentación de un sistema según lo que debe hacer (requisitos), cómo está construido (diseño) y dónde está cada requisito en el código (implementación).

Las demás secciones explican cómo usar y operar el servicio. Esta explica cómo está hecho.

## Requisitos

| Documento | A qué responde |
|---|---|
| [Visión](./requirements/vision.md) | Qué problema resuelve el servicio, para quién, qué cualidades persigue y qué deja fuera |
| [Casos de uso](./requirements/use-cases.md) | Quién lo usa y para qué, con las reglas que rigen cada caso |

## Diseño

| Documento | A qué responde |
|---|---|
| [Arquitectura](./design/architecture.md) | Los procesos, los módulos, el núcleo de proveedores, los flujos principales y los controles de seguridad |
| [Datos](./design/data.md) | Los esquemas y las tablas, qué guarda cada una y durante cuánto tiempo |

## Implementación

| Documento | A qué responde |
|---|---|
| [Trazabilidad](./implementation/traceability.md) | De cada requisito al código y a las pruebas que lo cubren |

## Convenciones

- Los diagramas están escritos en PlantUML. Cada uno es un archivo `.puml` junto a la página que lo muestra.
- Los casos de uso se numeran de `UC-1` a `UC-9`, y las reglas que los rigen, de `BR-1` a `BR-9`. Se usan los mismos identificadores en todos los documentos de esta parte.
- Los nombres de archivo se indican desde `src/` para el código y desde `tests/` para las pruebas.
