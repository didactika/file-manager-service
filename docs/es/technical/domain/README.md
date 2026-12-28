---
id: DOM
status: draft
origin: code
sourceOfTruth: code
---

# Modelo de dominio

## Propósito

Las aplicaciones que guardan vídeos, audios y documentos acaban atadas a un proveedor de almacenamiento: su biblioteca de software se extiende por su código, sus credenciales acaban en varios sitios y el contenido pasa por sus propios servidores. El servicio de gestión de archivos pone una sola API delante de todos los proveedores: guarda un registro de cada archivo, entrega permisos para enviar el contenido directamente al proveedor y para leerlo durante un tiempo, guarda para sí las credenciales de los proveedores y publica cada cambio como un evento. Este modelo nombra los conceptos que hay detrás de ese registro.

## Jerarquía de entidades

La posición vertical de una entidad expresa su importancia para el objetivo del proyecto. No es herencia ni composición UML.

| Nivel | Significado | Entidades | Por qué están aquí |
| --- | --- | --- | --- |
| 1 | Núcleo: el proyecto no puede existir sin ellas | Archivo | El servicio existe para guardar el registro de un archivo cuyo contenido vive en un proveedor. |
| 2 | Estructurales: dependen directamente del núcleo | Biblioteca, Módulo de proveedor, Adjunto, Permiso de lectura | Un archivo vive en una biblioteca de un proveedor, a la que se llega mediante un módulo; lleva archivos pequeños y se lee mediante permisos. |
| 3 | Detalle: cualifican o especializan el nivel 2 | Credencial de biblioteca, Carpeta, Subida, Variante, Orden, Evento | Describen cómo se abre una biblioteca, cómo se agrupan y llegan los archivos, qué variantes se pueden leer, qué piden otros servicios y qué comunica el servicio. |
| 4 | Apoyo: catálogos, auditoría, configuración | Tarea, Trabajo, Marca de borrado, Entrada de auditoría | Llevan el trabajo largo, recuerdan los borrados y registran quién hizo qué, sin cambiar lo que es un archivo. |

## Diagramas

![Modelo de dominio](./domain-model.svg)

![Modelo de dominio: órdenes, trabajo y registros](./domain-model-work.svg)

![Modelo de dominio simplificado](./domain-model-simple.svg)

## Diccionario de entidades

| Entidad | Nivel | Definición | Atributos clave | Atributos omitidos y por qué |
| --- | --- | --- | --- | --- |
| Archivo | 1 | Un vídeo, un audio o un documento de una biblioteca. Su contenido solo está en el proveedor; el servicio guarda su registro. | `uuid`, `name`, `folder`, `media_type`, `size_bytes`, `duration_seconds`, `status` (`pending_upload`, `processing`, `available`, `failed`, `expired`), `sha256`, `provider_ref`, `metadata` | `provider_data`, `synced_at` y las fechas están en el [modelo de datos](../design/data-model/data-model.svg). |
| Biblioteca | 2 | Un contenedor de archivos en un proveedor: un bucket, un contenedor, una biblioteca de vídeos, una carpeta de un disco. Fuera se conoce por su proveedor y por lo que la identifica ahí, que no cambian nunca. | `provider`, `external_id` (lo que la identifica en el proveedor; se muestra en el bloque del proveedor con la palabra del propio proveedor, como `bucket`), `name`, `settings` | Su id interno nunca sale de la base de datos. |
| Módulo de proveedor | 2 | El código que habla con un tipo de proveedor: `local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage`, `bunny-stream`. Declara sus capacidades, credenciales y ajustes, y sus propias palabras para su bloque, sus bibliotecas y sus archivos. | `name`, `terms` (`block`, `library`, `file`), `capabilities`, `credentialNames`, `settingsSchema` | Es código, no una tabla; `PROVIDERS` activa los módulos. |
| Adjunto | 2 | Un archivo pequeño unido a un archivo, como un subtítulo o una miniatura, de 5 MiB como máximo. Su contenido está en el proveedor; el servicio guarda su ficha. | `kind`, `key`, `media_type`, `language`, `label`, `origin` (`manual`, `generated`), `sha256` | `provider_ref` y `size_bytes` están en el modelo de datos. |
| Permiso de lectura | 2 | Un permiso para leer una variante de un archivo mediante una dirección del servicio, hasta que caduca, se le acaban los usos o se revoca. | `uuid`, `rendition`, `expires_at`, `max_uses`, `uses`, `revoked_at` | El token nunca se guarda; solo su SHA-256. |
| Credencial de biblioteca | 3 | Una credencial de una biblioteca: un valor cifrado con la clave maestra, o una referencia a un secreto montado. | `name`, `source` (`value`, `reference`), `last4`, `set_at` | El valor cifrado nunca se devuelve. |
| Carpeta | 3 | Una agrupación de archivos dentro de una biblioteca, identificada por su ruta. | `path` | Un archivo nombra su carpeta por la ruta. |
| Subida | 3 | Un permiso para enviar el contenido de un archivo nuevo que aún no ha terminado. | `protocol`, `expires_at` | El token de una subida a través del servicio solo se guarda como SHA-256. |
| Variante | 3 | Una variante de un archivo que se puede leer: el original, o una que hizo el proveedor, como una resolución de un vídeo. | `key`, `kind`, `media_type`, `has_audio`, `has_video`, `size_bytes` | La indica el proveedor cuando se le pregunta; no se guarda. |
| Orden | 3 | Un mensaje de otro servicio que pide un permiso de lectura (`issue_read_grant`), que se revoquen permisos (`revoke_read_grant`), o que se guarde (`store_attachment`) o se lea (`read_attachment`) un adjunto. | `uuid`, `request`, `requester`, `file`, `rendition`, `attachment`, `replace`, `grants` | Se guarda como mensaje de la bandeja de entrada y como trabajo. |
| Evento | 3 | Un hecho que el servicio publica en el bus tras un cambio, o la respuesta a una orden. | `uuid`, `fired_at`, tipo, cuerpo | Es una fila de la bandeja de salida hasta que se publica. |
| Tarea | 4 | Trabajo demasiado largo para una llamada: una sincronización de biblioteca o un lote grande, con su avance. | `uuid`, `kind`, `status`, `total`, `done`, `failed`, `result` | |
| Trabajo | 4 | Una unidad de trabajo en segundo plano en la cola: un aviso, una comprobación de subida, una página de una sincronización, un lote, una orden, un barrido de retención. | `type`, `status`, `details`, `priority`, `attempts`, `dedupe_key`, `available_at` | Las columnas del bloqueo están en el modelo de datos. |
| Marca de borrado | 4 | La marca que deja un archivo borrado, para que un aviso o una página que llegan tarde no lo traigan de vuelta. | biblioteca y `provider_ref`, `deleted_at` | |
| Entrada de auditoría | 4 | Quién hizo qué mediante la API, y cada rechazo. | `subject`, `action`, `target`, `target_uuid`, `result` | Nunca contenido, nunca una credencial. |

## Reglas de negocio

| ID | Regla | Entidades | Fuente |
| --- | --- | --- | --- |
| RN-001 | Cada identificador que muestra el servicio es un `uuid`; ningún identificador interno de la base de datos sale de ella. | Archivo, Permiso de lectura, Tarea, Evento | `FileMapper` |
| RN-002 | Una biblioteca se conoce por su proveedor y su `external_id`, que no cambian nunca, y un lugar de un proveedor se registra una sola vez; una biblioteca que una identidad no puede ver responde como si no existiera. | Biblioteca | `LibraryNames`, `LibraryAccess`, `LibraryResolver.find` |
| RN-003 | Las credenciales se comprueban en el proveedor antes de guardarse, se guardan cifradas o como referencias, y nunca se devuelven: solo su nombre, su origen, su fecha y los cuatro últimos caracteres de un valor de al menos 12. | Credencial de biblioteca | `LibrariesService.setCredentials` |
| RN-004 | Un archivo pasa a `available` solo cuando el proveedor dice que su contenido está listo, también si había desistido de prepararlo (`provider_processing_failed`), nunca si su contenido se rechazó o no llegó a tiempo; un archivo `pending_upload` que el proveedor no tiene no se borra. | Archivo | `FileStateService.apply` |
| RN-005 | Cada cambio escribe su evento en la misma transacción: no hay cambio sin su evento ni evento sin su cambio. | Evento | `EventOutbox.record` |
| RN-006 | Un cambio publica `file_updated` solo con los campos que de verdad cambiaron, y nada cuando no cambió nada. | Archivo, Evento | `FilesService.applyChanges`, `FileStateService.apply` |
| RN-007 | Un lote cambia o borra hasta 10 000 archivos; hasta 100 se hacen dentro de la llamada, y más se convierten en una tarea. | Archivo, Tarea | `BATCH_SYNC_LIMIT` en `files.service.ts` |
| RN-008 | Un permiso de lectura funciona solo mientras no está revocado, no ha caducado y le quedan usos; su uso se cuenta en una sola sentencia condicional, y de su token solo se guarda el SHA-256. | Permiso de lectura | `GrantsService.redeem` |
| RN-009 | Un permiso dura como máximo `READ_GRANT_MAX_SECONDS`; la dirección del proveedor a la que lleva dura `READ_URL_SECONDS`. | Permiso de lectura | `GrantsService.issue`, `GrantsService.redeem` |
| RN-010 | Un permiso solo se emite para un archivo `available` y una variante que el proveedor tiene. | Permiso de lectura, Archivo, Variante | `GrantsService.create`, `IssueReadGrantRunner` |
| RN-011 | Un adjunto escrito con `If-None-Match: *` solo se escribe cuando no existe ninguno, y uno con `If-Match` solo cuando su huella es esa; un adjunto ocupa como máximo 5 MiB. | Adjunto | `AttachmentsService.conditionHolds`, `ATTACHMENT_MAX_BYTES` |
| RN-012 | Un archivo borrado mediante el servicio deja una marca, y ni un aviso ni una sincronización lo traen de vuelta mientras se guarda la marca; crear un archivo en el mismo lugar del proveedor quita la marca. | Marca de borrado, Archivo | `FileStateService.forget`, `mark`; `FilesService.create` |
| RN-013 | Una sincronización quita, al terminar, solo los archivos `available` creados antes de que empezara que el proveedor no listó. | Archivo, Tarea | `LibrarySyncPageRunner.finish` |
| RN-014 | Hay una sola sincronización a la vez por biblioteca; volver a pedirla responde con la que está en cola o en marcha. | Tarea | `LibrariesService.synchronise` |
| RN-015 | Un aviso del proveedor es una pista: se comprueba su firma y se lee el estado en el proveedor antes de cambiar nada. | Archivo, Trabajo | `WebhooksService.receive`, `ProviderNotificationRunner` |
| RN-016 | Una orden se ejecuta y se responde una sola vez, por muchas veces que se entregue o se ejecute su trabajo: la bandeja de entrada la identifica por el id del mensaje, la cola por su `uuid`, y su respuesta tiene un `uuid` derivado de él. | Orden, Evento | `OrderSubscriberService`, `ProcessIdentityRegistry`, `OrderAnswers` |
| RN-017 | Una orden con `replace: generated_only` nunca sustituye un adjunto escrito por una persona, aunque se escriba mientras la orden se ejecuta; `never` solo escribe cuando no hay ninguno. | Orden, Adjunto | `AttachmentReplacePolicy.decide`, `StoreAttachmentRunner` |
| RN-018 | Un trabajo que agota sus intentos termina en `FAILED`, publica `notification_generated`, cierra su tarea y responde a su orden con `retries_exhausted`, en una sola transacción. | Trabajo, Tarea, Orden | `FileManagerWorker.saveResult` |
| RN-019 | El mismo trabajo no se pone dos veces en la cola mientras uno está sin terminar. | Trabajo | `ProcessQueueService.enqueue`, `ProcessIdentityRegistry` |
| RN-020 | Una `source_url` tiene que ser HTTPS hacia un host público, o hacia uno de `SOURCE_URL_ALLOWED_HOSTS`. | Archivo | `AddressGuard.check` |
| RN-021 | Los registros de operación se borran cuando pasa su retención: trabajos terminados y fallidos, llamadas a proveedores, líneas de auditoría, mensajes, métricas, marcas de borrado, tareas, permisos y subidas caducadas. | Trabajo, Entrada de auditoría, Marca de borrado, Tarea, Permiso de lectura, Subida | `RetentionRunner` |
| RN-022 | La dirección de un permiso respondido por el bus viaja sellada para quien lo pidió cuando el servicio tiene su clave; si no, viaja en claro. | Permiso de lectura, Evento | `FieldSealer.seal` |
| RN-023 | Para `audio`, un permiso lee la variante con audio más ligera que el proveedor sirve en ese momento: se lee un byte de cada candidata, empezando por la más ligera, y la que falla se pasa por alto. Con una sola candidata no se lee nada; si no se puede leer ninguna, se da la más ligera. | Permiso de lectura, Variante | `RenditionPicker.lightestWithAudio`, `RenditionChoice.withAudio` |

## Ciclos de vida

Cada entidad con un ciclo de vida propio tiene un diagrama de estados en la carpeta `entity-states`.

### Archivo

![Ciclo de vida de un archivo](./entity-states/file.svg)

### Permiso de lectura

![Ciclo de vida de un permiso de lectura](./entity-states/read-grant.svg)

### Tarea

![Ciclo de vida de una tarea](./entity-states/task.svg)

### Trabajo

![Ciclo de vida de un trabajo](./entity-states/job.svg)

### Orden

![Ciclo de vida de una orden](./entity-states/order.svg)
