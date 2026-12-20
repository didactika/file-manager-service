---
title: Añadir un módulo de proveedor
summary: Cómo añadir un proveedor de almacenamiento al servicio como un módulo nuevo sobre el núcleo común, qué debe implementar, cómo registrarlo y activarlo, cómo probarlo con la batería común y cómo añadir rutas propias a la API con módulos de extensión.
order: 110
---

El servicio tiene dos puntos de extensión, ambos pensados para usarse sin cambiar el comportamiento del resto: los *módulos de proveedor*, que le enseñan un proveedor de almacenamiento nuevo, y los *módulos de extensión*, que añaden rutas de la API propias de un despliegue. Esta guía trata los dos. Está dirigida a los desarrolladores que construyen su propia imagen del servicio.

## Cómo se construye un módulo de proveedor

Cada módulo extiende una de las dos clases base de `src/modules/providers/core`:

| Clase base | Para | El módulo implementa |
|---|---|---|
| `ObjectStoreProvider` | Un almacén de objetos bajo claves: un disco, un bucket, un contenedor, una carpeta WebDAV | Cinco primitivas sobre claves: `putObject`, `getObject`, `headObject`, `deleteObject`, `listKeys`; y `verifyLibrary` |
| `StorageProvider` | Un proveedor con su propio modelo, como un servicio de vídeo | Todas las operaciones que admite: `verifyLibrary`, `reserve`, `write`, `stat`, `read`, `remove`, y las opcionales que siguen |

`ObjectStoreProvider` hace el resto sobre las cinco primitivas: la disposición `files/<uuid>/content` y `files/<uuid>/attachments/<kind>/<key>` bajo el prefijo de la biblioteca, los adjuntos, el borrado de un archivo con sus adjuntos y el listado para las sincronizaciones. Seis de los siete módulos del servicio se construyen así; Bunny Stream extiende `StorageProvider` directamente.

Lo que un módulo no implementa queda en manos de los valores predeterminados de `StorageProvider`, que responden `501 not_supported` con la capacidad que falta:

| Método | Valor predeterminado | Sobrescríbalo para ofrecer |
|---|---|---|
| `uploadGrant` | `501` | `direct_upload`: devuelva `protocol`, `url`, `headers` y `expiresAt` |
| `signedReadUrl` | `null`: el servicio transmite el contenido | `signed_urls`: devuelva una dirección del proveedor que caduca |
| `copyFrom` | `501` | `copy_from_url` |
| `putAttachment`, `readAttachment`, `removeAttachment` | `501` | `attachments` (ya lo hace `ObjectStoreProvider`) |
| `list` | `501` | `listing` (ya lo hace `ObjectStoreProvider`) |
| `verifyNotice` | `501` | `webhooks`: compruebe la firma y devuelva la referencia del archivo en el proveedor, o `null` |
| `renditions` | Solo el original | `renditions` |
| `removeMany` | Uno a uno | `batch_delete` |

Cada módulo declara además:

| Miembro | Significado |
|---|---|
| `name` | El nombre del módulo, en el `provider` de una biblioteca, en las rutas bajo `/v1/providers` y en `PROVIDERS` |
| `title` | Un nombre para las personas, que muestra `GET /v1/providers` |
| `terms` | Las palabras del proveedor: `block`, el nombre del bloque que lleva lo que es suyo en una biblioteca y en un archivo (`example_store`); `library`, cómo llama a lo que identifica una biblioteca en él (`bucket`, `container`, `library_id`); `file`, cómo llama a lo que identifica un archivo (`key`, `blob`, `video_id`). El núcleo escribe y lee el bloque con ellas y nunca usa nombres genéricos |
| `capabilities` | El conjunto de capacidades que ofrece; la API las comprueba antes de llamar |
| `credentialNames`, `optionalCredentialNames` | Las credenciales que pide una biblioteca; `PUT …/credentials` rechaza cualquier otro nombre |
| `settingsSchema` | Un esquema Zod estricto de los ajustes de una biblioteca, con sus valores predeterminados. Viajan en el bloque, junto al identificador de la biblioteca, y `GET /v1/providers/{provider}` los publica como el JSON Schema del bloque |
| `maxPageSize` | La página más grande que lista en una llamada; 1000 por defecto |

## Pasos

1. Cree una carpeta `src/modules/providers/<name>/` con una clase, por ejemplo `example-store.provider.ts`, que extienda `ObjectStoreProvider`:

   ```typescript
   @Injectable()
   export class ExampleStoreProvider extends ObjectStoreProvider {
       public readonly name = "example-store";

       public readonly title = "Example store";

       public readonly terms: ProviderTerms = { block: "example_store", library: "bucket", file: "key" };

       public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["attachments", "listing"]);

       public readonly credentialNames: readonly string[] = ["api_key"];

       public readonly settingsSchema = z.object({ endpoint: z.url(), prefix: z.string().max(255).optional() }).strict();

       public constructor(private readonly calls: ProviderCallsService) {
           super();
       }

       public async verifyLibrary(library: LibraryContext): Promise<void> { /* one call that fails without access */ }

       protected async putObject(library: LibraryContext, key: string, body: Readable | Buffer, sizeBytes: number | null, mediaType: string): Promise<void> { /* … */ }

       protected async getObject(library: LibraryContext, key: string): Promise<ObjectContent> { /* 404 as ProblemError.notFound */ }

       protected async headObject(library: LibraryContext, key: string): Promise<StoredObject | null> { /* null when missing */ }

       protected async deleteObject(library: LibraryContext, key: string): Promise<void> { /* missing is not an error */ }

       protected async listKeys(library: LibraryContext, prefix: string, cursor: string | null, limit: number): Promise<KeyPage> { /* stable order */ }
   }
   ```

2. Haga cada llamada al proveedor a través de `ProviderCallsService`: `calls.fetch(...)` para HTTP, o `calls.run(...)` alrededor de una biblioteca cliente. Es lo que limita las llamadas a `PROVIDER_MAX_CONCURRENCY`, repite los fallos pasajeros hasta `PROVIDER_MAX_ATTEMPTS`, aplica `PROVIDER_TIMEOUT_MS` a las llamadas HTTP y escribe cada llamada en `operations.provider_call`. Pase `retry: false` en las escrituras de contenido, cuyo flujo no puede enviarse dos veces, y `timeoutMs: null` en las transferencias de contenido. Desactive los reintentos de la biblioteca cliente, como hacen los módulos de S3, Google Cloud Storage y Azure, para que las llamadas no se repitan dos veces.
3. Nunca ponga una credencial, una dirección del proveedor ni su mensaje en un error que llegue a la API: una llamada fallida se convierte en `502 provider_error` con un `detail` neutro, y la causa va solo al registro.
4. Incluya la clase en `MODULES` de `src/modules/providers/providers.module.ts`.
5. Añada su nombre a `PROVIDER_NAMES` en `src/config/schemas/providers.schema.ts`. `PROVIDERS` solo acepta los nombres de esa lista, y el valor predeterminado activa todos los que contiene.
6. Pruébelo con la batería común. `tests/support/provider-harness.ts` exporta `objectStoreContract`, la batería que supera todo almacén de objetos: abre la biblioteca, escribe, lee, describe y borra un archivo con sus adjuntos, responde `404` ante un archivo que no existe, firma direcciones que sirven el contenido cuando puede y acepta una subida directa con el permiso cuando puede. Añada un `describe` a `tests/providers/object-stores.spec.ts` que construya su módulo con `testConfig()` y `testCalls()` y una biblioteca en un servidor real o en un simulador, como hacen los demás módulos.
7. Documente su bloque, ajustes, credenciales y límites en el README, añada los esquemas de su bloque a `docs/api/openapi.yaml`, y ejecute las comprobaciones de `CONTRIBUTING.md`: `npm run lint`, `npm run typecheck`, `node tools/validate-contracts.mjs` y `npx vitest run`.

Un módulo que se distribuye pero no figura en `PROVIDERS` no se carga: no se puede registrar ninguna biblioteca suya, y las que ya existen responden `422 provider_not_available`.

## Reglas que cumple todo módulo

| Regla | Por qué |
|---|---|
| `verifyLibrary` hace una llamada que falla sin acceso | Las credenciales se comprueban con ella antes de guardarlas |
| `stat` devuelve `null` cuando el proveedor no tiene el archivo, `ready: false` con `received: true` mientras lo procesa, y `failed: true` cuando desiste | Un archivo `pending_upload` nunca se toma por borrado, cualquier otro que ha desaparecido se elimina, y un fallo se mantiene hasta que el proveedor dice que el contenido está listo |
| `signedReadUrl` devuelve una dirección con firma y caducidad, o `null` cuando la biblioteca no puede firmar; nunca una dirección sin firmar. `capabilitiesOf` deja fuera `signed_urls` en una biblioteca sin lo que necesita la firma | Un permiso nunca sobrevive a su caducidad ni a su revocación |
| Un adjunto listado indica su `origin` | Lo que es propio del proveedor (como los subtítulos `-auto` de Bunny) se queda en el módulo |
| Borrar lo que no existe no es un error | Los borrados se repiten tras los fallos |
| `listKeys` devuelve las claves en un orden estable, con un cursor para la página siguiente | Las sincronizaciones avanzan página a página y se reanudan |
| Una clave nunca sale de la biblioteca | El módulo local, por ejemplo, rechaza cualquier ruta fuera de su directorio |
| Nada se escribe entero en memoria | El contenido se transmite como un flujo |

## Módulos de extensión

Un *módulo de extensión* añade rutas a la API sobre los mismos servicios del núcleo, sin tocar sus archivos. Cada uno es una carpeta `src/modules/extensions/<name>/` cuyo archivo `index` exporta un módulo NestJS llamado `ExtensionModule`. El repositorio no incluye ninguno.

1. Cree `src/modules/extensions/<name>/index.ts` que exporte `ExtensionModule`. Su nombre usa letras minúsculas, dígitos y `-`.
2. Construya la imagen con él.
3. Inclúyalo en `EXTENSION_MODULES` de la API, separado por comas de cualquier otro.

La API carga los módulos indicados al arrancar, después de los suyos, y registra `Loaded the extension <name>`. Un nombre que no existe, o una carpeta que no exporta `ExtensionModule`, detiene la API al arrancar. Las rutas de una extensión pasan por la misma autenticación, los mismos límites de peticiones y el mismo formato de error que el resto; asigne a cada una su ámbito con los decoradores del módulo `auth`. Solo la API carga extensiones; el `worker`, el `publisher` y el `subscriber` no lo hacen.
