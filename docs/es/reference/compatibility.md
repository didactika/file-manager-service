---
title: Compatibilidad
summary: Las versiones de Node.js, PostgreSQL, RabbitMQ y de los contratos de la API y de los mensajes con las que funciona el servicio, qué debe hacer un servicio que envía órdenes y cómo actualizar.
order: 50
---

Esta página describe la rama `main` del repositorio. La última versión publicada, `1.0.0`, y sus imágenes no incluyen los cambios que `CHANGELOG.md` enumera como no publicados.

## Entorno de ejecución e infraestructura

| Componente | Versión | Notas |
|---|---|---|
| Node.js | 20.19 o posterior | Las imágenes usan `node:24-alpine`, y la integración continua se ejecuta con Node.js 24 |
| PostgreSQL | 17 | La versión del archivo de Compose y de las pruebas |
| RabbitMQ | 4 | La versión del archivo de Compose y de las pruebas. No hace falta con `EVENTS_ENABLED=false` |

## Contratos

| Contrato | Versión | Archivo |
|---|---|---|
| API HTTP, bajo `/v1` | OpenAPI 3.1.0, versión del contrato 1.0.0 | [Documento OpenAPI](asset:api/openapi.yaml) |
| Mensajes | AsyncAPI 3.0.0, versión del contrato 1.0.0 | [Documento AsyncAPI](asset:api/asyncapi.yaml) |

La versión del contrato no cambia con los cambios incompatibles aún no publicados: lea `CHANGELOG.md` antes de actualizar un cliente.

## Los otros servicios

El servicio no llama a ningún otro servicio de la organización: trabaja con sus proveedores de almacenamiento, su base de datos y, cuando los eventos están activados, su intermediario de mensajes. Un servicio que le envía órdenes las publica como indica el documento AsyncAPI: la clave de enrutamiento de la orden en la propiedad `type` de AMQP y el `uuid` del mensaje en `messageId`.

## Actualizar desde la 1.0.0

1. Lea la sección `Unreleased` de `CHANGELOG.md`.
2. Adapte los clientes de la API y los consumidores de los eventos. Entre los cambios incompatibles: una biblioteca se nombra por su proveedor y su `external_id` (`/v1/libraries/{provider}/{external_id}`, y `library: {provider, external_id}` en archivos y eventos), todas las listas responden una página HAL (`data`, `pagination`, `_links`), el estado de archivo `pending` pasa a llamarse `pending_upload` y hay estados nuevos, un permiso de lectura que ya no sirve responde `410 grant_gone` con su `reason`, lo propio de un proveedor viaja en un bloque con su nombre, `languages` desaparece de los archivos y `duration_seconds` pasa a ser `media.duration_seconds`.
3. Actualice la configuración. No se elimina ni cambia de nombre ninguna variable de la `1.0.0`, y además:

   - Las listas de bibliotecas de las claves de servicio y de los tokens nombran `<provider>/<external_id>`, o solo `<provider>` para todas las bibliotecas de un proveedor.
   - Un `subscriber` desplegado con `EVENT_SIGNATURE_CHECK=off` solo arranca con `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true`.
   - Un solicitante que firma sus órdenes incluye cada orden que envía, como `file-manager.read_attachment`, entre sus `types` en `EVENT_TRUSTED_KEYS_FILE`.
   - Un webhook configurado en Bunny con la dirección anterior se configura de nuevo con `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook`.

4. Detenga los procesos de la `1.0.0`: las migraciones renombran y eliminan columnas y valores que usan.
5. Ejecute la imagen de migración de la versión nueva. La `1.0.0` tiene dos migraciones y `main` añade 12.
6. Arranque los procesos nuevos.

Resultado esperado: la migración termina sin errores y `GET /health/ready` responde `200`.
