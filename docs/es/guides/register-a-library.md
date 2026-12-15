---
title: Registrar una biblioteca
summary: Cómo registrar un bucket, contenedor, zona, carpeta o biblioteca de vídeos como biblioteca del servicio, fijar y rotar sus credenciales como valores o como referencias a secretos montados, cambiarla y eliminarla.
order: 20
---

Una biblioteca debe existir en su proveedor antes de registrarla: cree allí primero el bucket, contenedor, zona de almacenamiento, carpeta o biblioteca de vídeos. Esta guía la registra en el servicio y le da sus credenciales. Las llamadas necesitan una credencial con `libraries:admin` que vea la biblioteca (su `key` en `libraries`, o `"*"`).

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_admin.…"
```

## 1. Encontrar el módulo

```bash
curl -H "$AUTH" $FM/v1/providers
```

La respuesta enumera los módulos activados en este despliegue. Cada uno indica el nombre de su bloque (`s3`, `bunny_stream`…), sus capacidades, las credenciales que pide una biblioteca y, en `library.schema`, el JSON Schema de lo que un registro escribe en el bloque. `GET /v1/providers/s3` responde un solo módulo. Un módulo que falta en la lista no está en `PROVIDERS`: añádalo allí y reinicie la API y el `worker`. [Proveedores](page:reference/providers) indica los ajustes que acepta cada módulo.

## 2. Registrar la biblioteca

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries -d '{
  "key": "course-videos",
  "provider": "s3",
  "name": "Course videos",
  "s3": { "bucket": "media-example", "region": "eu-west-1", "prefix": "videos" }
}'
```

| Campo | Significado |
|---|---|
| `key` | El nombre con el que el servicio conoce la biblioteca, en todas las rutas y eventos: minúsculas, dígitos y guiones, de 2 a 63 caracteres. No cambia nunca. Opcional: sin ella, el servicio la forma a partir de `name`, y añade un número cuando esa ya está ocupada |
| `provider` | El módulo |
| `name` | Un nombre para las personas, como máximo 255 caracteres. Puede cambiar |
| `s3` | El bloque del proveedor, con su nombre y escrito con sus palabras. Indica dónde está la biblioteca en el proveedor, aquí `bucket` (sin espacios ni barras, como máximo 255 caracteres), y los ajustes del módulo, que son opcionales y tienen valores predeterminados |

La respuesta es `201` con la biblioteca, todavía sin credenciales, y se publica `library_registered`. A partir de ahora, la biblioteca es `course-videos` en todas las rutas, sea cual sea su proveedor. Un cuerpo con un campo que no sea uno de estos, como el bloque de otro proveedor, responde `400 invalid_request`.

En este momento solo se comprueba una biblioteca del módulo local, que no tiene credenciales: se crea su directorio. Las demás se comprueban cuando se fijan sus credenciales.

El bloque de cada módulo, con valores inventados:

| Módulo | Bloque |
|---|---|
| `local` | `"local": { "directory": "media" }` o `"local": { "directory": "media", "prefix": "videos" }` |
| `s3`, con un almacén compatible | `"s3": { "bucket": "media-example", "endpoint": "https://s3.example.org", "region": "us-east-1", "force_path_style": true }` |
| `gcs` | `"gcs": { "bucket": "media-example", "project_id": "example-project", "prefix": "videos" }` |
| `azure-blob` | `"azure_blob": { "container": "media", "prefix": "videos" }` |
| `webdav` | `"webdav": { "base_path": "media", "base_url": "https://dav.example.org/remote.php/dav/files/media-user" }` |
| `bunny-storage` | `"bunny_storage": { "storage_zone": "media-example", "storage_endpoint": "https://storage.example.org", "pull_zone_url": "https://media-example.b-cdn.example.org" }` |
| `bunny-stream` | `"bunny_stream": { "library_id": "100001", "cdn_hostname": "vz-example-100.b-cdn.example.org", "collection_id": "5f1c2e3a-7b8d-4e9f-a0b1-c2d3e4f5a6b7" }` |

Un ajuste desconocido, o un valor de un tipo incorrecto, responde `400 invalid_request` y `detail` lo nombra, como `s3.region: …`.

## 3. Fijar las credenciales

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/course-videos/credentials -d '{
  "credentials": { "access_key_id": "AKIAEXAMPLE0000001", "secret_access_key": "secret:s3-media-example" }
}'
```

```json
{
  "fields": [
    { "name": "access_key_id", "source": "value", "set_at": "2026-12-11T08:00:30.000Z", "last4": "0001" },
    { "name": "secret_access_key", "source": "reference", "set_at": "2026-12-11T08:00:30.000Z", "last4": null }
  ]
}
```

Cada credencial tiene una de estas dos formas:

| Forma | Ejemplo | Qué hace el servicio |
|---|---|---|
| El propio valor | `"AKIAEXAMPLE0000001"` | Lo cifra con la clave maestra y lo guarda. `last4` muestra sus cuatro últimos caracteres cuando tiene al menos 12 |
| Una referencia | `"secret:s3-media-example"` | Solo guarda el nombre, y lee el archivo `s3-media-example` de `SECRETS_DIR` cada vez que se usa |

Para usar referencias, ponga antes cada secreto en su propio archivo de `SECRETS_DIR`. Con la instalación de Docker Compose:

```bash
printf '%s' 'example-secret-access-key' > etc/compose/secrets/providers/s3-media-example
```

Antes de guardar nada, el servicio abre la biblioteca en el proveedor con las nuevas credenciales: un `HEAD` del bucket en S3, una comprobación de que existe el bucket o el contenedor en Google Cloud Storage y Azure, un listado en Bunny Storage, WebDAV y Bunny Stream. Si esa llamada falla, no se guarda nada y la respuesta indica por qué.

Las credenciales de cada módulo:

| Módulo | Obligatorias | Opcionales |
|---|---|---|
| `local` | Ninguna | Ninguna |
| `s3` | `access_key_id`, `secret_access_key` | `session_token` |
| `gcs` | `service_account_json`: la clave JSON completa de una cuenta de servicio | Ninguna |
| `azure-blob` | `account_name`, `account_key` | Ninguna |
| `webdav` | `username`, `password` | Ninguna |
| `bunny-storage` | `password`: la contraseña de la zona de almacenamiento | `token_key`: la clave de autenticación por token de su pull zone, para firmar las lecturas |
| `bunny-stream` | `api_key`: la clave de API de la biblioteca de vídeos | `token_key`: la clave de autenticación por token de la red de distribución, para firmar las lecturas; `webhook_secret`: para comprobar los avisos |

Una biblioteca de Bunny Stream, con todas las credenciales por referencia:

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/example-library/credentials -d '{
  "credentials": {
    "api_key": "secret:bunny-stream-100001",
    "token_key": "secret:bunny-stream-100001-token",
    "webhook_secret": "secret:bunny-stream-100001-webhook"
  }
}'
```

## 4. Comprobar

```bash
curl -H "$AUTH" $FM/v1/libraries/course-videos
```

La biblioteca muestra su `key`, el bloque de su proveedor con todos los ajustes y sus valores predeterminados, sus capacidades y el estado de sus credenciales. [Subir un archivo](page:guides/upload-a-file) guarda en ella un primer archivo. Si el bucket ya contiene archivos, [Sincronizar una biblioteca](page:guides/synchronise-a-library) los adopta.

## Bunny: crear o encontrar bibliotecas con la clave de la cuenta

Con `BUNNY_ACCOUNT_KEY` puesta, las bibliotecas de Bunny no necesitan claves copiadas a mano:

```bash
# Las bibliotecas de vídeo de la cuenta, y cuáles están registradas aquí
curl -H "$AUTH" $FM/v1/providers/bunny-stream/video-libraries

# Registrar una que existe, con su nombre y su propia clave
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/providers/bunny-stream/video-libraries/100002/registration -d '{"key": "example-talks"}'

# Crear una biblioteca de vídeo nueva en Bunny y registrarla
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/providers/bunny-stream/video-libraries -d '{"name": "Example courses"}'

# Crear una zona de almacenamiento en Bunny y registrarla
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/providers/bunny-storage/storage-zones -d '{"name": "example-documents", "region": "DE"}'
```

Cada respuesta es la biblioteca, ya con sus credenciales. Su `key` sale del nombre que tiene en Bunny, salvo que el cuerpo indique una. `cdn_hostname` sale de la zona de distribución de la biblioteca de vídeo; indique `bunny_stream.cdn_hostname` en el cuerpo para servirla desde un host propio, y cualquier otro ajuste en el mismo bloque (`bunny_storage` en una zona de almacenamiento). La clave de la cuenta solo la usan estas rutas.

## Rotar las credenciales

Vuelva a escribir las credenciales con `PUT …/credentials`. Solo se sustituyen los nombres indicados; los demás se mantienen. Los nuevos valores se comprueban contra el proveedor antes de guardarlos, así que uno incorrecto nunca sustituye a uno que funciona.

Con referencias, la rotación se puede hacer solo en la plataforma: cambie el archivo de `SECRETS_DIR` y la siguiente llamada leerá el nuevo valor. En ese caso no se comprueba nada de antemano.

Una credencial no se puede eliminar a través de la API; solo se puede sustituir.

## Cambiar una biblioteca

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PATCH $FM/v1/libraries/course-videos -d '{
  "name": "Course videos 2026"
}'
```

Se pueden cambiar `name` y el bloque del proveedor. El bloque sustituye los ajustes enteros y se comprueba contra el módulo; puede omitir dónde está la biblioteca, y nombrar otro bucket responde `422 library_place_fixed`: registre otra biblioteca. La `key` no se puede cambiar. Un nombre nuevo publica `library_updated`; unos ajustes nuevos no publican nada. Cambiar `prefix` no mueve los archivos ya guardados: se quedan donde estaban.

## Eliminar una biblioteca

```bash
curl -H "$AUTH" -X DELETE $FM/v1/libraries/course-videos
```

La respuesta es `204`. La biblioteca, sus credenciales y los registros de sus archivos, carpetas, adjuntos, subidas y permisos se eliminan del servicio, y se publica `library_removed`; no se publica ningún `file_deleted` por sus archivos. El contenido del proveedor no se toca: volver a registrar la biblioteca y sincronizarla adopta sus archivos, con `uuid`s nuevos.

## Qué puede fallar

| Respuesta | Causa | Qué hacer |
|---|---|---|
| `400 invalid_request` con el nombre del bloque, como `s3.…` | Un ajuste es desconocido o de un tipo incorrecto | Use los ajustes de [Proveedores](page:reference/providers), o el esquema de `GET /v1/providers/{provider}` |
| `400 invalid_request` con `unknown fields` | Un campo que el cuerpo no tiene, como `external_id`, `settings` o el bloque de otro proveedor | Escriba lo que es del proveedor en su propio bloque |
| `400 invalid_request` con `unknown credentials` o `missing credentials` | Un nombre de credencial que el módulo no tiene, o una obligatoria que nunca se fijó | Use los nombres de la tabla anterior |
| `404 not_found` | La biblioteca no está registrada, o la credencial no puede verla | Compruebe la `key` y las `libraries` de la credencial |
| `409 library_exists` | Ese bucket, contenedor, zona o carpeta del proveedor ya está registrado | Cámbiela con `PATCH` |
| `409 library_key_taken` | Otra biblioteca tiene la `key` indicada, o todas las que da el nombre están ocupadas | Elija otra `key` |
| `422 library_place_fixed` | Un `PATCH` nombra otro bucket, contenedor, zona o carpeta | Registre otra biblioteca |
| `422 provider_not_available` | El módulo no está en `PROVIDERS` | Actívelo |
| `422 secret_store_not_configured` | Se dio una referencia y `SECRETS_DIR` no está fijada | Fije `SECRETS_DIR` en la API y en el `worker` |
| `422 secret_not_found` | No hay ningún archivo con ese nombre en `SECRETS_DIR` | Créelo, legible por los procesos |
| `422 library_not_found_at_provider` | Google Cloud Storage o Azure: el bucket o el contenedor no existe, o las credenciales no pueden verlo | Compruebe el nombre y los permisos de la cuenta |
| `422 credentials_invalid` | Google Cloud Storage: `service_account_json` no es la clave JSON de una cuenta de servicio | Indique la clave JSON completa |
| `422 bunny_account_not_configured` | Una ruta de Bunny bajo `/v1/providers` sin `BUNNY_ACCOUNT_KEY` | Póngala en la API |
| `422 bunny_name_rejected` | Bunny rechazó el nombre de una biblioteca de vídeo o zona de almacenamiento nueva; puede estar ocupado | Elija otro nombre |
| `502 provider_error` | El proveedor rechazó la comprobación o no respondió | Compruebe las credenciales y la dirección; el registro de llamadas a los proveedores tiene el estado |
