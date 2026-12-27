---
title: Autenticación
summary: Cómo crear claves de servicio con sus ámbitos y bibliotecas, rotarlas, hacer que caduquen y revocarlas, aceptar los tokens de un proveedor de identidad y comprobar que una credencial funciona.
order: 10
---

Cada llamada a la API lleva una credencial en la cabecera `Authorization: Bearer <credential>`: una clave de servicio, o un JWT de un proveedor de identidad en el que confía el servicio. Esta guía crea y gestiona ambas. [Seguridad](page:concepts/security) explica cómo se comprueban.

## Crear una clave de servicio

1. Ejecute el comando `keys` de la imagen. Con Docker Compose, desde `etc/compose`:

   ```bash
   docker compose run --rm --no-deps --entrypoint node api dist/main.keys.js \
     --id ingest --scopes files:read,files:write,grants:create \
     --libraries s3/media-example,bunny-stream --expires 2027-12-31T00:00:00Z
   ```

   Fuera de Compose, `docker run --rm ghcr.io/didactika/file-manager-service:1.0.0 node dist/main.keys.js` con las mismas opciones, o `node dist/main.keys.js` desde una copia compilada.

   | Opción | Significado |
   |---|---|
   | `--id` | Obligatoria. El nombre de la clave: una letra o un dígito y después letras, dígitos, `_` y `-`, hasta 64 caracteres. Forma parte de la clave e identifica a quien llama en el registro de auditoría como `key:<id>` |
   | `--scopes` | Obligatoria. Los ámbitos, separados por comas. Un ámbito desconocido se rechaza |
   | `--libraries` | Opcional. Las bibliotecas que puede ver la clave, separadas por comas: `<provider>/<external id>` para una biblioteca, `<provider>` para todas las de un proveedor; por defecto, `*`, todas las bibliotecas |
   | `--expires` | Opcional. Una fecha, o una fecha y hora con `Z` o un desfase, en ISO 8601, a partir de la cual la clave deja de funcionar |

   El comando no escribe nada en ningún sitio; solo imprime:

   ```text
   Key (shown once, give it to whoever will use it):
   fmk_ingest.4mY2c1nqvO0ZrR8xJ7wq3d0Q5f9JpX2aB6kLmN1sT8u

   Entry for AUTH_KEYS_FILE:
   {
     "id": "ingest",
     "hash": "$argon2id$v=19$m=19456,t=2,p=1$…",
     "scopes": ["files:read", "files:write", "grants:create"],
     "libraries": ["s3/media-example", "bunny-stream"],
     "expires_at": "2027-12-31T00:00:00.000Z"
   }
   ```

2. Entregue la clave a quien vaya a usarla, por un canal de confianza. No se almacena en ningún sitio y no se puede volver a mostrar.
3. Añada la entrada al archivo de claves (`AUTH_KEYS_FILE`), dentro de la lista `keys`:

   ```json
   {
     "keys": [
       { "id": "admin", "hash": "$argon2id$…", "scopes": ["files:read", "libraries:admin", "operations:read"], "libraries": "*" },
       {
         "id": "ingest",
         "hash": "$argon2id$v=19$m=19456,t=2,p=1$…",
         "scopes": ["files:read", "files:write", "grants:create"],
         "libraries": ["s3/media-example", "bunny-stream"],
         "expires_at": "2027-12-31T00:00:00.000Z"
       }
     ]
   }
   ```

4. Espere hasta `AUTH_KEYS_RELOAD_SECONDS` (30 segundos): la API vuelve a leer el archivo cuando cambia, sin reiniciar. Su registro indica `Loaded 2 service keys`.

Si el archivo no es válido, por ejemplo por una entrada sin `libraries`, se rechaza el archivo entero (`The keys file could not be read; the previous keys stay`) y las claves cargadas antes siguen en uso.

### Los campos de una entrada

| Campo | Obligatorio | Significado |
|---|---|---|
| `id` | Sí | El nombre de la clave, tal como se dio a `--id`. Único en el archivo |
| `hash` | Sí | La huella Argon2id que imprime el comando; empieza por `$argon2id$` |
| `scopes` | Sí | Al menos un ámbito |
| `libraries` | Sí | `"*"`, o una lista con `<provider>/<external id>` (una biblioteca) y `<provider>` (todas las de ese proveedor) |
| `expires_at` | No | Una fecha ISO 8601 con zona horaria, o `null` |
| `disabled` | No | `true` desactiva la clave sin eliminarla |

No se acepta ningún otro campo.

### Elegir los ámbitos y las bibliotecas

Dé a cada llamante solo lo que necesita:

| Llamante | Ámbitos | Bibliotecas |
|---|---|---|
| Una aplicación que sube y comparte archivos | `files:read`, `files:write`, `grants:create` | Las bibliotecas con las que trabaja |
| Una aplicación que además borra | añadir `files:delete` | Las mismas |
| Un proceso que escribe subtítulos o miniaturas | `files:read`, `attachments:write` | Las mismas |
| Un operador que registra bibliotecas y fija credenciales | `libraries:admin`, `files:read` | `"*"`, o las bibliotecas que gestiona |
| Monitorización | `operations:read` | Cualquiera; la cola y las métricas no son por biblioteca |

Para registrar una biblioteca, la clave debe verla: `<provider>/<external id>` o su proveedor en `libraries`, o `"*"`.

## Rotar una clave

1. Cree una clave nueva con otro `--id`, como `ingest-2027`, y añada su entrada junto a la antigua.
2. Entregue la clave nueva al llamante y espere hasta que la use. El registro de auditoría (`operations.audit_log`, columna `subject`) muestra qué clave usó cada petición.
3. Elimine la entrada antigua, o fije en ella `"disabled": true`.

Ambas claves funcionan mientras ambas entradas estén en el archivo, así que el llamante nunca se detiene.

## Revocar una clave

Elimine su entrada del archivo, o fije `"disabled": true`. El cambio surte efecto cuando la API vuelve a leer el archivo, dentro de `AUTH_KEYS_RELOAD_SECONDS`; leerlo también olvida todas las claves recordadas como comprobadas. Una clave cuya `expires_at` ha pasado deja de funcionar por sí sola.

Si el archivo está dañado cuando se lee, la API conserva las claves que tenía y escribe un error en el registro: revise el registro después de cada cambio.

## Aceptar tokens de un proveedor de identidad

Fije, en la API:

| Variable | Ejemplo | Significado |
|---|---|---|
| `AUTH_JWT_ISSUER` | `https://login.example.org/` | El `iss` que deben llevar los tokens |
| `AUTH_JWT_AUDIENCE` | `file-manager` | El `aud` que deben llevar. Obligatoria con un emisor |
| `AUTH_JWT_JWKS_URL` | `https://login.example.org/.well-known/jwks.json` | Dónde se publican las claves públicas del emisor |
| `AUTH_JWT_PUBLIC_KEY_FILE` | `/run/secrets/file-manager/issuer.pem` | En lugar de la dirección JWKS: un archivo con un documento JWKS o una clave pública PEM |
| `AUTH_JWT_ALGORITHMS` | `RS256,PS256,ES256,EdDSA` | Los algoritmos de firma aceptados. Con un archivo PEM, se usa el primero para leer la clave |
| `AUTH_JWT_SCOPE_CLAIM` | `scope` | El claim que contiene los ámbitos |
| `AUTH_JWT_LIBRARIES_CLAIM` | `libraries` | El claim que contiene las bibliotecas |

El emisor debe poner en cada token `sub`, `exp`, los ámbitos y las bibliotecas:

```json
{
  "iss": "https://login.example.org/",
  "aud": "file-manager",
  "sub": "course-catalogue",
  "exp": 1797073200,
  "scope": "files:read grants:create",
  "libraries": ["s3/media-example"]
}
```

Los ámbitos pueden ser texto separado por espacios o una lista; las bibliotecas, una lista o `"*"`. Un token sin el claim de las bibliotecas no ve ninguna biblioteca. Quien llama con él aparece en el registro de auditoría como `token:<sub>`. El servicio guarda en caché y renueva las claves de una dirección JWKS; un archivo PEM se lee una sola vez, con el primer token.

Las claves de servicio y los tokens funcionan juntos: fije a la vez `AUTH_KEYS_FILE` y `AUTH_JWT_ISSUER`. Al menos uno de ellos es obligatorio, o la API se niega a arrancar.

## Comprobar una credencial

```bash
curl -i -H "authorization: Bearer fmk_ingest.…" https://files.example.org/v1/libraries
```

| Respuesta | Significado |
|---|---|
| `200` y las bibliotecas que ve la credencial | Funciona |
| `200` y una lista vacía | Funciona, pero no ve ninguna biblioteca registrada: compruebe `libraries` |
| `401 unauthorized` | La clave es desconocida, incorrecta, ha caducado o está desactivada, se rechazó el archivo de claves, o el token no pasa sus comprobaciones |
| `403 insufficient_scope` | Funciona, pero le falta `files:read`; `detail` nombra el ámbito |

Cada `401` y cada `403` se escriben en el registro de auditoría con la ruta.
