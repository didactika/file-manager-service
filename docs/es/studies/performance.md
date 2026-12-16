---
title: Rendimiento
summary: Lo que se midió que hace el servicio en la versión 1.0.0, cómo se midió, las cifras de las peticiones, del contenido a través del servicio y de la sincronización, lo que dicen y lo que no dicen, y cómo repetir la medición.
order: 10
---

Estas cifras se midieron en la versión 1.0.0, para que un despliegue sepa qué esperar y un cambio pueda compararse con ellas. Miden el propio servicio: su API, su trabajo en la base de datos y el contenido que pasa por él, no la velocidad de ningún proveedor en la nube.

## Qué se midió y cómo

| Aspecto | Configuración |
|---|---|
| Máquina | Un portátil: Windows 11, Node.js 24, un procesador de portátil |
| Procesos | Una `api` y un `worker`, construidos con `npm run build`, con el registro en `WARN` |
| Base de datos | PostgreSQL 17 en un contenedor en la misma máquina |
| Proveedor | El módulo de disco local, para que ningún proveedor en la nube añada su propia latencia |
| Carga | `tools/bench.mjs` con `BENCH_FILES=500` y `BENCH_CONCURRENCY=16`: 16 clientes que envían peticiones a la vez |
| Medida | Latencia en milisegundos, medida por el cliente e incluido el viaje de ida y vuelta de HTTP; peticiones por segundo en cada ejecución |

La *latencia* es el tiempo que pasa desde que se envía una petición hasta que se recibe la respuesta entera. *p50*, *p95* y *p99* son percentiles: la mitad de las peticiones tardó como máximo el p50; 95 de cada 100, como máximo el p95; 99 de cada 100, como máximo el p99. La cola, p95 y p99, muestra las peticiones lentas que encontrará un cliente con mucha actividad.

Con un proveedor en la nube, cada operación que lo llama añade la latencia de ese proveedor. Las operaciones que solo leen los registros propios del servicio, como listar, leer un archivo, los lotes y los permisos de lectura que redirigen, no llaman al proveedor y se quedarían como se midieron.

## Peticiones

| Operación | Por segundo | p50 (ms) | p95 (ms) | p99 (ms) |
|---|---|---|---|---|
| Crear un archivo, con carpeta y metadatos (`POST …/files`) | 175–206 | 46 | 331 | 449 |
| Subir 64 KiB a través del servicio (`PUT /v1/uploads/{token}`) | 200 | 50 | 252 | 349 |
| Listar una página de 50 archivos | 657 | 22 | 50 | 54 |
| Leer un archivo | 2328 | 7 | 9 | 11 |
| Leer 100 archivos en un lote | 725 | 20 | 27 | 28 |
| Canjear un permiso de lectura (contenido transmitido desde el disco) | 409 | 20 | 231 | 233 |
| Una llamada con una clave de servicio ya comprobada | 9666 | 1.5 | 2.6 | 4.5 |
| Una llamada con una clave de servicio incorrecta | | 10 | | |

Crear un archivo escribe, en una sola transacción, el archivo, su subida pendiente, su primera comprobación en la cola y su evento. Su latencia de cola se debe a que PostgreSQL confirma 16 de esas transacciones a la vez en el disco de un portátil.

Una clave de servicio cuesta una comprobación Argon2id la primera vez que se ve, lenta a propósito para que las claves no se puedan adivinar deprisa. Una clave que la superó se reconoce después por su SHA-256 durante un minuto; por eso un cliente con mucha actividad paga 1.5 ms por llamada y no decenas.

## El contenido a través del servicio

Con los proveedores que no pueden firmar una dirección (el disco local, WebDAV, una zona de Bunny Storage sin autenticación por token), el contenido pasa por el servicio como un flujo. Se subió un archivo de 1 GiB y después se leyó con un permiso:

| Transferencia | Tamaño | Velocidad | Memoria del proceso |
|---|---|---|---|
| Subida a través del servicio | 1 GiB | 542 MiB/s | 61 MiB más que sus 282 MiB en reposo |
| Lectura con un permiso | 1 GiB | 630 MiB/s | La misma |

La memoria no crece con el tamaño del contenido: el contenido se reenvía a medida que llega y nunca se tiene entero. Con los proveedores que firman direcciones (S3, Google Cloud Storage, Azure, Bunny), el contenido no toca el servicio en absoluto.

## Sincronización

El `worker` sincronizó una biblioteca de 2000 archivos creados fuera del servicio:

| Caso | Tiempo | Eventos publicados |
|---|---|---|
| Primera sincronización, con todos los archivos adoptados | 5.0 s | 4000: `file_created` y `file_available` por cada archivo |
| Segunda sincronización, sin cambios | 1.4 s | 1: `library_synchronised` |

Cada página del proveedor se adopta en una sola transacción: una inserción para los archivos, otra para sus adjuntos y otra para sus eventos, sin ninguna llamada adicional al proveedor. Una versión anterior adoptaba un archivo por transacción y tardaba 40 segundos con la misma biblioteca.

## Qué encontró la medición

Ejecutar la medición antes de la publicación de la versión encontró dos fallos, ambos corregidos en 1.0.0:

- Crear archivos a la vez en una misma carpeta nueva fallaba por una violación de una restricción de unicidad: ahora la carpeta se inserta de forma que una segunda inserción de la misma carpeta no hace nada.
- La primera sincronización de una biblioteca grande tardaba 40 segundos; adoptar por páginas la redujo a 5 segundos.

## Qué dicen las cifras

- Las lecturas de los registros propios del servicio son rápidas: un archivo en 7 ms en la mediana y 9 ms en el p95, una página de 50 en 22 ms, 100 archivos en un lote en 20 ms.
- Las escrituras dependen de las confirmaciones de PostgreSQL: crear un archivo es la petición más lenta, y su cola es la de la base de datos.
- El contenido a través del servicio cuesta una cantidad fija de memoria, así que un despliegue puede dejar pasar archivos grandes sin dimensionar la memoria para ellos.
- Una sincronización que no encuentra nada nuevo es barata, y una que adopta miles de archivos tarda segundos, no minutos.

## Qué no dicen

- Proceden de un único portátil con la base de datos en la misma máquina, así que no incluyen latencia de red hasta la base de datos.
- Usan el disco local; no dicen nada de la velocidad de S3, Google Cloud Storage, Azure, WebDAV o Bunny.
- Miden un proceso de la API y un `worker`; no muestran cómo escala el servicio con más procesos.
- Las cifras de memoria son del proceso de la API durante la transferencia de 1 GiB; las fuentes no dan ninguna cifra del `worker`.
- Las fuentes no dicen cómo se cronometró la sincronización ni en qué máquina, más allá de la biblioteca de 2000 archivos.

## Configuración recomendada

Las cifras respaldan los valores predeterminados. La memoria del proceso de la API al transmitir 1 GiB, 343 MiB en total en el portátil del estudio, se mantiene por debajo del límite de 512 MiB de la base de Kubernetes, así que la API no necesita más memoria para dejar pasar archivos de hasta `PROXY_UPLOAD_MAX_BYTES` (5 GiB). La memoria de un minuto de las claves comprobadas aparta el coste de Argon2id del camino de los clientes con mucha actividad, sin ningún ajuste. Prefiera proveedores que firmen direcciones para el contenido grande, de modo que no pase en absoluto por la API; véase [Despliegue y dimensionamiento](page:guides/deployment-and-sizing).

## Cómo repetirla

`tools/bench.mjs` mide un servicio en marcha. Registra su propia biblioteca en el módulo de disco local, en el directorio `bench-<time>`, y la deja ahí, así que ejecútelo contra un despliegue de pruebas, nunca contra producción.

1. Ejecute una API y un `worker` de la versión que quiera medir, con PostgreSQL, el módulo de disco local activado y `SERVICE_LOG_LEVEL=WARN`.
2. Cree una clave de servicio con todos los ámbitos y `"libraries": "*"`; véase [Autenticación](page:guides/authentication).
3. Ejecute, desde una copia del repositorio:

   ```bash
   BENCH_BASE_URL=http://127.0.0.1:3000 BENCH_KEY=fmk_bench.… BENCH_FILES=500 BENCH_CONCURRENCY=16 BENCH_UPLOAD_MIB=1024 node tools/bench.mjs
   ```

| Variable | Valor predeterminado | Significado |
|---|---|---|
| `BENCH_BASE_URL` | `http://127.0.0.1:3000` | La dirección de la API |
| `BENCH_KEY` | Obligatoria | La clave de servicio |
| `BENCH_FILES` | `500` | Archivos creados y subidos |
| `BENCH_CONCURRENCY` | `16` | Clientes a la vez |
| `BENCH_UPLOAD_MIB` | `256` | Tamaño, en MiB, del archivo grande que se sube y se vuelve a leer; 1024 para el 1 GiB de este estudio |

La herramienta ejecuta, por orden: la creación de `BENCH_FILES` archivos en diez carpetas, la subida de 64 KiB a cada uno a través del servicio, 200 lecturas de una página de 50, 1000 lecturas de un archivo, 100 lecturas en lote de 100 archivos, la subida y la lectura del archivo grande, la creación y el uso de 200 permisos de un solo uso, una llamada con una clave incorrecta y 500 llamadas con la correcta. Imprime los resultados como JSON: para cada operación cronometrada, el número de operaciones, los segundos, el ritmo por segundo y p50, p95 y p99 en milisegundos; para el archivo grande, su tamaño, los segundos y los MiB/s.

La herramienta no lee la memoria ni cronometra las sincronizaciones. Lea la memoria del proceso de la API durante la transferencia grande con las herramientas de su sistema, como `docker stats`. Para cronometrar una sincronización, cree archivos directamente en el directorio de una biblioteca local, pida `POST /v1/libraries/{provider}/{external_id}/sync` y compare `created_at` y `finished_at` de su tarea.

## Un catálogo del tamaño de producción

Medido el 16 de diciembre de 2026 en una estación de trabajo, con PostgreSQL 17 y RabbitMQ 4 en cuatro núcleos propios y el simulador de Bunny de las pruebas, nunca Bunny: lo que cuesta el servicio con un catálogo de miles de vídeos de Bunny Stream, cada uno con sus versiones, subtítulos y permisos de lectura.

### Sincronizar una biblioteca que no cambió

`tests/integration/sync-cost.spec.ts` (`SYNC_COST_VIDEOS` fija el tamaño de la biblioteca) sincroniza una biblioteca de Bunny Stream de vídeos con tres versiones MP4 y dos subtítulos cada uno, y luego la vuelve a sincronizar sin cambios.

| Vídeos | Primera sincronización | Segunda, antes | Segunda, después |
|---|---|---|---|
| 300 | 0,9 s | 11,1 s, 300 archivos contados como actualizados | 0,2 s, ninguno actualizado |
| 2 000 | 3,3 s | Más de 60 s | 0,8 s, ninguno actualizado |

Antes, cada archivo de una biblioteca sin cambios se volvía a escribir en cada sincronización: sus versiones y los datos de su proveedor se comparaban, como texto JSON, con lo que devolvía PostgreSQL, y `jsonb` guarda las claves de un objeto en su propio orden. Ahora se comparan por su contenido. La segunda sincronización solo publica `library_synchronised`, así que un catálogo que no cambió nunca se vuelve a anunciar.

### El contenido a través del servicio

`tests/integration/stream-cost.spec.ts` (`STREAM_COST_MIB`, `STREAM_COST_STREAMS`) lee un archivo del disco local con permisos de lectura, la mitad entero y la otra mitad un rango de su mitad central, todos a la vez, en un servidor a la escucha.

| Archivo | Lecturas a la vez | Bytes leídos | Velocidad | Memoria del proceso |
|---|---|---|---|---|
| 1 GiB | 16 (8 enteras, 8 rangos de 512 MiB) | 12 GiB | 310 MiB/s en total | 84 MiB más que sus 223 MiB en reposo |

El contenido se pasa según llega; ninguna lectura guarda en memoria un archivo ni un rango.

### Las sentencias de la base de datos

`tools/bench-database.mjs` siembra una biblioteca de 2 000 o 50 000 archivos con sus versiones, tres subtítulos y dos permisos de lectura cada uno, 300 000 trabajos, 200 000 mensajes en el outbox, 150 000 en el inbox y las marcas de archivos borrados, y cronometra cada sentencia caliente con `EXPLAIN (ANALYZE, BUFFERS)`. Con 50 000 archivos:

| Sentencia | ms |
|---|---|
| Primera página de archivos, página 100, un cursor en el medio | 0,2, 2,2, 5,3 |
| Recuento de los archivos de una biblioteca | 3,6 |
| Archivos de una carpeta, de un estado (con sus recuentos) | 0,7, 0,6 (0,3, 0,6) |
| Búsqueda en cualquier parte del nombre con `pg_trgm` (página, recuento) | 0,5, 20 |
| Búsqueda al principio del nombre | 3,7 |
| Un archivo por uuid; un permiso por su token; contar un uso | 0,14, 0,14, 0,15 |
| Borrar un archivo, con sus permisos, subidas y adjuntos | 14,2 antes, 0,7 después |
| Marcar una página de 1 000 archivos de una sincronización | 65 |
| Contar los archivos que una sincronización no listó | 19 |
| Reclamar los trabajos de todos los tipos; reclamar un lote del outbox | 7,8, 6,3 |
| Retención de permisos, trabajos terminados, mensajes, mensajes recibidos (5 000 filas) | 16, 44, 37, 30 |

Borrar un archivo leía todos los permisos de lectura, porque `access_grant` no tenía índice sobre `file_id`; ahora lo tiene, y también `upload`. La retención lee tablas enteras una vez por hora; un índice para cada una costaría una escritura en cada mensaje para ahorrar eso, así que no se añadió ninguno.

### El bus y la cola

El outbox reclama un lote de mensajes con una sentencia y escribe juntas, en otra, las publicaciones confirmadas, en lugar de dos sentencias por mensaje; los eventos de métricas del bus se escriben en lotes; un worker reclama todos los tipos de trabajo con una sentencia y escribe juntos los trabajos que terminaron; y el publicador ya no se reconecta al broker por un mensaje que nadie escucha, lo que antes cerraba su conexión y hacía fallar todas las publicaciones en curso, una vez por cada mensaje de un catálogo anunciado entero.

### Cómo repetirlo

1. Una base de datos PostgreSQL propia, nunca la de un despliegue, con las migraciones: `DATABASE_URL=<base de datos> npx prisma migrate deploy`.
2. `BENCH_DATABASE_URL=<base de datos> BENCH_FILES=50000 node tools/bench-database.mjs`. La base de datos se vacía, así que su nombre debe contener `bench`.
3. Con los contenedores de `tests/compose.yaml`: `SYNC_COST_VIDEOS=2000 npx vitest run tests/integration/sync-cost.spec.ts --silent=false` y `STREAM_COST_MIB=1024 STREAM_COST_STREAMS=16 npx vitest run tests/integration/stream-cost.spec.ts --silent=false --testTimeout 600000`.

### El worker, el grupo de conexiones y las tablas de la cola

Medido el 16 de diciembre de 2026 del mismo modo: `jit=off` en cada conexión, la reclamación de todos los tipos actualizando sus filas por un array de ids, los tipos encontrados vacíos omitidos durante un segundo salvo que termine un trabajo que los alimenta, un único resultado escrito sin transacción, las operaciones contando solo los trabajos abiertos y las cifras del bus de su espacio de nombres, y umbrales de autovacuum para las tablas más activas.

| Sentencia, 50 000 archivos y 300 000 trabajos | Antes (ms) | Después (ms) |
|---|---|---|
| Reclamación de todos los tipos | 11,3 (unida al conjunto elegido) | 8,9 (por un array de ids) |
| Recuentos de la cola de las operaciones | 32 | 5,2 |

PostgreSQL no compiló aquí ninguna de estas sentencias (tardan lo mismo con JIT o sin él); `jit=off` evita que compile una cuya estimación crezca con las tablas.
