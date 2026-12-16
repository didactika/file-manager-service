---
title: Postman
summary: Cómo llamar al servicio desde Postman con la colección del repositorio, con la dirección y la clave como variables de la colección, qué hace y qué responde cada carpeta y cada petición, y qué cambiar en las pocas peticiones que lo necesitan.
order: 100
---

Postman es una aplicación de escritorio y web para enviar peticiones HTTP a mano. El repositorio incluye una *colección* lista para ella, un grupo guardado de peticiones, escrita a partir del documento OpenAPI del servicio. Esta guía la importa y recorre las peticiones principales. Una *variable de colección* es un valor que pueden usar todas las peticiones de la colección y que se escribe `{{name}}`.

## Qué necesita

| Qué | Dónde obtenerlo |
|---|---|
| La colección | [Colección de Postman](asset:postman/file-manager-service.postman_collection.json), o `docs/_assets/postman/file-manager-service.postman_collection.json` en el repositorio |
| La dirección del servicio | Para una instalación local, `http://localhost:3000` |
| Una clave de servicio o un token | Véase [Autenticación](page:guides/authentication). Para todas las peticiones de esta guía necesita los siete ámbitos y `"libraries": "*"` |
| Un archivo para subir | Cualquier archivo pequeño, como un vídeo corto |

La colección la escribe `tools/build-postman.mjs` a partir de `docs/api/openapi.yaml`. Contiene una carpeta por cada grupo de operaciones del contrato, una petición por cada operación y por cada cuerpo de ejemplo, y todas las respuestas de ejemplo del contrato guardadas con su petición.

## 1. Importar la colección

1. En Postman, elija **Import**.
2. Seleccione el archivo `file-manager-service.postman_collection.json`.

Postman crea la colección «File manager API».

## 2. Fijar la dirección y la clave

Abra la colección y vaya a su pestaña **Variables**:

| Variable | Valor | Significado |
|---|---|---|
| `baseUrl` | `http://localhost:3000`, o la dirección de su despliegue | Dónde responde la API. Todas las peticiones empiezan por `{{baseUrl}}` |
| `key` | Su clave de servicio, `fmk_…`, o un token | Vacía en el archivo. No ponga su valor en espacios de trabajo compartidos |

La colección ya usa la autorización **Bearer Token** con `{{key}}` como token, y todas las peticiones la heredan. Las rutas de estado de salud, la lectura de un permiso y la subida a través del servicio están marcadas para no enviar ninguna credencial. El aviso de un proveedor hereda la clave, que el servicio ignora en esa ruta: un aviso se comprueba solo por su firma.

## 3. Las carpetas y las peticiones

| Carpeta | Peticiones | Ámbito |
|---|---|---|
| `providers` | Los módulos de proveedor activados y lo que pide cada uno (`GET /v1/providers`), y un módulo con el esquema de su bloque (`GET /v1/providers/:provider`) | `files:read` |
| `libraries` | Listar, registrar, leer, cambiar y eliminar bibliotecas; fijar o rotar credenciales; pedir una sincronización | `files:read`, `libraries:admin` |
| `bunny` | Con `BUNNY_ACCOUNT_KEY`: listar las bibliotecas de vídeo de la cuenta de Bunny, crear o registrar una, hacer que Bunny avise al servicio de una, y crear una zona de almacenamiento (rutas bajo `/v1/providers/bunny-stream` y `/v1/providers/bunny-storage`) | `libraries:admin` |
| `files` | Crear un archivo (con una subida, o copiado desde una dirección), listar, leer, cambiar (tres cuerpos de ejemplo), borrar, actualizar, los tres lotes y enviar el contenido a través del servicio (`PUT /v1/uploads/:token`) | `files:read`, `files:write`, `files:delete`; ninguno para la subida |
| `folders` | Listar, crear y borrar carpetas | `files:read`, `files:write`, `files:delete` |
| `attachments` | Listar, leer, guardar, eliminar y guardar varios a la vez | `files:read`, `attachments:write` |
| `grants` | Crear un permiso de lectura, revocarlo y leer el contenido al que da acceso (`GET /v1/content/:token`) | `grants:create`; ninguno para la lectura |
| `webhooks` | Un aviso de un proveedor sobre una biblioteca | Ninguno: se comprueba por su firma |
| `tasks` | Estado de una tarea larga | `files:read` |
| `contracts` | Los documentos OpenAPI y AsyncAPI del servicio, cada uno en JSON y en YAML | `files:read` |
| `operations` | La cola, las métricas y las dos rutas de estado de salud | `operations:read`; ninguno para el estado de salud |

Las variables de ruta de cada petición, como `provider`, `external_id`, `uuid` o `token`, están en su pestaña **Params** y contienen los valores de los ejemplos del contrato, como la biblioteca `bunny-stream` / `100001`. Sustitúyalos por los suyos antes de enviar. Para no copiar valores en cada petición, añada variables de colección como `provider`, `external_id` y `file` y escriba `{{provider}}`, `{{external_id}}` y `{{file}}` como valores de las variables de ruta.

Las respuestas de ejemplo del contrato están guardadas bajo cada petición, como `201 directUpload` o `501 notSupported`: ábralas para ver cómo es una respuesta antes de enviar nada.

## 4. Comprobar la conexión

Envíe **The process can serve**. No necesita clave:

```json
{ "status": "ok", "checks": { "database": "ok" } }
```

Después envíe **Provider modules turned on and what each one takes**. Un `200` confirma que la clave funciona. Un `401` significa que la variable `key` está vacía o es incorrecta, o que se rechazó el archivo de claves.

## 5. Registrar una biblioteca y guardar un archivo

1. **Register a library**: fije la variable de ruta `provider` a un módulo de su despliegue y sustituya el cuerpo por una biblioteca suya, por ejemplo, con `provider` fijada a `local`:

   ```json
   { "name": "Media", "local": { "directory": "media" } }
   ```

   La respuesta es `201`, con el `provider` y el `external_id` de la biblioteca. Para un módulo con credenciales, envíe a continuación **Set or rotate the credentials of a library**, con las variables de ruta `provider` y `external_id` fijadas a ellos.

2. **Create a file and get its upload grant…**: fije `provider` a `local` y `external_id` a `media`, y envíe un cuerpo como:

   ```json
   { "name": "lesson-01.mp4", "media_type": "video/mp4", "folder": "courses/2026" }
   ```

   La respuesta es `201` con el archivo, `pending_upload`, y `upload`. Guarde `file.uuid`.

3. Envíe el contenido:
   - con el disco local, WebDAV o Bunny Storage, abra **Send the content of a file through the service**, fije `token` a la última parte de `upload.url`, elija **Body**, **binary**, seleccione el archivo y añada la cabecera `Content-Type` con su tipo de medio. La respuesta es `200` con `"status": "available"`;
   - con S3, Google Cloud Storage o Azure, cree una petición nueva `PUT` a la propia `upload.url`, con las cabeceras de `upload.headers`, el archivo como cuerpo **binary** y **No Auth**;
   - con Bunny Stream, use un cliente TUS: Postman no reanuda subidas TUS.

   O sáltese los pasos 2 y 3 con **Create a file and send its content in one form**: fije `provider` y `external_id`, elija el archivo en la fila `file` de **Body**, **form-data**, deje `file` como última fila y envíe. La respuesta es `201` con el archivo, con cualquier módulo.

4. **Read a file** con `uuid` fijado al archivo: `status` es `available` en cuanto ha llegado el contenido. Active el parámetro de consulta `include` para ver `renditions` y `attachments`.

## 6. Compartirlo y leerlo

1. **Create a read grant for a rendition of a file**: fije `uuid` y envíe `{}` para el original, o un cuerpo con `rendition`, `expires_in_seconds` y `max_uses`. El cuerpo de ejemplo pide `play_360p`, una variante de Bunny Stream: use una variante que tenga su archivo, como las que lista **Read a file** con `include=renditions`, o la respuesta será `404`. La respuesta es `201` con `url`, que se muestra una sola vez.
2. **Read the content a grant gives access to**: fije `token` a la última parte de `url`. Postman sigue la redirección de un proveedor que firma; con uno que no puede, la respuesta es el propio contenido. Cada envío gasta un uso; tras `max_uses`, la respuesta es `410 grant_gone` con `reason: exhausted`.
3. **Revoke a read grant** con `uuid` fijado al permiso: `204`, y la lectura responde `410 grant_gone` con `reason: revoked`.

## 7. Parámetros de consulta

Los parámetros de consulta de las peticiones de listado están todos desactivados, con valores de ejemplo. Marque solo los que use y fije sus valores: un valor de ejemplo que se quede marcado filtra por él, o empieza la lista en un lugar equivocado.

| Petición | Parámetros |
|---|---|
| **List the files of a library** | `folder`, `status`, `media_type`, `q`, `updated_since`, `include`, `page`, `limit`, `cursor` (nunca `page` junto con `cursor`) |
| **List the libraries of every provider…** and **List the libraries of a provider…** | `page`, `limit` |
| **List the folders of a library** | `parent`: solo las carpetas que están directamente dentro de ella; `page`, `limit` |
| **List the attachments of a file** | `kind`: solo los adjuntos de ese tipo; `page`, `limit` |
| **Read a file** | `include` |

Todas las listas responden en HAL: `data`, `pagination` y `_links`. Un parámetro que una petición no tiene responde `400`.

## 8. Observar el servicio

| Petición | Muestra |
|---|---|
| **Work waiting and in progress, by job type** | Trabajos por tipo: pendientes, en proceso, en reintento y fallidos, y cuánto ha esperado el pendiente más antiguo |
| **Metrics of the service** | Mensajes, cola, llamadas a cada proveedor y permisos de la última hora. Añada la cabecera `Accept: text/plain` para el formato de Prometheus |
| **State of a long task** | Una sincronización o un lote grande, con `uuid` fijado a la tarea |

## Importar en su lugar el documento OpenAPI

El documento OpenAPI se puede importar directamente: **Import**, después el archivo `docs/api/openapi.yaml` del repositorio o el [documento OpenAPI](asset:api/openapi.yaml), y elija crear una **Postman Collection**. Postman escribe entonces su propia colección; cómo nombra y agrupa las peticiones y si crea las variables depende de sus ajustes de importación. Cree las variables `baseUrl` y `key`, fije la autorización de la colección a **Bearer Token** con `{{key}}`, fije las rutas públicas a **No Auth** y asegúrese de que todas las peticiones empiezan por `{{baseUrl}}`. La colección del repositorio ya tiene todo esto.

## Cuando una petición falla

| Respuesta | Causa | Qué hacer |
|---|---|---|
| `401 unauthorized` | La variable `key` está vacía o es incorrecta, la petición no hereda la autorización, o se rechazó el archivo de claves | Compruebe la variable, la pestaña **Authorization** y el registro de la API |
| `403 insufficient_scope` | A la clave le falta el ámbito; `detail` lo nombra | Use una clave con ese ámbito |
| `400 invalid_request` | El cuerpo o un parámetro no se ajustan al contrato; `detail` nombra el campo | Corríjalo |
| `404 not_found` | Una variable de ruta sigue teniendo el valor del ejemplo, o la clave no puede ver la biblioteca | Fije sus propios valores; compruebe las `libraries` de la clave |
| `422 upload_body_not_raw` | La subida se envió como JSON o como datos de formulario | Envíela como **binary** |
| Ninguna respuesta | `baseUrl` es incorrecta o el servicio no está en marcha | Compruebe `baseUrl` con la petición de estado de salud |
