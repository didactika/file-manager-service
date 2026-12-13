---
title: Visión
summary: El problema que resuelve el servicio, el producto en una frase, quién lo necesita y para qué, las cualidades que persigue con lo que se midió, y lo que deja fuera.
order: 10
---

# Visión

Este documento establece para qué sirve el servicio. Todo lo que contienen los demás documentos técnicos se deriva de él.

## El problema

Las aplicaciones que manejan medios y documentos acaban atadas a un único proveedor de almacenamiento:

- la biblioteca de software del proveedor se extiende por su código;
- sus credenciales acaban en varios sitios;
- las subidas pasan por los servidores de la propia aplicación y llenan sus discos y su red;
- cambiar de proveedor obliga a reescribir.

## El producto

**Una sola API para crear, organizar, leer, compartir y borrar archivos en cualquier proveedor de almacenamiento, sin que los bytes pasen por el servidor.**

Un cliente pide al servicio un archivo y recibe un permiso para subir su contenido directamente al proveedor. Otros sistemas reciben permisos de lectura: direcciones del servicio que caducan, se pueden revocar y redirigen a una dirección que el proveedor ha firmado para unos pocos minutos. Las credenciales de los proveedores nunca salen del servicio, y cada cambio se publica como un evento en un broker de mensajes.

## Quién lo necesita

| Parte interesada | Necesita | Cómo responde el servicio |
|---|---|---|
| Desarrolladores de aplicaciones | Una sola API, sea cual sea el proveedor | Bibliotecas, archivos, carpetas y adjuntos con la misma forma en todas partes |
| Operadores | Control del coste y del riesgo | El contenido va directamente al proveedor; las credenciales, solo en el servicio; límites, auditoría, métricas |
| Integradores | Reaccionar a lo que les ocurre a los archivos, y trabajar con archivos sin la API | Eventos en un broker de mensajes, con un contrato; dos órdenes para permisos de lectura y adjuntos |
| Seguridad | Ninguna credencial expuesta, todo trazable | Credenciales de solo escritura, permisos que caducan, avisos firmados, mensajes firmados y sellados, auditoría de los rechazos |

## Cualidades

| Cualidad | Objetivo | Medido |
|---|---|---|
| Ancho de banda | Ningún byte a través del servicio cuando el proveedor puede firmar | Subidas y lecturas firmadas para S3, Google Cloud Storage, Azure y Bunny |
| Memoria | Constante, sea cual sea el tamaño del contenido | 61 MiB más que los 282 MiB en reposo para un flujo de 1 GiB, en un portátil ([Rendimiento](page:studies/performance)) |
| Latencia | Lectura de un registro del servicio por debajo de 10 ms en el p95 | 9 ms para un archivo en el p95, con 16 clientes en un portátil; una página de 50 archivos, una lectura mayor, tarda 50 ms en el p95 |
| Corrección | Todos los proveedores se comportan igual | Una batería común para los almacenes de objetos, ejecutada contra servidores reales o simuladores |
| Portabilidad | Funciona en cualquier sitio con valores predeterminados neutros | Docker, Compose, Kubernetes; todos los nombres son configurables |

## Lo que deja fuera

- La transcodificación, el subtitulado, la transcripción o cualquier procesamiento del contenido: el servicio publica eventos, y otros servicios hacen ese trabajo.
- Decidir quién puede ver qué dentro de una aplicación: el servicio comprueba credenciales, ámbitos y bibliotecas; las reglas más finas corresponden a la aplicación.
- Guardar copias del contenido: el contenido solo está en el proveedor.
- Copiar o mover contenido entre bibliotecas o proveedores.
