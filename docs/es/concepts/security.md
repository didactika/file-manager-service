---
title: Seguridad
summary: Claves de servicio, tokens y ámbitos, qué bibliotecas ve cada identidad, las rutas sin credencial, los límites de peticiones, qué se comprueba en la entrada, cómo se guardan las credenciales de los proveedores y los tokens, cómo se expone cada pieza en la red y cómo se firman y se sellan los mensajes del bus.
order: 70
---

Esta página describe cómo decide el servicio quién puede hacer qué, qué comprueba, qué secretos guarda y cómo, qué conserva y cómo se llega a sus piezas. Los pasos para crear y gestionar credenciales están en [Autenticación](page:guides/authentication).

## Credenciales

Todas las rutas de la API necesitan `Authorization: Bearer <credential>`, salvo las rutas que llevan su propia prueba (véase más abajo). Se aceptan dos tipos de credencial, juntos o por separado; al menos uno debe estar configurado, o la API no arranca.

### Claves de servicio

Una *clave de servicio* es una credencial aleatoria que crea el operador con el comando `keys` de la imagen. Tiene la forma `fmk_<id>.<secret>`: el `id` nombra la clave, y el secreto son 32 bytes aleatorios escritos en base64url.

| Propiedad | Detalle |
|---|---|
| Almacenamiento | El archivo de claves (`AUTH_KEYS_FILE`) solo contiene una huella Argon2id de cada secreto, nunca la clave |
| Entrada | `id`, `hash`, `scopes`, `libraries` (`"*"`, o una lista con `<provider>/<external id>` para una biblioteca y `<provider>` para todas las de un proveedor) y, opcionalmente, `expires_at` y `disabled: true` |
| Comprobación | El `id` indica qué entrada hay que comprobar, así que una clave cuesta una sola comprobación, no una por entrada. Comprobar una huella Argon2id tarda decenas de milisegundos a propósito, lo que hace lento adivinarla |
| Memoria | Una clave que ha pasado la comprobación se recuerda durante un minuto por el SHA-256 de la clave entera, para que un cliente con mucha actividad no pague la comprobación en cada llamada |
| Cambios | El archivo se vuelve a leer cuando cambia, como mucho una vez cada `AUTH_KEYS_RELOAD_SECONDS` (30 segundos); volver a leerlo también olvida las claves recordadas. Las claves se añaden, se rotan y se revocan sin reiniciar |
| Un archivo dañado | Un archivo que no se puede leer o que no sigue su forma deja las claves como estaban, y el registro lo indica |

### Tokens

Un *JWT* es un token firmado emitido por un proveedor de identidad. Con `AUTH_JWT_ISSUER` fijada, el servicio acepta los tokens de ese emisor y comprueba:

- la firma, con uno de los algoritmos de `AUTH_JWT_ALGORITHMS` (`RS256`, `PS256`, `ES256`, `EdDSA` por defecto), contra las claves públicas del emisor, tomadas de `AUTH_JWT_JWKS_URL` o de `AUTH_JWT_PUBLIC_KEY_FILE` (un documento JWKS o una clave pública PEM). Nunca se aceptan tokens sin firmar ni tokens firmados con un secreto compartido;
- el emisor (`iss`) y la audiencia (`aud`, `AUTH_JWT_AUDIENCE`);
- la caducidad (`exp`) y el inicio (`nbf`), con un minuto de tolerancia para los relojes;
- que estén presentes los claims `sub` y `exp`.

Los ámbitos salen del claim que indica `AUTH_JWT_SCOPE_CLAIM` (`scope`), como lista o como texto separado por espacios, y las bibliotecas del claim que indica `AUTH_JWT_LIBRARIES_CLAIM` (`libraries`), como lista o como `"*"`. Un token sin ese claim no ve ninguna biblioteca.

Una credencial que empieza por `fmk_` se comprueba como clave de servicio; cualquier otra, como token.

## Ámbitos

| Ámbito | Permite |
|---|---|
| `files:read` | Listar los módulos de proveedor; leer bibliotecas, archivos, carpetas, adjuntos y tareas |
| `files:write` | Crear y cambiar archivos y carpetas; actualizar un archivo |
| `files:delete` | Borrar archivos y carpetas |
| `attachments:write` | Guardar y borrar adjuntos |
| `grants:create` | Crear y revocar permisos de lectura |
| `libraries:admin` | Registrar, cambiar y eliminar bibliotecas, fijar sus credenciales y pedir una sincronización |
| `operations:read` | Leer la cola y las métricas |

Una credencial sin el ámbito de una ruta recibe `403 insufficient_scope`, y `detail` nombra el ámbito. Una ruta que olvidó nombrar su ámbito queda cerrada, no abierta.

## Quién ve qué

Cada identidad tiene una lista de bibliotecas: `"*"` para todas, o algunas, escrita cada una como `<provider>/<external id>`, como `s3/media-example`. Una entrada que es solo un proveedor, como `bunny-stream`, vale por todas las bibliotecas de ese proveedor.

- Una biblioteca que no está en la lista responde `404`, como si no existiera, para que nadie averigüe preguntando qué bibliotecas existen. Lo mismo ocurre con sus archivos, adjuntos, carpetas y permisos.
- Los listados de bibliotecas solo muestran las bibliotecas de la lista; los lotes informan de los archivos de otras bibliotecas como `not_found`.
- Registrar una biblioteca exige que ella, o su proveedor, esté en la lista de la identidad, o `"*"`.
- Una tarea la ve la identidad que la inició y cualquier identidad con `"*"`.

Las órdenes tomadas del bus actúan como la identidad `order:<requester>`, o `order:<name of the key>` cuando se ha comprobado su firma, con `files:read`, `grants:create` y `attachments:write` sobre todas las bibliotecas. El bus es la frontera que se comprueba: quién puede publicar las órdenes lo deciden los permisos del broker de mensajes y, con firmas, las claves de confianza.

## Rutas sin credencial

| Ruta | Su prueba |
|---|---|
| `GET /health/live`, `GET /health/ready` | Ninguna; solo indican si el proceso y su base de datos responden |
| `GET /v1/content/{token}` | El token del permiso de lectura |
| `PUT /v1/uploads/{token}` | El token del permiso de subida, que funciona una sola vez |
| `POST /v1/providers/{provider}/webhooks/{external_id}` | La firma del proveedor: un HMAC-SHA256 del cuerpo exactamente como llegó, con el `webhook_secret` de la biblioteca, comparado en tiempo constante. Un aviso que no coincide responde `401 invalid_signature` y queda auditado. Incluso un aviso válido es solo un indicio: el estado se lee del proveedor antes de publicar nada |

Los tokens de los permisos y de las subidas son 256 bits aleatorios, y solo se guarda su SHA-256, así que una copia de la base de datos no los revela.

## Límites de peticiones

Se cuentan como máximo `RATE_LIMIT_PER_MINUTE` (600) peticiones por minuto: las de una identidad por la identidad, una vez comprobada su credencial, para que quienes llaman desde una misma dirección no compartan presupuesto; las autenticaciones fallidas, y las rutas sin credencial (permisos de lectura, subidas a través del servicio), por la dirección de la que vienen. Una dirección que supera el límite de fallos se rechaza antes de comprobar su credencial, de modo que probar claves no cuesta nada. Por encima del límite, la API responde `429 rate_limited` con `Retry-After`. Las rutas de salud no se cuentan. Cada proceso de la API cuenta por su cuenta.

Una clave de servicio que pasó la comprobación se recuerda durante un minuto, y nunca más allá de su `expires_at`.

## Entrada

Un texto que la base de datos no puede guardar, un carácter NUL o UTF-16 roto (media pareja suplente), se rechaza con `400` venga de donde venga: la dirección, la consulta, un cuerpo JSON, un campo o el nombre de un archivo en un formulario, y toda orden del bus, que se responde con `invalid_order` en lugar de fallar una y otra vez. Una ruta que recibe JSON rechaza un cuerpo de otro tipo con `415`.

Con `TRUST_PROXY=true`, la dirección del cliente se lee de `X-Forwarded-For`. Fíjela solo cuando la API esté detrás de un proxy que usted controla; si no, quien llama podría falsificar su dirección.

Toda llamada rechazada por falta de credencial o de ámbito se escribe en el registro de auditoría, con la ruta y la identidad.

### Avisos de los proveedores

La dirección que recibe los avisos de una biblioteca no tiene credencial: su firma se comprueba contra el cuerpo. Una dirección puede enviar `WEBHOOK_RATE_LIMIT_PER_MINUTE` avisos por minuto sobre una biblioteca, contados en cada proceso, y por encima se le responde `429` antes de comprobar la firma. Un aviso rechazado por su firma no se escribe uno a uno en el registro de auditoría, que alguien que tantea llenaría: se cuenta en `operations.notice_rejection`, por biblioteca, dirección y hora.

## Qué se comprueba en la entrada

| Comprobación | Respuesta cuando falla |
|---|---|
| Cada cuerpo y cada consulta se validan contra su esquema; los campos que no están en el contrato se rechazan | `400 invalid_request`, con el primer problema en `detail` |
| Cada `uuid` de una ruta es un uuid | `400 invalid_request` |
| El lugar donde está la biblioteca en su proveedor, que es su `external_id`, no tiene espacios ni barras y no es `.` ni `..` | `400 invalid_request` |
| El bloque del proveedor de una biblioteca sigue el esquema de su módulo; los ajustes desconocidos, y el bloque de otro proveedor, se rechazan | `400 invalid_request` |
| Las carpetas son rutas relativas sin partes vacías, `.` o `..` y sin caracteres de control | `400 invalid_request` |
| Los metadatos son como máximo 64 pares y 4 KiB; el idioma de un adjunto es una etiqueta BCP 47 | `400 invalid_request` |
| El directorio de una biblioteca local y cada clave se quedan dentro de `LOCAL_STORAGE_ROOT` | `400 invalid_request` |
| Una `source_url` es HTTPS, no tiene usuario ni contraseña, se resuelve solo a direcciones públicas y, con `SOURCE_URL_ALLOWED_HOSTS`, a uno de esos hosts | `422` con `source_url_invalid`, `source_url_not_https`, `source_url_unresolvable` o `source_host_not_allowed` |
| Un cuerpo JSON ocupa como máximo `BODY_LIMIT_BYTES` (16 MiB) | `413` |
| El contenido a través del servicio ocupa como máximo `PROXY_UPLOAD_MAX_BYTES` (5 GiB), comprobado sobre la longitud declarada y mientras se transmite | `413 payload_too_large` |
| Un adjunto ocupa como máximo 5 MiB una vez decodificado | `422 attachment_too_large` |

La comprobación de `source_url` impide que el servicio se use para llegar a la red privada en la que se ejecuta: se rechazan las direcciones de loopback, privadas, de enlace local, compartidas y reservadas, tanto si se escriben literalmente como si se llega a ellas a través de un nombre. `ALLOW_PRIVATE_NETWORKS=true` la desactiva; está pensada para pruebas.

Los errores se escriben como `application/problem+json` con un `code` estable. Nunca llevan una traza de pila, datos internos ni el mensaje de un proveedor; un error inesperado responde `500 internal_error` y se escribe en el registro.

## Respuestas

Toda respuesta de la API lleva:

| Cabecera | Valor | Por qué |
|---|---|---|
| `cache-control` | `no-store` | Nada intermedio guarda una copia |
| `x-content-type-options` | `nosniff` | Una respuesta nunca se interpreta como algo que no es |
| `referrer-policy` | `no-referrer` | Ninguna dirección se filtra a otro sitio |
| `content-security-policy` | `default-src 'none'; frame-ancestors 'none'` | Una respuesta no puede cargar nada ni mostrarse dentro de un marco |

Los navegadores solo pueden llamar a la API desde los orígenes que enumera `CORS_ORIGINS`; por defecto, ninguno. Para esos orígenes, la API permite `GET`, `POST`, `PUT`, `PATCH` y `DELETE`, las cabeceras `authorization`, `content-type`, `if-match` y `if-none-match`, y expone `etag` y `location`.

## Credenciales de los proveedores

| Dónde | Cómo |
|---|---|
| En la base de datos | Los valores, cifrados con AES-256-GCM bajo la clave maestra; las referencias, solo como nombres |
| La clave maestra | Un archivo de 32 bytes aleatorios en base64 (`SECRET_MASTER_KEY_FILE`), fuera de la base de datos. La leen la `api` y el `worker` al arrancar |
| En memoria | Se descifran o se leen para la llamada que las necesita, y nunca se escriben en el registro |
| En las respuestas | Nunca: solo el nombre, el origen, cuándo se fijó y los cuatro últimos caracteres de un valor de al menos 12 caracteres |
| En los eventos | Nunca |
| Ajustes | Nunca una credencial: las credenciales tienen su propia ruta, y los ajustes siguen un esquema que no las incluye |

Solo la `api` y el `worker` tienen la clave maestra y llaman a los proveedores. El `publisher` y el `subscriber` no saben nada de los proveedores.

## Qué se conserva

| Dato | Se conserva |
|---|---|
| Bibliotecas, credenciales, archivos, carpetas, adjuntos (solo las fichas) | Hasta que se eliminan o se borran |
| Subidas pendientes, con la huella del token | Hasta que termina la subida o la retención las encuentra caducadas |
| Permisos de lectura, con la huella del token | `RETENTION_GRANT_DAYS` (7) tras la caducidad o la revocación |
| Marcas de archivos borrados | `RETENTION_DELETED_RECORD_DAYS` (30) |
| Tareas | `RETENTION_TASK_DAYS` (30) después de terminar |
| El registro de auditoría: quién hizo qué, cada rechazo y cada uso de un permiso, sin contenido ni credenciales | `RETENTION_AUDIT_DAYS` (365) |
| El registro de llamadas a los proveedores: operación, biblioteca, sobre qué era, resultado, duración | `RETENTION_PROVIDER_CALL_DAYS` (30) |
| Trabajos, con sus detalles; el trabajo de una orden `store_attachment` contiene el contenido del adjunto | `RETENTION_FINISHED_JOB_DAYS` (7) o `RETENTION_FAILED_JOB_DAYS` (30) |
| Eventos enviados, tal como se escribieron | `RETENTION_MESSAGE_DAYS` (7) después de escribirse, una vez publicados |
| Órdenes recibidas, en la bandeja de entrada | `RETENTION_MESSAGE_DAYS` (7) después de recibirse, una vez tratadas |

El servicio nunca guarda el contenido de los archivos.

## Red

| Pieza | Escucha | Llega a |
|---|---|---|
| `api` | Puerto 3000 (`APP_PORT`). Llegue a ella a través de su proxy inverso o su ingress, con HTTPS | PostgreSQL; los proveedores |
| `worker` | Nada | PostgreSQL; los proveedores |
| `subscriber` | Nada | PostgreSQL, RabbitMQ |
| `publisher` | Nada | PostgreSQL, RabbitMQ |
| Migración | Nada | PostgreSQL |

La API debe ser accesible, en `PUBLIC_BASE_URL`, para quien use permisos de subida a través del servicio y permisos de lectura, y para Bunny Stream cuando envía avisos. Los clientes de subidas directas y los lectores que siguen una redirección también llegan al propio proveedor.

En el archivo de Compose, solo la API publica un puerto en la máquina. En Kubernetes, dos políticas de red aplican la tabla al tráfico entrante: la API solo recibe tráfico en el puerto 3000, desde su espacio de nombres y desde el espacio de nombres `ingress`, y el `worker`, el `publisher` y el `subscriber`, de nadie. La base no restringe el tráfico saliente.

Todos los contenedores se ejecutan con un usuario que no es root, con un sistema de archivos raíz de solo lectura, sin capacidades de Linux, sin forma de obtener privilegios y, en Kubernetes, con el perfil seccomp predeterminado y sin token de cuenta de servicio.

Una dirección de `source_url` se comprueba al crear el archivo y el proveedor la descarga después: el nombre se resuelve en la comprobación, así que un nombre cuya respuesta cambie entre medias (DNS rebinding) solo lo detiene la red del proveedor. Donde importe, liste en `SOURCE_URL_ALLOWED_HOSTS` los hosts de los que puede venir el contenido.

## Protección de los mensajes

Los eventos y las órdenes viajan por el bus de mensajes. Quien pueda publicar en el exchange podría enviar una orden en nombre de otro servicio; quien pueda leer el tráfico o una cola podría leer la dirección de un permiso de lectura. Cuatro capas se ocupan de ello. Todas son opcionales y están desactivadas por defecto, y cada una se activa por separado, de modo que se pueden adoptar sistema a sistema.

| Capa | Protege contra | Cómo activarla |
|---|---|---|
| TLS hacia el broker de mensajes | Alguien en la red que lee o cambia los mensajes entre un proceso y el broker de mensajes | `RABBITMQ_URL=amqps://…`, y `NODE_EXTRA_CA_CERTS` cuando el certificado del broker de mensajes procede de una autoridad de certificación privada |
| Firmas | Un mensaje falsificado o cambiado por alguien que puede publicar en el exchange o llegar al broker de mensajes; un sistema que envía un tipo de mensaje que no debería enviar | `EVENT_SIGNING_KEY_FILE` en el emisor; `EVENT_SIGNATURE_CHECK` y `EVENT_TRUSTED_KEYS_FILE` en el receptor |
| Campos sellados | Que cualquiera salvo el receptor lea un campo sensible: otros consumidores, los administradores del broker de mensajes, sus registros y sus copias guardadas | `EVENT_RECIPIENT_KEYS_FILE` en el emisor; `EVENT_ENCRYPTION_KEY_FILE` en el receptor |
| Campos rechazados en claro | Un emisor que olvidó sellar un campo que el receptor espera sellado | `EVENT_ENCRYPTION_CHECK=require` en el receptor |

TLS solo protege los mensajes durante el trayecto. Las firmas y los campos sellados se quedan con el mensaje, también dentro del broker de mensajes y de sus colas.

### Firmas

Una *firma* demuestra quién escribió un mensaje y que nadie lo ha cambiado. El servicio usa *Ed25519*: el emisor guarda una clave privada y entrega a cada receptor la clave pública correspondiente. La firma abarca el tipo del mensaje, que es su clave de enrutamiento, su id de mensaje y todo su cuerpo, escrito como JSON canónico (claves ordenadas, sin espacios). Cualquier cambio en el cuerpo hace que falle, y un cuerpo firmado no se puede reutilizar con otro tipo.

Cuando `EVENT_SIGNING_KEY_FILE` está fijada, el servicio firma cada mensaje que escribe en su bandeja de salida, desde la `api`, el `worker` y el `subscriber`, y el `publisher` envía la firma con él en dos cabeceras: `x-signature-key`, la huella de la clave, y `x-signature`. Cada clave de `EVENT_TRUSTED_KEYS_FILE` puede enumerar en `types` los tipos de mensaje que puede firmar, de modo que un sistema con una clave válida tampoco puede firmar los mensajes de otro.

El `subscriber` comprueba cada orden que toma:

| `EVENT_SIGNATURE_CHECK` | Orden sin firmar | Orden firmada por una clave de confianza permitida para su tipo | Clave desconocida, clave no permitida para el tipo, o firma que no se sostiene |
|---|---|---|---|
| `off` | Se acepta | Se acepta | Se acepta |
| `verify` | Se acepta | Se acepta | Se rechaza |
| `require` | Se rechaza | Se acepta | Se rechaza |

`verify` está pensado para el periodo en que los solicitantes empiezan a firmar; cambie a `require` cuando todos lo hagan. Cuando se comprueba una firma y se sostiene, la orden actúa en nombre de la clave que la firmó.

Un `subscriber` desplegado (`SERVICE_ENVIRONMENT` o `NODE_ENV` en `production`) no arranca mientras `EVENT_SIGNATURE_CHECK` sea `off`: cualquiera que pueda publicar en el exchange podría pedir permisos de cualquier archivo. Active la comprobación, o fije `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true` para aceptar órdenes sin firmar a propósito. Cada orden actúa además solo con los ámbitos que necesita (`files:read` y `grants:create` para `issue_read_grant` y `revoke_read_grant`, `files:read` y `attachments:write` para `store_attachment`, `files:read` para `read_attachment`) y solo alcanza las bibliotecas que `ORDER_REQUESTER_LIBRARIES` da a su solicitante.

### Campos sellados

Un campo sellado solo lo puede leer su receptor: un texto de la forma `sealed:v1:<fingerprint>:<data>`, cifrado con una clave acordada mediante *X25519*, derivada con *HKDF-SHA256* y usada con *AES-256-GCM*, y ligado al tipo del mensaje y a la ruta del campo.

| Campo | Lo sella | Para | Cuándo |
|---|---|---|---|
| `grant.url` de `file-manager.read_grant_issued` | El `worker` | El servicio que envió la orden `issue_read_grant` | `EVENT_RECIPIENT_KEYS_FILE` tiene una entrada cuyo `namespace` es igual al `requester` de la orden |

Todo servicio vinculado a `read_grant_issued` ve ese evento, no solo el solicitante; sin sellar, la dirección viaja en claro, protegida solo por TLS, y cualquiera que la lea puede leer el archivo hasta que el permiso termine. Séllela.

Las órdenes que toma este servicio no llevan ningún campo que espere sellado. Un campo que llega sellado de todos modos se abre con las claves de `EVENT_ENCRYPTION_KEY_FILE`; si ninguna lo abre, la orden se rechaza. `EVENT_ENCRYPTION_CHECK=require` existe porque todos los servicios comparten el mismo mecanismo; aquí no tiene ningún campo que exigir.

### Claves y rotación

Cada clave se nombra por su *huella*: los primeros 16 bytes del SHA-256 de su clave pública en bruto, escritos como 32 caracteres hexadecimales. Un receptor encuentra la clave de un mensaje por esa huella, de modo que pueden ser válidas varias claves a la vez y una clave se rota sin detener el tráfico. Los archivos solo se leen cuando arranca un proceso, y un archivo que falta o está dañado lo detiene: después de cambiar uno, reinicie los procesos que lo leen.

| Clave | Cómo rotarla |
|---|---|
| La clave de firma de este servicio | Añada la nueva clave pública al `EVENT_TRUSTED_KEYS_FILE` de cada consumidor de los eventos, junto a la antigua, y reinícielos. Después, apunte `EVENT_SIGNING_KEY_FILE` a la nueva clave privada y reinicie `api`, `worker` y `subscriber`. Quite la clave pública antigua cuando la bandeja de salida ya no tenga ningún mensaje firmado con ella |
| La clave de cifrado de este servicio | Añada la nueva clave privada a `EVENT_ENCRYPTION_KEY_FILE`, junto a la antigua, y reinicie el `subscriber`. Después, sustituya la clave pública de `file-manager` en el `EVENT_RECIPIENT_KEYS_FILE` de los servicios que sellan campos para él y reinícielos. Quite la clave privada antigua cuando no quede en las colas ningún mensaje sellado con ella |
| La clave de un solicitante | El solicitante rota la suya; este servicio enumera su nueva clave pública junto a la antigua en `EVENT_TRUSTED_KEYS_FILE`, o sustituye su entrada en `EVENT_RECIPIENT_KEYS_FILE` y reinicia el `worker` |

[Eventos y órdenes](page:guides/events-and-orders) muestra cómo crear las claves y dónde va cada parte.

### Un mensaje rechazado

Una orden rechazada por cualquiera de estas comprobaciones se confirma, se escribe en el registro del `subscriber` como aviso (`Rejected the message <type> <id>: <reason>`) y nunca se reintenta: volver a intentarlo no la haría digna de confianza. No va a la cola `ORDER_DEAD_LETTER_QUEUE`, no se guarda nada para ella y no se publica ninguna respuesta, así que su solicitante no recibe nada. [Resolución de problemas](page:guides/troubleshooting) enumera todos los motivos.

### Usuarios en RabbitMQ

Dé a cada servicio su propio usuario en el broker de mensajes, nunca uno compartido, con permisos limitados a lo que usa:

| Permiso | Lo que necesita el servicio gestor de archivos |
|---|---|
| Configure | El exchange `EVENT_EXCHANGE` y sus propias colas, `ORDER_QUEUE`, `ORDER_RETRY_QUEUE` y `ORDER_DEAD_LETTER_QUEUE`: el `publisher` y el `subscriber` las declaran al arrancar |
| Write | El exchange, para publicar sus eventos, y sus propias colas, para mover una orden a `ORDER_RETRY_QUEUE` o a `ORDER_DEAD_LETTER_QUEUE` |
| Read | Sus propias colas, y el exchange, para vincularle la cola de órdenes |
| Permisos de topic sobre el exchange | Publicar solo claves de enrutamiento de su espacio de nombres, `file-manager.*`, y vincularse solo a ellas |

Por ejemplo, con los nombres predeterminados:

```bash
rabbitmqctl add_user file-manager '<password>'
rabbitmqctl set_permissions -p <vhost> file-manager '^(events|file-manager\.orders.*)$' '^(events|file-manager\.orders.*)$' '^(events|file-manager\.orders.*)$'
rabbitmqctl set_topic_permissions -p <vhost> file-manager events '^file-manager\.' '^file-manager\.'
```

Un solicitante necesita, a su vez, el derecho de publicar las claves de enrutamiento de las órdenes que envía, como `file-manager.issue_read_grant`, `file-manager.revoke_read_grant`, `file-manager.store_attachment` y `file-manager.read_attachment`. Los permisos del broker de mensajes limitan quién puede publicar; las firmas demuestran quién lo hizo, incluso cuando un usuario tiene más derechos de los que debería.
