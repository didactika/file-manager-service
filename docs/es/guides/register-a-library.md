---
title: Registrar una biblioteca
summary: Cómo registrar un bucket, contenedor, zona, carpeta o biblioteca de vídeos como biblioteca del servicio, fijar y rotar sus credenciales como valores o como referencias a secretos montados, cambiarla y eliminarla.
order: 20
---

Una biblioteca debe existir en su proveedor antes de registrarla: cree allí primero el bucket, contenedor, zona de almacenamiento, carpeta o biblioteca de vídeos. Esta guía la registra en el servicio y le da sus credenciales. Las llamadas necesitan una credencial con `libraries:admin` que vea la biblioteca (su nombre en `libraries`, o `"*"`).

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_admin.…"
```

## 1. Encontrar el módulo

```bash
curl -H "$AUTH" $FM/v1/providers
```

La respuesta enumera los módulos activados en este despliegue, con sus capacidades y las credenciales que pide una biblioteca. Un módulo que falta en la lista no está en `PROVIDERS`: añádalo allí y reinicie la API y el `worker`. [Proveedores](page:reference/providers) indica los ajustes que acepta cada módulo.

## 2. Registrar la biblioteca

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries -d '{
  "provider": "s3", "external_id": "media-example",
  "name": "Course videos",
  "settings": { "region": "eu-west-1", "prefix": "videos" }
}'
```

| Campo | Significado |
|---|---|
| `provider` | El módulo |
| `external_id` | El identificador en el proveedor: aquí, el bucket. Sin espacios ni barras, como máximo 255 caracteres |
| `name` | Un nombre para las personas, como máximo 255 caracteres |
| `settings` | Los ajustes del módulo. Opcional; cada módulo tiene valores predeterminados |

La respuesta es `201` con la biblioteca, todavía sin credenciales, y se publica `library_registered`. A partir de ahora, la biblioteca es `s3:media-example`.

En este momento solo se comprueba una biblioteca del módulo local, que no tiene credenciales: se crea su directorio. Las demás se comprueban cuando se fijan sus credenciales.

Ajustes para los demás módulos, con valores inventados:

| Módulo | `external_id` | `settings` |
|---|---|---|
| `local` | `media` | `{}` o `{ "prefix": "videos" }` |
| `s3`, con un almacén compatible | `media-example` | `{ "endpoint": "https://s3.example.org", "region": "us-east-1", "force_path_style": true }` |
| `gcs` | `media-example` | `{ "project_id": "example-project", "prefix": "videos" }` |
| `azure-blob` | `media` | `{ "prefix": "videos" }` |
| `webdav` | `media` | `{ "base_url": "https://dav.example.org/remote.php/dav/files/media-user" }` |
| `bunny-storage` | `media-example` | `{ "storage_endpoint": "https://storage.example.org", "pull_zone_url": "https://media-example.b-cdn.example.org" }` |
| `bunny-stream` | `100001` | `{ "cdn_hostname": "vz-example-100.b-cdn.example.org", "collection_id": "5f1c2e3a-7b8d-4e9f-a0b1-c2d3e4f5a6b7" }` |

Un ajuste desconocido, o un valor de un tipo incorrecto, responde `400 invalid_request` y `detail` lo nombra, como `settings.region: …`.

## 3. Fijar las credenciales

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/s3:media-example/credentials -d '{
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
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/bunny-stream:100001/credentials -d '{
  "credentials": {
    "api_key": "secret:bunny-stream-100001",
    "token_key": "secret:bunny-stream-100001-token",
    "webhook_secret": "secret:bunny-stream-100001-webhook"
  }
}'
```

## 4. Comprobar

```bash
curl -H "$AUTH" $FM/v1/libraries/s3:media-example
```

La biblioteca muestra sus ajustes, sus capacidades y el estado de sus credenciales. [Subir un archivo](page:guides/upload-a-file) guarda en ella un primer archivo. Si el bucket ya contiene archivos, [Sincronizar una biblioteca](page:guides/synchronise-a-library) los adopta.

## Bunny: crear o encontrar bibliotecas con la clave de la cuenta

Con `BUNNY_ACCOUNT_KEY` puesta, las bibliotecas de Bunny no necesitan claves copiadas a mano:

```bash
# Las bibliotecas de vídeo de la cuenta, y cuáles están registradas aquí
curl -H "$AUTH" $FM/v1/bunny/video-libraries

# Registrar una que existe, con su nombre y su propia clave
curl -H "$AUTH" -X POST $FM/v1/bunny/video-libraries/100002/registration

# Crear una biblioteca de vídeo nueva en Bunny y registrarla
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/bunny/video-libraries -d '{"name": "Example courses"}'

# Crear una zona de almacenamiento en Bunny y registrarla
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/bunny/storage-zones -d '{"name": "example-documents", "region": "DE"}'
```

Cada respuesta es la biblioteca, ya con sus credenciales. `cdn_hostname` sale de la zona de distribución de la biblioteca de vídeo; indique `settings.cdn_hostname` para servirla desde un host propio. La clave de la cuenta solo la usan estas rutas.

## Rotar las credenciales

Vuelva a escribir las credenciales con `PUT …/credentials`. Solo se sustituyen los nombres indicados; los demás se mantienen. Los nuevos valores se comprueban contra el proveedor antes de guardarlos, así que uno incorrecto nunca sustituye a uno que funciona.

Con referencias, la rotación se puede hacer solo en la plataforma: cambie el archivo de `SECRETS_DIR` y la siguiente llamada leerá el nuevo valor. En ese caso no se comprueba nada de antemano.

Una credencial no se puede eliminar a través de la API; solo se puede sustituir.

## Cambiar una biblioteca

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PATCH $FM/v1/libraries/s3:media-example -d '{
  "name": "Course videos 2026"
}'
```

Se pueden cambiar `name` y `settings`; `settings` sustituye los ajustes enteros y se comprueba contra el módulo. Un nombre nuevo publica `library_updated`; unos ajustes nuevos no publican nada. Cambiar `prefix` no mueve los archivos ya guardados: sus claves se quedan como estaban.

## Eliminar una biblioteca

```bash
curl -H "$AUTH" -X DELETE $FM/v1/libraries/s3:media-example
```

La respuesta es `204`. La biblioteca, sus credenciales y los registros de sus archivos, carpetas, adjuntos, subidas y permisos se eliminan del servicio, y se publica `library_removed`; no se publica ningún `file_deleted` por sus archivos. El contenido del proveedor no se toca: volver a registrar la biblioteca y sincronizarla adopta sus archivos, con `uuid`s nuevos.

## Qué puede fallar

| Respuesta | Causa | Qué hacer |
|---|---|---|
| `400 invalid_request` con `settings.…` | Un ajuste es desconocido o de un tipo incorrecto | Use los ajustes de [Proveedores](page:reference/providers) |
| `400 invalid_request` con `unknown credentials` o `missing credentials` | Un nombre de credencial que el módulo no tiene, o una obligatoria que nunca se fijó | Use los nombres de la tabla anterior |
| `404 not_found` | La biblioteca no está registrada, o la credencial no puede verla | Compruebe el nombre y las `libraries` de la credencial |
| `409 library_exists` | Ya está registrada | Cámbiela con `PATCH` |
| `422 provider_not_available` | El módulo no está en `PROVIDERS` | Actívelo |
| `422 secret_store_not_configured` | Se dio una referencia y `SECRETS_DIR` no está fijada | Fije `SECRETS_DIR` en la API y en el `worker` |
| `422 secret_not_found` | No hay ningún archivo con ese nombre en `SECRETS_DIR` | Créelo, legible por los procesos |
| `422 library_not_found_at_provider` | Google Cloud Storage o Azure: el bucket o el contenedor no existe, o las credenciales no pueden verlo | Compruebe el nombre y los permisos de la cuenta |
| `422 credentials_invalid` | Google Cloud Storage: `service_account_json` no es la clave JSON de una cuenta de servicio | Indique la clave JSON completa |
| `422 bunny_account_not_configured` | Una ruta bajo `/v1/bunny` sin `BUNNY_ACCOUNT_KEY` | Póngala en la API |
| `422 bunny_name_rejected` | Bunny rechazó el nombre de una biblioteca de vídeo o zona de almacenamiento nueva; puede estar ocupado | Elija otro nombre |
| `502 provider_error` | El proveedor rechazó la comprobación o no respondió | Compruebe las credenciales y la dirección; el registro de llamadas a los proveedores tiene el estado |
