---
title: Instalación
summary: Qué necesita el servicio, cómo arrancarlo paso a paso con Docker Compose, para qué sirve cada archivo, cómo comprobar que funciona, cómo desplegarlo en Kubernetes y cómo actualizarlo.
order: 20
---

Esta página instala el servicio desde su repositorio. La primera parte usa Docker Compose en una sola máquina; la segunda usa Kubernetes. Ambas usan los archivos de `etc/` del repositorio.

## Requisitos

| Qué | Para qué | Notas |
|---|---|---|
| Docker con el plugin de Compose | Ejecuta los contenedores | El archivo de Compose es `etc/compose/docker-compose.yaml` |
| PostgreSQL | Guarda las bibliotecas, los archivos, los adjuntos, los permisos, las tareas, la cola y los mensajes | El archivo de Compose arranca PostgreSQL 17. Cualquier despliegue necesita una base de datos para el servicio |
| RabbitMQ | Transporta los eventos y las órdenes | Opcional. Solo hace falta para publicar eventos o recibir órdenes. El archivo de Compose arranca RabbitMQ 4 con el perfil `events` |
| Un proveedor de almacenamiento | Guarda el contenido | El módulo de disco local no necesita nada más. Cualquier otro proveedor necesita una cuenta y un bucket, contenedor, zona, carpeta o biblioteca de vídeos propios |
| Memoria | Cada proceso solo tiene en memoria pequeños trozos del contenido que transmite | La base de Kubernetes pide 192 MiB para la API y el `worker` (512 MiB como máximo) y 128 MiB para el `publisher` y el `subscriber` (256 MiB como máximo). Un estudio midió un proceso de la API en 282 MiB en reposo y 61 MiB más mientras transmitía 1 GiB, en un portátil; véase [Rendimiento](page:studies/performance) |
| Un disco para el módulo local | El módulo local escribe archivos bajo `LOCAL_STORAGE_ROOT` | El archivo de Compose monta el volumen `local-files` en `/data` en la API y en el `worker` |

## Las imágenes

| Imagen | Se construye desde | Qué contiene |
|---|---|---|
| `ghcr.io/didactika/file-manager-service:1.0.0` | `Dockerfile`, destino `runtime` | Los cuatro procesos y el comando `keys` |
| `ghcr.io/didactika/file-manager-service:1.0.0-migrate` | `Dockerfile`, destino `migrate` | Las migraciones de la base de datos, aplicadas con `prisma migrate deploy` |

Ambas se ejecutan con el usuario `node`, no como root. La imagen de ejecución arranca la API por defecto (`node dist/main.api.js`); cada proceso se elige por su comando. La imagen de ejecución también se comprueba a sí misma cada 30 segundos llamando a `/health/live` en `APP_PORT`; el archivo de Compose desactiva esa comprobación en los procesos que no tienen servidor HTTP.

## Docker Compose

### 1. Preparar la configuración

```bash
cd etc/compose
cp file-manager.env.example file-manager.env
```

`file-manager.env` lo leen `migrate`, `api`, `worker`, `publisher` y `subscriber`. El ejemplo:

| Variable | Valor de ejemplo | Significado |
|---|---|---|
| `SERVICE_ENVIRONMENT` | `production` | El tipo de entorno |
| `DATABASE_URL` | `postgresql://file_manager:change-me@postgres:5432/file_manager` | El contenedor de PostgreSQL del archivo de Compose |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | La dirección a la que llegan los clientes a la API. Con ella se construyen las direcciones de los permisos de lectura y de las subidas a través del servicio, así que debe ser accesible para quien las use |
| `AUTH_KEYS_FILE` | `/run/secrets/file-manager/keys.json` | El archivo de claves de servicio, escrito en el paso 3 |
| `SECRET_MASTER_KEY_FILE` | `/run/secrets/file-manager/master.key` | La clave maestra que cifra las credenciales de los proveedores, creada en el paso 2 |
| `SECRETS_DIR` | `/run/secrets/file-manager/providers` | El directorio de las credenciales escritas como `secret:<name>` |
| `LOCAL_STORAGE_ROOT` | `/data` | Dónde guarda el módulo local sus bibliotecas |
| `RABBITMQ_URL` | `amqp://file-manager:change-me@rabbitmq:5672` | El contenedor de RabbitMQ del archivo de Compose |
| `ORDER_QUEUE`, `ORDER_PREFETCH`, `ORDER_MAX_ATTEMPTS`, `ORDER_RETRY_DELAY_MS` | `file-manager.orders`, `16`, `5`, `10000` | La cola del `subscriber` y cómo reintenta una orden que no pudo guardar |

Todas las variables se describen en [Variables de entorno](page:reference/environment-variables).

### 2. Crear la clave maestra y la carpeta de secretos

```bash
mkdir -p secrets/providers
openssl rand -base64 32 > secrets/master.key
```

| Comando | Qué hace |
|---|---|
| `mkdir -p secrets/providers` | Crea la carpeta `secrets`, montada en solo lectura en cada contenedor en `/run/secrets/file-manager`, y dentro de ella `providers`, la carpeta de `SECRETS_DIR` |
| `openssl rand -base64 32 > secrets/master.key` | Escribe 32 bytes aleatorios en base64: la clave maestra. La API y el `worker` se niegan a arrancar si el archivo no contiene exactamente 32 bytes |

> [!WARNING]
> Guarde una copia de `master.key` en un lugar seguro. Las credenciales escritas a través de la API se cifran con ella; sin la misma clave, el servicio no puede volver a leerlas y hay que dar de nuevo sus credenciales a todas las bibliotecas.

### 3. Crear una clave de servicio

```bash
docker compose run --rm --no-deps --entrypoint node api dist/main.keys.js \
  --id admin --scopes files:read,files:write,files:delete,attachments:write,grants:create,libraries:admin,operations:read
```

| Parte | Significado |
|---|---|
| `docker compose run --rm --no-deps` | Ejecuta una vez un contenedor del servicio `api`, sin arrancar la base de datos, y después lo elimina |
| `--entrypoint node api dist/main.keys.js` | Ejecuta el comando `keys` de la imagen en lugar de la API |
| `--id admin` | El nombre de la clave: letras, dígitos, `_` y `-`, hasta 64. Pasa a formar parte de la clave e identifica en el registro de auditoría quién hizo cada petición |
| `--scopes …` | Lo que puede hacer la clave. Estos siete ámbitos permiten todas las llamadas de las guías |
| `--libraries <list>` | Opcional: las bibliotecas que puede ver la clave de servicio, cada una como `<provider>/<external id>`, o `<provider>` para todas las de un proveedor, como `s3/media-example,bunny-stream`; por defecto, `*`, todas las bibliotecas |
| `--expires <date>` | Opcional: una fecha, o una fecha y hora con `Z` o un desfase, en ISO 8601, a partir de la cual la clave deja de funcionar |

El comando imprime dos cosas:

```text
Key (shown once, give it to whoever will use it):
fmk_admin.…

Entry for AUTH_KEYS_FILE:
{
  "id": "admin",
  "hash": "$argon2id$…",
  "scopes": ["files:read", "files:write", "files:delete", "attachments:write", "grants:create", "libraries:admin", "operations:read"],
  "libraries": "*"
}
```

Guarde la clave: no se almacena en ningún sitio y no se puede volver a mostrar. Escriba la entrada en `secrets/keys.json`, dentro de una lista llamada `keys`:

```json
{
  "keys": [
    {
      "id": "admin",
      "hash": "$argon2id$…",
      "scopes": ["files:read", "files:write", "files:delete", "attachments:write", "grants:create", "libraries:admin", "operations:read"],
      "libraries": "*"
    }
  ]
}
```

El archivo solo contiene la huella de la clave, nunca la clave en sí. [Autenticación](page:guides/authentication) explica cómo añadir, rotar y revocar claves.

### 4. Arrancar

Sin el bus de mensajes:

```bash
POSTGRES_PASSWORD=change-me docker compose up -d
```

`POSTGRES_PASSWORD` es la contraseña del contenedor de PostgreSQL; debe coincidir con la contraseña que figura en `DATABASE_URL`. Use una propia en ambos sitios.

A continuación, Docker Compose:

1. arranca PostgreSQL y espera hasta que responde;
2. ejecuta `migrate` una vez, lo que crea los esquemas y las tablas;
3. arranca `api` y `worker` cuando la migración ha terminado.

La API escucha en el puerto 3000 de la máquina (`FILE_MANAGER_PORT` lo cambia). Ningún otro proceso publica un puerto.

Sin el perfil, el archivo de Compose fija `EVENTS_ENABLED=false` en todos los procesos: no se escriben eventos y el servicio funciona solo a través de su API.

Con el bus de mensajes, indique `EVENTS_ENABLED=true` en la shell y añada el perfil `events`:

```bash
EVENTS_ENABLED=true POSTGRES_PASSWORD=change-me docker compose --profile events up -d
```

El perfil arranca además RabbitMQ, el `publisher` y el `subscriber`, y `EVENTS_ENABLED=true` activa la bandeja de salida en todos los procesos. El archivo de Compose fija `EVENTS_ENABLED` por sí mismo, desde la shell, así que no se lee de `file-manager.env`. El contenedor de RabbitMQ usa `RABBITMQ_PASSWORD` (`change-me` por defecto), que debe coincidir con la que figura en `RABBITMQ_URL`.

### 5. Comprobar

```bash
curl http://localhost:3000/health/ready
```

```json
{ "status": "ok", "checks": { "database": "ok" } }
```

Después, compruebe que la clave funciona:

```bash
curl -H "authorization: Bearer fmk_admin.…" http://localhost:3000/v1/providers
```

Un `200` con la lista de módulos de proveedor confirma que la API, la base de datos y la clave funcionan. Un `401` significa que la clave es incorrecta o que se rechazó el archivo de claves; `docker compose logs api` indica cuál de las dos. `docker compose logs worker` muestra `Started, polling from 500ms up to 5000ms` cuando el `worker` está en marcha.

[Primera solicitud](page:getting-started/first-request) registra una biblioteca y guarda un primer archivo.

### Para qué sirve cada archivo

| Archivo | Propósito |
|---|---|
| `etc/compose/docker-compose.yaml` | Los servicios `migrate`, `api`, `worker`, `publisher`, `subscriber`, `postgres` y `rabbitmq`, con un sistema de archivos raíz de solo lectura, un `/tmp` temporal, sin capacidades de Linux y sin forma de obtener privilegios |
| `etc/compose/file-manager.env` | La configuración de los procesos y de la migración |
| `etc/compose/secrets/keys.json` | Las huellas de las claves de servicio |
| `etc/compose/secrets/master.key` | La clave maestra de las credenciales |
| `etc/compose/secrets/providers/` | Archivos de credenciales referenciados como `secret:<name>` |

El archivo de Compose mantiene tres volúmenes: `postgres-data` para la base de datos, `rabbitmq-data` para el broker de mensajes y `local-files` para las bibliotecas del módulo local, compartido por la API y el `worker`. También lee de la shell `FILE_MANAGER_IMAGE` y `FILE_MANAGER_MIGRATE_IMAGE` (las imágenes que se ejecutan), `FILE_MANAGER_ENV_FILE` (otro archivo de configuración), `FILE_MANAGER_PORT` (el puerto de la API en la máquina), `EVENTS_ENABLED` (`false` por defecto), `POSTGRES_PASSWORD` (obligatoria) y `RABBITMQ_PASSWORD`.

## Kubernetes

La carpeta `etc/kubernetes` contiene una base y un overlay de ejemplo para Kustomize.

| Archivo | Qué crea |
|---|---|
| `base/service-account.yaml` | Una cuenta de servicio sin token montado |
| `base/migrate-job.yaml` | Un job que aplica las migraciones |
| `base/api-deployment.yaml` | Dos copias de la API, con disponibilidad en `/health/ready`, actividad en `/health/live` y actualizaciones que nunca dejan menos copias en marcha |
| `base/api-service.yaml` | Un servicio en el puerto 80 delante de la API |
| `base/worker-deployment.yaml` | Un `worker`, con 60 segundos para detenerse |
| `base/publisher-deployment.yaml`, `base/subscriber-deployment.yaml` | Un `publisher` y un `subscriber` |
| `base/pod-disruption-budget.yaml` | Al menos un pod de la API sigue en marcha durante las interrupciones voluntarias |
| `base/network-policy.yaml` | Solo la API recibe tráfico, en el puerto 3000, desde su espacio de nombres y desde el espacio de nombres `ingress`; el `worker`, el `publisher` y el `subscriber` no reciben ninguno |
| `base/kustomization.yaml` | El config map `file-manager-config` y los nombres de las imágenes |
| `overlays/example/kustomization.yaml` | El espacio de nombres `files`, la dirección pública, los proveedores activados, los eventos, tres copias de la API y los dos secretos |

El config map de la base fija `SERVICE_ENVIRONMENT=production`, `APP_PORT=3000`, las rutas del archivo de claves, de la clave maestra y del directorio de secretos, `LOCAL_STORAGE_ROOT=/data`, `EVENT_NAMESPACE=file-manager` y `EVENT_EXCHANGE=events`. La base espera dos secretos, que el overlay de ejemplo genera a partir de archivos:

| Secreto | Desde | Contiene |
|---|---|---|
| `file-manager-env` | `file-manager.env` | `DATABASE_URL` y `RABBITMQ_URL` |
| `file-manager-files` | `secrets/keys.json`, `secrets/master.key` | Las claves de servicio y la clave maestra, montadas en `/run/secrets/file-manager` en la API, el `worker` y el `subscriber` |

### Pasos

1. Copie el overlay y escriba sus archivos:

   ```bash
   cp -r etc/kubernetes/overlays/example etc/kubernetes/overlays/production
   cd etc/kubernetes/overlays/production
   cp file-manager.env.example file-manager.env
   mkdir -p secrets
   openssl rand -base64 32 > secrets/master.key
   ```

2. Fije `DATABASE_URL` y `RABBITMQ_URL` en `file-manager.env`, y escriba `secrets/keys.json` como en el paso 3 de Docker Compose. El `.gitignore` del overlay deja ambos fuera del repositorio.
3. En `kustomization.yaml`, fije `PUBLIC_BASE_URL`, `PROVIDERS` y cualquier otra variable del config map.
4. Aplique:

   ```bash
   kubectl apply -k etc/kubernetes/overlays/production
   ```

5. Compruebe:

   ```bash
   kubectl -n files get pods
   kubectl -n files logs deploy/file-manager-worker
   ```

El overlay de ejemplo fija `TRUST_PROXY=true`, porque a la API se llega a través de un ingress, y solo activa `s3` y `bunny-stream`.

> [!NOTE]
> La base monta un directorio vacío en `/data` en cada pod de la API y del `worker`. Pertenece solo a ese pod y se pierde cuando el pod desaparece, así que el módulo local no se puede usar tal como viene la base; monte un volumen persistente compartido en `LOCAL_STORAGE_ROOT` si lo necesita. La base tampoco monta ningún directorio de secretos de proveedores ni claves para firmar o sellar mensajes: cuando los use, añada un secreto y un volumen propios y apunte a ellos `SECRETS_DIR` o las variables `EVENT_*_FILE`.

## Actualización

1. Lea `CHANGELOG.md` de la versión.
2. Ejecute la imagen de migración de la nueva versión antes de que arranquen los procesos de la nueva versión. Con Docker Compose, `docker compose pull` y `docker compose up -d` (con `EVENTS_ENABLED=true` y `--profile events` si los usa) hacen ambas cosas, porque todos los procesos esperan a `migrate`. Con Kubernetes, cambie las etiquetas de las imágenes en el overlay; el job de migración tiene el mismo nombre en todas las versiones, así que borre el job terminado de la versión anterior antes de aplicar.
3. Los procesos se detienen de forma ordenada con `SIGTERM`: la API deja de aceptar conexiones y termina las peticiones en curso, el `worker` termina o devuelve sus trabajos en diez segundos, y el `subscriber` y el `publisher` terminan los mensajes que tienen. No se pierde nada de lo que está en cola: los trabajos y los mensajes viven en la base de datos.
