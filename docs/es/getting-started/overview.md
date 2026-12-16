---
title: Visión general
summary: Qué es el servicio gestor de archivos, qué recibe y qué devuelve, con qué proveedores trabaja, las piezas que lo forman y las palabras que usa esta documentación.
order: 10
---

El servicio gestor de archivos es una sola API HTTP para crear, organizar, leer, compartir y borrar archivos en un proveedor de almacenamiento. Una aplicación habla con el servicio; el servicio habla con el proveedor. La aplicación nunca maneja las credenciales del proveedor, nunca usa la biblioteca de software propia del proveedor y, en la mayoría de los casos, nunca envía el contenido a través de sus propios servidores.

El servicio guarda un registro de cada archivo: su `uuid`, nombre, carpeta, metadatos y estado. Ese registro es lo que hace que el listado, el filtrado y las reglas de acceso sean iguales con todos los proveedores. El contenido en sí siempre se queda en el proveedor.

## Qué recibe y qué devuelve

| Usted da | Usted obtiene |
|---|---|
| Una *biblioteca*: un contenedor de archivos en un proveedor, como un bucket o una biblioteca de vídeos, y sus credenciales | Una biblioteca nombrada por su proveedor y por lo que la identifica allí, como `s3/media-example` o `bunny-stream/100001`, que se usa con las mismas rutas sea cual sea su proveedor. Las credenciales se guardan cifradas y nunca se devuelven |
| El nombre y el tipo de medio de un archivo nuevo | El registro del archivo, en el estado `pending_upload`, y un *permiso de subida*: adónde y cómo enviar el contenido, válido durante `UPLOAD_GRANT_SECONDS` |
| El contenido, enviado como indica el permiso de subida | El archivo pasa a `available` y se publica el evento `file_available` |
| O una dirección HTTPS desde la que copiar el contenido | El propio proveedor copia el contenido, en el caso de los proveedores que pueden hacerlo |
| Una solicitud para leer un archivo | Un *permiso de lectura*: una dirección del servicio que funciona sin credencial, durante el tiempo y el número de usos que usted elija |
| Subtítulos, miniaturas u otros archivos pequeños | *Adjuntos* del archivo, guardados en el proveedor y escritos solo con las condiciones que usted fije |
| Cambios, movimientos y borrados, uno a uno o por miles | El nuevo estado y un evento por cada cambio real |

Hay tres formas de trabajar con él:

- la API HTTP v1, con una clave de servicio o con un token de un proveedor de identidad de confianza;
- los eventos que publica en un bus de mensajes RabbitMQ, para reaccionar a lo que les ocurre a los archivos;
- cuatro *órdenes* que toma del bus, `issue_read_grant`, `revoke_read_grant`, `store_attachment` y `read_attachment`, para que otro servicio pueda leer un archivo, devolver sus permisos, guardar un adjunto y leer uno sin llamar a la API.

## Los proveedores

Cada proveedor es un *módulo de proveedor* del servicio. Un despliegue activa los que necesita con `PROVIDERS`.

| Módulo | Proveedor | Una biblioteca es | Cómo viaja el contenido |
|---|---|---|---|
| `local` | Un disco del servicio | Un directorio bajo `LOCAL_STORAGE_ROOT` | A través del servicio, en ambos sentidos |
| `s3` | Amazon S3 y los almacenes que hablan su API (MinIO, Cloudflare R2, Wasabi, SeaweedFS…) | Un bucket | Directamente al almacén, con direcciones firmadas |
| `gcs` | Google Cloud Storage | Un bucket | Directamente al almacén, con direcciones firmadas |
| `azure-blob` | Azure Blob Storage | Un contenedor | Directamente al almacén, con direcciones firmadas |
| `webdav` | Cualquier servidor WebDAV | Una carpeta bajo una dirección base | A través del servicio, en ambos sentidos |
| `bunny-storage` | Bunny Storage | Una zona de almacenamiento | Las subidas, a través del servicio; las lecturas, directamente desde la pull zone cuando hay una clave de token configurada |
| `bunny-stream` | Bunny Stream, un proveedor de vídeo | Una biblioteca de vídeos | Directamente a Bunny con una subida TUS reanudable; las lecturas, desde su red de distribución |

[Bibliotecas y proveedores](page:concepts/libraries-and-providers) explica lo que cada módulo puede y no puede hacer, y [Proveedores](page:reference/providers) enumera sus ajustes y credenciales.

## Qué le ocurre a un archivo

1. Un cliente pide un archivo nuevo en una biblioteca. El servicio escribe su registro como `pending_upload` con una primera comprobación en cola, pide al proveedor que lo reserve y después publica `file_created`.
2. El cliente envía el contenido como indica el permiso de subida: directamente al proveedor, o al servicio, que lo reenvía a medida que llega.
3. El servicio se entera de que el contenido ha llegado: por la respuesta de la subida a través del servicio, por un aviso firmado del proveedor o comprobando el propio proveedor, cada pocos segundos mientras el archivo es nuevo. El archivo pasa a `available` y se publica `file_available`.
4. Quien necesite leerlo pide un permiso de lectura. Cada uso del permiso redirige a una dirección que el proveedor ha firmado para `READ_URL_SECONDS`, o transmite el contenido cuando el proveedor no puede firmar.
5. Los cambios publican `file_updated` solo con lo que ha cambiado; un borrado elimina también el archivo en el proveedor y publica `file_deleted`.

[Cómo funciona](page:concepts/how-it-works) sigue este recorrido en detalle, y [Los archivos y su ciclo de vida](page:concepts/files-and-their-life) indica todos los estados y eventos.

## Las piezas

El servicio está escrito en TypeScript con NestJS. Es una sola imagen de contenedor que se ejecuta como cuatro procesos, más una segunda imagen que prepara la base de datos.

| Pieza | Qué hace |
|---|---|
| `api` | Responde a la API HTTP v1: bibliotecas, archivos, carpetas, adjuntos, permisos de lectura, subidas a través del servicio, avisos de los proveedores, tareas, cola, métricas y estado de salud. No guarda estado propio, así que pueden ejecutarse varias copias en paralelo |
| `worker` | Toma trabajo de la cola: comprobaciones de subidas, avisos de los proveedores, sincronizaciones, lotes grandes, las órdenes tomadas del bus y el borrado de registros antiguos. Pueden ejecutarse varias copias a la vez |
| `publisher` | Envía a RabbitMQ los eventos escritos en la bandeja de salida. No hace falta con `EVENTS_ENABLED=false` |
| `subscriber` | Toma de RabbitMQ las órdenes `issue_read_grant`, `revoke_read_grant`, `store_attachment` y `read_attachment` y pone en cola un trabajo por orden para el `worker`. No hace falta cuando ningún servicio envía órdenes |
| `keys` | Un comando de la misma imagen que crea claves de servicio y las claves de los mensajes, las imprime y termina |
| PostgreSQL | Guarda las bibliotecas, los archivos, los adjuntos, los permisos, las tareas, la cola de trabajo y los mensajes, en tres esquemas |
| RabbitMQ | El bus de mensajes. Solo hace falta para los eventos y las órdenes |
| Imagen de migración | Aplica los cambios de la base de datos antes de que arranque una versión nueva |

## Glosario

| Término | Significado |
|---|---|
| Proveedor | Un servicio de almacenamiento que guarda el contenido: un disco, un almacén de objetos, un servidor WebDAV, un servicio de vídeo |
| Módulo de proveedor | La parte del servicio que habla con un proveedor. Cada módulo declara sus *capacidades* |
| Capacidad | Algo que un módulo de proveedor puede hacer, como `direct_upload` o `signed_urls`. Una operación que el módulo de una biblioteca no puede hacer responde `501` |
| Biblioteca | Un contenedor de archivos en un proveedor, registrado en el servicio y nombrado por su `provider` y su `external_id`, lo que lo identifica en el proveedor |
| Bloque del proveedor | Lo que es del proveedor en una biblioteca y en un archivo, con el nombre del proveedor y con sus palabras: `s3` con `bucket` y `key`, `bunny_stream` con `library_id` y `video_id`. Dice dónde está la biblioteca o el archivo en el proveedor, y los ajustes del módulo |
| Credencial | Un secreto que pide un proveedor, como una clave de acceso. Se escribe a través de la API y nunca se devuelve |
| Clave maestra | 32 bytes aleatorios, guardados en un archivo fuera de la base de datos, que cifran las credenciales |
| Referencia a un secreto | Una credencial escrita como `secret:<name>`: el nombre de un archivo de `SECRETS_DIR`, que se lee cuando se usa |
| Archivo | El registro que guarda el servicio de un contenido en un proveedor, identificado por su `uuid` |
| Carpeta | Una ruta dentro de una biblioteca, como `courses/2026`, que agrupa archivos |
| Metadatos | Hasta 64 pares de una clave y un valor de texto, 4 KiB en total, fijados por quien gestiona el archivo |
| Etiqueta de idioma | Una etiqueta BCP 47, como `es` o `pt-BR`, que nombra un idioma. Un archivo tiene una lista de ellas, la principal primero |
| Variante | Una versión del contenido que ofrece el proveedor: `original` siempre y, en Bunny Stream, las copias MP4 codificadas, como `play_720p` |
| Permiso de subida | Permiso para enviar el contenido de un archivo: una dirección, un protocolo, unas cabeceras y una caducidad |
| Dirección firmada | Una dirección del proveedor que lleva una firma y una caducidad, de modo que funciona sin credencial durante poco tiempo |
| TUS | Un protocolo abierto para subidas que se pueden reanudar tras un corte; lo usa Bunny Stream |
| Subida a través del servicio | Para los proveedores que no pueden firmar: el cliente envía el contenido a `PUT /v1/uploads/{token}` y el servicio lo reenvía como un flujo |
| Permiso de lectura | Una dirección del servicio, `/v1/content/{token}`, que permite a quien la tenga leer una variante de un archivo hasta que caduca, se revoca o agota sus usos |
| Token (de un permiso o de una subida) | Un texto aleatorio de 256 bits dentro de una dirección. El servicio solo guarda su huella SHA-256 |
| Adjunto | Un archivo pequeño guardado junto a un archivo, nombrado por un tipo y una clave, como `caption/es-auto` o `thumbnail/default` |
| Origen | Si un adjunto lo escribió una persona (`manual`) o un proceso automático (`generated`) |
| ETag | La huella del contenido de un adjunto, entre comillas, que se devuelve en `If-Match` para escribir solo si nadie lo ha cambiado |
| Sincronización | Una comparación de una biblioteca con su proveedor, pedida a través de la API, que adopta los archivos creados fuera del servicio |
| Aviso del proveedor | Un mensaje firmado que un proveedor envía al servicio cuando le ocurre algo a un archivo; solo los envía Bunny Stream |
| Tarea | Un trabajo demasiado largo para terminar dentro de una llamada, como una sincronización, que se sigue con `GET /v1/tasks/{uuid}` |
| Trabajo | Una unidad de trabajo en segundo plano guardada en la cola, como «comprobar si ha llegado el contenido de este archivo» |
| Cola | La tabla de PostgreSQL donde esperan los trabajos; sobrevive a los reinicios |
| Intento | Una ejecución de un trabajo que terminó en error. Un trabajo tiene `WORKER_MAX_ATTEMPTS` intentos |
| Reserva | La reserva que mantiene un `worker` sobre un trabajo mientras lo ejecuta; caduca si el `worker` muere |
| Evento | Un mensaje que publica el servicio para comunicar que algo ha ocurrido, como `file_available` |
| Orden | Un mensaje que pide al servicio que haga algo: `issue_read_grant`, `revoke_read_grant`, `store_attachment` o `read_attachment` |
| Bus de mensajes | El broker de mensajes RabbitMQ por el que viajan los eventos y las órdenes |
| Exchange | El lugar de RabbitMQ donde se publican los mensajes; las colas reciben copias de los mensajes cuya clave de enrutamiento han pedido |
| Clave de enrutamiento | La etiqueta de un mensaje en el bus, `<namespace>.<name>`, como `file-manager.file_available` |
| Espacio de nombres | La primera parte de las claves de enrutamiento de un servicio, `file-manager` por defecto (`EVENT_NAMESPACE`) |
| Bandeja de salida | Una tabla donde se escribe un evento en la misma transacción de base de datos que el cambio que comunica; el `publisher` lo envía después |
| Bandeja de entrada | Una tabla que recuerda las órdenes ya recibidas, de modo que una entrega repetida no hace nada dos veces |
| Idempotencia | Pedir dos veces da el mismo resultado que pedir una vez |
| Clave de servicio | Una credencial aleatoria creada por el operador, de la forma `fmk_<id>.<secret>`, que se envía en la cabecera `Authorization` |
| JWT | Un token firmado emitido por un proveedor de identidad, que se acepta como credencial cuando hay un emisor configurado |
| Ámbito | Un permiso asociado a una credencial, como `files:read` |
| Campo sellado | Un campo de un mensaje cifrado de modo que solo su receptor puede leerlo |
| Retención | Cuánto tiempo se conserva un tipo de registro antes de que el servicio lo borre |

## Siguientes pasos

- [Instalación](page:getting-started/installation) para ejecutar el servicio con Docker Compose o Kubernetes.
- [Primera solicitud](page:getting-started/first-request) para registrar una biblioteca, subir un archivo y leerlo, desde cero.
- [Bibliotecas y proveedores](page:concepts/libraries-and-providers) para elegir un módulo de proveedor.
- [Referencia de la API](page:reference/api) y [referencia de eventos](page:reference/events) para todos los endpoints y mensajes.
